import { z } from "zod";
import { CATEGORIES } from "@/lib/categories";
import { findImages } from "@/lib/images/search";
import { recordNewsDraft } from "./article-draft";
import { handleNews, type BrainEvent } from "./brain";
import { coordinateFill, coverFill, missingText, textFill, type BackfillRow } from "./auto-backfill";
import { AUTO_ARTICLE_CAP, AUTO_PACE_MS, executeAuto, type AutoCounts } from "./auto-run";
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
  drafted: number;
  attached: number;
  skipped: number;
  backfilled: number;
  error: string | null;
};

function missingTable(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === "42P01" || error.code === "PGRST204" || error.code === "PGRST205" || /auto_enabled|auto_runs/i.test(error.message || "")));
}

export async function autoStatus(db = automationDb()) {
  const [settings, runs] = await Promise.all([
    db.from("automation_settings").select("auto_enabled").eq("id", true).maybeSingle(),
    db.from("auto_runs").select("id,started_at,finished_at,status,found,drafted,attached,skipped,backfilled,error").order("started_at", { ascending: false }).limit(5),
  ]);
  if (missingTable(settings.error) || missingTable(runs.error)) return { ready: false, enabled: false, runs: [] as AutoLog[] };
  if (settings.error || runs.error) throw new Error("Could not read Auto mode.");
  return { ready: true, enabled: Boolean(settings.data?.auto_enabled), runs: (runs.data ?? []) as AutoLog[] };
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
    const { counts, notes } = await runAutoWork(db, signal);
    const saved = await db.from("auto_runs").update({ found: counts.found, drafted: counts.drafted, attached: counts.attached, skipped: counts.skipped, backfilled: counts.backfilled, notes, status: counts.stopped ? "stopped" : "completed", finished_at: new Date().toISOString(), error: counts.error }).eq("id", id);
    if (saved.error) throw new Error("The auto run finished, but its log could not be saved.");
    return { skipped: false as const, id, counts };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The auto run failed.";
    await db.from("auto_runs").update({ status: "failed", finished_at: new Date().toISOString(), error: message }).eq("id", id);
    throw error;
  }
}

async function runAutoWork(db: ReturnType<typeof automationDb>, signal: AbortSignal): Promise<{ counts: AutoCounts; notes: string[] }> {
  const started = new Date().toISOString();
  const notes: string[] = [];
  await refreshNews(db, signal, notes, true);
  const imported = await db.from("news_articles").select("id", { count: "exact", head: true }).gte("created_at", started);
  if (imported.error) throw new Error("Could not count new articles.");
  const pending = await db.from("brain_events").select("id,entity_table,entity_id,issue_id,event_type,status,attempts,created_at,last_seen_at").eq("entity_table", "news_articles").eq("status", "pending").order("created_at").limit(AUTO_ARTICLE_CAP);
  if (pending.error) throw new Error("Could not read queued articles.");
  const ledger = await db.from("automation_runs").insert({ status: "completed", finished_at: new Date().toISOString(), notes: ["Auto mode"] }).select("id").single();
  if (ledger.error || !ledger.data) throw new Error("Could not record auto drafts.");
  const runId = String(ledger.data.id);
  let snapshot = await loadAutomation(db);
  const articles = pending.data ?? [];
  const gaps = await incompleteProblems(db);
  const counts = await executeAuto({
    found: imported.count ?? 0,
    articles,
    pace: () => pace(signal),
    review: async (eventId) => {
      const event = articles.find((item) => item.id === eventId);
      if (!event) return "skip";
      const claimed = await db.from("brain_events").update({ status: "processing", attempts: Number(event.attempts || 0) + 1 }).eq("id", event.id).eq("status", "pending").select("id");
      if (claimed.error || !claimed.data?.length) return "skip";
      try {
        const decision = await handleNews({ ...event, decision: null, error: null, item_id: null } as BrainEvent, snapshot, db, signal, async (kind, key, payload, sources, targetId) => {
          const saved = await recordNewsDraft(db, { runId, kind: kind === "problem" ? "problem" : "research_update", key, payload, sources: sources as { url?: string }[], targetId: targetId ?? null, enforceLimit: false });
          return saved.id;
        }, async () => { snapshot = await loadAutomation(db); return snapshot; });
        const finished = await db.from("brain_events").update({ status: decision.itemId ? "completed" : "ignored", decision: { action: decision.action, reason: decision.reason, review: decision.review ?? null }, item_id: decision.itemId, error: null, finished_at: new Date().toISOString() }).eq("id", event.id);
        if (finished.error) throw new Error("Could not save the article decision.");
        if (decision.action === "new_problem") return "draft";
        if (decision.action === "attach") return "attach";
        return "skip";
      } catch (error) {
        const failure = modelFailure(error);
        const disposition = batchDisposition(failure);
        if (disposition === "requeue-batch") {
          await db.from("brain_events").update({ status: "pending", claim_run: null, decision: null, attempts: Number(event.attempts || 0), error: modelFailureMessage(failure) }).eq("id", event.id);
          throw new Error(modelFailureMessage(failure));
        }
        if (disposition === "fail-item") {
          await db.from("brain_events").update({ status: "failed", claim_run: null, error: modelFailureMessage(failure), finished_at: new Date().toISOString() }).eq("id", event.id);
          throw new Error(modelFailureMessage(failure));
        }
        const attempts = Number(event.attempts || 0) + 1;
        const message = error instanceof Error ? error.message : "The article could not be reviewed.";
        if (attempts >= 3) {
          await db.from("brain_events").update({ status: "failed", claim_run: null, error: message, finished_at: new Date().toISOString() }).eq("id", event.id);
          return "skip";
        }
        await db.from("brain_events").update({ status: "pending", claim_run: null, error: message }).eq("id", event.id);
        return "held";
      }
    },
    problems: gaps,
    backfill: async (id) => {
      try { return await backfillProblem(db, id, signal); }
      catch (error) {
        const failure = modelFailure(error);
        if (batchDisposition(failure) !== "count-attempt") throw new Error(modelFailureMessage(failure));
        throw error;
      }
    },
  });
  return { counts, notes };
}

