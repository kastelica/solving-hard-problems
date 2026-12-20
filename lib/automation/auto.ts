import { z } from "zod";
import { CATEGORIES } from "@/lib/categories";
import { findImages } from "@/lib/images/search";
import { recordNewsDraft } from "./article-draft";
import { handleNews, type BrainEvent } from "./brain";
import { coordinateFill, coverFill, missingText, textFill, type BackfillRow } from "./auto-backfill";
import { AUTO_ARTICLE_CAP, AUTO_COOLDOWN_MS, AUTO_PACE_MS, AUTO_WORK_CAP, executeAuto, type AutoCounts } from "./auto-run";
import { cooledProblemIds, pickProblems, type AttentionRow } from "./problem-work";
import { draftContribution } from "./review-queue";
import { countItems, fieldNames, RETRY_REASON, type RunItem } from "./run-items";
import { HANDLED_REASON, STALE_REASON } from "./queue-expire";
import { batchDisposition, modelFailure, modelFailureMessage } from "./model-retry";
import { refreshNews } from "./news";
import { brainStructured } from "./research";
import { automationDb, loadAutomation } from "./service";

const fillSchema = z.object({ summary: z.string(), question: z.string(), category: z.string() });

export type AutoLog = {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  found: number;
  checked: number;
  reviewed: number;
  drafted: number;
  attached: number;
  skipped: number;
  worked: number;
  backfilled: number;
  error: string | null;
  kind: string;
  items: RunItem[];
};

function missingTable(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === "42P01" || error.code === "PGRST204" || error.code === "PGRST205" || /auto_enabled|auto_runs/i.test(error.message || "")));
}

export async function autoStatus(db = automationDb()) {
  const [settings, runs] = await Promise.all([
    db.from("automation_settings").select("auto_enabled").eq("id", true).maybeSingle(),
    db.from("auto_runs").select("id,started_at,finished_at,status,found,checked,reviewed,drafted,attached,skipped,worked,backfilled,error,kind").order("started_at", { ascending: false }).limit(1),
  ]);
  if (missingTable(settings.error)) return { ready: false, enabled: false, runs: [] as AutoLog[] };
  const runRows = runs.error ? await db.from("auto_runs").select("id,started_at,finished_at,status,found,drafted,attached,skipped,backfilled,error").order("started_at", { ascending: false }).limit(1) : runs;
  if (missingTable(runRows.error)) return { ready: false, enabled: false, runs: [] as AutoLog[] };
  if (settings.error || runRows.error) throw new Error("Could not read Auto mode.");
  const latest = ((runRows.data ?? []) as Record<string, unknown>[]).map(normalizeRun);
  const ids = latest.map((run) => run.id);
  const listed = ids.length ? await db.from("run_items").select("run_id,action,title,href,reason,fields").in("run_id", ids).order("created_at") : { data: [], error: null };
  const items = listed.error ? [] : listed.data ?? [];
  return { ready: true, enabled: Boolean(settings.data?.auto_enabled), runs: latest.map((run) => ({ ...run, items: items.filter((item: { run_id?: string }) => item.run_id === run.id).map(normalizeItem) })) };
}

function normalizeRun(row: Record<string, unknown>): AutoLog {
  const found = Number(row.found || 0);
  const drafted = Number(row.drafted || 0);
  const skipped = Number(row.skipped || 0);
  return {
    id: String(row.id),
    started_at: String(row.started_at || ""),
    finished_at: row.finished_at ? String(row.finished_at) : null,
    status: String(row.status || ""),
    found,
    checked: Number(row.checked ?? found),
    reviewed: Number(row.reviewed ?? drafted + skipped),
    drafted,
    attached: Number(row.attached || 0),
    skipped,
    worked: Number(row.worked || 0),
    backfilled: Number(row.backfilled || 0),
    error: row.error ? String(row.error) : null,
    kind: String(row.kind || "auto"),
    items: [],
  };
}

