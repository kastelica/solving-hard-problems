import { generateText, Output } from "ai";
import { headers } from "next/headers";
import { z } from "zod";

/** Fast structured-output model on the live AI Gateway catalog (https://ai-gateway.vercel.sh/v1/models). */
export const DEFAULT_GATEWAY_MODEL = "openai/gpt-4.1-mini";

const SITE = "https://solvinghardproblems.online";

export function gatewayModel() {
  return process.env.AI_GATEWAY_MODEL?.trim() || DEFAULT_GATEWAY_MODEL;
}

/** Live ids from https://ai-gateway.vercel.sh/v1/models. */
export const GATEWAY_MODEL_OPTIONS = [
  { id: "openai/gpt-4.1-mini", label: "GPT 4.1 mini · fast" },
  { id: "anthropic/claude-sonnet-4.6", label: "Claude Sonnet 4.6 · strong" },
  { id: "openai/gpt-6.3-astra", label: "GPT 6.3 Astra · strong" },
] as const;

export function sourcingModels() {
  const current = gatewayModel();
  const options: { id: string; label: string }[] = GATEWAY_MODEL_OPTIONS.map((item) => ({ id: item.id, label: item.label }));
  if (!options.some((item) => item.id === current)) options.unshift({ id: current, label: `${current} · configured` });
  return { current, options };
}

export function resolveGatewayModel(requested?: string | null) {
  const value = requested?.trim() || "";
  if (/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(value) && value.length <= 80) return value;
  return gatewayModel();
}

async function oidcRequestHeader() {
  try {
    const headerList = await headers();
    return headerList.get("x-vercel-oidc-token")?.trim() || "";
  } catch {
    return "";
  }
}

export async function gatewayConfigured() {
  const oidcHeader = await oidcRequestHeader();
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim() || oidcHeader);
}

export function onVercelDeployment() {
  return process.env.VERCEL === "1";
}

