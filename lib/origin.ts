import { headers } from "next/headers";

const FALLBACK_ORIGIN = "https://solvinghardproblems.online";

export function originFrom(headerList: { get(name: string): string | null }) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  const host = (headerList.get("x-forwarded-host") || headerList.get("host") || "").split(",")[0].trim();
  if (host && /^[a-zA-Z0-9.:\[\]-]+$/.test(host)) {
    const forwarded = (headerList.get("x-forwarded-proto") || "").split(",")[0].trim();
    const proto = forwarded || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return configured || FALLBACK_ORIGIN;
}

export async function siteOrigin() {
  try {
    return originFrom(await headers());
  } catch {
    return process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || FALLBACK_ORIGIN;
  }
}