function normalizeItem(row: { action?: string; title?: string; href?: string | null; reason?: string | null; fields?: string[] | null }): RunItem {
  const action = row.action === "drafted" || row.action === "skipped" || row.action === "worked" || row.action === "backfilled" || row.action === "failed" || row.action === "retry" ? row.action : "failed";
  return { action, title: String(row.title || "Untitled"), href: row.href || null, reason: row.reason || null, fields: Array.isArray(row.fields) ? row.fields : [] };
}

export async function setAutoEnabled(enabled: boolean, db = automationDb()) {
  const saved = await db.from("automation_settings").update({ auto_enabled: enabled, updated_at: new Date().toISOString() }).eq("id", true);
  if (missingTable(saved.error)) throw new Error("Apply migration shp_013_auto_mode.sql before turning Auto on.");
  if (saved.error) throw new Error("Could not save Auto mode.");
}

export async function runAuto(options: { signal?: AbortSignal } = {}) {
  const db = automationDb();
  const status = await autoStatus(db);
  if (!status.ready) throw new Error("Apply migration shp_013_auto_mode.sql before running Auto.");
  if (!status.enabled) return { skipped: true as const, reason: "Auto is off." };
  const active = status.runs.find((run) => run.status === "running" && Date.now() - Date.parse(run.started_at) < 6 * 60_000);
  if (active) return { skipped: true as const, reason: "An auto run is already going." };
  const created = await db.from("auto_runs").insert({ status: "running" }).select("id").single();
  if (created.error || !created.data) throw new Error("Could not start the auto run.");
  const id = String(created.data.id);
  const signal = options.signal ?? AbortSignal.timeout(240_000);
  try {
    const { counts, notes, items } = await runAutoWork(db, signal);
    const totals = countItems(items);
    const saved = await saveRun(db, id, { ...counts, checked: counts.found, reviewed: totals.reviewed, drafted: totals.drafted, skipped: totals.skipped, worked: totals.worked, backfilled: totals.backfilled, notes, items });
    if (saved.error) throw new Error("The auto run finished, but its log could not be saved.");
    return { skipped: false as const, id, counts };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The auto run failed.";
    await db.from("auto_runs").update({ status: "failed", finished_at: new Date().toISOString(), error: message }).eq("id", id);
    throw error;
  }
}

