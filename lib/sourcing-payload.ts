import { categoryName } from "./categories";
import { alignedPlaceLabel, applyGeoLevel, isGeoLevel, legacyScope, normalizeCountryName, scopeFromGeoLevel, type GeoFields, type GeoLevel } from "./geo";
import { imageColumns } from "./images/credit";
import { isHttpsPhoto } from "./photos";

const MEETING_FORMATS = ["Town hall", "Working group", "Expert panel", "AI roundtable"] as const;
const CHAT_TYPES = ["Message", "Question", "Evidence", "Concern", "Action"] as const;

export type MeetingFormat = (typeof MEETING_FORMATS)[number];
export type ChatType = (typeof CHAT_TYPES)[number];

/** Integers 1..5. Missing, blank, or non-numeric values become 3. */
export function clampScore(value: unknown): number {
  if (value == null) return 3;
  if (typeof value === "string" && value.trim() === "") return 3;
  const number = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(number)) return 3;
  return Math.min(5, Math.max(1, Math.round(number)));
}

export function finiteOrNull(value: unknown, min: number, max: number): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return number;
}

export function positiveInt(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number <= 0) return null;
  return number;
}

function textOrNull(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

export function textOrEmpty(value: unknown): string {
  return textOrNull(value) ?? "";
}

function nonEmpty(value: unknown, fallback: string): string {
  return textOrNull(value) || fallback;
}

export function resolveGeo(input: {
  geoLevel?: unknown;
  scope?: unknown;
  city?: unknown;
  state?: unknown;
  country?: unknown;
}): GeoFields {
  let level: GeoLevel = "city";
  if (isGeoLevel(input.geoLevel)) level = input.geoLevel;
  else {
    const scope = String(input.scope ?? "").trim().toLowerCase();
    if (scope === "global" || scope === "topic only") level = "global";
    else if (scope === "national" || scope === "country") level = "country";
    else if (scope === "california" || scope === "state") level = "state";
  }
  return applyGeoLevel(level, textOrNull(input.city), textOrNull(input.state), textOrNull(input.country));
}

export type ProblemDraftInput = {
  geoLevel?: unknown;
  scope?: unknown;
  city?: unknown;
  state?: unknown;
  country?: unknown;
  title?: unknown;
  subtitle?: unknown;
  summary?: unknown;
  question?: unknown;
  category?: unknown;
  stakes?: unknown;
  whyNow?: unknown;
  rootCauses?: unknown;
  keyFacts?: unknown;
  whoIsAffected?: unknown;
  stakeholders?: unknown;
  existingEfforts?: unknown;
  tradeoffs?: unknown;
  openQuestions?: unknown;
  solutionDirections?: unknown;
  pilotIdea?: unknown;
  successMetric?: unknown;
  riskNote?: unknown;
  placeLabel?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  urgency?: unknown;
  severity?: unknown;
  impact?: unknown;
  relatedSlugs?: unknown;
  tags?: unknown;
  sourceUrls?: unknown;
  imageUrl?: unknown;
  imageAlt?: unknown;
  imageCredit?: unknown;
  imageLicense?: unknown;
  imageSourceUrl?: unknown;
  imageProvider?: unknown;
  featured?: unknown;
  featuredRank?: unknown;
  status?: unknown;
};

export function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/\n+/).map((item) => item.trim()).filter(Boolean);
  return [];
}

export function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Rank 1–6, or null when the field is blank or out of range. */
export function featuredRankOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(number) || number < 1 || number > 6) return null;
  return number;
}

