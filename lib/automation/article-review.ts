import { normalizeCountryName, normalizeStateName, placeLabelFromGeo, type GeoFields, type GeoLevel } from "@/lib/geo";
import { DAY, targetPlace, type Problem, type Target } from "./policy";

export const ARTICLE_STALE_DAYS = 14;

export const CHECK_EXPLANATIONS = {
  solvable: {
    title: "A problem people can work on",
    explanation: "We look for a harm or unmet need a community could try to improve. A one-off event, an opinion column, a crime report, or celebrity news does not qualify.",
  },
  place: {
    title: "The place is clear",
    explanation: "We need a city, a state or country, or a global scope that the article itself supports, inside the area this source covers.",
  },
  size: {
    title: "The right size",
    explanation: "Too vague means the story could be about almost anything. Too narrow means it is only one private incident, with no wider problem people could take up.",
  },
  ongoing: {
    title: "Still unresolved",
    explanation: "The reporting has to show the problem is still happening or still unfixed. A finished story with no continuing effect is skipped.",
  },
  fresh: {
    title: "Recent enough",
    explanation: "Articles older than 14 days are treated as stale. They are not used to open a new problem automatically.",
  },
  related: {
    title: "Checked against existing problems",
    explanation: "We compare the article with published problems and drafts that share a place and a topic. A close match is kept as a source on that problem instead of opening another one.",
  },
} as const;

export type ArticleKind = "civic_problem" | "event" | "opinion" | "crime_blotter" | "celebrity" | "other";
export type ArticleOutcome = "new" | "attach" | "skip";
export type CheckTone = "pass" | "fail" | "match" | "skipped";
export type MatchRelation = "same" | "related" | "different";

export type ArticlePlace = {
  geoLevel: GeoLevel | "unclear";
  city: string | null;
  state: string | null;
  country: string | null;
  label: string;
};

export type ArticleCheck = {
  id: keyof typeof CHECK_EXPLANATIONS;
  title: string;
  explanation: string;
  tone: CheckTone;
  detail: string;
};

export type ArticleMatch = {
  issueId: number;
  title: string;
  place: string;
  status: "draft" | "published";
  geoLevel: string;
  relation: MatchRelation;
  reason: string;
};

export type ArticleReview = {
  outcome: ArticleOutcome;
  reason: string;
  issueId: number | null;
  checks: ArticleCheck[];
  matches: ArticleMatch[];
  applied: boolean;
  sourceUrl: string | null;
  sourceTitle: string | null;
};

export type ArticleProposal = {
  title: string;
  question: string;
  summary: string;
  category: string;
  whyNow: string;
  rootCauses: string;
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
  sourceUrl: string;
  sourceTitle: string;
};

export type ArticleSignals = {
  publishedAt: string | null;
  now: number;
  readable: boolean;
  quotesOk: boolean;
  concreteProblem: boolean;
  ongoing: boolean;
  relevant: boolean;
  solvable: boolean;
  articleKind: ArticleKind;
  placeClear: boolean;
  place: ArticlePlace;
  outsideReason: string | null;
  tooVague: boolean;
  tooNarrow: boolean;
  topic: string;
  problem: string;
  affected: string;
  harm: string;
  reason: string;
};

export type ArticleJudgment = {
  outcome: ArticleOutcome;
  issueId: number | null;
  reason: string;
  matches: { issueId: number; relation: MatchRelation; reason: string }[];
};

export type ShortlistHit = {
  problem: Problem;
  placeScore: number;
  topicScore: number;
  score: number;
  differentCity: boolean;
  placeLabel: string;
};

const STOP = new Set("a an the and or but if in on at to for of as by with from into over after before than then also more most some any all our your you we they them their its it is are was were be been being has have had do does did not no nor so too very can could would should may might will just about this that these those who what when where which how why said says saids according report reported reports official officials news".split(" "));

const KIND_LABEL: Record<ArticleKind, string> = {
  civic_problem: "a problem people could work on",
  event: "an event or announcement",
  opinion: "an opinion piece",
  crime_blotter: "a crime report",
  celebrity: "celebrity news",
  other: "a story that is not a solvable problem",
};

