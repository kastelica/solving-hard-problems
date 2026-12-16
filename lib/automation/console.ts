export const activityFilters = ["all", "pending", "processing", "completed", "ignored", "failed"] as const;
export type ActivityFilter = typeof activityFilters[number];
export const activityLabels: Record<ActivityFilter, string> = { all: "All activity", pending: "Waiting", processing: "Reviewing", completed: "Contributed", ignored: "Skipped", failed: "Needs attention" };

export function consoleState(input: { enabled: boolean; lockUntil: string | null; pending: number; eligiblePending?: number; inspectionRemaining?: number; remaining: number; lastRunStatus?: string; news: boolean; community: boolean; now: number }) {
  const working = Boolean(input.lockUntil && Date.parse(input.lockUntil) > input.now);
  if (!input.enabled) return { mode: "paused", title: "Publishing is paused", description: `Nothing new will be published. ${working ? "A current review may finish its checks, but new writes are blocked." : input.pending ? `${input.pending} queued items are waiting, not being reviewed.` : "There is no queued work yet."} You can still fetch headlines and preview an article.`, canReview: false };
  if (working) return { mode: "working", title: "A review is running", description: "Follow the current steps below. Each item can become a contribution or be skipped; the queue updates as decisions finish.", canReview: false };
  if (input.remaining <= 0) return { mode: "limited", title: "Today’s publishing allowance is used", description: "Queued work is saved for the next allowance. Article previews remain available. The allowance resets at midnight UTC.", canReview: false };
  if (input.inspectionRemaining !== undefined && input.inspectionRemaining <= 0) return { mode: "limited", title: "Today’s queue review limit is used", description: "The worker can inspect up to 40 queued items per UTC day, even if it skips them. Remaining work stays saved. Private previews are still available; the queue allowance resets at midnight UTC.", canReview: false };
  if (!input.news && !input.community) return { mode: "inputs-paused", title: "Both review inputs are paused", description: "Enable news research or community reactions in Publishing & setup before reviewing the queue.", canReview: false };
  if (input.pending > 0 && input.eligiblePending === 0) return { mode: "inputs-paused", title: "The waiting items belong to a paused input", description: "The queue is saved, but its news or community input is off. Enable that input in Publishing & setup to review these items.", canReview: false };
  if (input.lastRunStatus === "failed") return { mode: "attention", title: "The last run stopped with an error", description: "Check the run details and items needing attention below. Queued work is saved; you can request another review.", canReview: input.pending > 0 };
  return { mode: "ready", title: input.pending ? "Ready for a review" : "No queued work to review", description: input.pending ? `${input.pending} items are waiting. Review up to five now, or let a configured automatic connection pick them up. Enabling publishing alone does not start a run.` : "Fetch the latest headlines or wait for a new community change. A coverage sweep can also research gaps in places and topics.", canReview: input.pending > 0 };
}

const inputs: Record<string, string> = { goals:"Goal changed",goal_steps:"Goal action changed",goal_updates:"Goal result or conversation",goal_votes:"Goal vote changed",goal_members:"Goal participation changed", news_articles: "News article", issues: "Problem changed", posts: "Community message", plans: "Idea updated", events: "Meeting changed", locations: "Map location changed", idea_steps: "Idea step changed", votes: "A vote changed", idea_supporters: "Idea support changed", idea_priority: "Idea priorities changed", automation_place_requests: "Coverage requested" };
export function activityInput(table: string) { return inputs[table] || "Community change"; }
export function contributionLabel(kind: string, status?: string) {
  if (status === "rejected") return "Dismissed proposal";
  return ({ problem: "New problem", idea: "Proposed idea", chat: "Chat question", nudge: "Chat contribution", research_update: "Research update", location: "Coverage expanded", meeting: "Public meeting", meeting_proposal: "Private meeting proposal", promotion: "Meeting announcement", meeting_search: "Meeting search" } as Record<string, string>)[kind] || "AI contribution";
}
export function waitingReason(input: { enabled: boolean; news: boolean; community: boolean; table: string; error: string | null }) {
  if (!input.enabled) return input.table === "news_articles" ? "Waiting because publishing is paused. Preview this article without publishing, or enable publishing to review the queue." : "Waiting because publishing is paused. Enable publishing to let the AI review this community change.";
  if (input.table === "news_articles" ? !input.news : !input.community) return "This input is paused. Enable it in Publishing & setup to include this item in reviews.";
  return input.error ? `${input.error} It is queued for another attempt.` : "Queued for the next review. It has not been assessed by the AI yet.";
}
export function reviewFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/unauthori[sz]ed|authentication|api.?key|oidc|credential|401|403/i.test(message)) return "The AI service or source refused access. Check the AI connection and whether the original article is publicly readable.";
  if (/quota|credit|balance|rate.?limit|429/i.test(message)) return "The AI provider is at its usage limit. Check the provider’s allowance before trying again.";
  if (/abort|timeout|timed out|deadline/i.test(message)) return "The review ran out of time. A later attempt may succeed; nothing unverified was published.";
  if (/source|https|socket|network|fetch|DNS|ENOTFOUND|ECONN|readable|redirect/i.test(message)) return "The original article could not be read or verified. Check the source link or try a different article.";
  return "The evidence or AI response could not be verified. Try another review and inspect the original source; nothing unverified was published.";
}
