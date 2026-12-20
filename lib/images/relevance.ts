import type { QueryContext } from "./queries";

/** Words that describe a scene but not a problem's subject. Matching only these is not relevance. */
const SCENE = new Set([
  "street", "streets", "neighborhood", "neighbourhood", "city", "cities", "building", "buildings",
  "road", "roads", "view", "photo", "image", "area", "scene", "outdoor", "outdoors", "people",
  "person", "household", "households", "resident", "residents", "community", "access", "assistance",
  "support", "works", "getting", "finding", "qualify", "that", "this", "with", "from", "have",
  "near", "daily", "useful", "public", "lines", "line", "store", "stores", "sign", "signs",
]);

const US_STATES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware",
  "florida", "georgia", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky",
  "louisiana", "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi",
  "missouri", "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico",
  "new york", "north carolina", "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania",
  "rhode island", "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont",
  "virginia", "washington", "west virginia", "wisconsin", "wyoming", "district of columbia",
];

const CITIES = [
  "chicago", "boston", "seattle", "portland", "austin", "denver", "miami", "atlanta", "philadelphia",
  "houston", "dallas", "phoenix", "detroit", "minneapolis", "baltimore", "oakland", "sacramento",
  "san francisco", "los angeles", "new york", "san diego", "san jose", "santa clara", "havana",
  "london", "paris", "tokyo", "beijing", "mumbai", "cairo", "lagos", "mexico city", "toronto",
  "vancouver", "montreal", "sydney", "melbourne", "berlin", "rome", "madrid", "barcelona",
  "amsterdam", "taipei", "seoul", "singapore", "dubai", "johannesburg", "nairobi", "lima",
  "bogota", "santiago", "buenos aires", "rio de janeiro", "sao paulo", "taichung", "new orleans",
];

const COUNTRIES = [
  "cuba", "mexico", "canada", "china", "india", "france", "germany", "spain", "italy", "japan",
  "brazil", "argentina", "australia", "united kingdom", "england", "scotland", "wales", "ireland",
  "russia", "ukraine", "nigeria", "kenya", "egypt", "south africa", "new zealand", "philippines",
  "indonesia", "vietnam", "thailand", "korea", "iran", "iraq", "pakistan", "bangladesh", "colombia",
  "peru", "chile", "venezuela", "poland", "netherlands", "belgium", "sweden", "norway", "finland",
  "portugal", "greece", "turkey", "israel", "taiwan", "singapore", "nicaragua", "guatemala", "honduras", "costa rica", "panama", "jamaica", "haiti",
];

export type PlaceContext = QueryContext & { locality?: string | null };

function hasPhrase(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

/** True when text contains the word or a simple plural/singular form. */
export function wordHit(text: string, word: string) {
  const bare = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (bare.length < 3) return false;
  const forms = new Set([bare, `${bare}s`]);
  if (bare.endsWith("ies") && bare.length > 4) forms.add(`${bare.slice(0, -3)}y`);
  if (bare.endsWith("es") && bare.length > 4) forms.add(bare.slice(0, -2));
  if (bare.endsWith("s") && bare.length > 4) forms.add(bare.slice(0, -1));
  if (bare.endsWith("y") && bare.length > 4) forms.add(`${bare.slice(0, -1)}ies`);
  return [...forms].some((form) => hasPhrase(text, form));
}

function placeWords(input: PlaceContext) {
  return new Set(
    [input.city, input.state, input.country, input.locality]
      .flatMap((value) => (value || "").toLowerCase().split(/[^a-z0-9]+/))
      .filter((word) => word.length > 2),
  );
}

/** Concrete subject words from the search terms. Place names and scene words do not count. */
export function topicTerms(queries: string[], input: PlaceContext = {}) {
  const places = placeWords(input);
  const terms: string[] = [];
  for (const query of queries) {
    for (const raw of query.toLowerCase().split(/[^a-z0-9]+/)) {
      if (raw.length < 3 || places.has(raw) || SCENE.has(raw)) continue;
      terms.push(raw);
    }
  }
  return [...new Set(terms)];
}

export function matchesTopic(text: string, queries: string[], input: PlaceContext = {}) {
  const terms = topicTerms(queries, input);
  if (!terms.length) return false;
  return terms.some((term) => wordHit(text, term));
}

function homeCountry(country: string) {
  return country.toLowerCase();
}

function namedPlaceConflict(text: string, input: PlaceContext) {
  const home = [input.city, input.state, input.country, input.locality].filter(Boolean).join(" ").toLowerCase();
  if (!input.city && input.geoLevel !== "city") return false;
  const trailing = text.match(/\s[-–—]\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,2})\s*$/);
  const located = text.match(/\bin\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,2})\b/);
  const leading = text.split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?]+$/, "").trim() || "";
  const leadingWords = leading.split(/\s+/).filter(Boolean);
  const hints = [
    trailing?.[1] || "",
    located?.[1] || "",
    leadingWords.length === 1 && /^[A-Z]/.test(leadingWords[0]) ? leading : "",
  ];
  return hints.some((hint) => {
    const name = hint.toLowerCase().replace(/\./g, "").trim();
    if (!name || name.length < 4 || /^(grocery|groceries|food|power|water|hospital|school|house|houses|store|market|bank|meter|clinic|apartment|housing)$/.test(name)) return false;
    if (home.includes(name)) return false;
    return true;
  });
}

