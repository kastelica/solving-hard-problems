import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { publicAddress, sourceUrl } from "@/lib/automation/web";

/** Inspect image headers without downloading the photo. Validate and pin DNS on every redirect. */
export async function probeImage(value: string, signal: AbortSignal, method: "HEAD" | "GET" = "HEAD", redirects = 0): Promise<{ status: number; type: string; bytes: number }> {
  signal.throwIfAborted();
  const url = sourceUrl(value);
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(a => !publicAddress(a.address))) throw new Error("Private image addresses are blocked.");
  signal.throwIfAborted();
  const address = addresses[0];
  const result = await new Promise<{ status: number; location?: string; type: string; bytes: number }>((resolve, reject) => {
    const req = request(url, { method, signal, timeout: 5000, family: address.family,
      headers: { "user-agent": "SolvingHardProblems/1.0 (+https://solvinghardproblems.online)", accept: "image/*", ...(method === "GET" ? { range: "bytes=0-1023" } : {}) },
      lookup: ((_host: unknown, _options: unknown, cb: (error: null, ip: string, family: number) => void) => cb(null, address.address, address.family)) as never,
    }, response => {
      resolve({ status: response.statusCode || 0, location: response.headers.location,
        type: String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase(),
        bytes: Number(String(response.headers["content-range"] || "").match(/\/(\d+)\s*$/)?.[1] || response.headers["content-length"] || 0) });
      response.destroy();
    });
    req.on("error", reject); req.on("timeout", () => req.destroy(new Error("Image probe timed out."))); req.end();
  });
  if (result.status >= 300 && result.status < 400 && result.location) {
    if (redirects >= 3) throw new Error("Too many image redirects.");
    return probeImage(new URL(result.location, url).href, signal, method, redirects + 1);
  }
  if (method === "HEAD" && (result.status === 405 || result.status === 403 || result.status === 501 || !result.type.startsWith("image/"))) return probeImage(url.href, signal, "GET", redirects);
  return result;
}
