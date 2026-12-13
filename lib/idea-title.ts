/** Public forms and generated titles stay within this length. The database allows 80. */
export const IDEA_TITLE_LIMIT = 70;

type IdeaText = {
  shortTitle?: string | null;
  body?: string | null;
};

export function deriveIdeaTitle(text: string, max = IDEA_TITLE_LIMIT) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentence = clean.match(/^.+?[.!](?=\s|$)/)?.[0]?.trim() || clean;
  if (sentence.length <= max) return sentence;
  const room = Math.max(1, max - 1);
  const slice = sentence.slice(0, room + 1);
  const space = slice.lastIndexOf(" ");
  const cut = space >= Math.floor(room * 0.55) ? slice.slice(0, space) : sentence.slice(0, room);
  return `${cut.trim().replace(/[.,;:–—-]+$/u, "")}…`;
}

/** Keep a model or typed title inside the public limit, falling back to the full text. */
export function fitIdeaTitle(text: string, fallback = "") {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return deriveIdeaTitle(fallback);
  if (clean.length <= IDEA_TITLE_LIMIT) return clean;
  return deriveIdeaTitle(clean);
}

export function ideaHeadline(post: IdeaText) {
  const stored = post.shortTitle?.replace(/\s+/g, " ").trim() ?? "";
  if (stored && stored.length <= 80) return stored;
  return deriveIdeaTitle(post.body ?? "");
}

function leadingSentence(text: string) {
  return text.match(/^.+?[.!?](?=\s|$)/)?.[0]?.trim() || text;
}

function repeatsHeadline(sentence: string, headline: string) {
  const head = headline.replace(/…$/u, "").trim().replace(/[.,;:–—-]+$/u, "").toLowerCase();
  const lead = sentence.replace(/[.,;:–—-]+$/u, "").trim().toLowerCase();
  if (!head || !lead) return false;
  return lead === head || lead.startsWith(head) || head.startsWith(lead);
}

/** Body text that adds something the headline does not already say. */
export function ideaDetail(post: IdeaText) {
  const full = (post.body ?? "").replace(/\s+/g, " ").trim();
  const headline = ideaHeadline(post);
  if (!full || !headline || full === headline) return "";
  const sentence = leadingSentence(full);
  if (!repeatsHeadline(sentence, headline)) return full;
  const rest = full.slice(sentence.length).trim();
  if (rest) return rest;
  if (!headline.endsWith("…")) return "";
  const kept = headline.slice(0, -1).trim();
  if (!full.toLowerCase().startsWith(kept.toLowerCase())) return "";
  return full.slice(kept.length).replace(/^[\s,;:–—-]+/u, "").trim();
}
