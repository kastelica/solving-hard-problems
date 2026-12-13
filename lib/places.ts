import { formatCityPlace, type GeoFields, type GeoLevel } from "./geo";

export type PlaceGroup = "Cities" | "States" | "Countries" | "Global";

export type PlaceChoice = {
  key: string;
  group: PlaceGroup;
  label: string;
  level: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
};

const GROUP_ORDER: PlaceGroup[] = ["Cities", "States", "Countries", "Global"];

const GLOBAL_PLACE: PlaceChoice = {
  key: "global",
  group: "Global",
  label: "Global",
  level: "global",
  city: null,
  state: null,
  country: null,
};

export function placeChoiceFromGeo(geo: GeoFields): PlaceChoice | null {
  if (geo.geoLevel === "global") return GLOBAL_PLACE;
  if (geo.geoLevel === "country" && geo.country) {
    return { key: `country:${geo.country}`, group: "Countries", label: geo.country, level: "country", city: null, state: null, country: geo.country };
  }
  if (geo.geoLevel === "state" && geo.state) {
    return { key: `state:${geo.state}`, group: "States", label: geo.state, level: "state", city: null, state: geo.state, country: geo.country };
  }
  if (geo.geoLevel === "city" && geo.city) {
    return {
      key: `city:${geo.city}|${geo.state ?? ""}`,
      group: "Cities",
      label: formatCityPlace(geo.city, geo.state),
      level: "city",
      city: geo.city,
      state: geo.state,
      country: geo.country,
    };
  }
  return null;
}

/** One entry per city, state, country, and Global, sorted within each group. */
export function placeCatalog(issues: GeoFields[]): PlaceChoice[] {
  const map = new Map<string, PlaceChoice>([[GLOBAL_PLACE.key, GLOBAL_PLACE]]);
  for (const issue of issues) {
    const choice = placeChoiceFromGeo(issue);
    if (choice) map.set(choice.key, choice);
  }
  return [...map.values()].sort((a, b) => {
    const group = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (group) return group;
    return a.label.localeCompare(b.label);
  });
}

export function groupedPlaces(catalog: PlaceChoice[]) {
  return GROUP_ORDER.map((label) => ({ label, places: catalog.filter((place) => place.group === label) })).filter((group) => group.places.length);
}

export function issueMatchesPlace(issue: GeoFields, choice: PlaceChoice | null) {
  if (!choice) return true;
  if (issue.geoLevel !== choice.level) return false;
  if (choice.level === "global") return true;
  if (choice.level === "country") return issue.country === choice.country;
  if (choice.level === "state") return issue.state === choice.state;
  return issue.city === choice.city && (!choice.state || !issue.state || issue.state === choice.state);
}

export function matchesScope(issue: GeoFields, level: "all" | GeoLevel, place: PlaceChoice | null) {
  if (place) return issueMatchesPlace(issue, place);
  if (level === "all") return true;
  return issue.geoLevel === level;
}

export function findPlace(catalog: PlaceChoice[], raw: string | null | undefined, level: "all" | GeoLevel = "all") {
  const text = raw?.trim() ?? "";
  if (!text) return null;
  const exact = catalog.find((place) => place.key === text);
  if (exact) return exact;
  const named = catalog.filter((place) => place.label === text || place.city === text || place.state === text || place.country === text);
  if (level !== "all") return named.find((place) => place.level === level) ?? null;
  return named.find((place) => place.level === "city") ?? named[0] ?? null;
}

export function problemHref(issue: { id: number; slug?: string | null }) {
  return `/problems/${issue.slug || issue.id}`;
}
