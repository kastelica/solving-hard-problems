import { countryCentroid } from "@/lib/country-centroids";
import { cities, STATES } from "@/lib/gazetteer";
import { CATEGORIES } from "@/lib/categories";

export type BackfillRow = {
  id: number;
  title: string;
  summary: string | null;
  question: string | null;
  category: string | null;
  geo_level: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
};

export type FillText = { summary?: string; question?: string; category?: string };

function blank(value: string | null | undefined) {
  return !value || !value.trim();
}

export function missingText(row: Pick<BackfillRow, "summary" | "question" | "category">) {
  return { summary: blank(row.summary), question: blank(row.question), topic: blank(row.category) };
}

/** Coordinates only, and only from a place the problem already names. */
export function coordinateFill(row: Pick<BackfillRow, "geo_level" | "city" | "state" | "country" | "latitude" | "longitude">) {
  if (row.latitude != null && row.longitude != null) return null;
  if (row.geo_level === "global") return null;
  if (row.city) {
    const city = cities().find((item) => item.name.toLowerCase() === row.city!.trim().toLowerCase() && (!row.state || item.state.toLowerCase() === row.state.trim().toLowerCase()));
    if (!city) return null;
    return { latitude: city.lat, longitude: city.lng };
  }
  if (row.geo_level === "state" && row.state) {
    const area = STATES.find((item) => item.name.toLowerCase() === row.state!.trim().toLowerCase());
    if (!area) return null;
    return { latitude: (area.south + area.north) / 2, longitude: (area.west + area.east) / 2 };
  }
  if (row.geo_level === "country" && row.country) {
    const point = countryCentroid(row.country);
    if (!point) return null;
    return { latitude: point.lat, longitude: point.lng };
  }
  return null;
}

/** Keep every field that already has text. A model suggestion cannot replace it. */
export function textFill(row: Pick<BackfillRow, "summary" | "question" | "category">, suggestion: FillText) {
  const patch: FillText = {};
  const gaps = missingText(row);
  const summary = suggestion.summary?.trim() ?? "";
  const question = suggestion.question?.trim() ?? "";
  const category = suggestion.category?.trim() ?? "";
  if (gaps.summary && summary.length >= 40) patch.summary = summary.slice(0, 1600);
  if (gaps.question && question.length >= 15) patch.question = question.slice(0, 400);
  if (gaps.topic && category && CATEGORIES.includes(category as (typeof CATEGORIES)[number])) patch.category = category;
  return patch;
}

export function imageKey(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

/** A cover is saved only when the finder marked it relevant and the picture is not already used. */
export function coverFill(input: { currentUrl: string | null; candidate: { url: string; review?: string } | null; usedUrls: string[] }) {
  if (!blank(input.currentUrl)) return null;
  if (!input.candidate || input.candidate.review !== "ai-reviewed" || !input.candidate.url.startsWith("https://")) return null;
  const key = imageKey(input.candidate.url);
  if (input.usedUrls.some((url) => url && imageKey(url) === key)) return null;
  return input.candidate.url;
}
