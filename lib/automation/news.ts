import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DAY } from "./policy";
import { plainText, readSource, sourceUrl } from "./web";

export const newsSourceSchema = z.object({ name: z.string().trim().min(2).max(120), url: z.string().max(2000), enabled: z.boolean(), targetId: z.string().min(1).max(500) });
export type FeedLead = { title: string; url: string; summary: string; publishedAt: string };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const array = (v: unknown): unknown[] => v == null ? [] : Array.isArray(v) ? v : [v];
const value = (v: unknown): string => typeof v === "string" || typeof v === "number" ? String(v) : String(obj(v)["#text"] ?? "");

export function articleUrl(raw: string, base: string) {
  const url = sourceUrl(new URL(raw, base).href);
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^(fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  return url.href;
}
export function parseFeed(xml: string, base: string, now = Date.now()): FeedLead[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Feeds with document entities are not supported.");
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", processEntities: false, parseTagValue: false, trimValues: true });
  const root = obj(parser.parse(xml));
  const rss = obj(obj(root.rss).channel);
  const atom = obj(root.feed);
  const rows = [...array(rss.item), ...array(atom.entry), ...array(obj(root["rdf:RDF"]).item)].slice(0, 100);
  const found = new Map<string, FeedLead>();
  for (const raw of rows) {
    const row = obj(raw);
    const links = array(row.link);
    const atomLink = links.map(obj).find(v => !v["@_rel"] || v["@_rel"] === "alternate");
    const rawLink = atomLink?.["@_href"] ? String(atomLink["@_href"]) : value(row.link);
    const title = plainText(value(row.title)).slice(0, 300);
    const date = Date.parse(value(row.pubDate ?? row.published ?? row.updated ?? row["dc:date"]));
    if (!title || !rawLink || !Number.isFinite(date) || now - date > 14 * DAY || date > now + DAY) continue;
    try {
      const url = articleUrl(rawLink, base);
      found.set(url, { title, url, summary: plainText(value(row.description ?? row.summary ?? row.content)).slice(0, 1600), publishedAt: new Date(date).toISOString() });
    } catch { /* Unsafe article URLs are never queued. */ }
  }
  return [...found.values()].slice(0, 20);
}

export function discoverFeed(html: string, base: string) {
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const attribute of match[0].matchAll(/([\w-]+)\s*=\s*["']([^"']*)["']/g)) attrs[attribute[1].toLowerCase()] = attribute[2];
    if (/alternate/i.test(attrs.rel ?? "") && /rss|atom/i.test(attrs.type ?? "") && attrs.href) {
      try { return sourceUrl(new URL(attrs.href.replace(/&amp;/g, "&"), base).href).href; } catch { /* continue */ }
    }
  }
  return null;
}

export async function refreshNews(db: ReturnType<SupabaseClient["schema"]>, signal: AbortSignal, notes: string[], force = false) {
  const settings = await db.from("automation_settings").select("news_enabled").eq("id", true).single();
  if (settings.error || !settings.data.news_enabled) return;
  const result = await db.from("news_sources").select("*").eq("enabled", true).order("last_checked_at", { nullsFirst: true }).limit(5);
  if (result.error) throw new Error("News source tables are not ready. Apply migration shp_011_ai_brain.sql.");
  for (const source of result.data ?? []) {
    signal.throwIfAborted();
    if (!force && source.last_checked_at && Date.now() - Date.parse(source.last_checked_at) < 3_600_000) continue;
    try {
      let page = await readSource(source.feed_url || source.url, signal);
      let feedUrl = source.feed_url || source.url;
      if (!/^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed|rdf:RDF)\b/i.test(page.html)) {
        const discovered = discoverFeed(page.html, page.url);
        if (!discovered) throw new Error("No RSS or Atom feed found. Add the outlet's direct feed URL.");
        page = await readSource(discovered, signal); feedUrl = page.url;
      }
      const leads = parseFeed(page.html, page.url);
      if (leads.length) {
        const saved = await db.from("news_articles").upsert(leads.map(lead => ({ source_id: source.id, url: lead.url, title: lead.title, summary: lead.summary, published_at: lead.publishedAt })), { onConflict: "source_id,url", ignoreDuplicates: true });
        if (saved.error) throw new Error("Could not queue the feed's headlines.");
      }
      const saved = await db.from("news_sources").update({ feed_url: feedUrl, last_checked_at: new Date().toISOString(), last_error: null }).eq("id", source.id);
      if (saved.error) throw new Error("Could not record the feed check.");
      notes.push(`Checked ${source.name}: ${leads.length} recent dated headlines considered.`);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 240) : "Feed could not be read.";
      await db.from("news_sources").update({ last_checked_at: new Date().toISOString(), last_error: message }).eq("id", source.id);
      notes.push(`News source ${source.name} could not be refreshed.`);
      if (signal.aborted) break;
    }
  }
}
