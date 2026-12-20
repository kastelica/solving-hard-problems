import { generateStructured } from "@/lib/ai/source";
import { isHttpsPhoto } from "@/lib/photos";
import { sourceUrl } from "@/lib/automation/web";
import { probeImage } from "./probe";
import { createHash } from "node:crypto";
import { assembleQueries, imageQuerySchema, imageRankSchema, queryPrompt, queryTiers, rankPrompt, recordLocality, recordPlace, type QueryContext } from "@/lib/images/queries";
import { conflictingPlace, matchesTopic, shortCaption, topicTerms } from "@/lib/images/relevance";

export const IMAGE_USER_AGENT = "SolvingHardProblems/1.0 (https://solvinghardproblems.online; admin image finder)";
const MIN_WIDTH = 1000;
const MIN_ASPECT = 1.2;
const SEARCH_BUDGET_MS = 15000;
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const REJECT =
  /\b(logo|logos|wordmark|flag|flags|coat of arms|emblem|seal|seals|icon|icons|diagram|diagrams|schematic|flowchart|chart|charts|graph|graphs|infographic|infographics|map|maps|locator|svg|portrait|portraits|headshot|headshots|screenshot|screenshots|barcode|qr code|illustration|illustrations|drawing|drawings|painting|paintings|cartoon|cartoons|clipart|woodcut|etching|spline|dataset|histogram|scatter plot)\b/i;

const ARCHIVAL =
  /\b(postcard|postcards|modis|landsat|engraving|engravings|lithograph|lithographs|daguerreotype|stereograph|stereographs|manuscript|manuscripts|policy levers|impact pathway|time points)\b|\bsatellite\b|\bscans?\b|\bhistorical documents?\b|\be\.g\./i;

export type ImageCandidate = {
  id: string;
  url: string;
  thumb: string;
  width: number;
  height: number;
  credit: string;
  license: string;
  sourceUrl: string;
  provider: "wikimedia" | "openverse" | "unsplash" | "pexels" | "url";
  alt: string;
  photoId?: string;
  title?: string;
  /** Short label for the card. The credit line carries the photographer and license. */
  caption?: string;
  review?: "ai-reviewed" | "metadata-only";
};

export type Gathered = Omit<ImageCandidate, "id"> & { title: string; description: string };

type FindContext = QueryContext & { model?: string; attempt?: number; previousQueries?: string[]; query?: string; excludeUrls?: string[]; signal?: AbortSignal };

