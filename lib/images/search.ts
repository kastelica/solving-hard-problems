import { generateStructured } from "@/lib/ai/source";
import { isHttpsPhoto } from "@/lib/photos";
import { assembleQueries, bulkPrompt, concreteQueries, imageBulkSchema, imageQuerySchema, imageRankSchema, queryPrompt, queryTiers, rankPrompt, type QueryContext } from "@/lib/images/queries";

export const IMAGE_USER_AGENT = "SolvingHardProblems/1.0 (https://solvinghardproblems.online; admin image finder)";
const MIN_WIDTH = 1000;
const MIN_ASPECT = 1.2;
const SEARCH_BUDGET_MS = 9000;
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
};

export type Gathered = Omit<ImageCandidate, "id"> & { title: string; description: string };

type FindContext = QueryContext & { model?: string; attempt?: number; previousQueries?: string[]; query?: string };

function hostOf(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Blocks link-local, loopback, and private targets before a server-side fetch. */
export function isFetchableHttps(value: string) {
  if (!isHttpsPhoto(value)) return false;
  const host = hostOf(value);
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (host === "169.254.169.254" || host === "metadata.google.internal") return false;
  if (/^(10\.|127\.|0\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) return false;
  if (host.includes(":") || host.startsWith("[")) return false;
  return true;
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

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { "user-agent": IMAGE_USER_AGENT, accept: "application/json", ...headers }, signal: controller.signal });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`${response.status} ${detail.replace(/\s+/g, " ").slice(0, 100)}`.trim());
    }
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export async function validateImageUrl(url: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isFetchableHttps(url)) return { ok: false, reason: "url" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    let response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": IMAGE_USER_AGENT, accept: "image/*" },
    });
    const headType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (response.status === 405 || response.status === 403 || response.status === 501 || !headType.startsWith("image/")) {
      response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: { "user-agent": IMAGE_USER_AGENT, accept: "image/*", range: "bytes=0-1023" },
      });
    }
    if (!isFetchableHttps(response.url || url)) return { ok: false, reason: "redirect" };
    if (response.status !== 200 && response.status !== 206) return { ok: false, reason: `status ${response.status}` };
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/") || type.includes("svg") || !ALLOWED_MIME.has(type)) return { ok: false, reason: type || "type" };
    const length = Number(response.headers.get("content-length") || "");
    const total = Number(response.headers.get("content-range")?.match(/\/(\d+)\s*$/)?.[1] || "");
    const bytes = Number.isFinite(total) && total > 0 ? total : length;
    if (Number.isFinite(bytes) && bytes > MAX_BYTES) return { ok: false, reason: "size" };
    return { ok: true };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
    void controller.abort();
  }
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

export async function searchWikimedia(query: string, keywords = ""): Promise<Gathered[]> {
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
  const payload = (await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`, {})) as {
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

export async function searchOpenverse(query: string, keywords = ""): Promise<Gathered[]> {
  const params = new URLSearchParams({
    q: query,
    page_size: "12",
    aspect_ratio: "wide",
    category: "photograph",
    mature: "false",
  });
  const payload = (await fetchJson(`https://api.openverse.org/v1/images/?${params}`, {})) as { results?: Record<string, unknown>[]; detail?: unknown };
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

export async function searchUnsplash(query: string, keywords = ""): Promise<Gathered[]> {
  const key = unsplashKey();
  if (!key) return [];
  const params = new URLSearchParams({ query, per_page: "8", orientation: "landscape", content_filter: "high" });
  const payload = (await fetchJson(`https://api.unsplash.com/search/photos?${params}`, { authorization: `Client-ID ${key}` })) as {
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
    if (!isFetchableHttps(url) || !hostOf(url).endsWith("unsplash.com")) continue;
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

export async function searchPexels(query: string, keywords = ""): Promise<Gathered[]> {
  const key = pexelsKey();
  if (!key) return [];
  const params = new URLSearchParams({ query, per_page: "8", orientation: "landscape", size: "large" });
  const payload = (await fetchJson(`https://api.pexels.com/v1/search?${params}`, { authorization: key })) as {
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
    if (!isFetchableHttps(url) || !hostOf(url).endsWith("pexels.com")) continue;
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
  if (error instanceof Error && error.name === "AbortError") return "timed out";
  return error instanceof Error ? error.message : "search failed";
}

async function searchProviders(query: string, keywords: string, notes: string[]) {
  const run = async (name: string, search: () => Promise<Gathered[]>) => {
    try {
      return await search();
    } catch (error) {
      notes.push(`${name}: ${providerError(error)}`);
      return [] as Gathered[];
    }
  };
  const batches = await Promise.all([
    run("Wikimedia", () => searchWikimedia(query, keywords)),
    run("Openverse", () => searchOpenverse(query, keywords)),
    run("Unsplash", () => searchUnsplash(query, keywords)),
    run("Pexels", () => searchPexels(query, keywords)),
  ]);
  return batches.flat().slice(0, 8);
}

function dedupeGathered(items: Gathered[]) {
  const seen = new Set<string>();
  const unique: Gathered[] = [];
  for (const item of items) {
    const url = item.url.split("?")[0];
    const title = (item.description || item.title).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
    if (seen.has(url) || (title && seen.has(`t:${title}`))) continue;
    seen.add(url);
    if (title) seen.add(`t:${title}`);
    unique.push(item);
  }
  return unique;
}

function heuristicScore(item: Gathered, queries: string[]) {
  const blob = `${item.title} ${item.description}`.toLowerCase();
  let score = 0;
  for (const query of queries) {
    const phrase = query.toLowerCase();
    if (phrase && blob.includes(phrase)) score += 6;
    for (const word of phrase.split(" ")) {
      if (word.length >= 4 && blob.includes(word)) score += 2;
    }
  }
  if (item.width >= 1600) score += 1;
  return score;
}

function byHeuristic(items: Gathered[], queries: string[]) {
  return [...items].sort((a, b) => heuristicScore(b, queries) - heuristicScore(a, queries) || b.width - a.width);
}

async function queriesFor(input: FindContext, notes: string[]) {
  const previous = input.previousQueries ?? [];
  const fallback = () => ({ queries: queryTiers(input, previous).flat(), source: "fallback" as const });
  try {
    const output = await Promise.race([
      generateStructured(imageQuerySchema, queryPrompt(input, input.attempt || 1, previous), input.model),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("query model timed out")), 2500)),
    ]);
    const fromModel = output.queries.map((item) => item.query);
    const queries = assembleQueries(input, fromModel, previous);
    if (queries.length) return { queries, source: fromModel.length ? ("model" as const) : ("fallback" as const) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message && !/AI Gateway is not connected/i.test(message)) notes.push(message);
  }
  return fallback();
}

async function rank(items: Gathered[], subject: string, model?: string) {
  if (!items.length) return null;
  try {
    const labeled = items.map((item, index) => ({
      id: `c${index + 1}`,
      title: item.title,
      description: item.description,
      provider: item.provider,
    }));
    const output = await Promise.race([
      generateStructured(imageRankSchema, rankPrompt(subject, labeled), model),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("rank timed out")), 3000)),
    ]);
    const order = new Map(output.picks.map((pick, index) => [pick.id, { index, keep: pick.keep }]));
    const kept = items
      .map((item, index) => ({ item, pick: order.get(`c${index + 1}`) }))
      .filter((row) => row.pick?.keep === true);
    kept.sort((a, b) => (a.pick?.index ?? 99) - (b.pick?.index ?? 99));
    return kept.map((row) => row.item);
  } catch {
    return null;
  }
}

function withIds(items: Gathered[]): ImageCandidate[] {
  return items.map((item, index) => ({
    id: `c${index + 1}`,
    url: item.url,
    thumb: item.thumb,
    width: item.width,
    height: item.height,
    credit: item.credit,
    license: item.license,
    sourceUrl: item.sourceUrl,
    provider: item.provider,
    alt: item.alt,
    photoId: item.photoId,
  }));
}

function trustedImageHost(url: string) {
  const host = hostOf(url);
  return (
    host === "upload.wikimedia.org" ||
    host === "thumb.wikimedia.org" ||
    host.endsWith("staticflickr.com") ||
    host.endsWith("unsplash.com") ||
    host.endsWith("pexels.com") ||
    host === "api.openverse.org"
  );
}

async function confirmImages(items: Gathered[]) {
  const checked = await mapPool(items.slice(0, 12), 6, async (item) => {
    if (trustedImageHost(item.url)) return item;
    const result = await validateImageUrl(item.url);
    return result.ok ? item : null;
  });
  return checked.filter((item): item is Gathered => item != null);
}

export async function findImages(input: FindContext) {
  const notes: string[] = [];
  const started = Date.now();
  const exact = (input.query || "").replace(/\s+/g, " ").trim();
  const keywords = (input.keywords || "").trim();
  const tiers = exact ? [[exact]] : queryTiers(input, input.previousQueries ?? []);
  let source: "model" | "fallback" | "query" = exact ? "query" : "fallback";
  if (!exact) {
    const planned = await queriesFor(input, notes);
    if (planned.source === "model" && planned.queries.length) {
      tiers[0] = planned.queries;
      source = "model";
    }
  }
  const searched: string[] = [];
  let gathered: Gathered[] = [];
  for (const tier of tiers) {
    if (!tier.length) continue;
    if (gathered.length >= 6 || Date.now() - started > SEARCH_BUDGET_MS) break;
    const batches = await Promise.all(tier.map((query) => searchProviders(query, keywords, notes)));
    searched.push(...tier);
    gathered = dedupeGathered([...gathered, ...batches.flat()]);
  }
  if (!searched.length) return { candidates: [] as ImageCandidate[], queries: searched, querySource: source, notes: ["Add a title or keywords to search."] };
  const confirmed = await confirmImages(gathered);
  const ordered = byHeuristic(confirmed, searched);
  const subject = [input.keywords, input.title, input.question].filter(Boolean).join(". ");
  const ranked = ordered.length && Date.now() - started < SEARCH_BUDGET_MS ? await rank(ordered.slice(0, 12), subject, input.model) : null;
  const chosen = ranked && ranked.length ? dedupeGathered([...ranked, ...ordered]).slice(0, 8) : ordered.slice(0, 8);
  if (!chosen.length) notes.push("Every photo source returned no usable image.");
  return { candidates: withIds(chosen), queries: searched, querySource: source, notes };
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

export async function findTopImages(problems: BulkProblem[], model?: string) {
  const slice = problems.slice(0, 4);
  const notes: string[] = [];
  let queries = new Map<string, string>();
  try {
    const output = await generateStructured(
      imageBulkSchema,
      bulkPrompt(
        slice.map((problem) => ({
          id: problem.id,
          title: problem.title || "",
          place: [problem.city, problem.state, problem.country].filter(Boolean).join(", "),
          category: problem.category || "",
        })),
      ),
      model,
    );
    queries = new Map(output.items.map((item) => [item.id, item.query.replace(/\s+/g, " ").trim()]));
  } catch (error) {
    notes.push(error instanceof Error ? error.message : "The model could not write search queries.");
  }
  const proposals = await mapPool(slice, 2, async (problem) => {
    const query = queries.get(problem.id) || concreteQueries(problem)[0] || "";
    if (!query) return { id: problem.id, candidate: null as ImageCandidate | null };
    const gathered = await searchProviders(query, problem.keywords || "", notes);
    const valid = await confirmImages(byHeuristic(dedupeGathered(gathered), [query]));
    const candidate = valid[0] ? withIds(valid)[0] : null;
    return { id: problem.id, candidate };
  });
  return { proposals, notes };
}
