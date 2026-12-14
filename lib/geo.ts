export const GEO_LEVELS = ["city", "state", "country", "global"] as const;
export type GeoLevel = (typeof GEO_LEVELS)[number];

export type GeoFields = {
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
};

export type GeoInput = {
  scope?: string | null;
  siteScope?: string | null;
  placeLabel?: string | null;
  regionDetail?: string | null;
  geoLevel?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
};

const US_STATES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

export function isGeoLevel(value: unknown): value is GeoLevel {
  return value === "city" || value === "state" || value === "country" || value === "global";
}

function blank(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text || null;
}

function mentions(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, "i").test(text);
}

function stateFromToken(token: string) {
  const stripped = token.replace(/\s+\d{5}(?:-\d{4})?$/, "").replace(/\s+/g, " ").trim();
  if (!stripped) return null;
  if (/^[A-Za-z]{2}$/.test(stripped)) return US_STATES[stripped.toUpperCase()] ?? null;
  return Object.values(US_STATES).find((name) => name.toLowerCase() === stripped.toLowerCase()) ?? null;
}

function parsePlace(blob: string): { city: string | null; state: string | null } | null {
  const parts = blob.split(/\s*,\s*/).map((part) => part.trim()).filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const state = stateFromToken(parts[index]);
    if (!state) continue;
    return { city: index > 0 ? parts[index - 1] : null, state };
  }
  if (mentions(blob, "seattle")) return { city: "Seattle", state: "Washington" };
  return null;
}

/** Map legacy scope / place text onto the four-level geography model. */
export function inferGeo(input: GeoInput): GeoFields {
  const levelKey = (input.scope?.trim() || input.siteScope?.trim() || "").toLowerCase();
  const blob = [input.placeLabel, input.regionDetail].map((value) => value?.trim() ?? "").filter(Boolean).join(" ");

  if (levelKey === "global" || levelKey === "topic only") {
    return { geoLevel: "global", city: null, state: null, country: null };
  }
  if (levelKey === "national") {
    return { geoLevel: "country", city: null, state: null, country: "United States" };
  }
  if (levelKey === "california") {
    return { geoLevel: "state", city: null, state: "California", country: "United States" };
  }
  if (levelKey === "san diego") {
    return { geoLevel: "city", city: "San Diego", state: "California", country: "United States" };
  }

  let parsed: { city: string | null; state: string | null } | null = null;
  for (const source of [input.placeLabel, input.regionDetail]) {
    const text = source?.trim();
    if (!text) continue;
    parsed = parsePlace(text);
    if (parsed) break;
  }

  if (parsed?.city) {
    const seattle = mentions(blob, "seattle");
    return {
      geoLevel: "city",
      city: seattle ? "Seattle" : parsed.city,
      state: seattle ? "Washington" : parsed.state,
      country: "United States",
    };
  }

  if (mentions(blob, "san diego")) {
    return { geoLevel: "city", city: "San Diego", state: "California", country: "United States" };
  }
  if (parsed?.state) {
    return { geoLevel: "state", city: null, state: parsed.state, country: "United States" };
  }
  if (mentions(blob, "seattle")) {
    return { geoLevel: "city", city: "Seattle", state: "Washington", country: "United States" };
  }
  return { geoLevel: "city", city: null, state: null, country: null };
}

/** Keep only the place fields that belong to a geography level. */
export function applyGeoLevel(
  level: GeoLevel,
  city: string | null | undefined,
  state: string | null | undefined,
  country: string | null | undefined,
): GeoFields {
  if (level === "global") return { geoLevel: "global", city: null, state: null, country: null };
  if (level === "country") return { geoLevel: "country", city: null, state: null, country: blank(country) };
  if (level === "state") return { geoLevel: "state", city: null, state: blank(state), country: blank(country) };
  return { geoLevel: "city", city: blank(city), state: blank(state), country: blank(country) };
}