function hostOf(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Blocks link-local, loopback, and private targets before a server-side fetch. */
export function isFetchableHttps(value: string) {
  try { sourceUrl(value); return true; } catch { return false; }
}

export function rejectReason(input: { title: string; description?: string; categories?: string[]; mime?: string; width: number; height: number; url: string; keywords?: string; minWidth?: number }) {
  const mime = (input.mime || "").toLowerCase();
  const url = input.url.toLowerCase();
  const minWidth = input.minWidth ?? MIN_WIDTH;
  if (mime.includes("svg") || url.includes(".svg")) return "svg";
  if (mime && !ALLOWED_MIME.has(mime)) return "mime";
  if (!Number.isFinite(input.width) || input.width < minWidth) return "narrow";
  if (!Number.isFinite(input.height) || input.height <= 0 || input.width / input.height < MIN_ASPECT) return "not-landscape";
  const blob = [input.title, input.description || "", ...(input.categories || [])].join("\n");
  const keywords = input.keywords || "";
  if (REJECT.test(blob)) return "non-photo";
  if (ARCHIVAL.test(blob) && !ARCHIVAL.test(keywords)) return "archival";
  return null;
}

function stripHtml(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function metaValue(record: unknown, key: string) {
  if (!record || typeof record !== "object") return "";
  const entry = (record as Record<string, unknown>)[key];
  if (!entry || typeof entry !== "object") return "";
  const value = (entry as { value?: unknown }).value;
  return typeof value === "string" ? stripHtml(value) : "";
}

const searchCache = new Map<string, { expires: number; value: unknown }>();
const sourceCooldown = new Map<string, number>();
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function fetchJson(url: string, headers: Record<string, string>, signal?: AbortSignal, timeoutMs = 4500) {
  signal?.throwIfAborted();
  const key = createHash("sha256").update(url + JSON.stringify(headers)).digest("hex");
  const cached = searchCache.get(key);
  if (cached && cached.expires > Date.now()) return cloneJson(cached.value);
  const origin = new URL(url).origin;
  if ((sourceCooldown.get(origin) || 0) > Date.now()) throw new Error("rate limit cooldown");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { "user-agent": IMAGE_USER_AGENT, accept: "application/json", ...headers }, signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal });
    if (!response.ok) {
      if (response.status === 429) sourceCooldown.set(origin, Date.now() + 30000);
      const detail = await response.text().catch(() => "");
      throw new Error(`${response.status} ${detail.replace(/\s+/g, " ").slice(0, 100)}`.trim());
    }
    const payload = await response.json() as { error?: { code?: string; info?: string }; detail?: string };
    if (payload.error) {
      if (/too.busy|rate.?limit/i.test(`${payload.error.code} ${payload.error.info}`)) sourceCooldown.set(origin, Date.now() + 30000);
      throw new Error(`${payload.error.code || "Provider error"} ${payload.error.info || ""}`);
    }
    if (payload.detail) throw new Error(String(payload.detail).slice(0, 140));
    if (searchCache.size >= 64) searchCache.delete(searchCache.keys().next().value!);
    const stored = cloneJson(payload);
    searchCache.set(key, { expires: Date.now() + 10 * 60 * 1000, value: stored });
    return cloneJson(stored);
  } finally {
    clearTimeout(timer);
  }
}

export async function validateImageUrl(url: string, signal?: AbortSignal): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isFetchableHttps(url)) return { ok: false, reason: "url" };
  try {
    const result = await probeImage(url, signal ? AbortSignal.any([signal, AbortSignal.timeout(7000)]) : AbortSignal.timeout(7000));
    if (result.status !== 200 && result.status !== 206) return { ok: false, reason: `status ${result.status}` };
    if (!ALLOWED_MIME.has(result.type)) return { ok: false, reason: "type" };
    if (result.bytes > MAX_BYTES) return { ok: false, reason: "size" };
    return { ok: true };
  } catch { if (signal?.aborted) signal.throwIfAborted(); return { ok: false, reason: "unreachable" }; }
}

function tidyCredit(value: string) {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (/unknown author/i.test(text)) return "Unknown author";
  return text.slice(0, 180);
}

function fileLabel(title: string) {
  return title.replace(/^File:/i, "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_/g, " ").trim();
}

export async function searchWikimedia(query: string, keywords = "", signal?: AbortSignal): Promise<Gathered[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "12",
    prop: "imageinfo|categories",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1600",
    cllimit: "12",
  });
  const payload = (await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`, {}, signal)) as {
    query?: { pages?: unknown };
  };
  const pages = Array.isArray(payload.query?.pages) ? payload.query.pages : [];
  const found: Gathered[] = [];
  for (const page of pages) {
    if (!page || typeof page !== "object") continue;
    const record = page as {
      title?: string;
      imageinfo?: Record<string, unknown>[];
      categories?: { title?: string }[];
    };
    const info = record.imageinfo?.[0];
    if (!info) continue;
    const rawTitle = String(record.title || "");
    const title = fileLabel(rawTitle);
    const categories = (record.categories || []).map((item) => String(item.title || "").replace(/^Category:/, ""));
    const description = metaValue(info.extmetadata, "ImageDescription") || metaValue(info.extmetadata, "ObjectName");
    const mime = String(info.mime || "");
    const width = Number(info.width);
    const height = Number(info.height);
    const original = String(info.url || "");
    const thumb = String(info.thumburl || "");
    const thumbWidth = Number(info.thumbwidth);
    const thumbHeight = Number(info.thumbheight);
    if (rejectReason({ title, description, categories, mime, width, height, url: original, keywords })) continue;
    const useThumb = thumb && thumbWidth >= MIN_WIDTH && thumbHeight > 0 && thumbWidth / thumbHeight >= MIN_ASPECT;
    const url = useThumb ? thumb : original;
    const host = hostOf(url);
    if (!isFetchableHttps(url) || (host !== "upload.wikimedia.org" && host !== "thumb.wikimedia.org")) continue;
    const source = String(info.descriptionurl || "");
    found.push({
      url,
      thumb: useThumb ? thumb : url,
      width: useThumb ? thumbWidth : width,
      height: useThumb ? thumbHeight : height,
      credit: tidyCredit(metaValue(info.extmetadata, "Artist")) || "Wikimedia Commons",
      license: metaValue(info.extmetadata, "LicenseShortName").slice(0, 80),
      sourceUrl: isHttpsPhoto(source) ? source : `https://commons.wikimedia.org/wiki/${encodeURIComponent(rawTitle.replace(/ /g, "_"))}`,
      provider: "wikimedia",
      alt: (description || title).slice(0, 180),
      title,
      description: description.slice(0, 240),
    });
  }
  return found;
}

