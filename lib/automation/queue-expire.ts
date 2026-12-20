import { articlePlace, shortlistRelatedProblems, strongDuplicate, type ArticlePlace } from "./article-review";
import { DAY, type Problem } from "./policy";

export const STALE_REASON = "Older than 14 days, so it was not used to open a new problem.";
export const HANDLED_REASON = "This change is not a headline. Auto works on the problem itself.";

export function expireReason(input: { now: number; title: string; summary?: string | null; publishedAt: string; place: ArticlePlace; problems: Problem[] }) {
  const published = Date.parse(input.publishedAt);
  if (!Number.isFinite(published) || input.now - published > 14 * DAY) return STALE_REASON;
  const hit = shortlistRelatedProblems({ topicText: `${input.title} ${input.summary || ""}`, place: input.place, inventory: input.problems }).find(strongDuplicate);
  return hit ? `Already have ${hit.problem.title}.` : null;
}

export function sourcePlace(target: { geo_level: string; city?: string | null; state?: string | null; country?: string | null }): ArticlePlace {
  const level = target.geo_level === "city" || target.geo_level === "state" || target.geo_level === "country" || target.geo_level === "global" ? target.geo_level : "unclear";
  return articlePlace({ geoLevel: level, city: target.city, state: target.state, country: target.country });
}
