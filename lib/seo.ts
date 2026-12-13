import type { Metadata } from "next";
import { isHttpsPhoto } from "./photos";
import { eventWhen } from "./model";
import type { EventRec, Issue } from "./types";

export const SITE_URL = "https://solvinghardproblems.online";
export const SITE_NAME = "Solving Hard Problems";
export const SITE_SLOGAN = "Less outrage. More fixes.";
export const SITE_DESCRIPTION =
  "Search real local and national problems, compare ideas, and organize what works.";

const SUFFIX = ` · ${SITE_NAME}`;

export function clipMeta(text: string, max = 160) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[.,;:–—-]+$/u, "").trim()}…`;
}

export function absoluteUrl(path: string) {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function bareTitle(title: string) {
  return title.endsWith(SUFFIX) ? title.slice(0, -SUFFIX.length) : title;
}

export function queryHas(params: Record<string, string | string[] | undefined>, keys: string[]) {
  return keys.some((key) => {
    const value = params[key];
    if (Array.isArray(value)) return value.some((item) => item.trim());
    return Boolean(value?.trim());
  });
}

export function pageMetadata({
  title,
  description,
  path,
  noindex = false,
  image,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  image?: string | null;
  type?: "website" | "article";
}): Metadata {
  const bare = bareTitle(title);
  const full = bare === SITE_NAME ? SITE_NAME : `${bare}${SUFFIX}`;
  const canonical = absoluteUrl(path);
  const photo = image && isHttpsPhoto(image) ? image : "/opengraph-image";
  return {
    title: bare === SITE_NAME ? { absolute: SITE_NAME } : bare,
    description,
    alternates: { canonical },
    robots: noindex ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: {
      type,
      url: canonical,
      siteName: SITE_NAME,
      title: full,
      description,
      images: [{ url: photo, width: 1200, height: 630, alt: full }],
    },
    twitter: {
      card: "summary_large_image",
      title: full,
      description,
      images: [photo],
    },
  };
}

export function siteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        slogan: SITE_SLOGAN,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/problems?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function eventJsonLd(event: EventRec, issue?: Issue | null) {
  const start = eventWhen(event);
  if (Number.isNaN(start.getTime())) return null;
  const place = issue ? [issue.city, issue.state, issue.country].filter(Boolean).join(", ") : "";
  return {
    "@type": "Event",
    name: event.title,
    startDate: start.toISOString(),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: event.online
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    location: event.online
      ? { "@type": "VirtualLocation", url: event.joinUrl || `${SITE_URL}/meetings` }
      : { "@type": "Place", name: place || SITE_NAME, ...(place ? { address: place } : {}) },
    organizer: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    url: `${SITE_URL}/meetings?event=${event.id}`,
    ...(event.agenda?.trim() ? { description: clipMeta(event.agenda, 300) } : {}),
  };
}
