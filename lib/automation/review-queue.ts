import { z } from "zod";
import { draftLinks, discardDraftProblem, publishDraftProblem } from "@/lib/draft-problems";
import { brainStructured } from "./research";
import { repeatsExisting, workLabel, type WorkKind } from "./problem-work";

const workSchema = z.object({
  kind: z.enum(["idea", "goal", "meeting", "comment", "none"]),
  title: z.string(),
  body: z.string(),
  metric: z.string(),
  reason: z.string(),
});

export type QueueItem = {
  type: "problem" | "goal" | "idea" | "comment" | "meeting";
  id: string;
  title: string;
  detail: string;
  problemTitle: string | null;
  href: string;
};

type Db = { from: (table: string) => any };

export async function loadReviewQueue(db: Db): Promise<QueueItem[]> {
  const [problems, goals, items] = await Promise.all([
    db.from("issues").select("id,title,summary,metadata,status").eq("status", "draft").order("id", { ascending: false }).limit(20),
    db.from("goals").select("id,title,outcome,primary_issue_id,origin,approval_status").eq("origin", "ai").eq("approval_status", "pending").order("id", { ascending: false }).limit(20),
    db.from("automation_items").select("id,kind,status,issue_id,payload").eq("status", "draft").in("kind", ["idea", "chat", "meeting_proposal"]).order("created_at", { ascending: false }).limit(20),
  ]);
  const rows: QueueItem[] = [];
  for (const row of problems.error ? [] : problems.data ?? []) {
    if (row?.metadata?.author !== "SHP AI" || row.status !== "draft") continue;
    const links = draftLinks(Number(row.id));
    rows.push({ type: "problem", id: String(row.id), title: String(row.title || "Untitled problem"), detail: String(row.summary || ""), problemTitle: null, href: links.editHref });
  }
  const goalRows = goals.error ? [] : goals.data ?? [];
  const itemRows = (items.error ? [] : items.data ?? []).filter((row: { payload?: { author?: string; from?: string } }) => row.payload?.author === "SHP AI" || row.payload?.from === "SHP AI");
  const issueIds = [...new Set([...goalRows.map((row: { primary_issue_id: number }) => row.primary_issue_id), ...itemRows.map((row: { issue_id: number | null }) => row.issue_id)].filter((id): id is number => Number.isInteger(id)))];
  const names = issueIds.length ? await db.from("issues").select("id,title").in("id", issueIds) : { data: [], error: null };
  const titleOf = new Map<number, string>((names.error ? [] : names.data ?? []).map((row: { id: number; title: string }) => [Number(row.id), String(row.title || "")]));
  for (const row of goalRows) {
    rows.push({ type: "goal", id: String(row.id), title: String(row.title), detail: String(row.outcome || ""), problemTitle: titleOf.get(Number(row.primary_issue_id)) || null, href: `/goals/${row.id}` });
  }
  for (const row of itemRows) {
    const type = row.kind === "idea" ? "idea" : row.kind === "chat" ? "comment" : "meeting";
    rows.push({ type, id: String(row.id), title: String(row.payload?.title || row.payload?.shortTitle || "Untitled"), detail: String(row.payload?.body || row.payload?.agenda || ""), problemTitle: titleOf.get(Number(row.issue_id)) || null, href: Number.isInteger(row.issue_id) ? `/problems/${row.issue_id}` : "/admin/ai" });
  }
  return rows;
}

export async function draftContribution(db: Db, input: { runId: string; problem: { id: number; title: string; summary?: string | null; question?: string | null }; existing: string[]; signal: AbortSignal }) {
  const suggestion = await brainStructured(workSchema, `Propose the single most useful next step for this civic problem. kind is idea, goal, meeting, comment, or none. Choose none when the existing items already cover the useful next step. Use only the problem text. Do not invent statistics, people, hosts, times, or venues. title is a short name. body is the draft. metric is how someone would tell a goal worked, or an empty string. reason is one plain sentence.\nProblem ${JSON.stringify(input.problem)}\nAlready there ${JSON.stringify(input.existing.slice(0, 12))}`, input.signal);
  if (suggestion.kind === "none") return { saved: false as const, reason: suggestion.reason || "Nothing new was needed." };
  const kind = suggestion.kind as WorkKind;
  const title = suggestion.title.trim().slice(0, 140);
  const body = suggestion.body.trim().slice(0, 2000);
  const text = `${title} ${body}`;
  if (repeatsExisting(text, input.existing)) return { saved: false as const, reason: `Already have a similar ${workLabel(kind).toLowerCase()}.` };
  if (kind === "goal") {
    const metric = (suggestion.metric.trim() || suggestion.reason.trim()).slice(0, 600);
    if (title.length < 8 || body.length < 30 || metric.length < 10) return { saved: false as const, reason: "The goal draft was too thin to save." };
    const saved = await db.from("goals").insert({ primary_issue_id: input.problem.id, title, outcome: body, metric, approval_status: "pending", origin: "ai", stage: "planning", unit: "" }).select("id").single();
    if (saved.error || !saved.data?.id) return { saved: false as const, reason: "The goal draft could not be saved." };
    return { saved: true as const, kind, title, href: `/goals/${saved.data.id}`, reason: suggestion.reason };
  }
  if (title.length < 4 || body.length < 20) return { saved: false as const, reason: "The draft was too thin to save." };
  const itemKind = kind === "idea" ? "idea" : kind === "comment" ? "chat" : "meeting_proposal";
  const saved = await db.from("automation_items").insert({
    run_id: input.runId,
    content_key: `auto-work:${input.problem.id}:${kind}:${Date.now()}`,
    kind: itemKind,
    status: "draft",
    issue_id: input.problem.id,
    payload: { title, body, agenda: body, metric: suggestion.metric.trim(), issueId: input.problem.id, author: "SHP AI", from: "SHP AI" },
    sources: [],
  }).select("id").single();
  if (saved.error || !saved.data?.id) return { saved: false as const, reason: "The draft could not be saved." };
  return { saved: true as const, kind, title, href: `/problems/${input.problem.id}`, reason: suggestion.reason };
}

