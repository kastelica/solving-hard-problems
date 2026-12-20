import { newsDraftCommit, recordNewsDraft } from "./article-draft";
import { coverageDraft } from "./auto-run";
import { supabaseAdmin } from "@/lib/repository";
import { AI_AUTHOR, DAY, fingerprint, planWork, promotionText, samePlace, settingsSchema, targetInput, targetSchema, type HistoryItem, type Meeting, type Problem, type Target } from "./policy";
import { draftChat, draftIdea, draftMeeting, findMeeting, recheckPublicMeeting, researchProblem } from "./research";
import { deliverPromotions, promotionConnection } from "./social";

export function automationDb() {
  const client = supabaseAdmin();
  if (!client) throw new Error("Supabase is not configured.");
  return client.schema("shp");
}
type Db = ReturnType<typeof automationDb>;
type SettingsRow = { enabled: boolean; daily_limit: number; social_enabled: boolean; platforms: string[]; lock_until: string | null };
export type AutomationItem = HistoryItem & { id: string; event_id: number | null; post_id: number | null; payload: Record<string, unknown>; sources: { url: string; title: string; checkedAt: string }[] };
type PostRow = { issue_id: number; kind: number; author: string | null; created_at: string; example: boolean };

/** Paginate explicitly. A partial inventory must never be mistaken for a gap. */
async function inventory<T>(db: Db, table: string, columns = "*"): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < 30; page++) {
    const result = await db.from(table).select(columns).order(table === "automation_place_requests" ? "created_at" : "id").range(page * 1000, page * 1000 + 999);
    if (result.error) throw new Error(`Could not read ${table}. Apply migration 008 and check database access.`);
    rows.push(...result.data as unknown as T[]);
    if (result.data.length < 1000) return rows;
  }
  throw new Error(`The ${table} inventory exceeds this worker's safe scan limit.`);
}
export async function loadAutomation(db = automationDb()) {
  const settings = await db.from("automation_settings").select("enabled,daily_limit,social_enabled,platforms,lock_until").eq("id", true).single();
  if (settings.error) throw new Error("Apply Supabase migration 008_content_automation.sql before using the content worker.");
  const [targets, problems, posts, events, history] = await Promise.all([
    inventory<Target>(db, "automation_targets"), inventory<Problem>(db, "issues", "id,title,slug,status,summary,question,category,geo_level,city,state,country,source_urls,illustrative"),
    inventory<PostRow>(db, "posts", "id,issue_id,kind,author,created_at,example"), inventory<Meeting>(db, "events"), inventory<AutomationItem>(db, "automation_items"),
  ]);
  const goalRows=await db.from("goals").select("id,primary_issue_id,title,outcome,metric,legacy_key").eq("approval_status","approved").order("legacy_key",{ascending:false,nullsFirst:false}).order("id");
  if(goalRows.error&&!['42P01','PGRST205'].includes(goalRows.error.code))throw new Error("Could not read approved goal context.");
  for(const problem of problems){const goal=goalRows.data?.find(goal=>Number(goal.primary_issue_id)===problem.id);if(goal)problem.approvedGoal={id:Number(goal.id),title:goal.title,outcome:goal.outcome,metric:goal.metric};}
  return { settings: settings.data as SettingsRow, targets, problems, posts, events, history };
}
export async function automationDashboard() {
  const db = automationDb();
  const data = await loadAutomation(db);
  const [runs, deliveries] = await Promise.all([
    db.from("automation_runs").select("*").order("started_at", { ascending: false }).limit(12),
    db.from("automation_deliveries").select("id,platform,status,body,external_url,error,created_at,attempted_at").order("created_at", { ascending: false }).limit(30),
  ]);
  if (runs.error || deliveries.error) throw new Error("Could not read automation history.");
  const today = new Date().toISOString().slice(0, 10);
  return { settings: data.settings, targets: data.targets.map(t => ({ ...t, count: data.problems.filter(p => !p.illustrative && (!p.status?.trim() || p.status === "published") && samePlace(p, t)).length })),
    todayCount: data.history.filter(h => h.kind !== "meeting_search" && h.created_at.startsWith(today)).length,
    tasks: planWork({ ...data, now: Date.now() }).map(task => ({ kind: task.kind, label: task.target ? [task.target.city, task.target.state, task.target.country].filter(Boolean).join(", ") : task.problem?.title })),
    items: data.history.filter(h => h.kind !== "meeting_search").sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40),
    proposals: data.history.filter(h => h.kind === "meeting_proposal" && h.status === "draft"),
    runs: runs.data, deliveries: deliveries.data, connection: promotionConnection() };
}
export async function saveAutomationSettings(input: unknown) {
  const value = settingsSchema.parse(input);
  const result = await automationDb().from("automation_settings").update({ enabled: value.enabled, daily_limit: value.dailyLimit,
    social_enabled: value.socialEnabled, platforms: [...new Set(value.platforms)], updated_at: new Date().toISOString() }).eq("id", true);
  if (result.error) throw new Error("Could not save automation settings.");
}
export async function requestPlace(input: unknown, userId?: string) {
  const value = targetSchema.parse(input);
  const row = targetInput(value);
  const db = automationDb();
  if (userId) {
    const result = await db.rpc("automation_request_place", { p_user_id: userId, p_target: row });
    if (result.error) throw new Error(result.error.message.includes("Daily coverage") ? "You can request up to 10 places each day." : "Could not save your coverage request.");
    return row.id;
  }
  // Existing requests must not reset the coverage cursor or disable a target.
  const found = await db.from("automation_targets").select("id,requested").eq("id", row.id).maybeSingle();
  if (found.error) throw new Error("Coverage requests are not available yet.");
  if (found.data) {
    if (value.requested && !found.data.requested) {
      const result = await db.from("automation_targets").update({ requested: true }).eq("id", row.id);
      if (result.error) throw new Error("Could not prioritize that place.");
    }
  } else {
    const result = await db.from("automation_targets").upsert(row, { onConflict: "id", ignoreDuplicates: true });
    if (result.error) throw new Error("Could not add that place.");
  }
  return row.id;
}

