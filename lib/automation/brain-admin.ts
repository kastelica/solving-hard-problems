import { z } from "zod";
import { automationDb, requestPlace } from "./service";
import { newsSourceSchema, refreshNews } from "./news";
import { sourceUrl } from "./web";
import { activityInput, contributionLabel, type ActivityFilter } from "./console";
import { autoStatus } from "./auto";
import { loadReviewQueue } from "./review-queue";
import { newsDecisionSummary } from "./news-outcome";
import { draftLinks } from "@/lib/draft-problems";
import { targetPlace } from "./policy";

export async function brainDashboard(options: { status?: ActivityFilter } = {}, db = automationDb()) {
  const today = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
  let queue = db.from("brain_events").select("id,entity_table,entity_id,event_type,issue_id,status,decision,error,item_id,created_at,last_seen_at,claimed_at,finished_at,attempts", { count: "exact" });
  if (options.status && options.status !== "all") queue = queue.eq("status", options.status);
  const [settings, events, pending, processing, failed, sources, articles, targets, used, runs, reviewed, skipped, completed, active, outputs, inspected, recent, draftRows] = await Promise.all([
    db.from("automation_settings").select("enabled,daily_limit,reactive_enabled,news_enabled,last_reaction_at,lock_until").eq("id", true).single(),
    queue.order("last_seen_at", { ascending: false }).limit(60),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "processing"),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "failed"),
    db.from("news_sources").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("news_articles").select("id,source_id,title,url,published_at,created_at").order("created_at", { ascending: false }).limit(40),
    db.from("automation_targets").select("id,geo_level,city,state,country,requested,enabled").order("country").limit(1000),
    db.from("automation_items").select("id", { count: "exact", head: true }).neq("kind", "meeting_search").gte("created_at", today),
    db.from("automation_runs").select("id,status,started_at,finished_at,created_count,notes,error").order("started_at", { ascending: false }).limit(8),
    db.from("brain_events").select("id", { count: "exact", head: true }).in("status", ["completed", "ignored"]).gte("finished_at", today),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "ignored"),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "completed"),
    db.from("brain_events").select("id,entity_table,entity_id,event_type,issue_id,status,decision,error,item_id,created_at,last_seen_at,claimed_at,finished_at,attempts").eq("status", "processing").order("claimed_at").limit(5),
    db.from("automation_items").select("id,kind,status,issue_id,event_id,payload,sources,created_at").neq("kind", "meeting_search").order("created_at", { ascending: false }).limit(8),
    db.from("brain_events").select("attempts", { count: "exact" }).gte("claimed_at", today).limit(1000),
    db.from("brain_events").select("id,entity_table,entity_id,event_type,issue_id,status,decision,error,item_id,created_at,last_seen_at,claimed_at,finished_at,attempts").eq("entity_table", "news_articles").in("status", ["completed", "ignored", "failed"]).order("finished_at", { ascending: false }).limit(8),
    db.from("issues").select("id,title,summary,city,state,country,status").eq("status", "draft").order("id", { ascending: false }).limit(12),
  ]);
  if ([settings, events, pending, processing, failed, sources, articles, targets, used, runs, reviewed, skipped, completed, active, outputs, inspected, recent, draftRows].some(r => r.error)) throw new Error("SHP AI could not load its activity. Check the database connection and AI migrations.");
  const cfg = settings.data!;
  let eligiblePending = pending.count ?? 0;
  if (!cfg.news_enabled && !cfg.reactive_enabled) eligiblePending = 0;
  else if (!cfg.news_enabled || !cfg.reactive_enabled) {
    let eligibleQuery = db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "pending");
    eligibleQuery = cfg.news_enabled ? eligibleQuery.eq("entity_table", "news_articles") : eligibleQuery.neq("entity_table", "news_articles");
    const eligible = await eligibleQuery;
    if (eligible.error) throw new Error("Could not check which queue inputs are enabled.");
    eligiblePending = eligible.count ?? 0;
  }
  const inspectedToday = (inspected.count ?? 0) > 1000 ? 40 : inspected.data!.reduce((total, row) => total + Number(row.attempts || 0), 0);
  const allEvents = [...events.data!, ...active.data!, ...(recent.data ?? [])];
  const articleIds = [...new Set(allEvents.filter(e => e.entity_table === "news_articles").map(e => e.entity_id))];
  const itemIds = [...new Set(allEvents.map(e => e.item_id).filter((id): id is string => Boolean(id)))];
  const [news, items] = await Promise.all([
    articleIds.length ? db.from("news_articles").select("id,title,url,source_id").in("id", articleIds) : Promise.resolve({ data: [], error: null }),
    itemIds.length ? db.from("automation_items").select("id,kind,status,issue_id,event_id,payload,sources,created_at").in("id", itemIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (news.error || items.error) throw new Error("Could not load the headlines and contributions behind the activity.");
  const issueIds = [...new Set([...allEvents.map(e => e.issue_id), ...items.data!.map(i => i.issue_id), ...(draftRows.data ?? []).map(row => row.id)].filter((id): id is number => Boolean(id)))];
  const issues = issueIds.length ? await db.from("issues").select("id,title,city,state,country,status").in("id", issueIds) : { data: [], error: null };
  if (issues.error) throw new Error("Could not identify the problems behind this activity.");
  function describe(event: (typeof allEvents)[number]) {
    const article = news.data!.find(a => a.id === event.entity_id && event.entity_table === "news_articles");
    const source = sources.data!.find(s => s.id === article?.source_id);
    const target = targets.data!.find(t => t.id === source?.target_id || (event.entity_table === "automation_place_requests" && t.id === event.entity_id));
    const item = items.data!.find(i => i.id === event.item_id);
    const issue = issues.data!.find(i => i.id === (event.issue_id || item?.issue_id));
    const attached = item?.payload?.attach === true || event.decision?.action === "attach";
    const outcome = event.entity_table === "news_articles" ? { ...newsDecisionSummary({ action: event.status === "failed" ? "failed" : event.decision?.action || (event.status === "ignored" ? "ignore" : null), reason: event.decision?.reason || event.error, issueTitle: issue?.title || null, attached }), editHref: issue && (issue.status === "draft" || item?.status === "draft") && !attached ? draftLinks(issue.id).editHref : null, previewHref: issue && (issue.status === "draft" || item?.kind === "problem") ? `/problems/${issue.id}` : null, problemHref: issue && attached ? `/problems/${issue.id}` : null } : null;
    const draftProblem = item?.kind === "problem" && (item.status === "draft" || issue?.status === "draft");
    return { ...event, subject: { title: article?.title || issue?.title || (target ? `Coverage for ${targetPlace(target)}` : activityInput(event.entity_table)),
      input: activityInput(event.entity_table), sourceName: source?.name || null, url: article?.url || null,
      place: target ? targetPlace(target) : issue ? targetPlace(issue) : null },
      outcome,
      result: item ? { id: item.id, label: attached ? "Source on an existing problem" : contributionLabel(item.kind, item.status), title: String(item.payload.title || item.payload.shortTitle || item.payload.body || contributionLabel(item.kind)).slice(0, 200),
        href: item.event_id ? `/meetings?event=${item.event_id}` : draftProblem && item.issue_id ? draftLinks(item.issue_id).editHref : item.issue_id ? `/problems/${item.issue_id}` : null, status: issue?.status === "draft" ? "draft" : item.status } : null };
  }
  const describedRecent = (recent.data ?? []).map(describe);
  return { settings: settings.data!, events: events.data!.map(describe), active: active.data!.map(describe), eventTotal: events.count ?? 0, activityFilter: options.status || "all" as ActivityFilter,
    counts: { pending: pending.count ?? 0, eligiblePending, inspectedToday, processing: processing.count ?? 0, failed: failed.count ?? 0, today: used.count ?? 0, reviewedToday: reviewed.count ?? 0, skipped: skipped.count ?? 0, completed: completed.count ?? 0 },
    outputs: outputs.data!.map(item => ({ ...item, title: String(item.payload.title || item.payload.shortTitle || item.payload.body || contributionLabel(item.kind)).slice(0, 240), label: item.payload?.attach === true ? "Source on an existing problem" : contributionLabel(item.kind, item.status) })),
    sources: sources.data ?? [], articles: articles.data ?? [], targets: targets.data ?? [], runs: runs.data ?? [],
    recentNews: describedRecent, drafts: (draftRows.data ?? []).filter(row => row.status === "draft").map(row => ({ id: Number(row.id), title: String(row.title), place: [row.city, row.state, row.country].filter(Boolean).join(", "), summary: row.summary ? String(row.summary) : null, ...draftLinks(Number(row.id)) })), draftCount: (draftRows.data ?? []).filter(row => row.status === "draft").length,
    reactionEndpointReady: Boolean(process.env.SHP_REACTION_SECRET?.trim()), cronReady: Boolean(process.env.CRON_SECRET?.trim()), refreshedAt: new Date().toISOString(), auto: await autoPanel(db), queue: await loadReviewQueue(db).catch(() => []), headlineBacklog: await freshHeadlineCount(db) };
}

async function freshHeadlineCount(db: Parameters<typeof brainDashboard>[1]) {
  try {
    const events = await (db ?? automationDb()).from("brain_events").select("entity_id").eq("entity_table", "news_articles").eq("status", "pending").limit(1000);
    if (events.error || !events.data?.length) return 0;
    const articles = await (db ?? automationDb()).from("news_articles").select("published_at").in("id", events.data.map((row: { entity_id: string }) => row.entity_id));
    if (articles.error) return 0;
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return (articles.data ?? []).filter((row: { published_at?: string }) => Date.parse(String(row.published_at || "")) >= cutoff).length;
  } catch { return 0; }
}

async function autoPanel(db: Parameters<typeof brainDashboard>[1]) {
  try { return await autoStatus(db ?? automationDb()); }
  catch { return { ready: false, enabled: false, runs: [] }; }
}

export async function saveNewsSource(raw: unknown) {
  const input = z.object({ name: z.string(), url: z.string(), geoLevel: z.enum(["city", "state", "country"]), city: z.string().nullable(), state: z.string().nullable(), country: z.string(), enabled: z.boolean() }).parse(raw);
  const url = sourceUrl(input.url.trim()).href;
  const targetId = await requestPlace({ ...input, requested: false });
  const value = newsSourceSchema.parse({ name: input.name, url, enabled: input.enabled, targetId });
  const result = await automationDb().from("news_sources").upsert({ name: value.name, url: value.url, target_id: value.targetId, enabled: value.enabled }, { onConflict: "url,target_id" });
  if (result.error) throw new Error("Could not save this news source.");
}
export async function fetchNewsNow() {
  const notes: string[] = [];
  await refreshNews(automationDb(), AbortSignal.timeout(75_000), notes, true);
  return notes;
}