async function runAutoWork(db: ReturnType<typeof automationDb>, signal: AbortSignal): Promise<{ counts: AutoCounts; notes: string[]; items: RunItem[] }> {
  const started = new Date().toISOString();
  const notes: string[] = [];
  const items: RunItem[] = [];
  await db.from("brain_events").update({ status: "ignored", finished_at: new Date().toISOString(), error: null, decision: { action: "ignore", reason: HANDLED_REASON } }).eq("status", "pending").neq("entity_table", "news_articles");
  const queued = await db.from("brain_events").select("id,entity_id").eq("status", "pending").eq("entity_table", "news_articles").limit(500);
  if (!queued.error && queued.data?.length) {
    const stories = await db.from("news_articles").select("id,published_at").in("id", queued.data.map((row) => row.entity_id));
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const stale = new Set((stories.data ?? []).filter((row) => Date.parse(String(row.published_at || "")) < cutoff).map((row) => String(row.id)));
    const ids = queued.data.filter((row) => stale.has(String(row.entity_id))).map((row) => row.id);
    if (ids.length) await db.from("brain_events").update({ status: "ignored", finished_at: new Date().toISOString(), error: null, decision: { action: "ignore", reason: STALE_REASON } }).in("id", ids);
  }
  const ledger = await db.from("automation_runs").insert({ status: "completed", finished_at: new Date().toISOString(), notes: ["Auto mode"] }).select("id").single();
  if (ledger.error || !ledger.data) throw new Error("Could not record auto drafts.");
  const runId = String(ledger.data.id);
  let snapshot = await loadAutomation(db);
  let articles: { id: number; entity_table: string; entity_id: string; issue_id: number | null; event_type: string; status: string; attempts: number; created_at: string; last_seen_at: string }[] = [];
  let imported = 0;
  const work = await problemsNeedingWork(db);
  const counts = await executeAuto({
    found: 0,
    articles: [],
    loadArticles: async () => {
      await refreshNews(db, signal, notes, true);
      const counted = await db.from("news_articles").select("id", { count: "exact", head: true }).gte("created_at", started);
      if (counted.error) throw new Error("Could not count new articles.");
      imported = counted.count ?? 0;
      const pending = await db.from("brain_events").select("id,entity_table,entity_id,issue_id,event_type,status,attempts,created_at,last_seen_at").eq("entity_table", "news_articles").eq("status", "pending").order("created_at").limit(AUTO_ARTICLE_CAP);
      if (pending.error) throw new Error("Could not read queued articles.");
      articles = pending.data ?? [];
      return articles;
    },
    pace: () => pace(signal),
    workProblems: work,
    work: async (id) => {
      const problem = work.find((item) => item.id === id);
      if (!problem) return "none";
      try {
        const saved = await draftContribution(db, { runId, problem, existing: problem.existing, signal });
        if (!saved.saved) return "none";
        items.push({ action: "worked", title: problem.title, href: `/problems/${problem.id}`, reason: `${saved.kind[0].toUpperCase()}${saved.kind.slice(1)}: ${saved.title}`, fields: [saved.kind], problemId: problem.id });
        return "worked";
      } catch (error) {
        if (batchDisposition(modelFailure(error)) !== "count-attempt") {
          items.push({ action: "retry", title: problem.title, href: `/problems/${problem.id}`, reason: RETRY_REASON, fields: [], problemId: problem.id });
          throw new Error(RETRY_REASON);
        }
        throw error;
      }
    },
    review: async (eventId) => {
      const event = articles.find((item) => item.id === eventId);
      if (!event) return "skip";
      const article = await db.from("news_articles").select("title,url").eq("id", event.entity_id).maybeSingle();
      const title = String(article.data?.title || "Article");
      const url = article.data?.url ? String(article.data.url) : null;
      const claimed = await db.from("brain_events").update({ status: "processing", attempts: Number(event.attempts || 0) + 1 }).eq("id", event.id).eq("status", "pending").select("id");
      if (claimed.error || !claimed.data?.length) return "held";
      try {
        const decision = await handleNews({ ...event, decision: null, error: null, item_id: null } as BrainEvent, snapshot, db, signal, async (kind, key, payload, sources, targetId) => {
          const saved = await recordNewsDraft(db, { runId, kind: kind === "problem" ? "problem" : "research_update", key, payload, sources: sources as { url?: string }[], targetId: targetId ?? null, enforceLimit: false });
          return saved.id;
        }, async () => { snapshot = await loadAutomation(db); return snapshot; });
        const finished = await db.from("brain_events").update({ status: decision.itemId ? "completed" : "ignored", decision: { action: decision.action, reason: decision.reason, review: decision.review ?? null }, item_id: decision.itemId, error: null, finished_at: new Date().toISOString() }).eq("id", event.id);
        if (finished.error) throw new Error("Could not save the article decision.");
        if (decision.action === "new_problem") {
          const stored = decision.itemId ? await db.from("automation_items").select("issue_id,payload").eq("id", decision.itemId).maybeSingle() : { data: null };
          const issueId = Number(stored.data?.issue_id);
          items.push({ action: "drafted", title: String(stored.data?.payload?.title || title), href: Number.isInteger(issueId) ? `/admin/problems/${issueId}/edit` : url, reason: decision.reason, fields: [] });
          return "draft";
        }
        const matchId = decision.review?.issueId;
        const match = decision.review?.matches?.find((hit) => hit.issueId === matchId);
        items.push({ action: "skipped", title, href: match ? `/problems/${match.issueId}` : url, reason: decision.reason, fields: [] });
        return "skip";
      } catch (error) {
        const failure = modelFailure(error);
        const disposition = batchDisposition(failure);
        if (disposition === "requeue-batch") {
          await db.from("brain_events").update({ status: "pending", claim_run: null, decision: null, attempts: Number(event.attempts || 0), error: RETRY_REASON }).eq("id", event.id);
          items.push({ action: "retry", title, href: url, reason: RETRY_REASON, fields: [] });
          throw new Error(RETRY_REASON);
        }
        if (disposition === "fail-item") {
          await db.from("brain_events").update({ status: "failed", claim_run: null, error: modelFailureMessage(failure), finished_at: new Date().toISOString() }).eq("id", event.id);
          items.push({ action: "failed", title, href: url, reason: modelFailureMessage(failure), fields: [] });
          throw new Error(modelFailureMessage(failure));
        }
        const attempts = Number(event.attempts || 0) + 1;
        const message = error instanceof Error ? error.message : "The article could not be reviewed.";
        if (attempts >= 3) {
          await db.from("brain_events").update({ status: "failed", claim_run: null, error: message, finished_at: new Date().toISOString() }).eq("id", event.id);
          items.push({ action: "failed", title, href: url, reason: message, fields: [] });
          return "failed";
        }
        await db.from("brain_events").update({ status: "pending", claim_run: null, error: message }).eq("id", event.id);
        items.push({ action: "retry", title, href: url, reason: RETRY_REASON, fields: [] });
        return "held";
      }
    },
    problems: work.map((problem) => ({ id: problem.id })),
    backfill: async (id) => {
      try {
        const filled = await backfillProblem(db, id, signal);
        if (filled.fields.length) items.push({ action: "backfilled", title: filled.title, href: `/admin/problems/${id}/edit`, reason: `Filled ${filled.fields.join(", ")}.`, fields: filled.fields, problemId: id });
        return filled.fields.length ? "filled" : "none";
      } catch (error) {
        const failure = modelFailure(error);
        if (batchDisposition(failure) !== "count-attempt") {
          items.push({ action: "retry", title: `Problem ${id}`, href: `/admin/problems/${id}/edit`, reason: RETRY_REASON, fields: [], problemId: id });
          throw new Error(RETRY_REASON);
        }
        throw error;
      }
    },
  });
  counts.found = imported;
  return { counts, notes, items };
}