function unsplashKey() {
  return process.env.UNSPLASH_ACCESS_KEY?.trim() || "";
}

function pexelsKey() {
  return process.env.PEXELS_API_KEY?.trim() || "";
}

export function stockProviders() {
  return { unsplash: Boolean(unsplashKey()), pexels: Boolean(pexelsKey()) };
}

function openverseLicense(license: string, version: string) {
  const names: Record<string, string> = {
    by: "CC BY",
    "by-sa": "CC BY-SA",
    "by-nc": "CC BY-NC",
    "by-nd": "CC BY-ND",
    "by-nc-sa": "CC BY-NC-SA",
    "by-nc-nd": "CC BY-NC-ND",
    cc0: "CC0",
    pdm: "Public Domain",
  };
  const name = names[license] || license.toUpperCase();
  if (!version || license === "cc0" || license === "pdm") return name;
  return `${name} ${version}`;
}

export async function searchOpenverse(query: string, keywords = "", signal?: AbortSignal): Promise<Gathered[]> {
  const params = new URLSearchParams({
    q: query,
    page_size: "12",
    aspect_ratio: "wide",
    category: "photograph",
    mature: "false",
    filter_dead: "true",
  });
  const payload = (await fetchJson(`https://api.openverse.org/v1/images/?${params}`, {}, signal)) as { results?: Record<string, unknown>[]; detail?: unknown };
  if (payload.detail) throw new Error(String(payload.detail).replace(/\s+/g, " ").slice(0, 140));
  const found: Gathered[] = [];
  for (const photo of payload.results || []) {
    const url = String(photo.url || "");
    const thumb = String(photo.thumbnail || url);
    const width = Number(photo.width);
    const height = Number(photo.height);
    const title = String(photo.title || "");
    if (photo.category && photo.category !== "photograph") continue;
    if (rejectReason({ title, mime: "image/jpeg", width, height, url, keywords })) continue;
    if (!isFetchableHttps(url)) continue;
    const source = String(photo.foreign_landing_url || "");
    const license = openverseLicense(String(photo.license || ""), String(photo.license_version || ""));
    found.push({
      url,
      thumb: isFetchableHttps(thumb) ? thumb : url,
      width,
      height,
      credit: tidyCredit(String(photo.creator || "")) || "Openverse",
      license: license.slice(0, 80),
      sourceUrl: isHttpsPhoto(source) ? source : "https://openverse.org",
      provider: "openverse",
      alt: title.slice(0, 180) || query,
      title: title || query,
      description: title,
    });
  }
  return found;
}

