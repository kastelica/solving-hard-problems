import { z } from "zod";

/** Every property is required so OpenAI strict structured output accepts the schema. */
export const imageQuerySchema = z.object({
  queries: z.array(
    z.object({
      query: z.string(),
    }),
  ),
});

export const imageRankSchema = z.object({
  picks: z.array(
    z.object({
      id: z.string(),
      keep: z.boolean(),
    }),
  ),
});

export const imageBulkSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      query: z.string(),
    }),
  ),
});

export const imageFinderSchemas = {
  queries: imageQuerySchema,
  rank: imageRankSchema,
  bulk: imageBulkSchema,
} as const;

const ABSTRACT_WORDS = new Set([
  "problem",
  "problems",
  "crisis",
  "crises",
  "issue",
  "issues",
  "policy",
  "policies",
  "community",
  "communities",
  "inequality",
  "solution",
  "solutions",
  "impact",
  "impacts",
  "stakeholder",
  "stakeholders",
  "systemic",
  "challenge",
  "challenges",
  "society",
  "social",
]);
const ABSTRACT = new RegExp(`\\b(${[...ABSTRACT_WORDS].join("|")})\\b`, "gi");

export type QueryContext = {
  kind?: string;
  title?: string;
  question?: string;
  summary?: string;
  category?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  keywords?: string;
};

const STOP = new Set(["a", "an", "the", "of", "and", "or", "near", "over", "in", "on", "for", "to", "with", "from", "into", "at"]);
const FLUFF = new Set([
  "modern",
  "urban",
  "affordable",
  "multifamily",
  "global",
  "access",
  "gap",
  "public",
  "local",
  "national",
  "new",
  "old",
  "large",
  "small",
  "major",
  "critical",
  "growing",
  "rising",
  "high",
  "low",
  "better",
  "worse",
  "increased",
  "increasing",
]);
const EXTRA_CITY =
  /\b(chicago|boston|seattle|portland|austin|denver|miami|atlanta|philadelphia|houston|dallas|phoenix|detroit|minneapolis|baltimore|oakland|sacramento|san francisco|los angeles|new york)\b/i;

type VisualSet = { test: RegExp; tier1: string[]; tier2: string[]; tier3: string };

const VISUAL: VisualSet[] = [
  {
    test: /hous|apartment|rent|homeless|evict/i,
    tier1: ["apartment building", "housing construction", "townhouses", "for rent sign"],
    tier2: ["houses", "apartments", "neighborhood street"],
    tier3: "houses",
  },
  {
    test: /drink|tap water|faucet|pfas|forever chemical|water quality|water treatment/i,
    tier1: ["tap water", "water faucet", "water treatment"],
    tier2: ["drinking water", "water glass", "water plant"],
    tier3: "drinking water",
  },
  {
    test: /mental health|depression|anxiety|therapy|psychiatr/i,
    tier1: ["clinic waiting room", "hospital hallway", "therapy office"],
    tier2: ["hospital", "clinic", "doctor office"],
    tier3: "hospital",
  },
  {
    test: /plastic|marine debris|ocean pollution/i,
    tier1: ["ocean plastic", "plastic beach", "beach trash"],
    tier2: ["shoreline", "plastic bottle", "ocean waves"],
    tier3: "ocean",
  },
  {
    test: /wildfire|forest fire|fire smoke/i,
    tier1: ["wildfire smoke", "forest fire", "burned hillside"],
    tier2: ["wildfire", "smoke sky", "firefighters"],
    tier3: "wildfire",
  },
];

/** Close stand-ins for a keyword phrase. A query may use one of these instead of the exact words. */
const SYNONYM_GROUPS = [["drinking water", "tap water", "potable water"]];