/** A named city, state, or country that is not the record's place. Missing place text is not a conflict. */
export function conflictingPlace(text: string, input: PlaceContext) {
  const country = homeCountry(input.country || "");
  const state = (input.state || "").toLowerCase();
  const city = (input.city || "").toLowerCase();
  const unitedStates = !country || /united states|\busa\b|u\.s\./.test(country);
  let blob = text.toLowerCase();
  if (unitedStates) blob = blob.replace(/\bnew mexico\b/g, " ");
  if (country) {
    for (const name of COUNTRIES) {
      if (country.includes(name)) continue;
      if (hasPhrase(blob, name)) return true;
    }
  }
  const specific = Boolean(city) || input.geoLevel === "city" || input.geoLevel === "state";
  if (specific && state && unitedStates) {
    for (const name of US_STATES) {
      if (state.includes(name) || name.includes(state)) continue;
      if (hasPhrase(blob, name)) return true;
    }
  }
  if (city && !city.includes("washington") && /\bwashington,\s*d\.?\s*c\.?\b|\bdistrict of columbia\b/.test(blob)) return true;
  if (city) {
    for (const name of CITIES) {
      if (city.includes(name) || name.includes(city)) continue;
      if (state && (state.includes(name) || name.includes(state))) continue;
      if (hasPhrase(blob, name)) return true;
    }
  }
  return namedPlaceConflict(text, input);
}

/** A short caption for the card. Credits stay on the credit line; bilingual dumps are not the caption. */
export function shortCaption(title: string, description = "") {
  const source = `${title || ""}`.trim() || description || "";
  const plain = source
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ");
  const firstLanguage = plain.split(/\s+\|\s+/)[0] || plain;
  const cleaned = firstLanguage
    .replace(/\([^)]*\)/g, " ")
    .replace(/^not sure[,:\s-]*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = cleaned.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  let sentence = sentences[0] || cleaned;
  if (sentences.length > 1 && sentence.split(/\s+/).filter(Boolean).length <= 2) sentence = `${sentence.replace(/[.!?]+$/, "")}. ${sentences[1]}`;
  sentence = sentence.replace(/\bDSC[_-]?\d+\w*/gi, " ").replace(/[_ ]?\d{6,}[_ ]?\d*/g, " ");
  sentence = sentence.replace(/[,:;.\s]+$/, "").replace(/\s+/g, " ").trim();
  let text = sentence.split(/\s+/).filter(Boolean).slice(0, 12).join(" ");
  if (text.length > 90) text = text.slice(0, 90).replace(/\s+\S*$/, "").trim();
  return text.length >= 3 ? text : "";
}
