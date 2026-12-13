import { alignedPlaceLabel, applyGeoLevel, isGeoLevel, legacyScope, type GeoFields, type GeoLevel } from "./geo";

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
  summary?: unknown;
  question?: unknown;
  category?: unknown;
  stakes?: unknown;
  rootCauses?: unknown;
  placeLabel?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  urgency?: unknown;
  severity?: unknown;
  impact?: unknown;
  relatedSlugs?: unknown;
};

export function problemRecord(input: ProblemDraftInput) {
  const geo = resolveGeo(input);
  const title = nonEmpty(input.title, "Untitled problem");
  const scope = legacyScope(geo) || "Global";
  const cityLevel = geo.geoLevel === "city";
  const slugs = Array.isArray(input.relatedSlugs) ? input.relatedSlugs.map((item) => String(item).trim()).filter(Boolean) : [];
  return {
    status: "published",
    scope,
    site_scope: scope,
    category: nonEmpty(input.category, "Community"),
    tags: [] as string[],
    title,
    question: nonEmpty(input.question, title),
    urgency: clampScore(input.urgency),
    severity: clampScore(input.severity),
    impact: clampScore(input.impact),
    summary: textOrNull(input.summary),
    why_now: textOrNull(input.stakes),
    root_causes: textOrNull(input.rootCauses),
    place_label: alignedPlaceLabel(geo, textOrNull(input.placeLabel)),
    geo_level: geo.geoLevel,
    city: geo.city,
    state: geo.state,
    country: geo.country,
    latitude: cityLevel ? finiteOrNull(input.latitude, -90, 90) : null,
    longitude: cityLevel ? finiteOrNull(input.longitude, -180, 180) : null,
    related_slugs: slugs,
    source_urls: [] as string[],
    metadata: {} as Record<string, never>,
    interest: 0,
    signals: 0,
    illustrative: false,
    featured: false,
  };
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
    category: textOrEmpty(raw.category) || "Community",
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