function norm(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function sameText(a: string | null | undefined, b: string | null | undefined) {
  const left = norm(a);
  const right = norm(b);
  return Boolean(left) && left === right;
}

function words(value: string | null | undefined) {
  return norm(value).split(/[^a-z0-9]+/).filter((word) => word.length > 2);
}

function tokens(text: string, ignore: Set<string>) {
  const found = new Set<string>();
  for (const word of words(text)) if (!STOP.has(word) && !ignore.has(word)) found.add(word);
  return found;
}

function dice(left: Set<string>, right: Set<string>) {
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

export function articlePlace(input: { geoLevel: ArticlePlace["geoLevel"]; city?: string | null; state?: string | null; country?: string | null }): ArticlePlace {
  const country = normalizeCountryName(input.country);
  const state = normalizeStateName(input.state, country);
  const city = input.city?.trim() || null;
  let geoLevel = input.geoLevel;
  if (geoLevel === "city" && !city) geoLevel = "unclear";
  if (geoLevel === "state" && !state) geoLevel = "unclear";
  if (geoLevel === "country" && !country) geoLevel = "unclear";
  if (geoLevel === "global") return { geoLevel, city: null, state: null, country: null, label: "Global" };
  const place: ArticlePlace = {
    geoLevel,
    city: geoLevel === "city" ? city : null,
    state: geoLevel === "city" || geoLevel === "state" ? state : null,
    country,
    label: "",
  };
  place.label = geoLevel === "unclear" ? "Unclear place" : placeLabelFromGeo({ geoLevel: geoLevel as GeoLevel, city: place.city, state: place.state, country: place.country });
  return place;
}

/** A named place that sits outside the source area cannot support a new problem for that source. */
export function outsideSource(place: ArticlePlace, target: Target) {
  if (place.geoLevel === "unclear" || place.geoLevel === "global") return null;
  const articleCountry = normalizeCountryName(place.country);
  const sourceCountry = normalizeCountryName(target.country);
  if (articleCountry && sourceCountry && norm(articleCountry) !== norm(sourceCountry)) {
    return `The article is about ${place.label}, outside this source’s area (${targetPlace(target)}).`;
  }
  if ((target.geo_level === "state" || target.geo_level === "city") && place.state && target.state) {
    const articleState = normalizeStateName(place.state, articleCountry);
    const sourceState = normalizeStateName(target.state, sourceCountry);
    if (articleState && sourceState && norm(articleState) !== norm(sourceState)) {
      return `The article is about ${place.label}, outside this source’s area (${targetPlace(target)}).`;
    }
  }
  if (target.geo_level === "city" && place.geoLevel === "city" && place.city && target.city && !sameText(place.city, target.city)) {
    return `The article is about ${place.city}, not ${target.city}.`;
  }
  return null;
}

export function placeRelation(article: ArticlePlace, problem: Problem) {
  const problemCountry = normalizeCountryName(problem.country);
  const articleCountry = normalizeCountryName(article.country);
  const problemState = normalizeStateName(problem.state, problemCountry);
  const articleState = normalizeStateName(article.state, articleCountry);
  const differentCity = article.geoLevel === "city" && problem.geo_level === "city" && !sameText(article.city, problem.city) && Boolean(article.city) && Boolean(problem.city);
  if (problem.geo_level === "global" && article.geoLevel === "global") return { score: 0.92, differentCity: false };
  if (problem.geo_level === "global") return { score: 0.42, differentCity: false };
  if (article.geoLevel === "global") return { score: 0.3, differentCity: false };
  if (article.geoLevel === "unclear") return { score: 0, differentCity: false };
  if (articleCountry && problemCountry && norm(articleCountry) !== norm(problemCountry)) return { score: 0, differentCity: false };

  if (article.geoLevel === "city") {
    if (problem.geo_level === "city" && sameText(article.city, problem.city) && (!articleState || !problemState || sameText(articleState, problemState))) return { score: 1, differentCity: false };
    if (differentCity) return { score: sameText(articleState, problemState) ? 0.16 : 0.08, differentCity: true };
    if (problem.geo_level === "state" && sameText(articleState, problemState)) return { score: 0.74, differentCity: false };
    if (problem.geo_level === "country") return { score: 0.5, differentCity: false };
    return { score: 0, differentCity: false };
  }
  if (article.geoLevel === "state") {
    if (problem.geo_level === "state" && sameText(articleState, problemState)) return { score: 1, differentCity: false };
    if (problem.geo_level === "city" && sameText(articleState, problemState)) return { score: 0.46, differentCity: false };
    if (problem.geo_level === "country") return { score: 0.56, differentCity: false };
    return { score: 0, differentCity: false };
  }
  if (article.geoLevel === "country") {
    if (problem.geo_level === "country") return { score: 1, differentCity: false };
    if (problem.geo_level === "state" || problem.geo_level === "city") return { score: 0.38, differentCity: false };
  }
  return { score: 0, differentCity: false };
}

function ignoreWords(article: ArticlePlace, problem: Problem) {
  return new Set([article.city, article.state, article.country, article.label, problem.city, problem.state, problem.country, "global"].flatMap(words));
}

export function shortlistRelatedProblems(input: { topicText: string; place: ArticlePlace; inventory: Problem[]; limit?: number }): ShortlistHit[] {
  const hits: ShortlistHit[] = [];
  for (const problem of input.inventory) {
    if (problem.illustrative) continue;
    const place = placeRelation(input.place, problem);
    if (place.score <= 0) continue;
    const topicScore = dice(tokens(input.topicText, ignoreWords(input.place, problem)), tokens([problem.title, problem.question, problem.summary, problem.category].filter(Boolean).join(" "), ignoreWords(input.place, problem)));
    const listed = place.differentCity ? topicScore >= 0.42 : place.score >= 0.85 ? topicScore >= 0.1 : place.score >= 0.55 ? topicScore >= 0.14 : place.score >= 0.35 ? topicScore >= 0.2 : false;
    if (!listed) continue;
    hits.push({
      problem,
      placeScore: place.score,
      topicScore,
      score: place.score * 0.45 + topicScore * 0.55,
      differentCity: place.differentCity,
      placeLabel: targetPlace(problem) || problem.geo_level,
    });
  }
  return hits.sort((a, b) => b.score - a.score || a.problem.id - b.problem.id).slice(0, input.limit ?? 8);
}

export function strongDuplicate(hit: ShortlistHit) {
  return !hit.differentCity && hit.placeScore >= 0.68 && hit.topicScore >= 0.34;
}

export function lexicalReason(hit: ShortlistHit) {
  const place = hit.placeScore >= 0.9 ? `Same place (${hit.placeLabel}).`
    : hit.differentCity ? `Similar topic, but it is about a different city (${hit.placeLabel}).`
    : hit.placeScore >= 0.55 ? `A broader problem covering ${hit.placeLabel}.`
    : `The places are related (${hit.placeLabel}).`;
  const topic = hit.topicScore >= 0.4 ? "The wording is very close." : hit.topicScore >= 0.18 ? "The topic overlaps." : "Only a little of the wording overlaps.";
  return `${place} ${topic}`;
}

function check(id: ArticleCheck["id"], tone: CheckTone, detail: string): ArticleCheck {
  return { id, ...CHECK_EXPLANATIONS[id], tone, detail };
}

function publishedLabel(problem: Problem): "draft" | "published" {
  return problem.status?.trim() === "draft" ? "draft" : "published";
}

function contentChecks(signals: ArticleSignals): ArticleCheck[] {
  const unread = "Not checked, because the original article could not be read.";
  const tooOld = "Not checked, because the article is older than 14 days.";
  const held = stale(signals) ? tooOld : !signals.readable ? unread : null;
  if (held) {
    return [
      check("solvable", "skipped", held),
      check("place", "skipped", held),
      check("size", "skipped", held),
      check("ongoing", "skipped", held),
    ];
  }

  const kindOk = signals.solvable && signals.articleKind === "civic_problem" && signals.concreteProblem;
  const solvableDetail = !signals.quotesOk && kindOk
    ? "The article may describe a problem, but a supporting passage could not be verified in the publisher’s text."
    : kindOk
      ? "This reads as a harm or unmet need people could work on together."
      : `This reads as ${KIND_LABEL[signals.articleKind] || KIND_LABEL.other}, so it was not turned into a problem.`;
  const placeOk = signals.placeClear && signals.place.geoLevel !== "unclear" && signals.relevant && !signals.outsideReason;
  const placeDetail = signals.outsideReason
    || (!signals.placeClear || signals.place.geoLevel === "unclear" ? "The article does not make the place clear." : !signals.relevant ? `The reporting does not establish this problem in ${signals.place.label}.` : `The place is ${signals.place.label}.`);
  let sizeDetail = "The problem is specific enough to work on, and not limited to a single private incident.";
  if (signals.tooVague && signals.tooNarrow) sizeDetail = "It is both too vague and too narrow to be useful as a problem.";
  else if (signals.tooVague) sizeDetail = "It is too vague: the harm is not specific enough for people to work on.";
  else if (signals.tooNarrow) sizeDetail = "It is too narrow: it reads as one private incident, not a problem others could take up.";
  const ongoingDetail = signals.ongoing ? "The reporting describes a problem that is still unresolved." : "The reporting does not show that the problem is still ongoing.";

  return [
    check("solvable", kindOk && signals.quotesOk ? "pass" : "fail", solvableDetail),
    check("place", placeOk ? "pass" : "fail", placeDetail),
    check("size", signals.tooVague || signals.tooNarrow ? "fail" : "pass", sizeDetail),
    check("ongoing", signals.ongoing ? "pass" : "fail", ongoingDetail),
  ];
}

export function stale(signals: Pick<ArticleSignals, "publishedAt" | "now">) {
  const published = signals.publishedAt ? Date.parse(signals.publishedAt) : Number.NaN;
  if (!Number.isFinite(published)) return true;
  return signals.now - published > ARTICLE_STALE_DAYS * DAY;
}

function freshCheck(signals: ArticleSignals): ArticleCheck {
  const published = signals.publishedAt ? Date.parse(signals.publishedAt) : Number.NaN;
  if (!Number.isFinite(published)) return check("fresh", "fail", "This article has no usable publication date, so it was treated as stale.");
  const day = new Date(published).toISOString().slice(0, 10);
  if (stale(signals)) return check("fresh", "fail", `Published ${day}. Articles older than 14 days are not used to open a new problem.`);
  return check("fresh", "pass", `Published ${day}, within the last 14 days.`);
}

function allowedAttach(hit: ShortlistHit) {
  return !hit.differentCity && hit.placeScore >= 0.45;
}

export function decideArticleReview(input: { signals: ArticleSignals; shortlist: ShortlistHit[]; judgment: ArticleJudgment | null; sourceUrl: string | null; sourceTitle: string | null }): ArticleReview {
  const checks = [...contentChecks(input.signals), freshCheck(input.signals)];
  const blocking = !input.signals.readable || checks.some((item) => item.id !== "related" && item.tone === "fail");
  const judgment = input.judgment;
  const strong = input.shortlist.find(strongDuplicate) ?? null;
  let outcome: ArticleOutcome = "skip";
  let issueId: number | null = null;
  let reason = "This article was not saved.";

  if (stale(input.signals)) {
    reason = checks.find((item) => item.id === "fresh")?.detail || "This article is too old to open a new problem.";
  } else if (!input.signals.readable) {
    reason = "The original publisher article could not be read, so nothing was saved.";
  } else if (blocking) {
    reason = checks.filter((item) => item.tone === "fail").map((item) => item.detail).join(" ");
  } else if (judgment?.outcome === "skip") {
    reason = judgment.reason;
  } else if (judgment?.outcome === "attach") {
    const chosen = input.shortlist.find((hit) => hit.problem.id === judgment.issueId);
    const relation = judgment.matches.find((match) => match.issueId === judgment.issueId)?.relation;
    const labeled = input.shortlist.filter((hit) => allowedAttach(hit) && judgment.matches.find((match) => match.issueId === hit.problem.id)?.relation === "same");
    if (chosen && allowedAttach(chosen) && relation !== "different") {
      outcome = "attach";
      issueId = chosen.problem.id;
      reason = judgment.reason;
    } else if (strong) {
      outcome = "attach";
      issueId = strong.problem.id;
      reason = `This matches an existing problem more closely than it looks like a new one. ${lexicalReason(strong)}`;
    } else if (labeled.length === 1) {
      outcome = "attach";
      issueId = labeled[0].problem.id;
      reason = judgment.matches.find((match) => match.issueId === labeled[0].problem.id)?.reason || lexicalReason(labeled[0]);
    } else if (labeled.length > 1) {
      reason = "More than one existing problem could fit this article, so nothing was created. Choose one below if it belongs there.";
    } else {
      reason = "The comparison did not land on a listed problem, so nothing was created. Choose one below if this article belongs there, or save a separate draft.";
    }
  } else if (strong) {
    outcome = "attach";
    issueId = strong.problem.id;
    reason = `This is close enough to an existing problem that a new one would be a duplicate. ${lexicalReason(strong)}`;
  } else {
    outcome = "new";
    reason = judgment?.reason || "No existing problem shares this place and topic.";
  }

  const matches = input.shortlist.map((hit) => {
    const judged = judgment?.matches.find((match) => match.issueId === hit.problem.id);
    const relation: MatchRelation = hit.differentCity ? "different" : judged?.relation || (strongDuplicate(hit) ? "same" : hit.placeScore >= 0.55 ? "related" : "related");
    const modelReason = judged?.reason && judged.reason.trim().length >= 8 ? judged.reason.trim() : "";
    return {
      issueId: hit.problem.id,
      title: hit.problem.title,
      place: hit.placeLabel,
      status: publishedLabel(hit.problem),
      geoLevel: hit.problem.geo_level,
      relation,
      reason: modelReason || lexicalReason(hit),
    };
  });

  const relatedDetail = outcome === "attach"
    ? "This looks like an existing problem, so it should be added there instead of opening another one."
    : matches.length
      ? "Similar problems are listed below. None was close enough to block a new draft, and you can still choose one."
      : "No published problem or draft shares this place and topic.";
  const relatedTone: CheckTone = outcome === "attach" ? "match" : "pass";
  checks.push(check("related", blocking && matches.length ? "match" : relatedTone, blocking && matches.length ? "A similar problem is listed below, but the article did not pass the other checks, so it was not attached automatically." : relatedDetail));

  return { outcome, reason, issueId, checks, matches, applied: false, sourceUrl: input.sourceUrl, sourceTitle: input.sourceTitle };
}

/** A close wording match in the same place is enough. No model call. */
export function reviewFromStrongMatch(input: { hit: ShortlistHit; shortlist: ShortlistHit[]; sourceUrl: string | null; sourceTitle: string | null }): ArticleReview {
  const detail = "Not sent to the model, because the place and wording already match an existing problem.";
  const checks: ArticleCheck[] = (["solvable", "place", "size", "ongoing", "fresh"] as const).map((id) => check(id, "skipped", detail));
  checks.push(check("related", "match", "This looks like an existing problem, so it should be added there instead of opening another one."));
  return {
    outcome: "attach",
    reason: `This is close enough to an existing problem that a new one would be a duplicate. ${lexicalReason(input.hit)}`,
    issueId: input.hit.problem.id,
    checks,
    matches: input.shortlist.map((hit) => ({
      issueId: hit.problem.id, title: hit.problem.title, place: hit.placeLabel,
      status: hit.problem.status?.trim() === "draft" ? "draft" as const : "published" as const,
      geoLevel: hit.problem.geo_level, relation: hit.differentCity ? "different" as const : strongDuplicate(hit) ? "same" as const : "related" as const,
      reason: lexicalReason(hit),
    })),
    applied: false, sourceUrl: input.sourceUrl, sourceTitle: input.sourceTitle,
  };
}

export function proposalFromReading(input: { signals: ArticleSignals; target: Target; sourceUrl: string; sourceTitle: string; title?: string; question?: string; summary?: string; category?: string; whyNow?: string; rootCauses?: string }): ArticleProposal {
  const useArticle = input.signals.place.geoLevel !== "unclear" && !input.signals.outsideReason;
  const geo: GeoFields = useArticle
    ? { geoLevel: input.signals.place.geoLevel === "unclear" ? input.target.geo_level : input.signals.place.geoLevel, city: input.signals.place.city, state: input.signals.place.state, country: input.signals.place.country }
    : { geoLevel: input.target.geo_level, city: input.target.city, state: input.target.state, country: input.target.country };
  const title = (input.title || input.signals.problem || input.sourceTitle).trim().slice(0, 150);
  const summary = (input.summary || input.signals.harm || input.signals.reason || title).trim().slice(0, 1600);
  return {
    title: title.length >= 8 ? title : input.sourceTitle.slice(0, 150),
    question: (input.question || `What would help address this: ${title}?`).trim().slice(0, 400),
    summary: summary.length >= 20 ? summary : `${summary} ${input.signals.affected}`.trim().slice(0, 1600),
    category: (input.category || "Society").trim().slice(0, 60) || "Society",
    whyNow: (input.whyNow || "").trim().slice(0, 700),
    rootCauses: (input.rootCauses || "").trim().slice(0, 700),
    geoLevel: geo.geoLevel,
    city: geo.city,
    state: geo.state,
    country: geo.country,
    sourceUrl: input.sourceUrl,
    sourceTitle: input.sourceTitle.slice(0, 180),
  };
}
