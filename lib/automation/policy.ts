import { createHash } from "node:crypto";
import { z } from "zod";
import { normalizeCountryName, normalizeGeo, normalizeStateName, scopeFromGeoLevel } from "@/lib/geo";

export const AI_AUTHOR = "SHP AI";
export const DAY = 86_400_000;
export const platforms = ["x", "reddit", "linkedin", "instagram", "nextdoor"] as const;
export const settingsSchema = z.object({
  enabled: z.boolean(),
  dailyLimit: z.number().int().min(1).max(10),
  socialEnabled: z.boolean(),
  platforms: z.array(z.enum(platforms)).max(5),
});
export const targetSchema = z.object({
  geoLevel: z.enum(["city", "state", "country"]),
  city: z.string().trim().max(120).nullable(),
  state: z.string().trim().max(120).nullable(),
  country: z.string().trim().min(1).max(120),
  requested: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.geoLevel === "city" && !value.city) ctx.addIssue({ code: "custom", message: "A city is required." });
  if (value.geoLevel === "state" && !value.state) ctx.addIssue({ code: "custom", message: "A state is required." });
});

export type Target = {
  id: string; geo_level: "city" | "state" | "country"; city: string | null;
  state: string | null; country: string; requested: boolean; enabled: boolean;
  min_problems: number; last_checked_at: string | null;
};
export type Problem = {
  approvedGoal?: { id:number; title:string; outcome:string; metric:string };
  id: number; title: string; slug: string | null; status: string | null; summary: string | null;
  question: string; category: string; geo_level: string; city: string | null;
  state: string | null; country: string | null; source_urls: string[]; illustrative: boolean;
};
export type WorkKind = "problem" | "idea" | "chat" | "meeting" | "promotion";
export type Task = { kind: WorkKind; key: string; target?: Target; problem?: Problem; event?: Meeting; priority: number };
export type Meeting = {
  id: number; issue_id: number; title: string; starts_at: string; source_url: string | null;
  organizer_name: string | null; organizer_url: string | null; source_kind: string | null;
  join_url: string | null; agenda: string | null; illustrative: boolean;
};
export type HistoryItem = { kind: string; issue_id: number | null; target_id: string | null; created_at: string; status: string; content_key: string };