export async function approveQueueItem(db: Db, type: QueueItem["type"], id: string) {
  if (type === "problem") return publishDraftProblem(Number(id), undefined, db);
  if (type === "goal") {
    const saved = await db.from("goals").update({ approval_status: "approved", reviewed_at: new Date().toISOString() }).eq("id", Number(id)).eq("origin", "ai").eq("approval_status", "pending").select("id,title").maybeSingle();
    if (saved.error || !saved.data) return { saved: false as const, error: "That goal is no longer waiting." };
    return { saved: true as const, id: saved.data.id, title: String(saved.data.title) };
  }
  const current = await db.from("automation_items").select("id,kind,status,issue_id,payload").eq("id", id).eq("status", "draft").maybeSingle();
  if (current.error || !current.data) return { saved: false as const, error: "That draft is no longer waiting." };
  const payload = current.data.payload || {};
  if (current.data.kind === "meeting_proposal") return { saved: false as const, error: "Add a host and a time on the meeting proposal before it can be public." };
  const issueId = Number(current.data.issue_id);
  const body = String(payload.body || payload.agenda || "").trim();
  if (!Number.isInteger(issueId) || body.length < 8) return { saved: false as const, error: "This draft does not have enough to publish." };
  const postRow: Record<string, unknown> = { issue_id: issueId, kind: current.data.kind === "idea" ? 3 : 0, author: "SHP AI", body, example: false };
  if (current.data.kind === "idea") postRow.short_title = String(payload.title || "").slice(0, 80);
  const post = await db.from("posts").insert(postRow).select("id").single();
  if (post.error || !post.data?.id) return { saved: false as const, error: "Could not approve this draft." };
  if (current.data.kind === "idea") await db.from("plans").insert({ post_id: post.data.id, stage: 0, metric: String(payload.metric || "Whether this changes the problem."), risk: "It may not fit local constraints.", targets: [issueId], sample: false });
  else await db.from("chat_meta").insert({ post_id: post.data.id, type: "Question", resolved: false, example: false });
  await db.from("automation_items").update({ status: "published", post_id: post.data.id }).eq("id", id);
  return { saved: true as const, id, title: String(payload.title || "Draft") };
}

export async function discardQueueItem(db: Db, type: QueueItem["type"], id: string) {
  if (type === "problem") return discardDraftProblem(Number(id), db);
  if (type === "goal") {
    const removed = await db.from("goals").delete().eq("id", Number(id)).eq("origin", "ai").eq("approval_status", "pending");
    if (removed.error) return { saved: false as const, error: "Could not discard that goal." };
    return { saved: true as const, id, title: "Goal" };
  }
  const saved = await db.from("automation_items").update({ status: "rejected" }).eq("id", id).eq("status", "draft");
  if (saved.error) return { saved: false as const, error: "Could not discard that draft." };
  return { saved: true as const, id, title: "Draft" };
}

export async function editQueueItem(db: Db, type: QueueItem["type"], id: string, title: string, body: string) {
  const nextTitle = title.trim().slice(0, 140);
  const nextBody = body.trim().slice(0, 2000);
  if (nextTitle.length < 4 || nextBody.length < 8) return { saved: false as const, error: "Keep a title and some text." };
  if (type === "goal") {
    if (nextTitle.length < 8 || nextBody.length < 30) return { saved: false as const, error: "A goal needs a longer description." };
    const saved = await db.from("goals").update({ title: nextTitle, outcome: nextBody, updated_at: new Date().toISOString() }).eq("id", Number(id)).eq("origin", "ai").eq("approval_status", "pending");
    if (saved.error) return { saved: false as const, error: "Could not save the goal." };
    return { saved: true as const };
  }
  if (type === "problem") {
    const saved = await db.from("issues").update({ title: nextTitle, summary: nextBody }).eq("id", Number(id)).eq("status", "draft");
    if (saved.error) return { saved: false as const, error: "Could not save the problem." };
    return { saved: true as const };
  }
  const current = await db.from("automation_items").select("payload").eq("id", id).eq("status", "draft").maybeSingle();
  if (current.error || !current.data) return { saved: false as const, error: "That draft is no longer waiting." };
  const saved = await db.from("automation_items").update({ payload: { ...current.data.payload, title: nextTitle, body: nextBody, agenda: nextBody } }).eq("id", id).eq("status", "draft");
  if (saved.error) return { saved: false as const, error: "Could not save the draft." };
  return { saved: true as const };
}
