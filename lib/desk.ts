import { geoCaption, isGeoLevel, legacyScope, type GeoLevel } from "./geo";
import { isHttpsPhoto } from "./photos";
import { supabaseAdmin } from "./repository";

export type OutreachStatus = "researching" | "drafted" | "contacted" | "replied" | "partnered";
export type PromoStatus = "draft" | "scheduled" | "published";
export type PromoPlatform = "x" | "reddit" | "linkedin" | "instagram" | "nextdoor";

export type IssueOption = { id: number; title: string; slug: string | null; scope: string; summary: string | null; question: string };

export type OutreachTarget = {
  id: number;
  name: string;
  category: string;
  scope: string | null;
  contact: string | null;
  status: OutreachStatus;
  notes: string | null;
  issueId: number | null;
};

export type PromoPost = {
  id: number;
  platform: PromoPlatform;
  body: string;
  linkUrl: string | null;
  status: PromoStatus;
  issueId: number | null;
};

const ISSUE_CURATION_COLUMNS =
  "id, title, scope, site_scope, place_label, region_detail, question, featured, featured_rank, image_url, image_alt, image_credit, geo_level, city, state, country";

function shp() {
  const client = supabaseAdmin();
  if (!client) return null;
  return client.schema("shp");
}

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return slug || "problem";
}

export async function overviewCounts() {
  const db = shp();
  const empty = {
    configured: false,
    problems: { city: 0, state: 0, country: 0, global: 0, total: 0 },
    locations: 0,
    edges: 0,
    profiles: 0,
    outreach: 0,
    promo: 0,
  };
  if (!db) return empty;
  const [issues, locations, edges, profiles, outreach, promo] = await Promise.all([
    db.from("issues").select("geo_level, scope, site_scope"),
    db.from("locations").select("id", { count: "exact", head: true }),
    db.from("edges").select("id", { count: "exact", head: true }),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("outreach_targets").select("id", { count: "exact", head: true }),
    db.from("promo_posts").select("id", { count: "exact", head: true }),
  ]);
  let issueRows: Array<{ geo_level?: string | null; scope?: string | null; site_scope?: string | null }> = issues.data ?? [];
  if (issues.error) {
    const fallback = await db.from("issues").select("scope, site_scope");
    issueRows = fallback.data ?? [];
  }
  const problems = { city: 0, state: 0, country: 0, global: 0, total: 0 };
  for (const row of issueRows) {
    const level = isGeoLevel(row.geo_level) ? row.geo_level : row.scope === "Global" ? "global" : row.scope === "National" ? "country" : row.scope === "California" ? "state" : "city";
    problems.total += 1;
    problems[level] += 1;
  }
  return {
    configured: true,
    problems,
    locations: locations.count ?? 0,
    edges: edges.count ?? 0,
    profiles: profiles.count ?? 0,
    outreach: outreach.count ?? 0,
    promo: promo.count ?? 0,
  };
}

export type IssueCuration = {
  id: number;
  title: string;
  scope: string;
  siteScope: string | null;
  placeLabel: string | null;
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
  question: string;
  featured: boolean;
  featuredRank: number | null;
  imageUrl: string | null;
  imageAlt: string | null;
  imageCredit: string | null;
};

export async function listIssueCuration(): Promise<{ configured: boolean; issues: IssueCuration[]; error: string | null }> {
  const db = shp();
  if (!db) return { configured: false, issues: [], error: null };
  const { data, error } = await db
    .from("issues")
    .select(ISSUE_CURATION_COLUMNS)
    .order("title");
  if (error) return { configured: true, issues: [], error: error.message };
  return {
    configured: true,
    error: null,
    issues: (data ?? []).map((row) => curationFromRow(row)),
  };
}

function cleanText(value: unknown, max: number) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (text.length > max) return new Error(`Keep this under ${max} characters.`);
  return text;
}