async function incompleteProblems(db: ReturnType<typeof automationDb>) {
  const result = await db.from("issues").select("id,title,summary,question,category,geo_level,city,state,country,latitude,longitude,image_url,illustrative").eq("illustrative", false).order("id").limit(80);
  if (result.error) throw new Error("Could not look for incomplete problems.");
  return (result.data ?? []).filter((row) => hasGap(row as BackfillRow)).slice(0, 12).map((row) => ({ id: Number(row.id) }));
}

function hasGap(row: BackfillRow) {
  const text = missingText(row);
  return text.summary || text.question || text.topic || !row.image_url || coordinateFill(row) != null;
}

async function backfillProblem(db: ReturnType<typeof automationDb>, id: number, signal: AbortSignal) {
  const current = await db.from("issues").select("id,title,summary,question,category,geo_level,city,state,country,latitude,longitude,image_url,image_alt,illustrative").eq("id", id).maybeSingle();
  if (current.error || !current.data || current.data.illustrative) return "none" as const;
  const row = current.data as BackfillRow;
  const patch: Record<string, unknown> = {};
  const place = coordinateFill(row);
  if (place) Object.assign(patch, place);
  const text = missingText(row);
  if (text.summary || text.question || text.topic) {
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
  if (latest.error || !latest.data || latest.data.illustrative) return "none" as const;
  const open = latest.data as BackfillRow;
  const write: Record<string, unknown> = {};
  const stillMissingPlace = coordinateFill(open);
  if (stillMissingPlace) Object.assign(write, stillMissingPlace);
  Object.assign(write, textFill(open, { summary: typeof patch.summary === "string" ? patch.summary : "", question: typeof patch.question === "string" ? patch.question : "", category: typeof patch.category === "string" ? patch.category : "" }));
  if (!open.image_url && typeof patch.image_url === "string") {
    write.image_url = patch.image_url;
    write.image_alt = patch.image_alt;
    write.image_credit = patch.image_credit;
    write.image_license = patch.image_license;
    write.image_source_url = patch.image_source_url;
    write.image_provider = patch.image_provider;
  }
  const keys = Object.keys(write).filter((key) => write[key] != null && write[key] !== "");
  if (!keys.length) return "none" as const;
  const saved = await db.from("issues").update(Object.fromEntries(keys.map((key) => [key, write[key]]))).eq("id", id);
  if (saved.error) throw new Error("Could not fill the empty fields.");
  return "filled" as const;
}

function pace(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, AUTO_PACE_MS);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason instanceof Error ? signal.reason : new Error("The auto run was stopped.")); }, { once: true });
  });
}
