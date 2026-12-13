import { generateText, Output } from "ai";
import { z } from "zod";

/** Newest structured-output language model on the live AI Gateway catalog (checked during development). */
export const DEFAULT_GATEWAY_MODEL = "openai/gpt-6.3-astra";

const SITE = "https://solvinghardproblems.online";

export function gatewayModel() {
  return process.env.AI_GATEWAY_MODEL?.trim() || DEFAULT_GATEWAY_MODEL;
}

export function gatewayConfigured() {
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim());
}

export function gatewaySetupMessage() {
  return "Vercel AI Gateway is not connected. On Vercel, deployments authenticate with VERCEL_OIDC_TOKEN. Locally, set AI_GATEWAY_API_KEY. Optional: set AI_GATEWAY_MODEL to a provider/model id from https://ai-gateway.vercel.sh/v1/models.";
}

const problemSchema = z.object({
  problems: z.array(
    z.object({
      title: z.string(),
      summary: z.string(),
      question: z.string(),
      category: z.string(),
      stakes: z.string(),
      rootCauses: z.string(),
      placeLabel: z.string(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
      relatedSlugs: z.array(z.string()),
    }),
  ),
});

const ideaSchema = z.object({
  ideas: z.array(
    z.object({
      body: z.string(),
      metric: z.string(),
      risk: z.string(),
    }),
  ),
});

const locationSchema = z.object({
  locations: z.array(
    z.object({
      label: z.string(),
      latitude: z.number(),
      longitude: z.number(),
      rationale: z.string(),
    }),
  ),
});

const letterSchema = z.object({
  subject: z.string(),
  body: z.string(),
});

const postSchema = z.object({
  body: z.string(),
});

async function structured<T>(schema: z.ZodType<T>, prompt: string): Promise<T> {
  if (!gatewayConfigured()) {
    throw new Error(gatewaySetupMessage());
  }
  const { output } = await generateText({
    model: gatewayModel(),
    output: Output.object({ schema }),
    prompt,
  });
  if (output == null) throw new Error("The model returned an empty result. Try again.");
  return output;
}

export type SourcedProblem = z.infer<typeof problemSchema>["problems"][number];
export type SourcedIdea = z.infer<typeof ideaSchema>["ideas"][number];
export type SourcedLocation = z.infer<typeof locationSchema>["locations"][number];

export async function sourceProblems(input: { scope: string; prompt: string; count: number; knownSlugs: string[] }) {
  const count = clampCount(input.count);
  const output = await structured(
    problemSchema,
    `You source real community problems for Solving Hard Problems (${SITE}), a civic desk.
Scope: ${input.scope}.
Focus: ${input.prompt || "the most concrete local problems in this scope"}.
Return exactly ${count} candidate problems.
Each problem needs a plain-language title, a 2-3 sentence summary, a question a neighbor would ask, a short category, what is at stake, root causes, a real place label, latitude and longitude when you know a real place (otherwise null), and relatedSlugs chosen only from this list: ${input.knownSlugs.slice(0, 40).join(", ") || "(none)"}.
Do not invent statistics. Prefer specific places over slogans. Stay inside the requested scope.`,
  );
  return output.problems.slice(0, count);
}

export async function sourceIdeas(input: { title: string; summary: string; scope: string; focus: string }) {
  const output = await structured(
    ideaSchema,
    `Propose 3 concrete community plans for this problem on ${SITE}.
Problem: ${input.title}
Scope: ${input.scope}
Summary: ${input.summary}
Extra focus: ${input.focus || "a small pilot a neighborhood group could start"}
Each idea is something people can do, with a way to measure it and an honest risk or tradeoff. No slogans.`,
  );
  return output.ideas.slice(0, 4);
}

export async function sourceLocations(input: { topic: string; scope: string }) {
  const output = await structured(
    locationSchema,
    `Suggest 4 real geographic hotspots for this topic. Use real neighborhoods, districts, or cities and their approximate coordinates.
Topic: ${input.topic}
Scope hint: ${input.scope || "wherever the problem is actually concentrated"}
Explain in one or two sentences why each place matters. Do not invent fictional towns.`,
  );
  return output.locations.slice(0, 6);
}

export async function writeOutreach(input: { target: string; category: string; contact: string; problem?: string; url: string }) {
  return structured(
    letterSchema,
    `Write a short, specific, non-spammy outreach note from the Solving Hard Problems desk (${SITE}).
Recipient: ${input.target} (${input.category}). Contact: ${input.contact || "unknown"}.
${input.problem ? `Related problem: ${input.problem}` : "This is a general introduction to the desk."}
Include this link once: ${input.url}
Tone: a neighbor writing to a person, not a newsletter blast. Under 160 words. No fake familiarity, no "I hope this email finds you well." Subject line included.`,
  );
}

export async function writeSocial(input: { platform: string; problem?: string; url: string }) {
  return structured(
    postSchema,
    `Write one ${input.platform} post for Solving Hard Problems (${SITE}).
${input.problem ? `Problem: ${input.problem}` : "This is a short introduction to the community desk."}
Include this link: ${input.url}
Match the platform: X is under 260 characters, Reddit is a plain title plus 2 sentences, LinkedIn is professional and specific, Instagram/Threads is conversational, Nextdoor is neighborly and local. No hashtag piles. No engagement bait.`,
  );
}

function clampCount(value: number) {
  if (!Number.isFinite(value)) return 3;
  return Math.min(6, Math.max(1, Math.round(value)));
}
