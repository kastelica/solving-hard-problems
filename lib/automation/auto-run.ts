export const AUTO_ARTICLE_CAP = 1;
export const AUTO_WORK_CAP = 3;
export const AUTO_BACKFILL_CAP = 3;
export const AUTO_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const AUTO_PACE_MS = 4_000;
export const AUTO_SCHEDULE = "0 */6 * * *";

export type AutoCounts = { found: number; drafted: number; attached: number; skipped: number; worked: number; backfilled: number; stopped: boolean; error: string | null };

export type AutoStepDeps = {
  found: number;
  articles: { id: number }[];
  /** Loaded after problem work, so a stopped run does not fetch a headline. */
  loadArticles?: () => Promise<{ id: number }[]>;
  review: (id: number) => Promise<"draft" | "skip" | "held" | "failed">;
  workProblems?: { id: number }[];
  work?: (id: number) => Promise<"worked" | "none">;
  problems: { id: number }[];
  backfill: (id: number) => Promise<"filled" | "none">;
  pace: () => Promise<void>;
};

/** Problems first, one empty field each, then a single headline. A rate limit stops the rest. */
export async function executeAuto(deps: AutoStepDeps): Promise<AutoCounts> {
  const counts: AutoCounts = { found: deps.found, drafted: 0, attached: 0, skipped: 0, worked: 0, backfilled: 0, stopped: false, error: null };
  try {
    let filled = 0;
    for (const problem of (deps.workProblems || []).slice(0, AUTO_WORK_CAP)) {
      if (deps.work) {
        const result = await deps.work(problem.id);
        if (result === "worked") counts.worked += 1;
        await deps.pace();
      }
      if (filled >= AUTO_BACKFILL_CAP) continue;
      const result = await deps.backfill(problem.id);
      if (result === "filled") { counts.backfilled += 1; filled += 1; await deps.pace(); }
    }
    const articles = deps.loadArticles ? await deps.loadArticles() : deps.articles;
    for (const article of articles.slice(0, AUTO_ARTICLE_CAP)) {
      const outcome = await deps.review(article.id);
      if (outcome === "draft") counts.drafted += 1;
      else if (outcome === "skip") counts.skipped += 1;
      await deps.pace();
    }
  } catch (error) {
    counts.stopped = true;
    counts.error = error instanceof Error ? error.message : "The auto run stopped.";
  }
  return counts;
}

export function coverageDraft(payload: Record<string, unknown>, autoEnabled: boolean, place?: { geoLevel?: string | null; city?: string | null; state?: string | null; country?: string | null }) {
  if (!autoEnabled) return payload;
  return {
    ...payload,
    draft: true,
    geoLevel: payload.geoLevel ?? place?.geoLevel ?? null,
    city: payload.city ?? place?.city ?? null,
    state: payload.state ?? place?.state ?? null,
    country: payload.country ?? place?.country ?? null,
    curationNote: "Drafted by SHP AI while looking for coverage gaps. Hidden from the public site until an admin publishes it.",
  };
}