export function problemRecord(input: ProblemDraftInput, sourced = false) {
  const country = sourced ? normalizeCountryName(textOrNull(input.country)) : textOrNull(input.country);
  const geo = resolveGeo({ ...input, country });
  const title = nonEmpty(input.title, "Untitled problem");
  const scope = sourced ? scopeFromGeoLevel(geo.geoLevel) : legacyScope(geo) || "Global";
  const slugs = Array.isArray(input.relatedSlugs) ? input.relatedSlugs.map((item) => String(item).trim()).filter(Boolean) : [];
  const latitude = finiteOrNull(input.latitude, -90, 90);
  const longitude = finiteOrNull(input.longitude, -180, 180);
  const coords = latitude != null && longitude != null;
  return {
    status: input.status === "draft" ? "draft" : "published",
    scope,
    site_scope: scope,
    category: categoryName(input.category),
    tags: asList(input.tags).slice(0, 24),
    title,
    subtitle: textOrNull(input.subtitle),
    question: nonEmpty(input.question, title),
    urgency: clampScore(input.urgency),
    severity: clampScore(input.severity),
    impact: clampScore(input.impact),
    summary: textOrNull(input.summary),
    why_now: textOrNull(input.whyNow ?? input.stakes),
    root_causes: textOrNull(input.rootCauses),
    key_facts_and_metrics: textOrNull(input.keyFacts),
    who_is_affected: textOrNull(input.whoIsAffected),
    key_stakeholders: textOrNull(input.stakeholders),
    existing_efforts: textOrNull(input.existingEfforts),
    tradeoffs_and_obstacles: textOrNull(input.tradeoffs),
    open_questions: textOrNull(input.openQuestions),
    solution_directions: textOrNull(input.solutionDirections),
    pilot_idea: textOrNull(input.pilotIdea),
    success_metric: textOrNull(input.successMetric),
    risk_note: textOrNull(input.riskNote),
    place_label: alignedPlaceLabel(geo, textOrNull(input.placeLabel)),
    geo_level: geo.geoLevel,
    city: geo.city,
    state: geo.state,
    country: geo.country,
    latitude: coords ? latitude : null,
    longitude: coords ? longitude : null,
    related_slugs: slugs,
    source_urls: asList(input.sourceUrls).filter(isHttpUrl).slice(0, 30),
    metadata: {} as Record<string, never>,
    interest: 0,
    signals: 0,
    illustrative: false,
    featured: input.featured === true,
    featured_rank: featuredRankOrNull(input.featuredRank),
    ...imageColumns(input),
  };
}

const LIMITS: Record<string, number> = {
  title: 180,
  question: 400,
  subtitle: 180,
  summary: 2000,
  category: 80,
  city: 120,
  state: 120,
  country: 120,
  placeLabel: 180,
  imageUrl: 2000,
  imageAlt: 300,
  imageCredit: 300,
  imageLicense: 120,
  imageSourceUrl: 2000,
  imageProvider: 40,
  whyNow: 4000,
  rootCauses: 4000,
  keyFacts: 4000,
  whoIsAffected: 4000,
  stakeholders: 4000,
  existingEfforts: 4000,
  tradeoffs: 4000,
  openQuestions: 4000,
  solutionDirections: 4000,
  pilotIdea: 4000,
  successMetric: 4000,
  riskNote: 4000,
};

function tooLong(value: unknown, max: number) {
  const text = textOrNull(value);
  return Boolean(text && text.length > max);
}

