import { categoryName } from "./categories";
import { normalizeGeo, type GeoInput, type GeoLevel } from "./geo";

/**
 * Directory URLs:
 *   /topics
 *   /topics/environment
 *   /places
 *   /places/global
 *   /places/us
 *   /places/us/california
 *   /places/us/california/san-diego
 * Cross-filter with ?topic=environment or ?place=us/california/san-diego.
 * A state page adds ?cities=1 to include city-level problems.
 */

export type BrowsePlace = {
  level: GeoLevel;
  label: string;
  href: string;
  country: string | null;
  state: string | null;
  city: string | null;
};

export type CityNode = { place: BrowsePlace; count: number };
export type StateNode = { place: BrowsePlace; count: number; cities: CityNode[] };
export type CountryNode = { place: BrowsePlace; count: number; states: StateNode[] };
export type PlaceTree = { global: CityNode | null; countries: CountryNode[] };
export type TopicNode = { slug: string; label: string; href: string; count: number };

type GeoIssue = {
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
  category?: string;
};

const COUNTRY_SLUG: Record<string, string> = {
  "united states": "us",
  "united states of america": "us",
  usa: "us",
  us: "us",
  "united kingdom": "gb",
  uk: "gb",
  "great britain": "gb",
  canada: "ca",
  mexico: "mx",
  australia: "au",
  "new zealand": "nz",
  ireland: "ie",
  france: "fr",
  germany: "de",
  spain: "es",
  italy: "it",
  portugal: "pt",
  netherlands: "nl",
  belgium: "be",
  switzerland: "ch",
  austria: "at",
  sweden: "se",
  norway: "no",
  denmark: "dk",
  finland: "fi",
  poland: "pl",
  greece: "gr",
  india: "in",
  china: "cn",
  japan: "jp",
  "south korea": "kr",
  "republic of korea": "kr",
  brazil: "br",
  argentina: "ar",
  chile: "cl",
  colombia: "co",
  peru: "pe",
  "south africa": "za",
  nigeria: "ng",
  kenya: "ke",
  egypt: "eg",
  israel: "il",
  turkey: "tr",
  philippines: "ph",
  indonesia: "id",
  singapore: "sg",
  malaysia: "my",
  thailand: "th",
  vietnam: "vn",
  pakistan: "pk",
  bangladesh: "bd",
  ukraine: "ua",
  russia: "ru",
  taiwan: "tw",
  "hong kong": "hk",
  "costa rica": "cr",
  "puerto rico": "pr",
};