export function normalizeGeo(input: GeoInput): GeoFields {
  const geo = isGeoLevel(input.geoLevel)
    ? { geoLevel: input.geoLevel, city: blank(input.city), state: blank(input.state), country: blank(input.country) }
    : inferGeo(input);
  return applyGeoLevel(geo.geoLevel, geo.city, geo.state, geo.country);
}

/** Place label that matches the geography columns used by filters, home, and the map. */
export function placeLabelFromGeo(geo: GeoFields): string {
  if (geo.geoLevel === "global") return "Global";
  if (geo.geoLevel === "country") return geo.country || "Country";
  if (geo.geoLevel === "state") return [geo.state, geo.country].filter(Boolean).join(", ") || "State";
  return [geo.city, geo.state, geo.country].filter(Boolean).join(", ") || "City";
}

/** City drafts may name a neighborhood. Other levels stay on the geography label. */
export function alignedPlaceLabel(geo: GeoFields, hint?: string | null): string {
  const composed = placeLabelFromGeo(geo);
  if (geo.geoLevel !== "city") return composed;
  const extra = hint?.trim() ?? "";
  if (!extra || extra.toLowerCase() === composed.toLowerCase()) return composed;
  if (!geo.city || extra.toLowerCase().includes(geo.city.toLowerCase())) return extra;
  return `${extra}, ${composed}`;
}

export function geoBadge(input: GeoInput): string {
  const geo = normalizeGeo(input);
  if (geo.geoLevel === "global") return "Global";
  if (geo.geoLevel === "city") return geo.city ? `${geo.city} · City` : "City";
  if (geo.geoLevel === "state") return geo.state ? `${geo.state} · State` : "State";
  return geo.country ? `${geo.country} · Country` : "Country";
}

const COUNTRY_NAMES: Record<string, string> = {
  us: "United States",
  usa: "United States",
  "u s": "United States",
  "u s a": "United States",
  "united states": "United States",
  "united states of america": "United States",
  ca: "Canada",
  can: "Canada",
  canada: "Canada",
  mx: "Mexico",
  mex: "Mexico",
  mexico: "Mexico",
  uk: "United Kingdom",
  gb: "United Kingdom",
  "u k": "United Kingdom",
  "great britain": "United Kingdom",
  "united kingdom": "United Kingdom",
};

function countryLookupKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Display name for a country: codes such as us/usa/ca become full names, everything else is title case. */
export function normalizeCountryName(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  const key = countryLookupKey(raw);
  if (!key) return null;
  if (COUNTRY_NAMES[key]) return COUNTRY_NAMES[key];
  return key
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Canonical US state names keep requested coverage aligned with existing places. */
export function normalizeStateName(value: string | null | undefined, country: string | null | undefined): string | null {
  const raw = blank(value);
  if (!raw) return null;
  return normalizeCountryName(country) === "United States" ? stateFromToken(raw) ?? raw : raw;
}

/** Scope stored with a sourced problem, taken from geography level rather than the place name. */
export function scopeFromGeoLevel(level: GeoLevel): "Local" | "State" | "National" | "Global" {
  if (level === "global") return "Global";
  if (level === "country") return "National";
  if (level === "state") return "State";
  return "Local";
}

export function legacyScope(geo: GeoFields): string {
  if (geo.geoLevel === "global") return "Global";
  if (geo.geoLevel === "country") return !geo.country || geo.country === "United States" ? "National" : geo.country;
  if (geo.geoLevel === "state") return geo.state === "California" ? "California" : geo.state || "Local";
  if (geo.city === "San Diego") return "San Diego";
  return "Local";
}

export function geoPrompt(geo: GeoFields): string {
  if (geo.geoLevel === "global") return "Global";
  if (geo.geoLevel === "country") return geo.country || "a country";
  if (geo.geoLevel === "state") return [geo.state, geo.country].filter(Boolean).join(", ") || "a state";
  return [geo.city, geo.state, geo.country].filter(Boolean).join(", ") || "a city";
}

export function matchesGeo(issue: GeoFields, level: "all" | GeoLevel, place: string, near = false) {
  if (near && issue.geoLevel !== "city") return false;
  if (!near && level !== "all" && issue.geoLevel !== level) return false;
  const wanted = place.trim();
  if (!wanted) return true;
  if (!near && level === "city") return issue.city === wanted;
  if (!near && level === "state") return issue.state === wanted;
  if (!near && level === "country") return issue.country === wanted;
  return issue.city === wanted || issue.state === wanted || issue.country === wanted;
}

export function placeGroups(issues: GeoFields[], level: "all" | GeoLevel) {
  const unique = (values: Array<string | null | undefined>) =>
    [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
  if (level === "global") return [];
  if (level === "city") return [{ label: "City", places: unique(issues.filter((issue) => issue.geoLevel === "city").map((issue) => issue.city)) }];
  if (level === "state") return [{ label: "State", places: unique(issues.filter((issue) => issue.geoLevel === "state").map((issue) => issue.state)) }];
  if (level === "country") return [{ label: "Country", places: unique(issues.filter((issue) => issue.geoLevel === "country").map((issue) => issue.country)) }];
  return [
    { label: "City", places: unique(issues.map((issue) => issue.city)) },
    { label: "State", places: unique(issues.map((issue) => issue.state)) },
    { label: "Country", places: unique(issues.map((issue) => issue.country)) },
  ].filter((group) => group.places.length);
}

export function readGeoQuery(geo: string | null, place: string | null, legacy: string | null) {
  if (legacy === "Saved") return { level: "all" as const, place: "", saved: true };
  if (isGeoLevel(geo)) return { level: geo, place: place ?? "", saved: false };
  if (legacy === "San Diego") return { level: "city" as const, place: "San Diego", saved: false };
  if (legacy === "Local") return { level: "city" as const, place: "", saved: false };
  if (legacy === "California") return { level: "state" as const, place: "California", saved: false };
  if (legacy === "National") return { level: "country" as const, place: "United States", saved: false };
  if (legacy === "Global" || legacy === "Topic only") return { level: "global" as const, place: "", saved: false };
  return { level: "all" as const, place: place ?? "", saved: false };
}

const STATE_ABBR: Record<string, string> = Object.fromEntries(Object.entries(US_STATES).map(([abbr, name]) => [name.toLowerCase(), abbr]));

export function stateAbbr(name: string | null | undefined) {
  const trimmed = name?.trim() ?? "";
  if (!trimmed) return null;
  if (/^[A-Za-z]{2}$/.test(trimmed) && US_STATES[trimmed.toUpperCase()]) return trimmed.toUpperCase();
  return STATE_ABBR[trimmed.toLowerCase()] ?? null;
}

export function formatCityPlace(city: string, state: string | null | undefined) {
  const abbr = stateAbbr(state);
  return abbr ? `${city}, ${abbr}` : city;
}

function foldPlace(value: string) {
  return value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

const GENERIC_PLACES = new Set([
  "nationwide",
  "statewide",
  "citywide",
  "countrywide",
  "global",
  "national",
  "local",
  "usa",
  "u s",
  "u s a",
  "us",
  "united states",
  "united states of america",
]);

/** A secondary place line, or null when it only repeats the badge. */
export function geoCaption(input: GeoInput): string | null {
  const geo = normalizeGeo(input);
  const names = [geo.city, geo.state, geo.country].filter((value): value is string => Boolean(value)).map(foldPlace);
  const repeats = (value: string) => {
    const text = foldPlace(value);
    if (!text || GENERIC_PLACES.has(text) || names.includes(text)) return true;
    let rest = ` ${text} `;
    for (const name of names) rest = rest.split(` ${name} `).join(" ");
    rest = rest.replace(/\b(ca|us|usa|city|state|country)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
    return rest.length === 0;
  };
  const region = input.regionDetail?.trim() ?? "";
  const place = input.placeLabel?.trim() ?? "";
  if (region && !repeats(region)) return region;
  if (place && !repeats(place)) return place;
  return null;
}