/** Required text, geography, scores, photo, and source checks for a hand-written problem. */
export function manualFieldErrors(input: ProblemDraftInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = textOrNull(input.title);
  const question = textOrNull(input.question);
  const category = textOrNull(input.category);
  if (!title) errors.title = "Add a title.";
  else if (tooLong(title, LIMITS.title)) errors.title = `Keep the title under ${LIMITS.title} characters.`;
  if (!question) errors.question = "Add the one-line question.";
  else if (tooLong(question, LIMITS.question)) errors.question = `Keep the question under ${LIMITS.question} characters.`;
  if (!category) errors.category = "Choose or type a category.";
  else if (tooLong(category, LIMITS.category)) errors.category = `Keep the category under ${LIMITS.category} characters.`;

  const geo = resolveGeo(input);
  if (geo.geoLevel === "city" && !geo.city) errors.city = "Name the city.";
  if ((geo.geoLevel === "city" || geo.geoLevel === "state") && !geo.state) errors.state = "Name the state.";
  if (geo.geoLevel !== "global" && !geo.country) errors.country = "Name the country.";
  if (tooLong(input.city, LIMITS.city)) errors.city = `Keep the city under ${LIMITS.city} characters.`;
  if (tooLong(input.state, LIMITS.state)) errors.state = `Keep the state under ${LIMITS.state} characters.`;
  if (tooLong(input.country, LIMITS.country)) errors.country = `Keep the country under ${LIMITS.country} characters.`;
  if (tooLong(input.placeLabel, LIMITS.placeLabel)) errors.placeLabel = `Keep the place label under ${LIMITS.placeLabel} characters.`;

  const latBlank = input.latitude == null || String(input.latitude).trim() === "";
  const lngBlank = input.longitude == null || String(input.longitude).trim() === "";
  if (latBlank !== lngBlank) errors.latitude = "Enter both latitude and longitude, or leave both blank.";
  else if (!latBlank && (finiteOrNull(input.latitude, -90, 90) == null || finiteOrNull(input.longitude, -180, 180) == null)) {
    errors.latitude = "Latitude must be between -90 and 90, and longitude between -180 and 180.";
  }

  if (input.status != null && input.status !== "published" && input.status !== "draft") {
    errors.status = "Status must be published or draft.";
  }
  if (input.featuredRank != null && input.featuredRank !== "" && featuredRankOrNull(input.featuredRank) == null) {
    errors.featuredRank = "Featured rank is a number from 1 to 6.";
  }

  const imageUrl = textOrNull(input.imageUrl);
  if (imageUrl && !isHttpsPhoto(imageUrl)) errors.imageUrl = "Image URL must be an https link.";
  else if (tooLong(imageUrl, LIMITS.imageUrl)) errors.imageUrl = `Keep the image URL under ${LIMITS.imageUrl} characters.`;
  if (tooLong(input.imageAlt, LIMITS.imageAlt)) errors.imageAlt = `Keep the alt text under ${LIMITS.imageAlt} characters.`;
  if (tooLong(input.imageCredit, LIMITS.imageCredit)) errors.imageCredit = `Keep the credit under ${LIMITS.imageCredit} characters.`;
  if (tooLong(input.imageLicense, LIMITS.imageLicense)) errors.imageLicense = `Keep the license under ${LIMITS.imageLicense} characters.`;
  const sourcePage = textOrNull(input.imageSourceUrl);
  if (sourcePage && !isHttpsPhoto(sourcePage)) errors.imageSourceUrl = "The source page must be an https link.";
  else if (tooLong(sourcePage, LIMITS.imageSourceUrl)) errors.imageSourceUrl = `Keep the source page under ${LIMITS.imageSourceUrl} characters.`;
  if (tooLong(input.imageProvider, LIMITS.imageProvider)) errors.imageProvider = `Keep the provider under ${LIMITS.imageProvider} characters.`;

  const urls = asList(input.sourceUrls);
  if (urls.length > 30) errors.sourceUrls = "Keep the list to 30 source URLs.";
  else if (urls.some((url) => !isHttpUrl(url) || url.length > 500)) errors.sourceUrls = "Each source must be an http or https URL.";

  const tags = asList(input.tags);
  if (tags.length > 24) errors.tags = "Keep the list to 24 tags.";
  else if (tags.some((tag) => tag.length > 40)) errors.tags = "Keep each tag under 40 characters.";

  for (const key of ["subtitle", "summary", "whyNow", "rootCauses", "keyFacts", "whoIsAffected", "stakeholders", "existingEfforts", "tradeoffs", "openQuestions", "solutionDirections", "pilotIdea", "successMetric", "riskNote"] as const) {
    if (tooLong(input[key], LIMITS[key])) errors[key] = `Keep this under ${LIMITS[key]} characters.`;
  }
  if (!errors.whyNow && tooLong(input.stakes, LIMITS.whyNow)) errors.whyNow = `Keep this under ${LIMITS.whyNow} characters.`;
  return errors;
}

