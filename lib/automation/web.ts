import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";

export type SourcePage = { url: string; title: string; text: string; html: string; checkedAt: string };

export function publicAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2))))
      || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
      || (a === 203 && b === 0 && c === 113));
  }
  // Only globally routed IPv6 unicast. Excludes mapped IPv4, NAT64, loopback,
  // unique-local, link-local, documentation and multicast address ranges.
  if (isIP(address) === 6) return /^[23][0-9a-f]{3}:/i.test(address) && !/^(2001:(?:db8|0|2|10|20):|2002:)/i.test(address);
  return false;
}

export function sourceUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new Error("Sources must use public HTTPS URLs.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost" || (isIP(host) && !publicAddress(host))) throw new Error("Private source addresses are blocked.");
  url.hash = "";
  return url;
}

export function plainText(html: string) {
  return html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&(rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/gi, (_, name: string) => ({ rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" })[name.toLowerCase()] || " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => parseInt(n, 16) < 0x110000 ? String.fromCodePoint(parseInt(n, 16)) : " ")
    .replace(/&#(\d+);/g, (_, n) => Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : " ")
    .replace(/\s+/g, " ").trim();
}

/** Prefer the publisher's article over menus, subscription copy and related headlines. */
export function readableSourceText(html: string) {
  const clean = html.replace(/<(nav|aside|footer|form)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const articles = [...clean.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)]
    .map(match => plainText(match[1])).sort((a, b) => b.length - a.length);
  if (articles[0]?.length >= 350) return articles[0];
  const main = clean.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  return main && plainText(main[1]).length >= 350 ? plainText(main[1]) : plainText(clean);
}

/** Resolve, validate, then pin the HTTPS connection to the checked public IP.
 * Redirects repeat the checks. DNS rebinding cannot bypass the lookup guard. */
export async function readSource(value: string, signal?: AbortSignal, redirects = 0): Promise<SourcePage> {
  signal?.throwIfAborted();
  const url = sourceUrl(value);
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(a => !publicAddress(a.address))) throw new Error("Source DNS includes a private address.");
  const address = addresses[0];
  const response = await new Promise<{ status: number; location?: string; type: string; body: string }>((resolve, reject) => {
    const req = request(url, {
      method: "GET", signal, timeout: 8000, family: address.family,
      headers: { "user-agent": "SHP-Content-Research/1.0 (+https://solvinghardproblems.online)", accept: "text/html,application/ld+json,application/json,application/rss+xml,application/atom+xml,text/xml,text/plain", "accept-encoding": "identity" },
      lookup: ((_host: unknown, _options: unknown, cb: (error: null, ip: string, family: number) => void) => cb(null, address.address, address.family)) as never,
    }, res => {
      const type = String(res.headers["content-type"] ?? "");
      if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) {
        res.resume(); resolve({ status: res.statusCode!, location: res.headers.location, type, body: "" }); return;
      }
      if (!/text\/(html|plain|xml)|application\/(ld\+json|json|xhtml\+xml|rss\+xml|atom\+xml|xml)/i.test(type)) { res.destroy(); reject(new Error("Source is not a readable web page or feed.")); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1_500_000) { res.destroy(new Error("Source exceeds the research size limit.")); return; }
        chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode ?? 0, type, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("timeout", () => req.destroy(new Error("Source timed out.")));
    req.on("error", reject);
    req.end();
  });
  if (response.location && response.status >= 300 && response.status < 400) {
    if (redirects >= 3) throw new Error("Too many source redirects.");
    return readSource(new URL(response.location, url).href, signal, redirects + 1);
  }
  if (response.status !== 200) throw new Error(`Source returned HTTP ${response.status}.`);
  const text = /text\/html|xhtml/i.test(response.type) ? readableSourceText(response.body) : plainText(response.body);
  if (text.length < 100) throw new Error("Source has too little readable content.");
  return { url: url.href, title: plainText(response.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? url.hostname), text: text.slice(0, 36_000), html: response.body, checkedAt: new Date().toISOString() };
}

type Json = Record<string, unknown>;
function object(value: unknown): Json { return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {}; }
function text(value: unknown) { return typeof value === "string" ? plainText(value).trim() : ""; }
function https(value: unknown) { try { return sourceUrl(String(value)).href; } catch { return null; } }

export type VerifiedEvent = {
  title: string; startsAt: string; agenda: string; sourceUrl: string; organizerName: string; organizerUrl: string;
  online: boolean; joinUrl: string | null; venue: string; city: string; state: string;
  latitude: number | null; longitude: number | null; checkedAt: string;
};

/** A public event must carry machine-readable organizer, time and venue data.
 * Unstructured search snippets alone never become published calendar entries. */
export function eventsFromPage(page: SourcePage, now: number): VerifiedEvent[] {
  const nodes: Json[] = [];
  function walk(value: unknown, depth = 0) {
    if (depth > 20) return;
    if (Array.isArray(value)) { value.slice(0, 200).forEach(v => walk(v, depth + 1)); return; }
    if (!value || typeof value !== "object") return;
    const row = object(value);
    const types = [row["@type"]].flat();
    if (types.some(t => typeof t === "string" && /(?:^|\/)Event$/.test(t))) nodes.push(row);
    Object.values(row).forEach(v => walk(v, depth + 1));
  }
  for (const match of page.html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(match[1])); } catch { /* malformed structured data is not evidence */ }
  }
  if (page.html.trim().startsWith("{")) { try { walk(JSON.parse(page.html)); } catch { /* not JSON */ } }
  const found: VerifiedEvent[] = [];
  for (const row of nodes) {
    const title = text(row.name);
    const start = text(row.startDate);
    const when = Date.parse(start);
    if (!title || title.length > 180 || !/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(start) || !Number.isFinite(when) || when <= now + 3_600_000 || when > now + 90 * 86_400_000) continue;
    if (/Cancelled|Postponed|Rescheduled/i.test(String(row.eventStatus))) continue;
    const organizer = object(Array.isArray(row.organizer) ? row.organizer[0] : row.organizer);
    const organizerName = text(organizer.name);
    const organizerUrl = https(organizer.url);
    if (!organizerName || !organizerUrl) continue;
    const location = object(Array.isArray(row.location) ? row.location[0] : row.location);
    const address = object(location.address);
    const online = String(location["@type"]).includes("VirtualLocation") || String(row.eventAttendanceMode).includes("OnlineEventAttendanceMode");
    const joinUrl = online ? https(location.url) : null;
    const venue = [text(location.name), text(address.streetAddress), text(address.addressLocality), text(address.addressRegion)].filter(Boolean).join(", ");
    if ((online && !joinUrl) || (!online && (!text(location.name) || !text(address.addressLocality)))) continue;
    const geo = object(location.geo);
    const lat = geo.latitude == null ? NaN : Number(geo.latitude);
    const lng = geo.longitude == null ? NaN : Number(geo.longitude);
    found.push({ title, startsAt: new Date(when).toISOString(), agenda: text(row.description).slice(0, 4000), sourceUrl: page.url,
      organizerName, organizerUrl, online, joinUrl, venue, city: text(address.addressLocality), state: text(address.addressRegion),
      latitude: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null, longitude: Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
      checkedAt: page.checkedAt });
  }
  return found;
}