export async function searchUnsplash(query: string, keywords = "", signal?: AbortSignal): Promise<Gathered[]> {
  const key = unsplashKey();
  if (!key) return [];
  const params = new URLSearchParams({ query, per_page: "8", orientation: "landscape", content_filter: "high" });
  const payload = (await fetchJson(`https://api.unsplash.com/search/photos?${params}`, { authorization: `Client-ID ${key}` }, signal)) as {
    results?: Record<string, unknown>[];
  };
  const found: Gathered[] = [];
  for (const photo of payload.results || []) {
    const urls = (photo.urls || {}) as Record<string, string>;
    const user = (photo.user || {}) as { name?: string; links?: { html?: string } };
    const links = (photo.links || {}) as { html?: string };
    const width = Number(photo.width);
    const height = Number(photo.height);
    const url = urls.full || urls.raw || "";
    const thumb = urls.small || urls.thumb || url;
    const title = String(photo.description || photo.alt_description || "");
    if (rejectReason({ title, mime: "image/jpeg", width, height, url, keywords })) continue;
    if (!isFetchableHttps(url) || !(hostOf(url) === "unsplash.com" || hostOf(url).endsWith(".unsplash.com"))) continue;
    const source = links.html || user.links?.html || "";
    found.push({
      url,
      thumb: isFetchableHttps(thumb) ? thumb : url,
      width,
      height,
      credit: (user.name || "Unsplash").slice(0, 180),
      license: "Unsplash License",
      sourceUrl: isHttpsPhoto(source) ? source : "https://unsplash.com",
      provider: "unsplash",
      alt: title.slice(0, 180) || query,
      title: title || query,
      description: String(photo.alt_description || ""),
      photoId: typeof photo.id === "string" ? photo.id : undefined,
    });
  }
  return found;
}

export async function searchPexels(query: string, keywords = "", signal?: AbortSignal): Promise<Gathered[]> {
  const key = pexelsKey();
  if (!key) return [];
  const params = new URLSearchParams({ query, per_page: "8", orientation: "landscape", size: "large" });
  const payload = (await fetchJson(`https://api.pexels.com/v1/search?${params}`, { authorization: key }, signal)) as {
    photos?: Record<string, unknown>[];
  };
  const found: Gathered[] = [];
  for (const photo of payload.photos || []) {
    const src = (photo.src || {}) as Record<string, string>;
    const width = Number(photo.width);
    const height = Number(photo.height);
    const url = src.large2x || src.original || src.large || "";
    const thumb = src.medium || src.small || url;
    const title = String(photo.alt || "");
    if (rejectReason({ title, mime: "image/jpeg", width, height, url, keywords })) continue;
    if (!isFetchableHttps(url) || !(hostOf(url) === "pexels.com" || hostOf(url).endsWith(".pexels.com"))) continue;
    const source = String(photo.url || "");
    found.push({
      url,
      thumb: isFetchableHttps(thumb) ? thumb : url,
      width,
      height,
      credit: String(photo.photographer || "Pexels").slice(0, 180),
      license: "Pexels License",
      sourceUrl: isHttpsPhoto(source) ? source : "https://www.pexels.com",
      provider: "pexels",
      alt: title.slice(0, 180) || query,
      title: title || query,
      description: title,
    });
  }
  return found;
}

async function mapPool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await run(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

function providerError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/429|rate.?limit|too.busy/i.test(message)) return "busy or rate limited; retry later";
  if (/abort|timeout|timed out/i.test(message) || (error instanceof Error && error.name === "AbortError")) return "timed out";
  if (/401|403|unauthori[sz]ed/i.test(message)) return "unavailable or access denied";
  return "temporarily unavailable";
}

