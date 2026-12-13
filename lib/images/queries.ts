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

function words(value: string | null | undefined, max: number) {
  return (value || "")
    .replace(ABSTRACT, " ")
    .replace(/[^a-zA-Z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function shortSubject(value: string | null | undefined) {
  return words(value, 90)
    .split(" ")
    .filter((word) => word && !STOP.has(word.toLowerCase()))
    .slice(0, 4)
    .join(" ");
}

/** Place-plus-subject queries used when the model is unavailable, and as a pad if it returns too few. */
export function concreteQueries(input: QueryContext) {
  const place = words(input.city, 40) || words(input.state, 40) || words(input.country, 40);
  const subject = shortSubject(input.title || input.question || input.summary);
  const category = words(input.category, 40);
  const extra = words(input.keywords, 60);
  const categoryQuery = category && !VAGUE.test(category) ? [place, category].filter(Boolean).join(" ") : "";
  const queries = [
    [place, subject].filter(Boolean).join(" "),
    categoryQuery,
    extra ? [place, extra].filter(Boolean).join(" ") : "",
    extra ? [subject, extra].filter(Boolean).join(" ") : "",
    subject,
  ]
    .map((query) => query.replace(/\s+/g, " ").trim())
    .filter((query) => query.split(" ").length >= 2);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const query of queries) {
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(query);
  }
  return unique.slice(0, 4);
}

export function queryPrompt(input: QueryContext, attempt = 1) {
  const place = [input.city, input.state, input.country].map((part) => (part || "").trim()).filter(Boolean).join(", ") || "the place named in the title";
  return `Write 4 short search queries for a real landscape photograph.
Record type: ${input.kind || "problem"}.
Title: ${(input.title || "").slice(0, 180)}
Question: ${(input.question || "").slice(0, 240)}
Summary: ${(input.summary || "").slice(0, 320)}
Category: ${(input.category || "").slice(0, 80)}
Place: ${place}
Extra keywords from the editor: ${(input.keywords || "none").slice(0, 120)}
Attempt: ${attempt}

Each query is 2 to 7 words a photographer would type into Wikimedia Commons.
Name a real place and a visible subject, such as a bridge, harbor, classroom, bus, wildfire smoke, apartment block, or shoreline.
Do not use abstract words: problem, crisis, issue, policy, community, inequality, solution, impact, stakeholder.
Do not ask for logos, maps, diagrams, flags, coats of arms, icons, screenshots, or portraits.
Return exactly 4 queries.`;
}

export function rankPrompt(subject: string, candidates: { id: string; title: string; description: string; provider: string }[]) {
  const lines = candidates
    .map((item) => `${item.id}\t${item.provider}\t${item.title.slice(0, 140)}\t${item.description.slice(0, 180)}`)
    .join("\n");
  return `You are picking cover photographs for a civic problem page.
Subject: ${subject.slice(0, 400)}
Candidates, one per line as id, provider, title, description:
${lines}

For every id, set keep to true only when the title describes a landscape photograph of that place or subject.
Set keep to false for logos, maps, diagrams, flags, seals, icons, screenshots, portraits, and unrelated places.
Return one pick per id, in the same order.`;
}

export function bulkPrompt(items: { id: string; title: string; place: string; category: string }[]) {
  const lines = items.map((item) => `${item.id}\t${item.place}\t${item.category}\t${item.title}`).join("\n");
  return `Write one landscape-photo search query for each id.
Rows are id, place, category, title:
${lines}

Each query is 2 to 7 words: a real place plus a visible subject.
No abstract words, logos, maps, diagrams, flags, or portraits.
Return one item per id.`;
}