async function saveRun(db: ReturnType<typeof automationDb>, id: string, input: { found: number; checked: number; reviewed: number; drafted: number; skipped: number; worked: number; backfilled: number; stopped: boolean; error: string | null; notes: string[]; items: RunItem[] }) {
  const full = { found: input.checked, checked: input.checked, reviewed: input.reviewed, drafted: input.drafted, skipped: input.skipped, worked: input.worked, backfilled: input.backfilled, notes: input.notes, status: input.stopped ? "stopped" : "completed", finished_at: new Date().toISOString(), error: input.error === RETRY_REASON ? null : input.error };
  let saved = await db.from("auto_runs").update(full).eq("id", id);
  if (saved.error) saved = await db.from("auto_runs").update({ found: input.checked, drafted: input.drafted, skipped: input.skipped, backfilled: input.backfilled, notes: input.notes, status: full.status, finished_at: full.finished_at, error: full.error }).eq("id", id);
  if (!saved.error && input.items.length) {
    const rows = input.items.map((item) => ({ run_id: id, action: item.action, title: item.title, href: item.href, reason: item.reason, fields: item.fields, problem_id: item.problemId ?? null }));
    let inserted = await db.from("run_items").insert(rows);
    if (inserted.error && missingTable(inserted.error)) inserted = await db.from("run_items").insert(rows.map((row) => ({ run_id: row.run_id, action: row.action, title: row.title, href: row.href, reason: row.reason, fields: row.fields })));
    if (inserted.error && !missingTable(inserted.error)) return inserted;
  }
  return saved;
}