function words(value: string | null | undefined, max: number) {
  return (value || "")
    .replace(ABSTRACT, " ")
    .replace(/[^a-zA-Z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function tokens(value: string | null | undefined) {
  return words(value, 160)
    .split(" ")
    .filter((word) => word && !STOP.has(word.toLowerCase()));
}

/** Visible subject from the title, then the question. Place names are not added here. */
export function subjectWords(input: QueryContext) {
  const fromTitle = tokens(input.title);
  const seen = new Set(fromTitle.map((word) => word.toLowerCase()));
  const fromQuestion = tokens(input.question).filter((word) => !seen.has(word.toLowerCase()));
  return [...fromTitle, ...fromQuestion].slice(0, 5).join(" ");
}

/** City if the record has one, otherwise state. Country and global records get no place. */
export function recordPlace(input: QueryContext) {
  return words(input.city, 40) || words(input.state, 40);
}

export function keywordPhrase(input: QueryContext) {
  return (input.keywords || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function queryKeepsKeywords(query: string, keywords: string) {
  const phrase = keywords.trim().toLowerCase();
  if (!phrase) return true;
  const haystack = query.toLowerCase();
  if (haystack.includes(phrase)) return true;
  const parts = phrase.split(/\s+/).filter((word) => word.length >= 3);
  if (parts.length > 0 && parts.every((part) => haystack.includes(part))) return true;
  for (const group of SYNONYM_GROUPS) {
    if (!group.some((item) => phrase.includes(item))) continue;
    if (group.some((item) => haystack.includes(item))) return true;
  }
  return false;
}

function dedupeQueries(queries: string[], previous: string[] = [], limit = 4) {
  const avoid = new Set(previous.map((query) => query.toLowerCase()));
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const query of queries) {
    const cleaned = query.replace(/\s+/g, " ").trim();
    const key = cleaned.toLowerCase();
    const count = cleaned.split(" ").filter(Boolean).length;
    if (count < 1 || count > 3 || seen.has(key) || avoid.has(key)) continue;
    seen.add(key);
    unique.push(cleaned);
    if (unique.length === limit) break;
  }
  return unique;
}

/** Drop adjectives photo libraries do not match, and keep at most three words. */
export function shortenQuery(raw: string) {
  const kept = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP.has(word) && !FLUFF.has(word) && !ABSTRACT_WORDS.has(word));
  return kept.slice(0, 3).join(" ");
}

function mentionsOtherCity(query: string, place: string) {
  const hit = query.match(EXTRA_CITY);
  if (!hit) return false;
  return !place.toLowerCase().includes(hit[0].toLowerCase());
}

/** Three search passes: a short subject, broader visual nouns, then one generic stock subject. */
export function queryTiers(input: QueryContext, previous: string[] = []) {
  const keywords = shortenQuery(keywordPhrase(input)) || keywordPhrase(input).toLowerCase();
  const place = recordPlace(input);
  const blob = `${input.title || ""} ${input.question || ""} ${input.summary || ""} ${input.category || ""}`;
  const match = VISUAL.find((item) => item.test.test(blob));
  const subject = shortenQuery(subjectWords(input));
  const visual = match ? match.tier1 : subject ? [subject] : [];
  const placed = place && match ? `${place} ${match.tier3}`.trim() : "";
  const tier1 = [keywords, visual[0] || "", visual[1] || "", placed, ...visual.slice(2)];
  const tier2 = match ? match.tier2 : subject ? [subject.split(" ")[0]] : ["building"];
  const tier3 = [match ? match.tier3 : "landscape"];
  return [dedupeQueries(tier1, previous, 4), dedupeQueries(tier2, [...previous, ...tier1], 3), dedupeQueries(tier3, [...previous, ...tier1, ...tier2], 1)];
}

/** Short visual queries for the first pass. Keywords, when present, stay first. */
export function concreteQueries(input: QueryContext, previous: string[] = []) {
  return queryTiers(input, previous)[0];
}

export function assembleQueries(input: QueryContext, fromModel: string[] = [], previous: string[] = []) {
  const place = recordPlace(input);
  const keywords = keywordPhrase(input);
  const lead = keywords ? [shortenQuery(keywords) || keywords.toLowerCase()] : [];
  const model = fromModel
    .map((query) => shortenQuery(query))
    .filter((query) => query && !mentionsOtherCity(query, place))
    .filter((query) => !keywords || queryKeepsKeywords(query, keywords));
  const [tier1] = queryTiers(input, previous);
  return dedupeQueries([...lead, ...model, ...tier1], previous, 4);
}

export function queryPrompt(input: QueryContext, attempt = 1, previous: string[] = []) {
  const keywords = keywordPhrase(input);
  const place = recordPlace(input);
  const placeLine = place
    ? `Place on the record: ${place}. You may add those words to a query. Do not name any other city, state, or landmark.`
    : "This record has no city and no state. Do not name a city. Do not invent a place. Leave the place out.";
  const keywordLine = keywords
    ? `Editor keywords: ${keywords}. The first query must be those words, shortened to at most 3 words if needed.`
    : "No editor keywords. Invent the visible object from the title.";
  const avoid = previous.length ? `Do not repeat these queries: ${previous.join(" | ")}` : "This is the first search.";
  return `Write 4 photo-library search queries.
Title: ${(input.title || "").slice(0, 180)}
Question: ${(input.question || "").slice(0, 240)}
Summary: ${(input.summary || "").slice(0, 320)}
Category: ${(input.category || "").slice(0, 80)}
${placeLine}
${keywordLine}
${avoid}
Attempt: ${attempt}

Each query is 1 to 3 concrete visual words a stock library matches, such as apartment building, housing construction, townhouses, for rent sign, tap water, or water faucet.
Do not use the words modern, urban, affordable, or multifamily.
Do not search abstract words: problem, crisis, issue, policy, chemicals, inequality, solution, gap, access.
Do not ask for logos, maps, diagrams, flags, portraits, postcards, satellite images, scans, or engravings.
Return exactly 4 queries.`;
}

export function rankPrompt(subject: string, candidates: { id: string; title: string; description: string; provider: string }[]) {
  const lines = candidates
    .map((item) => `${item.id}\t${item.provider}\t${item.title.slice(0, 140)}\t${item.description.slice(0, 180)}`)
    .join("\n");
  return `You are picking cover photographs. Keep a photo only when the subject is visible in it.
Subject that must be visible: ${subject.slice(0, 400)}
Candidates, one per line as id, provider, title, description:
${lines}

For every id, set keep to true only when the title or description says the photograph shows that subject.
A picture of a matching place with a different subject is keep false.
Set keep to false for postcards, satellite or MODIS images, scans, engravings, historical documents, logos, maps, diagrams, flags, illustrations, and portraits.
Return one pick per id.`;
}

export function bulkPrompt(items: { id: string; title: string; place: string; category: string }[]) {
  const lines = items.map((item) => `${item.id}\t${item.place || "(no city or state)"}\t${item.category}\t${item.title}`).join("\n");
  return `Write one photograph search query for each id.
Rows are id, place, category, title:
${lines}

Each query is 1 to 3 concrete visual words. Do not use modern, urban, affordable, or multifamily.
Add the place only when the row has one. If the place says "(no city or state)", do not name a city.
No abstract words, logos, maps, diagrams, flags, portraits, postcards, or satellite images.
Return one item per id.`;
}