export async function updateIssueCuration(id: number, body: Record<string, unknown>) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const row: Record<string, unknown> = {};
  if ("featured" in body) {
    if (typeof body.featured !== "boolean") return { saved: false as const, error: "Featured must be on or off." };
    row.featured = body.featured;
  }
  if ("featuredRank" in body) {
    if (body.featuredRank == null || body.featuredRank === "") row.featured_rank = null;
    else {
      const rank = Number(body.featuredRank);
      if (!Number.isInteger(rank) || rank < 1 || rank > 6) return { saved: false as const, error: "Featured rank is a number from 1 to 6." };
      row.featured_rank = rank;
    }
  }
  if ("imageUrl" in body) {
    const url = cleanText(body.imageUrl, 2000);
    if (url instanceof Error) return { saved: false as const, error: url.message };
    if (url && !isHttpsPhoto(url)) return { saved: false as const, error: "Image URL must be an https link." };
    row.image_url = url;
  }
  if ("imageAlt" in body) {
    const alt = cleanText(body.imageAlt, 300);
    if (alt instanceof Error) return { saved: false as const, error: alt.message };
    row.image_alt = alt;
  }
  if ("imageCredit" in body) {
    const credit = cleanText(body.imageCredit, 300);
    if (credit instanceof Error) return { saved: false as const, error: credit.message };
    row.image_credit = credit;
  }
  if ("geoLevel" in body) {
    if (!isGeoLevel(body.geoLevel)) return { saved: false as const, error: "Geography level must be city, state, country, or global." };
    row.geo_level = body.geoLevel;
  }
  if ("city" in body) {
    const city = cleanText(body.city, 120);
    if (city instanceof Error) return { saved: false as const, error: city.message };
    row.city = city;
  }
  if ("state" in body) {
    const state = cleanText(body.state, 120);
    if (state instanceof Error) return { saved: false as const, error: state.message };
    row.state = state;
  }
  if ("country" in body) {
    const country = cleanText(body.country, 120);
    if (country instanceof Error) return { saved: false as const, error: country.message };
    row.country = country;
  }
  if (isGeoLevel(row.geo_level)) {
    const scope = legacyScope({
      geoLevel: row.geo_level,
      city: typeof row.city === "string" ? row.city : null,
      state: typeof row.state === "string" ? row.state : null,
      country: typeof row.country === "string" ? row.country : null,
    });
    row.scope = scope;
    row.site_scope = scope;
  }
  if (!Object.keys(row).length) return { saved: false as const, error: "Nothing to save." };
  const { data, error } = await db.from("issues").update(row).eq("id", id).select(ISSUE_CURATION_COLUMNS).maybeSingle();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Problem not found." };
  return { saved: true as const, issue: curationFromRow(data) };
}

function curationFromRow(row: Record<string, unknown>): IssueCuration {
  return {
    id: Number(row.id),
    title: String(row.title),
    scope: String(row.scope ?? ""),
    siteScope: (row.site_scope as string | null) ?? null,
    placeLabel: geoCaption({
      scope: String(row.scope ?? ""),
      siteScope: (row.site_scope as string | null) ?? null,
      placeLabel: (row.place_label as string | null) ?? null,
      regionDetail: (row.region_detail as string | null) ?? null,
      geoLevel: isGeoLevel(row.geo_level) ? row.geo_level : null,
      city: (row.city as string | null) ?? null,
      state: (row.state as string | null) ?? null,
      country: (row.country as string | null) ?? null,
    }),
    geoLevel: isGeoLevel(row.geo_level) ? row.geo_level : "city",
    city: (row.city as string | null) ?? null,
    state: (row.state as string | null) ?? null,
    country: (row.country as string | null) ?? null,
    question: String(row.question ?? ""),
    featured: row.featured === true,
    featuredRank: row.featured_rank == null ? null : Number(row.featured_rank),
    imageUrl: (row.image_url as string | null) ?? null,
    imageAlt: (row.image_alt as string | null) ?? null,
    imageCredit: (row.image_credit as string | null) ?? null,
  };
}

const DISCUSSION_KIND: Record<string, number> = { Message: 0, Question: 0, Evidence: 1, Concern: 2, Action: 4 };