async function problemsNeedingWork(db: ReturnType<typeof automationDb>) {
  const since = new Date(Date.now() - AUTO_COOLDOWN_MS).toISOString();
  const recent = await db.from("run_items").select("problem_id,href,created_at").eq("action", "worked").gte("created_at", since);
  const cooledRows = recent.error ? await db.from("run_items").select("href,created_at").eq("action", "worked").gte("created_at", since) : recent;
  const cooled = cooledProblemIds((cooledRows.data ?? []).map((row: { problem_id?: number | null; href?: string | null; created_at?: string }) => ({ problemId: row.problem_id, href: row.href, at: Date.parse(String(row.created_at || "")) })), Date.now(), AUTO_COOLDOWN_MS);
  const issues = await db.from("issues").select("id,title,summary,question,status,illustrative").eq("illustrative", false).order("id").limit(80);
  if (issues.error) return [] as { id: number; title: string; summary: string | null; question: string | null; existing: string[] }[];
  const rows = (issues.data ?? []).filter((row) => !row.status || row.status === "published" || row.status === "");
  const ids = rows.map((row) => Number(row.id));
  if (!ids.length) return [];
  const [goals, posts, events, drafts] = await Promise.all([
    db.from("goals").select("primary_issue_id,title,approval_status").in("primary_issue_id", ids).limit(80),
    db.from("posts").select("issue_id,kind,body,short_title,created_at").in("issue_id", ids).eq("example", false).limit(120),
    db.from("events").select("issue_id,title,starts_at").in("issue_id", ids).limit(80),
    db.from("automation_items").select("issue_id,kind,status,payload").in("issue_id", ids).eq("status", "draft").limit(40),
  ]);
    const now = Date.now();
    const scored = rows.filter((row) => !cooled.has(Number(row.id))).map((row) => {
    const id = Number(row.id);
    const goalRows = (goals.data ?? []).filter((item) => Number(item.primary_issue_id) === id);
    const postRows = (posts.data ?? []).filter((item) => Number(item.issue_id) === id);
    const eventRows = (events.data ?? []).filter((item) => Number(item.issue_id) === id);
    const draftRows = (drafts.data ?? []).filter((item) => Number(item.issue_id) === id);
    const attention: AttentionRow = {
      id,
      published: true,
      goals: goalRows.filter((item) => item.approval_status === "approved").length,
      ideas: postRows.filter((item) => item.kind === 3).length,
      upcomingMeetings: eventRows.filter((item) => item.starts_at && Date.parse(item.starts_at) > now).length,
      recentActivity: postRows.some((item) => now - Date.parse(item.created_at) < 30 * 24 * 60 * 60 * 1000),
      pendingDraft: draftRows.length > 0 || goalRows.some((item) => item.approval_status === "pending"),
      lastTouched: Math.max(0, ...postRows.map((item) => Date.parse(item.created_at) || 0), ...eventRows.map((item) => Date.parse(String(item.starts_at || "")) || 0)),
    };
    const existing = [
      ...goalRows.map((item) => String(item.title || "")),
      ...postRows.map((item) => `${item.short_title || ""} ${item.body || ""}`),
      ...eventRows.map((item) => String(item.title || "")),
      ...draftRows.map((item) => String(item.payload?.title || item.payload?.body || "")),
    ].filter(Boolean);
    return { attention, title: String(row.title || "Untitled"), summary: row.summary ? String(row.summary) : null, question: row.question ? String(row.question) : null, existing };
  });
  return pickProblems(scored.map((row) => row.attention), AUTO_WORK_CAP).map((picked) => {
    const row = scored.find((item) => item.attention.id === picked.id)!;
    return { id: picked.id, title: row.title, summary: row.summary, question: row.question, existing: row.existing };
  });
}