export function interleaveProviders(batches: Gathered[][], limit = 24) {
  const result: Gathered[] = [];
  for (let i = 0; i < Math.max(0, ...batches.map(b => b.length)); i++) {
    for (const batch of batches) if (batch[i]) result.push(batch[i]);
    if (result.length >= limit) break;
  }
  return result.slice(0, limit);
}
async function searchProviders(query: string, keywords: string, notes: string[], signal?: AbortSignal) {
  const run = async (name: string, search: () => Promise<Gathered[]>) => {
    try { return await search(); }
    catch (error) { signal?.throwIfAborted(); notes.push(`${name}: ${providerError(error)}`); return [] as Gathered[]; }
  };
  const batches = await Promise.all([
    run("Wikimedia", () => searchWikimedia(query, keywords, signal)),
    run("Openverse", () => searchOpenverse(query, keywords, signal)),
    run("Unsplash", () => searchUnsplash(query, keywords, signal)),
    run("Pexels", () => searchPexels(query, keywords, signal)),
  ]);
  return interleaveProviders(batches);
}

export function imageKey(raw: string) {
  try {
    const url = new URL(raw); url.search = ""; url.hash = "";
    const host = url.hostname.toLowerCase();
    if (host === "thumb.wikimedia.org") url.hostname = "upload.wikimedia.org";
    if (url.hostname === "upload.wikimedia.org" && url.pathname.includes("/thumb/")) {
      const parts = url.pathname.replace("/thumb/", "/").split("/"); parts.pop(); url.pathname = parts.join("/");
    }
    const flickr = url.pathname.match(/\/(\d{6,})_[a-z0-9]+(?:_[a-z])?\.(?:jpe?g|png|webp|gif)$/i);
    if (host.endsWith("staticflickr.com") && flickr) return `flickr:${flickr[1]}`;
    const unsplash = url.pathname.match(/photo-(\d+-[A-Za-z0-9]+)/);
    if (host.endsWith("unsplash.com") && unsplash) return `unsplash:${unsplash[1]}`;
    return url.href;
  } catch { return raw; }
}
export function dedupeGathered(items: Gathered[]) {
  const seen = new Set<string>();
  return items.filter(item => { const key = imageKey(item.url); if (seen.has(key)) return false; seen.add(key); return true; });
}

function heuristicScore(item: Gathered, queries: string[]) {
  const blob = `${item.title} ${item.description}`.toLowerCase();
  let score = 0;
  for (const query of queries) {
    const phrase = query.toLowerCase();
    if (phrase && blob.includes(phrase)) score += 6;
    for (const word of phrase.split(" ")) {
      if (word.length >= 3 && new RegExp(`\\b${word.replace(/[^a-z0-9]/g, "")}s?\\b`, "i").test(blob)) score += 2;
    }
  }

  return score;
}

function byHeuristic(items: Gathered[], queries: string[], place = "") {
  const score = (item: Gathered) => {
    const base = heuristicScore(item, queries);
    const blob = `${item.title} ${item.description}`.toLowerCase();
    return base + (place && blob.includes(place.toLowerCase()) ? 5 : 0);
  };
  return [...items].sort((a, b) => score(b) - score(a) || b.width - a.width);
}

async function queriesFor(input: FindContext, notes: string[]) {
  const previous = input.previousQueries ?? [];
  const fallback = () => ({ queries: queryTiers(input, previous)[0], source: "fallback" as const });
  try {
    const output = await generateStructured(imageQuerySchema, queryPrompt(input, input.attempt || 1, previous), input.model,
      { signal: input.signal, timeoutMs: 5000 });
    const queries = assembleQueries(input, output.queries.map(item => item.query), previous);
    if (queries.length) return { queries, source: "model" as const };
  } catch { input.signal?.throwIfAborted(); notes.push("AI keyword planning unavailable; used topic-based search terms."); }
  return fallback();
}
async function rank(items: Gathered[], subject: string, model?: string, signal?: AbortSignal) {
  if (!items.length) return [];
  try {
    const labeled = items.map((item, index) => ({ id: `c${index + 1}`, title: item.title, description: item.description, provider: item.provider }));
    const output = await generateStructured(imageRankSchema, rankPrompt(subject, labeled), model, { signal, timeoutMs: 6500 });
    const order = new Map(output.picks.map((pick, index) => [pick.id, { index, keep: pick.keep }]));
    return items.map((item, index) => ({ item, pick: order.get(`c${index + 1}`) })).filter(row => row.pick?.keep === true)
      .sort((a, b) => (a.pick?.index ?? 99) - (b.pick?.index ?? 99)).map(row => row.item);
  } catch { signal?.throwIfAborted(); return null; }
}