/** Buttons stay usable on Vercel: the OIDC token is often attached per request, not at render. */
export async function gatewayGenerateEnabled() {
  return (await gatewayConfigured()) || onVercelDeployment();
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

const FORMATS = ["Town hall", "Working group", "Expert panel", "AI roundtable"] as const;
const POST_TYPES = ["Message", "Question", "Evidence", "Concern", "Action"] as const;

const meetingSchema = z.object({
  meetings: z.array(
    z.object({
      title: z.string(),
      agenda: z.string(),
      format: z.enum(FORMATS),
      startsAt: z.string(),
      venue: z.string(),
      city: z.string(),
      online: z.boolean(),
      joinUrl: z.string(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
    }),
  ),
});

const discussionSchema = z.object({
  posts: z.array(
    z.object({
      body: z.string(),
      type: z.enum(POST_TYPES),
      placeLabel: z.string(),
    }),
  ),
});

async function structured<T>(schema: z.ZodType<T>, prompt: string, model?: string): Promise<T> {
  if (!(await gatewayGenerateEnabled())) {
    throw new Error(gatewaySetupMessage());
  }
  const { output } = await generateText({
    model: resolveGatewayModel(model),
    output: Output.object({ schema }),
    prompt,
  });
  if (output == null) throw new Error("The model returned an empty result. Try again.");
  return output;
}

export type SourcedProblem = z.infer<typeof problemSchema>["problems"][number];
export type SourcedIdea = z.infer<typeof ideaSchema>["ideas"][number];
export type SourcedLocation = z.infer<typeof locationSchema>["locations"][number];
export type SourcedMeeting = z.infer<typeof meetingSchema>["meetings"][number];
export type SourcedDiscussion = z.infer<typeof discussionSchema>["posts"][number];

export async function sourceProblems(input: { scope: string; prompt: string; count: number; knownSlugs: string[]; model?: string }) {
  const count = clampCount(input.count);
  const output = await structured(
    problemSchema,
    `You source real community problems for Solving Hard Problems (${SITE}), a civic desk.
Scope: ${input.scope}.
Focus: ${input.prompt || "the most concrete local problems in this scope"}.
Return exactly ${count} candidate problems.
Each problem needs a plain-language title, a 2-3 sentence summary, a question a neighbor would ask, a short category, what is at stake, root causes, a real place label, latitude and longitude when you know a real place (otherwise null), and relatedSlugs chosen only from this list: ${input.knownSlugs.slice(0, 40).join(", ") || "(none)"}.
Do not invent statistics. Prefer specific places over slogans. Stay inside the requested scope.`,
    input.model,
  );
  return output.problems.slice(0, count);
}

export async function sourceIdeas(input: { title: string; summary: string; scope: string; focus: string; model?: string }) {
  const output = await structured(
    ideaSchema,
    `Propose 3 concrete community plans for this problem on ${SITE}.
Problem: ${input.title}
Scope: ${input.scope}
Summary: ${input.summary}
Extra focus: ${input.focus || "a small pilot a neighborhood group could start"}
Each idea is something people can do, with a way to measure it and an honest risk or tradeoff. No slogans.`,
    input.model,
  );
  return output.ideas.slice(0, 4);
}

export async function sourceLocations(input: { topic: string; scope: string; model?: string }) {
  const output = await structured(
    locationSchema,
    `Suggest 4 real geographic hotspots for this topic. Use real neighborhoods, districts, or cities and their approximate coordinates.
Topic: ${input.topic}
Scope hint: ${input.scope || "wherever the problem is actually concentrated"}
Explain in one or two sentences why each place matters. Do not invent fictional towns.`,
    input.model,
  );
  return output.locations.slice(0, 6);
}

export async function sourceMeetings(input: { title: string; summary: string; scope: string; hint: string; model?: string }) {
  const output = await structured(
    meetingSchema,
    `Draft 3 realistic community meetings for this problem on ${SITE}. These are working sessions neighbors could actually hold, not keynotes.
Problem: ${input.title}
Scope: ${input.scope}
Summary: ${input.summary}
Hint for neighborhood, format, or date: ${input.hint || "a weekday evening in the next month"}
For each meeting return a specific title, a short agenda, one format from Town hall, Working group, Expert panel, or AI roundtable, a future startsAt in ISO 8601, a real venue name, the city or neighborhood, whether it is online, a joinUrl only when online (otherwise an empty string), and latitude/longitude for the venue when you know a real place (otherwise null). Do not invent a fake address number.`,
    input.model,
  );
  return output.meetings.slice(0, 4);
}

export async function sourceDiscussions(input: { title: string; summary: string; scope: string; angle: string; model?: string }) {
  const output = await structured(
    discussionSchema,
    `Draft 3 thoughtful starter posts for the discussion room of this problem on ${SITE}.
Problem: ${input.title}
Scope: ${input.scope}
Summary: ${input.summary}
Angle: ${input.angle || "what a neighbor would want to know first"}
Each post is 2-5 sentences in plain language. type is one of Message, Question, Evidence, Concern, or Action. placeLabel is a neighborhood or city when the note is local, otherwise an empty string. No slogans, no hashtags, no invented statistics.`,
    input.model,
  );
  return output.posts.slice(0, 4);
}

export async function writeOutreach(input: { target: string; category: string; contact: string; problem?: string; url: string; model?: string }) {
  return structured(
    letterSchema,
    `Write a short, specific, non-spammy outreach note from the Solving Hard Problems desk (${SITE}).
Recipient: ${input.target} (${input.category}). Contact: ${input.contact || "unknown"}.
${input.problem ? `Related problem: ${input.problem}` : "This is a general introduction to the desk."}
Include this link once: ${input.url}
Tone: a neighbor writing to a person, not a newsletter blast. Under 160 words. No fake familiarity, no "I hope this email finds you well." Subject line included.`,
    input.model,
  );
}

export async function writeSocial(input: { platform: string; problem?: string; url: string; model?: string }) {
  return structured(
    postSchema,
    `Write one ${input.platform} post for Solving Hard Problems (${SITE}).
${input.problem ? `Problem: ${input.problem}` : "This is a short introduction to the community desk."}
Include this link: ${input.url}
Match the platform: X is under 260 characters, Reddit is a plain title plus 2 sentences, LinkedIn is professional and specific, Instagram/Threads is conversational, Nextdoor is neighborly and local. No hashtag piles. No engagement bait.`,
    input.model,
  );
}

function clampCount(value: number) {
  if (!Number.isFinite(value)) return 3;
  return Math.min(10, Math.max(1, Math.round(value)));
}
