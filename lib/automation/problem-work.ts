export type AttentionRow = {
  id: number;
  published: boolean;
  goals: number;
  ideas: number;
  upcomingMeetings: number;
  recentActivity: boolean;
  pendingDraft: boolean;
  /** Latest community activity, in milliseconds. Missing means never touched. */
  lastTouched?: number;
};

/** Higher means the problem has less to work with. Zero means it already has the pieces we look for. */
export function attentionScore(row: AttentionRow) {
  if (!row.published || row.pendingDraft) return 0;
  let score = 0;
  if (row.goals === 0) score += 4;
  if (row.ideas === 0) score += 3;
  if (row.upcomingMeetings === 0) score += 2;
  if (!row.recentActivity) score += 2;
  return score;
}

export function pickProblems<T extends AttentionRow>(rows: T[], cap: number) {
  return [...rows].filter((row) => attentionScore(row) > 0).sort((a, b) => attentionScore(b) - attentionScore(a) || (a.lastTouched || 0) - (b.lastTouched || 0) || a.id - b.id).slice(0, cap);
}

export function problemIdFromHref(href: string | null | undefined) {
  const match = href?.match(/\/problems\/(\d+)/);
  return match ? Number(match[1]) : null;
}

/** Problems Auto already worked within the cooldown window. */
export function cooledProblemIds(rows: { problemId?: number | null; href?: string | null; at: number }[], now: number, windowMs: number) {
  const ids = new Set<number>();
  for (const row of rows) {
    if (now - row.at >= windowMs) continue;
    const id = row.problemId || problemIdFromHref(row.href);
    if (id) ids.add(id);
  }
  return ids;
}

export function repeatsExisting(text: string, existing: string[]) {
  const words = new Set(text.toLowerCase().split(/\W+/).filter((word) => word.length > 3));
  if (words.size < 3) return false;
  return existing.some((item) => {
    const other = new Set(item.toLowerCase().split(/\W+/).filter((word) => word.length > 3));
    let shared = 0;
    for (const word of words) if (other.has(word)) shared += 1;
    return shared / words.size >= 0.6;
  });
}

export type WorkKind = "idea" | "goal" | "meeting" | "comment";

export function workLabel(kind: WorkKind) {
  if (kind === "idea") return "Idea";
  if (kind === "goal") return "Goal";
  if (kind === "meeting") return "Meeting";
  return "Comment";
}
