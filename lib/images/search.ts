import { generateStructured } from "@/lib/ai/source";
import { isHttpsPhoto } from "@/lib/photos";
import { bulkPrompt, concreteQueries, imageBulkSchema, imageQuerySchema, imageRankSchema, queryPrompt, rankPrompt, type QueryContext } from "@/lib/images/queries";

export const IMAGE_USER_AGENT = "SolvingHardProblems/1.0 (https://solvinghardproblems.online; admin image finder)";
const MIN_WIDTH = 1200;
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const REJECT =
  /\b(logo|logos|wordmark|flag|flags|coat of arms|emblem|seal|seals|icon|icons|diagram|diagrams|schematic|flowchart|chart|charts|graph|graphs|infographic|infographics|map|maps|locator|svg|portrait|portraits|headshot|headshots|screenshot|screenshots|barcode|qr code)\b/i;

export type ImageCandidate = {
  id: string;
  url: string;
  thumb: string;
  width: number;
  height: number;
  credit: string;
  license: string;
  sourceUrl: string;
  provider: "wikimedia" | "unsplash" | "pexels" | "url";
  alt: string;
  photoId?: string;
};

export type Gathered = Omit<ImageCandidate, "id"> & { title: string; description: string };

type FindContext = QueryContext & { model?: string; attempt?: number };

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

export function rejectReason(input: { title: string; description?: string; categories?: string[]; mime?: string; width: number; height: number; url: string }) {
  const mime = (input.mime || "").toLowerCase();
  const url = input.url.toLowerCase();
  if (mime.includes("svg") || url.includes(".svg")) return "svg";
  if (mime && !ALLOWED_MIME.has(mime)) return "mime";
  if (!Number.isFinite(input.width) || input.width < MIN_WIDTH) return "narrow";
  if (!Number.isFinite(input.height) || input.height <= 0 || input.width <= input.height) return "not-landscape";
  const blob = [input.title, input.description || "", ...(input.categories || [])].join("\n");
  if (REJECT.test(blob)) return "non-photo";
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

async function fetchJson(url: string, headers: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { headers: { "user-agent": IMAGE_USER_AGENT, accept: "application/json", ...headers }, signal: controller.signal });
    if (!response.ok) throw new Error(`${response.status}`);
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

export async function searchWikimedia(query: string): Promise<Gathered[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "20",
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
    if (rejectReason({ title, description, categories, mime, width, height, url: original })) continue;
    const useThumb = thumb && thumbWidth >= MIN_WIDTH && thumbWidth > thumbHeight;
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

export async function searchUnsplash(query: string): Promise<Gathered[]> {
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
    if (rejectReason({ title, mime: "image/jpeg", width, height, url })) continue;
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

export async function searchPexels(query: string): Promise<Gathered[]> {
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
    if (rejectReason({ title, mime: "image/jpeg", width, height, url })) continue;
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

async function queriesFor(input: FindContext, notes: string[]) {
  const fallback = concreteQueries(input);
  try {
    const output = await generateStructured(imageQuerySchema, queryPrompt(input, input.attempt || 1), input.model);
    const fromModel = output.queries.map((item) => item.query.replace(/\s+/g, " ").trim()).filter((query) => query.length >= 3 && query.length <= 120);
    const merged = [...fromModel, ...fallback];
    const seen = new Set<string>();
    const queries: string[] = [];
    for (const query of merged) {
      const key = query.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      queries.push(query);
      if (queries.length === 4) break;
    }
    if (fromModel.length) return { queries, source: "model" as const };
  } catch (error) {
    notes.push(error instanceof Error ? error.message : "The model could not write search queries.");
  }
  return { queries: fallback, source: "fallback" as const };
}

async function collect(queries: string[], perQuery: number, notes: string[]) {
  const gathered: Gathered[] = [];
  const seen = new Set<string>();
  for (const query of queries) {
    const batches = await Promise.all([
      searchWikimedia(query).catch((error: unknown) => {
        notes.push(`Wikimedia: ${error instanceof Error ? error.message : "search failed"}`);
        return [] as Gathered[];
      }),
      searchUnsplash(query).catch(() => [] as Gathered[]),
      searchPexels(query).catch(() => [] as Gathered[]),
    ]);
    for (const item of batches.flat().slice(0, perQuery)) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      gathered.push(item);
    }
  }
  return gathered;
}

async function keepValid(items: Gathered[], limit: number) {
  const checked = await mapPool(items.slice(0, 16), 4, async (item) => {
    const result = await validateImageUrl(item.url);
    return result.ok ? item : null;
  });
  return checked.filter((item): item is Gathered => item != null).slice(0, limit);
}

async function rank(items: Gathered[], subject: string, model?: string) {
  if (items.length <= 6) return items;
  try {
    const labeled = items.map((item, index) => ({
      id: `c${index + 1}`,
      title: item.title,
      description: item.description,
      provider: item.provider,
    }));
    const output = await generateStructured(imageRankSchema, rankPrompt(subject, labeled), model);
    const order = new Map(output.picks.map((pick, index) => [pick.id, { index, keep: pick.keep }]));
    const rows = items.map((item, index) => ({ item, pick: order.get(`c${index + 1}`) }));
    const kept = rows.filter((row) => row.pick?.keep !== false);
    kept.sort((a, b) => (a.pick?.index ?? 99) - (b.pick?.index ?? 99));
    const pool = kept.length >= 4 ? kept.map((row) => row.item) : items;
    return pool.slice(0, 8);
  } catch {
    return items.slice(0, 8);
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

export async function findImages(input: FindContext) {
  const notes: string[] = [];
  const { queries, source } = await queriesFor(input, notes);
  if (!queries.length) return { candidates: [] as ImageCandidate[], queries, querySource: source, notes: ["Add a title or a place to search."] };
  const gathered = await collect(queries, 6, notes);
  const tokens = [...new Set(queries.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 5))];
  const focused = gathered.filter((item) => {
    const blob = `${item.title} ${item.description}`.toLowerCase();
    return tokens.some((token) => blob.includes(token));
  });
  const valid = await keepValid(focused.length >= 6 ? focused : gathered, 12);
  const subject = [input.title, input.city, input.state, input.country].filter(Boolean).join(", ");
  const ranked = await rank(valid, subject, input.model);
  return { candidates: withIds(ranked).slice(0, 8), queries, querySource: source, notes };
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
    const gathered = await collect([query], 4, notes);
    const valid = await keepValid(gathered, 1);
    const candidate = valid[0] ? withIds(valid)[0] : null;
    return { id: problem.id, candidate };
  });
  return { proposals, notes };
}