async function backfillProblem(db: ReturnType<typeof automationDb>, id: number, signal: AbortSignal) {
  const current = await db.from("issues").select("id,title,summary,question,category,geo_level,city,state,country,latitude,longitude,image_url,image_alt,illustrative").eq("id", id).maybeSingle();
  if (current.error || !current.data || current.data.illustrative) return { title: "Problem", fields: [] as string[] };
  const row = current.data as BackfillRow;
  const patch: Record<string, unknown> = {};
  const place = coordinateFill(row);
  const gaps = missingText(row);
  if (place) Object.assign(patch, place);
  else if (gaps.summary || gaps.question || gaps.topic) {
    const suggestion = await brainStructured(fillSchema, `Fill only the empty fields for this civic problem. Return an empty string for any field that should stay blank. summary is one or two plain sentences. question is one practical question. category is one of ${JSON.stringify([...CATEGORIES])}. Do not invent statistics. Title: ${row.title}`, signal);
    Object.assign(patch, textFill(row, suggestion));
  } else if (!row.image_url) {
    const used = await db.from("issues").select("image_url").not("image_url", "is", null).limit(200);
    const urls = (used.data ?? []).map((item) => String(item.image_url || "")).filter(Boolean);
    const photos = await findImages({ kind: "problem", title: row.title, question: row.question || "", summary: row.summary || "", category: row.category || "", geoLevel: row.geo_level || "", city: row.city, state: row.state, country: row.country, excludeUrls: urls, signal });
    if (photos.notes.some((note) => /relevance review unavailable/i.test(note))) throw new Error("The photo check could not finish, so this run stopped. Empty fields stay empty until the next run.");
    const choice = photos.candidates.find((candidate) => coverFill({ currentUrl: row.image_url, candidate, usedUrls: urls }));
    if (choice) {
      patch.image_url = choice.url;
      patch.image_alt = choice.alt || row.title;
      patch.image_credit = choice.credit || null;
      patch.image_license = choice.license || null;
      patch.image_source_url = choice.sourceUrl || choice.url;
      patch.image_provider = choice.provider;
    }
  }
  const latest = await db.from("issues").select("id,title,summary,question,category,geo_level,city,state,country,latitude,longitude,image_url,illustrative").eq("id", id).maybeSingle();
  if (latest.error || !latest.data || latest.data.illustrative) return { title: String(row.title || "Problem"), fields: [] as string[] };
  const open = latest.data as BackfillRow;
  const write: Record<string, unknown> = {};
  const stillMissingPlace = coordinateFill(open);
  const filledText = textFill(open, { summary: typeof patch.summary === "string" ? patch.summary : "", question: typeof patch.question === "string" ? patch.question : "", category: typeof patch.category === "string" ? patch.category : "" });
  if (stillMissingPlace) Object.assign(write, stillMissingPlace);
  else if (filledText.summary) write.summary = filledText.summary;
  else if (filledText.question) write.question = filledText.question;
  else if (filledText.category) write.category = filledText.category;
  else if (!open.image_url && typeof patch.image_url === "string") {
    write.image_url = patch.image_url;
    write.image_alt = patch.image_alt;
    write.image_credit = patch.image_credit;
    write.image_license = patch.image_license;
    write.image_source_url = patch.image_source_url;
    write.image_provider = patch.image_provider;
  }
  const keys = Object.keys(write).filter((key) => write[key] != null && write[key] !== "");
  if (!keys.length) return { title: String(open.title || row.title || "Problem"), fields: [] as string[] };
  const saved = await db.from("issues").update(Object.fromEntries(keys.map((key) => [key, write[key]]))).eq("id", id);
  if (saved.error) throw new Error("Could not fill the empty fields.");
  return { title: String(open.title || row.title || "Problem"), fields: fieldNames(keys) };
}

function pace(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, AUTO_PACE_MS);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason instanceof Error ? signal.reason : new Error("The auto run was stopped.")); }, { once: true });
  });
}