export function fingerprint(...values: unknown[]) {
  return createHash("sha256").update(values.map(v => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|")).digest("hex");
}
export function targetPlace(target: { city: string | null; state: string | null; country: string | null }) {
  return [target.city, target.state, target.country].filter(Boolean).join(", ");
}
export function targetInput(input: z.infer<typeof targetSchema>) {
  const geo = normalizeGeo({ ...input, state: normalizeStateName(input.state, input.country), country: normalizeCountryName(input.country), scope: scopeFromGeoLevel(input.geoLevel) });
  return { id: [geo.geoLevel, geo.country, geo.state, geo.city].map(v => (v ?? "").trim().toLowerCase()).join("|"), geo_level: geo.geoLevel,
    city: geo.city, state: geo.state, country: geo.country, requested: input.requested };
}
export function samePlace(problem: Problem, target: Target) {
  const normalized = (s: string | null) => (s ?? "").trim().toLowerCase();
  return problem.geo_level === target.geo_level && normalized(normalizeCountryName(problem.country)) === normalized(normalizeCountryName(target.country))
    && (target.geo_level !== "city" || normalized(problem.city) === normalized(target.city))
    && (target.geo_level === "country" || normalized(normalizeStateName(problem.state, problem.country)) === normalized(normalizeStateName(target.state, target.country)));
}
export function publicProblem(problem: Problem) {
  return !problem.illustrative && (!problem.status?.trim() || problem.status.trim() === "published");
}

/** A single run is deliberately mixed. Recently checked places rotate to the back. */
export function planWork(input: {
  targets: Target[]; problems: Problem[]; posts: { issue_id: number; kind: number; author: string | null; created_at: string; example: boolean }[];
  events: Meeting[]; history: HistoryItem[]; now: number;
}) {
  const { targets, posts, events, history, now } = input;
  const problems = input.problems.filter(publicProblem);
  const tasks: Task[] = [];
  const recent = (issue: number, kind: string, days: number) => history.some(h => h.issue_id === issue && h.kind === kind && now - Date.parse(h.created_at) < days * DAY);
  for (const target of targets.filter(t => t.enabled)) {
    const count = problems.filter(p => samePlace(p, target)).length;
    if (count >= target.min_problems) continue;
    const checked = target.last_checked_at ? Date.parse(target.last_checked_at) : 0;
    // Once a day per target, even when its search produced no usable evidence.
    if (checked && now - checked < DAY) continue;
    tasks.push({ kind: "problem", key: `coverage:${target.id}`, target,
      priority: 50 + (target.requested ? 30 : 0) + (count === 0 ? 15 : 0) + Math.min(20, (now - checked) / DAY) });
  }
  for (const problem of problems) {
    const requested = targets.some(t => t.enabled && t.requested && samePlace(problem, t));
    const priority = requested ? 85 : 55;
    const room = posts.filter(p => p.issue_id === problem.id && !p.example);
    const recentHuman = room.some(p => p.kind !== 3 && p.author !== AI_AUTHOR && now - Date.parse(p.created_at) < 2 * DAY);
    const aiQuestion = room.some(p => p.kind !== 3 && p.author === AI_AUTHOR);
    // Seed a room once. Never manufacture a back-and-forth or reply to ourselves.
    if (!aiQuestion && !recentHuman && !recent(problem.id, "chat", 3650)) tasks.push({ kind: "chat", key: `chat:${problem.id}`, problem, priority: priority + 8 });
    if (!room.some(p => p.kind === 3) && !recent(problem.id, "idea", 30)) tasks.push({ kind: "idea", key: `idea:${problem.id}`, problem, priority: priority - 5 });
    const future = events.some(e => e.issue_id === problem.id && !e.illustrative && Date.parse(e.starts_at) > now);
    if (!future && !recent(problem.id, "meeting_search", 7)) tasks.push({ kind: "meeting", key: `meeting-search:${problem.id}:${Math.floor(now / (7 * DAY))}`, problem, priority: priority + 10 });
  }
  for (const event of events) {
    const when = Date.parse(event.starts_at);
    if (event.illustrative || when < now + 3_600_000 || when > now + 30 * DAY || !event.organizer_name || !event.source_url) continue;
    if (!problems.some(p => p.id === event.issue_id)) continue;
    const key = `promotion:${event.id}:${event.starts_at}`;
    if (!history.some(h => h.content_key === key)) tasks.push({ kind: "promotion", key, event, problem: problems.find(p => p.id === event.issue_id), priority: 100 });
  }
  const caps: Record<WorkKind, number> = { problem: 3, chat: 3, idea: 1, meeting: 2, promotion: 2 };
  const used: Record<WorkKind, number> = { problem: 0, chat: 0, idea: 0, meeting: 0, promotion: 0 };
  return tasks.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key)).filter(t => used[t.kind]++ < caps[t.kind]);
}

export function verifyQuotes(evidence: { url: string; quote: string }[], pages: { url: string; text: string }[]) {
  const normalize = (s: string) => s.normalize("NFKC").replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '\"').replace(/[‐‑‒–—]/g, "-").replace(/\u00ad/g, "").replace(/\s+/g, " ").trim().replace(/^[\"']|[\"']$/g, "").toLowerCase();
  return evidence.length > 0 && evidence.every(e => normalize(e.quote).length >= 35 && pages.some(p => p.url === e.url && normalize(p.text).includes(normalize(e.quote))));
}

export function promotionText(event: Meeting, platform: string) {
  const link = `https://solvinghardproblems.online/meetings?event=${event.id}`;
  const when = new Date(event.starts_at).toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " UTC";
  const tail = `\n${when}\nHost: ${event.organizer_name}\n${link}\nCurated by SHP AI`;
  const max = platform === "x" ? 280 : 1600;
  return `${event.title.slice(0, Math.max(10, max - tail.length))}${tail}`.slice(0, max);
}
