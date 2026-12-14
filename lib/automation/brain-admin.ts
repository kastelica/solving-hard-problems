import { z } from "zod";
import { automationDb, requestPlace } from "./service";
import { newsSourceSchema, refreshNews } from "./news";
import { sourceUrl } from "./web";

export async function brainDashboard() {
  const db = automationDb();
  const today = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
  const [settings, events, pending, processing, failed, sources, articles, targets, used, runs] = await Promise.all([
    db.from("automation_settings").select("enabled,daily_limit,reactive_enabled,news_enabled,last_reaction_at,lock_until").eq("id", true).single(),
    db.from("brain_events").select("id,entity_table,entity_id,event_type,issue_id,status,decision,error,item_id,created_at,last_seen_at").order("last_seen_at", { ascending: false }).limit(60),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "processing"),
    db.from("brain_events").select("id", { count: "exact", head: true }).eq("status", "failed"),
    db.from("news_sources").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("news_articles").select("id,source_id,title,url,published_at,created_at").order("created_at", { ascending: false }).limit(40),
    db.from("automation_targets").select("id,geo_level,city,state,country,requested,enabled").order("country").limit(1000),
    db.from("automation_items").select("id", { count: "exact", head: true }).neq("kind", "meeting_search").gte("created_at", today),
    db.from("automation_runs").select("id,status,started_at,finished_at,created_count,notes,error").order("started_at", { ascending: false }).limit(8),
  ]);
  if ([settings, events, pending, processing, failed, sources, articles, targets, used, runs].some(r => r.error)) throw new Error("SHP AI needs the content automation and shp_011_ai_brain.sql migrations.");
  return { settings: settings.data!, events: events.data ?? [], counts: { pending: pending.count ?? 0, processing: processing.count ?? 0, failed: failed.count ?? 0, today: used.count ?? 0 },
    sources: sources.data ?? [], articles: articles.data ?? [], targets: targets.data ?? [], runs: runs.data ?? [], reactionEndpointReady: Boolean(process.env.SHP_REACTION_SECRET?.trim()), refreshedAt: new Date().toISOString() };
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