function scrub(error: unknown) {
  return (error instanceof Error ? error.message : "Content task failed.").replace(/Bearer\s+\S+|sk-[\w-]+/gi, "[redacted]").slice(0, 400);
}
export async function runContentPipeline(options: { mode?: "sweep" | "react" | "news" } = {}) {
  const db = automationDb();
  const lease = await db.rpc("automation_begin_run");
  if (lease.error) throw new Error("Could not start the worker. Check migration 008.");
  if (!lease.data) return { skipped: true, reason: "Automation is paused or another run owns the lease." };
  const runId = String(lease.data);
  const signal = AbortSignal.timeout(245_000);
  const deadline = Date.now() + 220_000;
  const notes: string[] = [];
  let fatal: string | null = null;
  let created = 0;
  try {
    if (options.mode !== "react") {
      const { refreshNews } = await import("./news");
      await refreshNews(db, signal, notes);
    }
    let snapshot = await loadAutomation(db);
    const known = new Set(snapshot.history.map(i => i.content_key));
    const today = new Date().toISOString().slice(0, 10);
    const remaining = Math.max(0, snapshot.settings.daily_limit - snapshot.history.filter(h => h.kind !== "meeting_search" && h.created_at.startsWith(today)).length);
    async function commit(kind: string, key: string, payload: Record<string, unknown>, sources: unknown[], targetId: string | null = null) {
      if (known.has(key)) return null;
      if (newsDraftCommit(kind, payload)) {
        const saved = await recordNewsDraft(db, { runId, kind: kind === "problem" ? "problem" : "research_update", key, payload, sources: sources as { url?: string }[], targetId, enforceLimit: true });
        known.add(key);
        if (saved.created) created++;
        return saved.id;
      }
      const result = await db.rpc("automation_commit_item", { p_run_id: runId, p_key: key, p_kind: kind, p_payload: payload, p_sources: sources, p_target_id: targetId });
      if (result.error) throw new Error(result.error.message);
      known.add(key);
      if (kind !== "meeting_search") created++;
      return String(result.data);
    }
    const { processBrain } = await import("./brain");
    const brain = await processBrain({ db, runId, snapshot, reload: () => loadAutomation(db), signal, commit, remaining: () => remaining - created, deadline, notes });
    if (brain.rateLimited) notes.push("SHP AI is busy. Articles that were not finished stay queued.");
    snapshot = await loadAutomation(db);
    const auto = await db.from("automation_settings").select("auto_enabled").eq("id", true).maybeSingle();
    const autoEnabled = !auto.error && Boolean(auto.data?.auto_enabled);
    const tasks = brain.rateLimited ? [] : planWork({ ...snapshot, now: Date.now() }).filter(task => !options.mode || options.mode === "sweep" || task.kind === "promotion");
    for (const task of tasks) {
      if (Date.now() >= deadline || created >= remaining) break;
      try {
        if (task.kind === "problem" && task.target) {
          const target = task.target;
          if (!autoEnabled) { notes.push(`Auto is off, so no problem was created for ${target.city || target.state || target.country}.`); continue; }
          const titles = snapshot.problems.filter(p => samePlace(p, target)).map(p => p.title);
          const result = await researchProblem(target, titles, signal);
          if (result && !titles.some(t => fingerprint(t) === fingerprint(result.payload.title))) await commit("problem", result.key, coverageDraft(result.payload, true, { geoLevel: target.geo_level, city: target.city, state: target.state, country: target.country }), result.sources, target.id);
          else notes.push(`No source-supported new problem for ${target.city || target.state || target.country}.`);
          const checked = await db.from("automation_targets").update({ last_checked_at: new Date().toISOString() }).eq("id", target.id);
          if (checked.error) throw new Error("Could not advance the coverage cursor.");
        } else if (task.kind === "chat" && task.problem) {
          await commit("chat", task.key, await draftChat(task.problem, signal), []);
        } else if (task.kind === "idea" && task.problem) {
          await commit("idea", task.key, await draftIdea(task.problem, signal), []);
        } else if (task.kind === "meeting" && task.problem) {
          const found = await findMeeting(task.problem, signal);
          let imported = false;
          if (found) {
            const meeting = found.meeting;
            const duplicate = snapshot.events.some(e => e.starts_at && new Date(e.starts_at).toISOString() === meeting.startsAt && (e.source_url === meeting.sourceUrl || fingerprint(e.title) === fingerprint(meeting.title)));
            const key = `meeting:${fingerprint(meeting.sourceUrl, meeting.startsAt, meeting.title)}`;
            if (!duplicate) imported = Boolean(await commit("meeting", key, { ...meeting, issueId: task.problem.id,
              agenda: `${meeting.agenda}\n\nPlace: ${meeting.online ? "Online" : meeting.venue}\nListed by SHP AI from the organizer's public event information. SHP is not the organizer. Check the source for registration and changes.` }, found.sources));
          }
          const hasProposal = snapshot.history.some(i => i.issue_id === task.problem!.id && i.kind === "meeting_proposal" && (i.status === "draft" || Date.now() - Date.parse(i.created_at) < 30 * DAY));
          if (!imported && !hasProposal) await commit("meeting_proposal", `proposal:${task.problem.id}:${Math.floor(Date.now() / (30 * DAY))}`, await draftMeeting(task.problem, signal), []);
          await commit("meeting_search", task.key, { issueId: task.problem.id, found: Boolean(found) }, []);
        } else if (task.kind === "promotion" && task.event && task.problem) {
          const event = task.event;
          if (event.source_kind === "public" && !(await recheckPublicMeeting(event, signal))) { notes.push(`Meeting ${event.id} could not be reverified for promotion.`); continue; }
          if (event.source_kind !== "public" && event.source_kind !== "shp") continue;
          const copy = Object.fromEntries(snapshot.settings.platforms.map(p => [p, promotionText(event, p)]));
          await commit("promotion", task.key, { issueId: task.problem.id, eventId: event.id, copy,
            siteBody: `SHP AI found an upcoming meeting related to this problem: ${event.title}. Host: ${event.organizer_name}. Details and registration: https://solvinghardproblems.online/meetings?event=${event.id}. Check the organizer's information before attending.` }, []);
        }
      } catch (error) {
        notes.push(`${task.kind}: ${scrub(error)}`);
        if (signal.aborted || /lease|daily content limit/i.test(scrub(error))) break;
      }
    }
    if (Date.now() < deadline) await deliverPromotions(db, runId, snapshot.settings.platforms, signal, notes);
    if (Date.now() >= deadline) notes.push("Time budget reached. Remaining gaps will be reconsidered on the next run.");
  } catch (error) { fatal = scrub(error); }
  finally {
    const finished = await db.rpc("automation_finish_run", { p_run_id: runId, p_error: fatal, p_notes: notes });
    if (finished.error) throw new Error("The run could not record completion. Its lease will expire automatically.");
  }
  if (fatal) throw new Error(fatal);
  return { skipped: false, runId, created, notes, author: AI_AUTHOR };
}