export function normalizeTitle(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Non-blocking notice when another problem already uses this title, or a close variant of it. */
export function titleWarning(title: string, titles: { id: number; title: string }[], exceptId?: number | null): string | null {
  const mine = normalizeTitle(title);
  if (mine.length < 4) return null;
  for (const row of titles) {
    if (exceptId != null && row.id === exceptId) continue;
    if (normalizeTitle(row.title) === mine) return `A problem titled “${row.title}” already exists.`;
  }
  if (mine.length < 12) return null;
  for (const row of titles) {
    if (exceptId != null && row.id === exceptId) continue;
    const other = normalizeTitle(row.title);
    if (other.length < 12) continue;
    if (other.includes(mine) || mine.includes(other)) return `This looks similar to “${row.title}”.`;
  }
  return null;
}

export type FinishedProblem = {
  title: string;
  summary: string;
  question: string;
  category: string;
  stakes: string;
  rootCauses: string;
  placeLabel: string;
  latitude: number | null;
  longitude: number | null;
  relatedSlugs: string[];
  urgency: number;
  severity: number;
  impact: number;
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
};

export function finishProblemDraft(raw: ProblemDraftInput, geoInput: Parameters<typeof resolveGeo>[0]): FinishedProblem {
  const geo = resolveGeo({
    geoLevel: raw.geoLevel ?? geoInput.geoLevel,
    scope: raw.scope ?? geoInput.scope,
    city: raw.city ?? geoInput.city,
    state: raw.state ?? geoInput.state,
    country: raw.country ?? geoInput.country,
  });
  return {
    title: textOrEmpty(raw.title),
    summary: textOrEmpty(raw.summary),
    question: textOrEmpty(raw.question),
    category: categoryName(raw.category),
    stakes: textOrEmpty(raw.stakes),
    rootCauses: textOrEmpty(raw.rootCauses),
    placeLabel: alignedPlaceLabel(geo, textOrNull(raw.placeLabel)),
    latitude: geo.geoLevel === "city" ? finiteOrNull(raw.latitude, -90, 90) : null,
    longitude: geo.geoLevel === "city" ? finiteOrNull(raw.longitude, -180, 180) : null,
    relatedSlugs: Array.isArray(raw.relatedSlugs) ? raw.relatedSlugs.map((item) => String(item).trim()).filter(Boolean) : [],
    urgency: clampScore(raw.urgency),
    severity: clampScore(raw.severity),
    impact: clampScore(raw.impact),
    geoLevel: geo.geoLevel,
    city: geo.city,
    state: geo.state,
    country: geo.country,
  };
}

export function coerceFormat(value: unknown): number {
  if (typeof value === "string") {
    const index = MEETING_FORMATS.indexOf(value as MeetingFormat);
    if (index >= 0) return index;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(3, Math.max(0, Math.round(number)));
}

export function formatName(value: unknown): MeetingFormat {
  return MEETING_FORMATS[coerceFormat(value)] ?? "Working group";
}

export function coerceStartsAt(value: unknown): string {
  const date = new Date(typeof value === "string" || typeof value === "number" ? value : "");
  if (!Number.isNaN(date.getTime())) return date.toISOString();
  const fallback = new Date();
  fallback.setDate(fallback.getDate() + 7);
  fallback.setHours(18, 0, 0, 0);
  return fallback.toISOString();
}

export function coerceChatType(value: unknown): ChatType {
  if (typeof value === "string" && (CHAT_TYPES as readonly string[]).includes(value)) return value as ChatType;
  return "Message";
}

const DISCUSSION_KIND: Record<ChatType, number> = { Message: 0, Question: 0, Evidence: 1, Concern: 2, Action: 4 };

export function coercePostKind(value: unknown): number {
  if (typeof value === "string" && value in DISCUSSION_KIND) return DISCUSSION_KIND[value as ChatType];
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(5, Math.max(0, Math.round(number)));
}

export function locationKind(issueId: number | null): "problem" | "custom" {
  return issueId ? "problem" : "custom";
}