export function browseSlug(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function countrySlug(name: string) {
  const key = name.trim().toLowerCase().replace(/\./g, "");
  const slug = COUNTRY_SLUG[key] ?? browseSlug(name);
  if (!slug || slug === "global") return "";
  return slug;
}

export function topicHref(category: string) {
  const slug = browseSlug(categoryName(category));
  return slug ? `/topics/${slug}` : null;
}

export function placeHref(input: GeoInput) {
  const geo = normalizeGeo(input);
  if (geo.geoLevel === "global") return "/places/global";
  if (!geo.country) return null;
  const country = countrySlug(geo.country);
  if (!country) return null;
  if (geo.geoLevel === "country") return `/places/${country}`;
  if (!geo.state) return null;
  const state = browseSlug(geo.state);
  if (!state) return null;
  if (geo.geoLevel === "state") return `/places/${country}/${state}`;
  if (!geo.city) return null;
  const city = browseSlug(geo.city);
  if (!city) return null;
  return `/places/${country}/${state}/${city}`;
}

export function placeQuery(place: BrowsePlace) {
  return place.href.replace(/^\/places\//, "");
}

function preferred(values: Array<string | null | undefined>) {
  const counts = new Map<string, number>();
  for (const value of values) {
    const name = value?.trim();
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
}

type NameCount = { names: string[]; count: number };
type StateBucket = NameCount & { cities: Map<string, NameCount> };
type CountryBucket = NameCount & { states: Map<string, StateBucket> };

export function placeTree(issues: GeoIssue[]): PlaceTree {
  const countries = new Map<string, CountryBucket>();
  let globalCount = 0;
  for (const issue of issues) {
    if (issue.geoLevel === "global") {
      globalCount += 1;
      continue;
    }
    if (!issue.country || !countrySlug(issue.country)) continue;
    const cSlug = countrySlug(issue.country);
    const country = countries.get(cSlug) ?? { names: [], count: 0, states: new Map<string, StateBucket>() };
    country.names.push(issue.country);
    if (issue.geoLevel === "country") country.count += 1;
    countries.set(cSlug, country);
    if ((issue.geoLevel !== "state" && issue.geoLevel !== "city") || !issue.state || !browseSlug(issue.state)) continue;
    const sSlug = browseSlug(issue.state);
    const state = country.states.get(sSlug) ?? { names: [], count: 0, cities: new Map<string, NameCount>() };
    state.names.push(issue.state);
    if (issue.geoLevel === "state") state.count += 1;
    country.states.set(sSlug, state);
    if (issue.geoLevel !== "city" || !issue.city || !browseSlug(issue.city)) continue;
    const citySlug = browseSlug(issue.city);
    const city = state.cities.get(citySlug) ?? { names: [], count: 0 };
    city.names.push(issue.city);
    city.count += 1;
    state.cities.set(citySlug, city);
  }

  const countryNodes = [...countries.entries()]
    .map(([slug, bucket]) => {
      const countryName = preferred(bucket.names);
      const states = [...bucket.states.entries()]
        .map(([stateSlug, state]) => {
          const stateName = preferred(state.names);
          const cities = [...state.cities.entries()]
            .map(([citySlug, city]) => {
              const cityName = preferred(city.names);
              return {
                count: city.count,
                place: {
                  level: "city" as const,
                  label: cityName,
                  href: `/places/${slug}/${stateSlug}/${citySlug}`,
                  country: countryName,
                  state: stateName,
                  city: cityName,
                },
              };
            })
            .filter((city) => city.count > 0)
            .sort((a, b) => a.place.label.localeCompare(b.place.label));
          return {
            count: state.count,
            cities,
            place: {
              level: "state" as const,
              label: stateName,
              href: `/places/${slug}/${stateSlug}`,
              country: countryName,
              state: stateName,
              city: null,
            },
          };
        })
        .filter((state) => state.count > 0 || state.cities.length > 0)
        .sort((a, b) => a.place.label.localeCompare(b.place.label));
      return {
        count: bucket.count,
        states,
        place: {
          level: "country" as const,
          label: countryName,
          href: `/places/${slug}`,
          country: countryName,
          state: null,
          city: null,
        },
      };
    })
    .filter((country) => country.count > 0 || country.states.length > 0)
    .sort((a, b) => a.place.label.localeCompare(b.place.label));

  return {
    global: globalCount
      ? { count: globalCount, place: { level: "global", label: "Global", href: "/places/global", country: null, state: null, city: null } }
      : null,
    countries: countryNodes,
  };
}

export function resolvePlace(segments: string[], issues: GeoIssue[]): BrowsePlace | null {
  const parts = segments.map((part) => decodeURIComponent(part).toLowerCase()).filter(Boolean);
  if (!parts.length || parts.length > 3) return null;
  const tree = placeTree(issues);
  if (parts.length === 1 && parts[0] === "global") return tree.global?.place ?? null;
  const country = tree.countries.find((item) => item.place.href === `/places/${parts[0]}`);
  if (!country) return null;
  if (parts.length === 1) return country.place;
  const state = country.states.find((item) => item.place.href === `/places/${parts[0]}/${parts[1]}`);
  if (!state) return null;
  if (parts.length === 2) return state.place;
  return state.cities.find((item) => item.place.href === `/places/${parts[0]}/${parts[1]}/${parts[2]}`)?.place ?? null;
}

export function parsePlaceQuery(raw: string, issues: GeoIssue[]) {
  const text = raw.trim().replace(/^\/+/, "").replace(/^places\//, "");
  if (!text) return null;
  return resolvePlace(text.split(/[/:]/).filter(Boolean), issues);
}

export function issueInPlace(issue: GeoIssue, place: BrowsePlace, includeCities = false) {
  if (place.level === "global") return issue.geoLevel === "global";
  if (!issue.country || !place.country || countrySlug(issue.country) !== countrySlug(place.country)) return false;
  if (place.level === "country") return issue.geoLevel === "country";
  if (!issue.state || !place.state || browseSlug(issue.state) !== browseSlug(place.state)) return false;
  if (place.level === "state") {
    if (issue.geoLevel === "state") return true;
    return includeCities && issue.geoLevel === "city" && Boolean(issue.city);
  }
  return issue.geoLevel === "city" && Boolean(issue.city && place.city) && browseSlug(issue.city || "") === browseSlug(place.city || "");
}

export function topicTree(issues: Array<{ category: string }>): TopicNode[] {
  const groups = new Map<string, string[]>();
  for (const issue of issues) {
    const slug = browseSlug(categoryName(issue.category));
    if (!slug) continue;
    const names = groups.get(slug) ?? [];
    names.push(categoryName(issue.category));
    groups.set(slug, names);
  }
  return [...groups.entries()]
    .map(([slug, names]) => ({ slug, label: preferred(names), href: `/topics/${slug}`, count: names.length }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function findTopic(issues: Array<{ category: string }>, raw: string) {
  const slug = browseSlug(categoryName(raw));
  if (!slug) return null;
  return topicTree(issues).find((topic) => topic.slug === slug) ?? null;
}

export function issueInTopic(issue: { category: string }, slug: string) {
  return browseSlug(categoryName(issue.category)) === browseSlug(categoryName(slug.replace(/-/g, " ")));
}

function placePhrase(place: BrowsePlace) {
  if (place.level === "country" && /^(united|netherlands|philippines)\b/i.test(place.label)) return `the ${place.label}`;
  return place.label;
}

export function directoryTitle(input: { topic?: string | null; place?: BrowsePlace | null; index?: "topics" | "places" }) {
  if (input.index === "topics") return "Topics · Solving Hard Problems";
  if (input.index === "places") return "Places · Solving Hard Problems";
  const topic = input.topic?.trim();
  const place = input.place;
  if (topic && place?.level === "global") return `${topic} problems worldwide · Solving Hard Problems`;
  if (topic && place) return `${topic} problems in ${placePhrase(place)} · Solving Hard Problems`;
  if (topic) return `${topic} problems · Solving Hard Problems`;
  if (place?.level === "global") return "Global problems · Solving Hard Problems";
  if (place) return `Problems in ${placePhrase(place)} · Solving Hard Problems`;
  return "Solving Hard Problems";
}

export function hrefWith(path: string, query: Record<string, string | null | undefined | false>) {
  const parts = Object.entries(query)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${value.split("/").map((part) => encodeURIComponent(part)).join("/")}`);
  return parts.length ? `${path}?${parts.join("&")}` : path;
}