export async function saveSourcedEvent(input: {
  issueId: number;
  title: string;
  agenda: string;
  format: number;
  startsAt: string;
  venue: string;
  city: string;
  online: boolean;
  joinUrl: string;
  latitude: number | null;
  longitude: number | null;
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const title = input.title.trim();
  if (!title) return { saved: false as const, error: "Add a meeting title." };
  const issueId = Number(input.issueId);
  if (!Number.isInteger(issueId)) return { saved: false as const, error: "Pick a problem." };
  const when = new Date(input.startsAt);
  if (Number.isNaN(when.getTime())) return { saved: false as const, error: "Set a real date and time." };
  const format = Math.min(3, Math.max(0, Math.round(Number(input.format))));
  const today = new Date();
  const dayOffset = Math.round((Date.UTC(when.getFullYear(), when.getMonth(), when.getDate()) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
  const place = [input.venue.trim(), input.city.trim()].filter(Boolean).join(", ");
  const agenda = [input.agenda.trim(), !input.online && place ? `Place: ${place}` : ""].filter(Boolean).join("\n\n");
  const { data, error } = await db
    .from("events")
    .insert({
      title,
      format,
      starts_at: when.toISOString(),
      day_offset: dayOffset,
      hour: when.getHours(),
      minute: when.getMinutes(),
      issue_id: issueId,
      agenda: agenda || null,
      online: Boolean(input.online),
      join_url: input.online && input.joinUrl.trim() ? input.joinUrl.trim() : null,
      illustrative: false,
    })
    .select("id")
    .single();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the meeting." };
  const id = Number(data.id);
  const lat = finiteCoord(input.latitude, -90, 90);
  const lng = finiteCoord(input.longitude, -180, 180);
  if (lat != null && lng != null) {
    await db.from("locations").upsert({ id: `m${id}`, label: place || title, lat, lng, kind: "meeting" });
  }
  return { saved: true as const, id };
}

export async function saveSourcedDiscussion(input: { issueId: number; body: string; type: string; placeLabel: string }) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const body = input.body.trim();
  if (!body) return { saved: false as const, error: "The post is empty." };
  const issueId = Number(input.issueId);
  if (!Number.isInteger(issueId)) return { saved: false as const, error: "Pick a problem." };
  const type = DISCUSSION_KIND[input.type] != null ? input.type : "Message";
  const { data, error } = await db.from("posts").insert({ issue_id: issueId, kind: DISCUSSION_KIND[type], author: "Desk", body, example: false }).select("id").single();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the post." };
  const id = Number(data.id);
  const meta = await db.from("chat_meta").insert({
    post_id: id,
    type,
    resolved: false,
    example: false,
    parent_post_id: null,
    place_id: null,
    place_label: input.placeLabel.trim() || null,
  });
  if (meta.error) return { saved: false as const, error: meta.error.message };
  return { saved: true as const, id };
}

export async function listIssues(): Promise<IssueOption[]> {
  const db = shp();
  if (!db) return [];
  const { data } = await db.from("issues").select("id, title, slug, scope, summary, question").order("title");
  return (data ?? []).map((row) => ({
    id: Number(row.id),
    title: String(row.title),
    slug: (row.slug as string | null) ?? null,
    scope: String(row.scope),
    summary: (row.summary as string | null) ?? null,
    question: String(row.question ?? ""),
  }));
}

export async function saveSourcedProblem(input: {
  scope?: string;
  geoLevel?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  title: string;
  summary: string;
  question: string;
  category: string;
  stakes: string;
  rootCauses: string;
  placeLabel: string;
  latitude: number | null;
  longitude: number | null;
  relatedSlugs: string[];
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const geo = {
    geoLevel: isGeoLevel(input.geoLevel) ? input.geoLevel : input.scope === "Global" ? "global" : input.scope === "National" ? "country" : input.scope === "California" ? "state" : "city",
    city: input.city?.trim() || null,
    state: input.state?.trim() || null,
    country: input.country?.trim() || null,
  } as const;
  const scope = legacyScope(geo);
  let slug = slugify(input.title);
  const { data: taken } = await db.from("issues").select("slug").ilike("slug", `${slug}%`);
  const used = new Set((taken ?? []).map((row) => String(row.slug)));
  if (used.has(slug)) {
    let n = 2;
    while (used.has(`${slug}-${n}`)) n += 1;
    slug = `${slug}-${n}`;
  }
  const lat = finiteCoord(input.latitude, -90, 90);
  const lng = finiteCoord(input.longitude, -180, 180);
  const { data, error } = await db
    .from("issues")
    .insert({
      slug,
      status: "published",
      scope,
      site_scope: scope,
      category: input.category || "Community",
      title: input.title,
      question: input.question || input.title,
      summary: input.summary,
      why_now: input.stakes,
      root_causes: input.rootCauses,
      place_label: input.placeLabel || null,
      geo_level: geo.geoLevel,
      city: geo.city,
      state: geo.state,
      country: geo.country,
      latitude: lat,
      longitude: lng,
      related_slugs: input.relatedSlugs.filter(Boolean),
      illustrative: false,
    })
    .select("id, slug")
    .single();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the problem." };
  const id = Number(data.id);
  if (lat != null && lng != null) {
    await db.from("locations").upsert({ id: `p${id}`, label: input.placeLabel || input.title, lat, lng, kind: "problem" });
  }
  const slugs = input.relatedSlugs.map((item) => item.trim()).filter(Boolean);
  if (slugs.length) {
    const { data: related } = await db.from("issues").select("id, slug").in("slug", slugs);
    for (const row of related ?? []) {
      const other = Number(row.id);
      if (other === id) continue;
      await db.from("edges").upsert({ from_issue: id, to_issue: other, reason: "Related problem" }, { onConflict: "from_issue,to_issue" });
    }
  }
  return { saved: true as const, id, slug: String(data.slug) };
}

export async function saveSourcedIdea(input: { issueId: number; body: string; metric: string; risk: string }) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const { data: post, error } = await db
    .from("posts")
    .insert({ issue_id: input.issueId, kind: 3, author: "Desk", body: input.body, example: false })
    .select("id")
    .single();
  if (error || !post) return { saved: false as const, error: error?.message ?? "Could not save the idea." };
  const postId = Number(post.id);
  const { error: planError } = await db.from("plans").insert({
    post_id: postId,
    stage: 0,
    metric: input.metric || null,
    risk: input.risk || null,
    sample: false,
    targets: [input.issueId],
    sources: [],
    notes: [],
    unmapped: false,
  });
  if (planError) return { saved: false as const, error: planError.message };
  return { saved: true as const, id: postId };
}

export async function saveSourcedLocation(input: { label: string; latitude: number; longitude: number; issueId?: number | null }) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const lat = finiteCoord(input.latitude, -90, 90);
  const lng = finiteCoord(input.longitude, -180, 180);
  if (lat == null || lng == null) return { saved: false as const, error: "That place needs real coordinates." };
  const id = `loc-${slugify(input.label)}-${Math.random().toString(36).slice(2, 7)}`;
  const { error } = await db.from("locations").insert({
    id,
    label: input.label,
    lat,
    lng,
    kind: input.issueId ? "problem" : "custom",
  });
  if (error) return { saved: false as const, error: error.message };
  return { saved: true as const, id };
}

function finiteCoord(value: number | null | undefined, min: number, max: number) {
  if (value == null || !Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

export async function listOutreach(): Promise<OutreachTarget[]> {
  const db = shp();
  if (!db) return [];
  const { data } = await db.from("outreach_targets").select("*").order("updated_at", { ascending: false });
  return (data ?? []).map(mapOutreach);
}

export async function saveOutreach(input: {
  id?: number;
  name: string;
  category: string;
  scope?: string | null;
  contact?: string | null;
  status?: OutreachStatus;
  notes?: string | null;
  issueId?: number | null;
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const row = {
    name: input.name.trim(),
    category: input.category.trim() || "local community",
    scope: input.scope || null,
    contact: input.contact || null,
    status: input.status || "researching",
    notes: input.notes || null,
    issue_id: input.issueId || null,
    updated_at: new Date().toISOString(),
  };
  if (!row.name) return { saved: false as const, error: "Name the person or organization." };
  const query = input.id ? db.from("outreach_targets").update(row).eq("id", input.id).select("*").single() : db.from("outreach_targets").insert(row).select("*").single();
  const { data, error } = await query;
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the target." };
  return { saved: true as const, target: mapOutreach(data) };
}

export async function deleteOutreach(id: number) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const { error } = await db.from("outreach_targets").delete().eq("id", id);
  if (error) return { saved: false as const, error: error.message };
  return { saved: true as const };
}

function mapOutreach(row: Record<string, unknown>): OutreachTarget {
  return {
    id: Number(row.id),
    name: String(row.name),
    category: String(row.category),
    scope: (row.scope as string | null) ?? null,
    contact: (row.contact as string | null) ?? null,
    status: row.status as OutreachStatus,
    notes: (row.notes as string | null) ?? null,
    issueId: row.issue_id == null ? null : Number(row.issue_id),
  };
}

export function outreachCsv(rows: OutreachTarget[]) {
  const header = ["name", "category", "scope", "contact", "status", "notes", "issue_id"];
  const lines = rows.map((row) => [row.name, row.category, row.scope ?? "", row.contact ?? "", row.status, row.notes ?? "", row.issueId ?? ""].map(csvCell).join(","));
  return [header.join(","), ...lines].join("\n");
}

function csvCell(value: string | number) {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function listPromo(): Promise<PromoPost[]> {
  const db = shp();
  if (!db) return [];
  const { data } = await db.from("promo_posts").select("*").order("created_at", { ascending: false });
  return (data ?? []).map(mapPromo);
}

export async function savePromo(input: { platform: PromoPlatform; body: string; linkUrl?: string | null; status?: PromoStatus; issueId?: number | null; id?: number }) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const row = {
    platform: input.platform,
    body: input.body.trim(),
    link_url: input.linkUrl || null,
    status: input.status || "draft",
    issue_id: input.issueId || null,
    updated_at: new Date().toISOString(),
  };
  if (!row.body) return { saved: false as const, error: "The post is empty." };
  const query = input.id ? db.from("promo_posts").update(row).eq("id", input.id).select("*").single() : db.from("promo_posts").insert(row).select("*").single();
  const { data, error } = await query;
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the post." };
  return { saved: true as const, post: mapPromo(data) };
}

function mapPromo(row: Record<string, unknown>): PromoPost {
  return {
    id: Number(row.id),
    platform: row.platform as PromoPlatform,
    body: String(row.body),
    linkUrl: (row.link_url as string | null) ?? null,
    status: row.status as PromoStatus,
    issueId: row.issue_id == null ? null : Number(row.issue_id),
  };
}

export function integrationStatus() {
  const webhook = process.env.PROMO_WEBHOOK_URL?.trim() || "";
  let webhookHost: string | null = null;
  if (webhook) {
    try {
      webhookHost = new URL(webhook).host;
    } catch {
      webhookHost = null;
    }
  }
  return {
    x: Boolean(process.env.X_ACCESS_TOKEN?.trim() || process.env.X_API_KEY?.trim()),
    reddit: Boolean(process.env.REDDIT_CLIENT_ID?.trim() && process.env.REDDIT_CLIENT_SECRET?.trim()),
    linkedin: Boolean(process.env.LINKEDIN_ACCESS_TOKEN?.trim()),
    beehiiv: Boolean(process.env.BEEHIIV_API_KEY?.trim()),
    webhook: Boolean(webhook && webhookHost),
    webhookHost,
  };
}

export async function dispatchWebhook(payload: unknown) {
  const url = process.env.PROMO_WEBHOOK_URL?.trim();
  if (!url) return { sent: false as const, error: "Set PROMO_WEBHOOK_URL to a Zapier, n8n, or Make endpoint." };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return { sent: false as const, error: `The webhook returned ${response.status}.` };
    return { sent: true as const };
  } catch {
    return { sent: false as const, error: "The webhook could not be reached." };
  }
}
