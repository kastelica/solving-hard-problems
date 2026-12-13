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

const ABSTRACT =
  /\b(problem|problems|crisis|crises|issue|issues|policy|policies|community|communities|inequality|solution|solutions|impact|impacts|stakeholder|stakeholders|systemic|challenge|challenges|society|social)\b/gi;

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
const VAGUE = /^(environment|society|community|global|economy|health|infrastructure)$/i;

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

function uniqueQueries(queries: string[], previous: string[] = []) {
  const avoid = new Set(previous.map((query) => query.toLowerCase()));
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const query of queries) {
    const cleaned = query.replace(/\s+/g, " ").trim();
    const key = cleaned.toLowerCase();
    if (cleaned.length < 2 || seen.has(key) || avoid.has(key)) continue;
    seen.add(key);
    unique.push(cleaned);
    if (unique.length === 4) break;
  }
  return unique;
}

/** Keyword phrase first, then a visible subject. A city or state is added only when the record has one. */
export function concreteQueries(input: QueryContext, previous: string[] = []) {
  const keywords = keywordPhrase(input);
  const place = recordPlace(input);
  const subject = subjectWords(input);
  const category = words(input.category, 40);
  const categoryQuery = category && !VAGUE.test(category) ? [keywords, place, category].filter(Boolean).join(" ") : "";
  const queries = [
    keywords,
    [keywords, subject].filter(Boolean).join(" "),
    subject,
    place && subject ? `${subject} ${place}` : "",
    place && keywords ? `${keywords} ${place}` : "",
    categoryQuery,
    subject ? `${subject} photograph` : "",
  ];
  return uniqueQueries(queries, previous);
}

export function assembleQueries(input: QueryContext, fromModel: string[] = [], previous: string[] = []) {
  const keywords = keywordPhrase(input);
  const avoid = new Set(previous.map((query) => query.toLowerCase()));
  const model = fromModel
    .map((query) => query.replace(/\s+/g, " ").trim())
    .filter((query) => query.length >= 2 && query.length <= 120)
    .filter((query) => queryKeepsKeywords(query, keywords))
    .filter((query) => !avoid.has(query.toLowerCase()));
  const lead = keywords && !avoid.has(keywords.toLowerCase()) ? [keywords] : [];
  return uniqueQueries([...lead, ...model, ...concreteQueries(input, previous)], previous);
}

export function queryPrompt(input: QueryContext, attempt = 1, previous: string[] = []) {
  const keywords = keywordPhrase(input);
  const place = recordPlace(input);
  const placeLine = place
    ? `Place on the record: ${place}. You may add those words to a query. Do not name any other city, state, or landmark.`
    : "This record has no city and no state. Do not name a city. Do not invent a place. Leave the place out.";
  const keywordLine = keywords
    ? `Editor keywords, required in every query: ${keywords}
The first query must be exactly "${keywords}".
Every other query must contain "${keywords}" or a close synonym of that phrase, plus a visible subject.`
    : "No editor keywords. Take the visible subject from the title and the question.";
  const avoid = previous.length ? `Do not repeat these queries: ${previous.join(" | ")}` : "This is the first search.";
  return `Write 4 short search queries for a photograph of a visible thing.
Title: ${(input.title || "").slice(0, 180)}
Question: ${(input.question || "").slice(0, 240)}
Summary: ${(input.summary || "").slice(0, 320)}
Category: ${(input.category || "").slice(0, 80)}
${placeLine}
${keywordLine}
${avoid}
Attempt: ${attempt}

The subject comes first: something a camera can see, such as a glass of tap water, a water treatment plant, a faucet, a water testing lab, an apartment building, or wildfire smoke.
Do not search abstract words alone: problem, crisis, issue, policy, chemicals, inequality, solution.
Do not ask for logos, maps, diagrams, flags, portraits, postcards, satellite images, scans, or engravings.
Each query is 2 to 7 words.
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

Each query names a visible subject from the title.
Add the place only when the row has one. If the place says "(no city or state)", do not name a city.
No abstract words, logos, maps, diagrams, flags, portraits, postcards, or satellite images.
Return one item per id.`;
}