function withIds(items: Gathered[]): ImageCandidate[] {
  return items.map((item, index) => {
    const caption = shortCaption(item.title, item.description) || shortCaption(item.description, item.title);
    return {
      id: `c${index + 1}`,
      url: item.url,
      thumb: item.thumb,
      width: item.width,
      height: item.height,
      credit: item.credit,
      license: item.license,
      sourceUrl: item.sourceUrl,
      provider: item.provider,
      alt: caption || item.title.slice(0, 90),
      photoId: item.photoId,
      title: caption || item.title.slice(0, 90),
      caption: caption || item.title.slice(0, 90),
    };
  });
}

function trustedImageHost(url: string) {
  const host = hostOf(url);
  return (
    host === "upload.wikimedia.org" ||
    host === "thumb.wikimedia.org" ||
    (host === "staticflickr.com" || host.endsWith(".staticflickr.com")) ||
    (host === "unsplash.com" || host.endsWith(".unsplash.com")) ||
    (host === "pexels.com" || host.endsWith(".pexels.com")) ||
    host === "api.openverse.org"
  );
}

async function confirmImages(items: Gathered[], signal?: AbortSignal) {
  const checked = await mapPool(items.slice(0, 12), 6, async (item) => {
    signal?.throwIfAborted();
    if (trustedImageHost(item.url)) return item;
    const result = await validateImageUrl(item.url, signal);
    return result.ok ? item : null;
  });
  return checked.filter((item): item is Gathered => item != null);
}

const searchDependencies = { plan: queriesFor, search: searchProviders, confirm: confirmImages, rank, now: Date.now };
export async function findImages(input: FindContext, dependencies = searchDependencies) {
  const notes: string[] = [];
  const started = dependencies.now();
  input.signal?.throwIfAborted();
  const exact = (input.query || "").replace(/\s+/g, " ").trim();
  const keywords = (input.keywords || "").trim();
  const tiers = exact ? [[exact]] : queryTiers(input, input.previousQueries ?? []);
  let source: "model" | "fallback" | "query" = exact ? "query" : "fallback";
  if (!exact) {
    const planned = await dependencies.plan(input, notes);
    if (planned.source === "model" && planned.queries.length) { tiers[0] = planned.queries.slice(0, 3); source = "model"; }
  }
  const locality = recordLocality(input);
  const placeContext = { ...input, locality };
  const onTopic = (item: Gathered, queries: string[]) => {
    const text = `${item.title}\n${item.description}`;
    return matchesTopic(text, queries, placeContext) && !conflictingPlace(text, placeContext);
  };
  const searched: string[] = [];
  let gathered: Gathered[] = [];
  for (const tier of tiers) {
    input.signal?.throwIfAborted();
    if (!tier.length) continue;
    if (gathered.filter(item => onTopic(item, searched)).length >= 8 || dependencies.now() - started > SEARCH_BUDGET_MS) break;
    const queries = tier.filter(query => topicTerms([query], placeContext).length > 0).slice(0, 3);
    if (!queries.length) continue;
    const batches = await Promise.all(queries.map(query => dependencies.search(query, keywords, notes, input.signal)));
    searched.push(...queries); gathered = dedupeGathered([...gathered, ...batches.flat()]);
  }
  if (!searched.length) return { candidates: [] as ImageCandidate[], queries: searched, querySource: source, notes: ["No good photo match for this topic and place."] };
  const excluded = new Set((input.excludeUrls || []).map(imageKey));
  const relevant = gathered.filter(item => onTopic(item, searched) && !excluded.has(imageKey(item.url)));
  const confirmed = await dependencies.confirm(byHeuristic(relevant, searched, recordPlace(input)), input.signal);
  const ordered = byHeuristic(confirmed, searched, recordPlace(input));
  const subject = JSON.stringify({ problem: input.title, question: input.question, place: [input.city, input.state, input.country].filter(Boolean).join(", "), editorKeywords: input.keywords, visualSubjects: searched });
  const ranked = ordered.length ? await dependencies.rank(ordered.slice(0, 12), subject, input.model, input.signal) : [];
  // An explicit rejection is not the same as a failed model call. Never re-add rejected photos.
  const chosen = (ranked === null ? ordered : ranked).slice(0, 8);
  if (ranked === null && ordered.length) notes.push("AI relevance review unavailable. These are keyword matches; check each photo before saving.");
  if (!chosen.length) notes.push(ordered.length ? "Photos were found, but none passed the topic relevance check." : "No good photo match for this topic and place.");
  return { candidates: withIds(chosen).map(item => ({ ...item, review: ranked === null ? "metadata-only" as const : "ai-reviewed" as const })), queries: searched, querySource: source, notes: [...new Set(notes)].slice(0, 12) };
}

export async function validatePastedUrl(raw: string): Promise<{ candidate: ImageCandidate } | { error: string }> {
  const url = raw.trim();
  if (!isFetchableHttps(url)) return { error: "Paste an https image URL." };
  const result = await validateImageUrl(url);
  if (!result.ok) return { error: "That URL did not return a JPEG, PNG, WebP, or GIF under 15 MB." };
  return {
    candidate: {
      id: "pasted",
      url,
      thumb: url,
      width: 0,
      height: 0,
      credit: "",
      license: "",
      sourceUrl: url,
      provider: "url",
      alt: "",
    },
  };
}

export async function trackUnsplashDownload(photoId: string) {
  const key = unsplashKey();
  if (!key || !/^[\w-]{1,80}$/.test(photoId)) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    await fetch(`https://api.unsplash.com/photos/${encodeURIComponent(photoId)}/download`, {
      headers: { authorization: `Client-ID ${key}`, "user-agent": IMAGE_USER_AGENT, "accept-version": "v1" },
      signal: controller.signal,
    });
  } catch {
    // Attribution tracking is best-effort. The hotlinked photo still credits the photographer.
  } finally {
    clearTimeout(timer);
  }
}

export type BulkProblem = FindContext & { id: string };

export async function findTopImages(problems: BulkProblem[], model?: string, search: typeof findImages = findImages) {
  const proposals: { id: string; candidate: ImageCandidate | null; candidates: ImageCandidate[]; queries: string[]; notes: string[]; querySource?: "model" | "fallback" | "query"; status: "ready" | "no_match" | "error" }[] = [];
  const claimed: string[] = [];
  for (const problem of problems.slice(0, 4)) {
    try {
      const result = await search({ ...problem, kind: "problem", model: problem.model || model, excludeUrls: [...(problem.excludeUrls || []), ...claimed] });
      for (const candidate of result.candidates) claimed.push(candidate.url);
      proposals.push({ id: problem.id, candidate: result.candidates[0] ?? null, ...result, status: result.candidates.length ? "ready" as const : result.notes.some(note => /^(Wikimedia|Openverse|Unsplash|Pexels):/.test(note)) ? "error" as const : "no_match" as const });
    } catch { problem.signal?.throwIfAborted(); proposals.push({ id: problem.id, candidate: null, candidates: [] as ImageCandidate[], queries: [] as string[], notes: ["This search could not finish. Retry this problem; other results are kept."], status: "error" as const }); }
  }
  const seen = new Set<string>();
  for (const proposal of proposals) {
    proposal.candidates = proposal.candidates.filter(candidate => {
      const key = imageKey(candidate.url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    proposal.candidate = proposal.candidates[0] ?? null;
    if (!proposal.candidates.length && proposal.status === "ready") {
      proposal.status = "no_match";
      proposal.notes = [...proposal.notes, "No good photo match for this topic and place."];
    }
  }
  return { proposals, notes: [...new Set(proposals.flatMap(p => p.notes))] };
}
