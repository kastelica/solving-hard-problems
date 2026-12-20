import { CATEGORIES, categoryName, categoryOptions } from "./categories";
import { applyGeoLevel, geoCaption, isGeoLevel, legacyScope, placeLabelFromGeo, type GeoLevel } from "./geo";
import { imageColumns } from "./images/credit";
import { duplicatePhotoMessage } from "./images/used";
import { isHttpsPhoto } from "./photos";
import { revalidatePublicProblems } from "./revalidate-public";
import { supabaseAdmin } from "./repository";
import { coerceChatType, coerceFormat, coercePostKind, coerceStartsAt, finiteOrNull, locationKind, manualFieldErrors, positiveInt, problemRecord, titleWarning, type ProblemDraftInput } from "./sourcing-payload";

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
  "id, title, category, summary, status, scope, site_scope, place_label, region_detail, question, featured, featured_rank, image_url, image_alt, image_credit, image_license, image_source_url, image_provider, geo_level, city, state, country";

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
  category: string;
  summary: string | null;
  featured: boolean;
  featuredRank: number | null;
  imageUrl: string | null;
  imageAlt: string | null;
  imageCredit: string | null;
  imageLicense: string | null;
  imageSourceUrl: string | null;
  imageProvider: string | null;
  status: string;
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
    if (url) {
      const duplicate = await duplicatePhotoMessage(url, { kind: "problem", id: String(id) });
      if (duplicate) return { saved: false as const, error: duplicate };
    }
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
  if ("imageLicense" in body) {
    const license = cleanText(body.imageLicense, 120);
    if (license instanceof Error) return { saved: false as const, error: license.message };
    row.image_license = license;
  }
  if ("imageSourceUrl" in body) {
    const source = cleanText(body.imageSourceUrl, 2000);
    if (source instanceof Error) return { saved: false as const, error: source.message };
    if (source && !isHttpsPhoto(source)) return { saved: false as const, error: "The source page must be an https link." };
    row.image_source_url = source;
  }
  if ("imageProvider" in body) {
    const provider = cleanText(body.imageProvider, 40);
    if (provider instanceof Error) return { saved: false as const, error: provider.message };
    row.image_provider = provider;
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
    const geo = applyGeoLevel(
      row.geo_level,
      typeof row.city === "string" ? row.city : null,
      typeof row.state === "string" ? row.state : null,
      typeof row.country === "string" ? row.country : null,
    );
    row.geo_level = geo.geoLevel;
    row.city = geo.city;
    row.state = geo.state;
    row.country = geo.country;
    const scope = legacyScope(geo);
    row.scope = scope;
    row.site_scope = scope;
    row.place_label = placeLabelFromGeo(geo);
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
    category: categoryName(row.category),
    summary: (row.summary as string | null) ?? null,
    featured: row.featured === true,
    featuredRank: row.featured_rank == null ? null : Number(row.featured_rank),
    imageUrl: (row.image_url as string | null) ?? null,
    imageAlt: (row.image_alt as string | null) ?? null,
    imageCredit: (row.image_credit as string | null) ?? null,
    imageLicense: (row.image_license as string | null) ?? null,
    imageSourceUrl: (row.image_source_url as string | null) ?? null,
    imageProvider: (row.image_provider as string | null) ?? null,
    status: String(row.status ?? "published"),
  };
}

export async function saveSourcedEvent(input: {
  issueId: number;
  title: string;
  agenda: string;
  format: unknown;
  startsAt: string;
  venue: string;
  city: string;
  online: boolean;
  joinUrl: string;
  latitude: unknown;
  longitude: unknown;
  imageUrl?: unknown;
  imageAlt?: unknown;
  imageCredit?: unknown;
  imageLicense?: unknown;
  imageSourceUrl?: unknown;
  imageProvider?: unknown;
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const title = input.title.trim();
  if (!title) return { saved: false as const, error: "Add a meeting title." };
  const issueId = positiveInt(input.issueId);
  if (!issueId) return { saved: false as const, error: "Pick a problem." };
  const present = await db.from("issues").select("id").eq("id", issueId).maybeSingle();
  if (present.error || !present.data) return { saved: false as const, error: present.error?.message ?? "We couldn't find that problem." };
  const duplicate = await duplicatePhotoMessage(String(input.imageUrl || ""), { kind: "meeting", id: "" });
  if (duplicate) return { saved: false as const, error: duplicate };
  const when = new Date(coerceStartsAt(input.startsAt));
  const format = coerceFormat(input.format);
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
      ...imageColumns(input),
    })
    .select("id")
    .single();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the meeting." };
  const id = Number(data.id);
  const lat = finiteOrNull(input.latitude, -90, 90);
  const lng = finiteOrNull(input.longitude, -180, 180);
  if (lat != null && lng != null) {
    await db.from("locations").upsert({ id: `m${id}`, label: place || title, lat, lng, kind: "meeting" });
  }
  return { saved: true as const, id };
}

export async function saveSourcedDiscussion(input: {
  issueId: number;
  body: string;
  type: string;
  placeLabel: string;
  imageUrl?: unknown;
  imageAlt?: unknown;
  imageCredit?: unknown;
  imageLicense?: unknown;
  imageSourceUrl?: unknown;
  imageProvider?: unknown;
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const body = input.body.trim();
  if (!body) return { saved: false as const, error: "The post is empty." };
  const issueId = positiveInt(input.issueId);
  if (!issueId) return { saved: false as const, error: "Pick a problem." };
  const present = await db.from("issues").select("id").eq("id", issueId).maybeSingle();
  if (present.error || !present.data) return { saved: false as const, error: present.error?.message ?? "We couldn't find that problem." };
  const type = coerceChatType(input.type);
  const kind = coercePostKind(type);
  const duplicate = await duplicatePhotoMessage(String(input.imageUrl || ""), { kind: "post", id: "" });
  if (duplicate) return { saved: false as const, error: duplicate };
  const { data, error } = await db.from("posts").insert({ issue_id: issueId, kind, author: "SHP AI", body, example: false, ...imageColumns(input) }).select("id").single();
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

type ProblemRow = ReturnType<typeof problemRecord>;

async function uniqueSlug(db: NonNullable<ReturnType<typeof shp>>, title: string, exceptId?: number) {
  let slug = slugify(title);
  const { data: taken } = await db.from("issues").select("id, slug").ilike("slug", `${slug}%`);
  const used = new Set(
    (taken ?? [])
      .filter((row) => exceptId == null || Number(row.id) !== exceptId)
      .map((row) => String(row.slug)),
  );
  if (used.has(slug)) {
    let n = 2;
    while (used.has(`${slug}-${n}`)) n += 1;
    slug = `${slug}-${n}`;
  }
  return slug;
}

async function syncProblemPin(db: NonNullable<ReturnType<typeof shp>>, id: number, record: ProblemRow) {
  if (record.latitude != null && record.longitude != null) {
    await db.from("locations").upsert({ id: `p${id}`, label: record.place_label, lat: record.latitude, lng: record.longitude, kind: "problem" });
    return;
  }
  await db.from("locations").delete().eq("id", `p${id}`);
}

async function assertFeaturedRoom(db: NonNullable<ReturnType<typeof shp>>, exceptId?: number) {
  let query = db.from("issues").select("id", { count: "exact", head: true }).eq("featured", true);
  if (exceptId) query = query.neq("id", exceptId);
  const { count, error } = await query;
  if (error) return error.message;
  if ((count ?? 0) >= 6) return "Six problems are already featured. Unfeature one on Featured & photos before featuring another.";
  return null;
}

function editorialUpdate(record: ProblemRow) {
  const { related_slugs: _related, metadata: _metadata, interest: _interest, signals: _signals, illustrative: _illustrative, ...editorial } = record;
  return editorial;
}

async function insertProblem(db: NonNullable<ReturnType<typeof shp>>, record: ProblemRow) {
  const slug = await uniqueSlug(db, record.title);
  const { data, error } = await db.from("issues").insert({ ...record, slug }).select("id, slug").single();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the problem." };
  const id = Number(data.id);
  await syncProblemPin(db, id, record);
  if (record.related_slugs.length) {
    const { data: related } = await db.from("issues").select("id, slug").in("slug", record.related_slugs);
    for (const row of related ?? []) {
      const other = Number(row.id);
      if (other === id) continue;
      await db.from("edges").upsert({ from_issue: id, to_issue: other, reason: "Related problem" }, { onConflict: "from_issue,to_issue" });
    }
  }
  return { saved: true as const, id, slug: String(data.slug), warning: null as string | null };
}

export async function saveSourcedProblem(input: ProblemDraftInput) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  return insertProblem(db, problemRecord(input, true));
}

const EDITOR_COLUMNS =
  "id, slug, status, category, title, subtitle, question, summary, urgency, severity, impact, why_now, root_causes, key_facts_and_metrics, who_is_affected, key_stakeholders, existing_efforts, tradeoffs_and_obstacles, open_questions, solution_directions, pilot_idea, success_metric, risk_note, place_label, latitude, longitude, tags, source_urls, image_url, image_alt, image_credit, image_license, image_source_url, image_provider, featured, featured_rank, geo_level, city, state, country";

export type EditorProblem = {
  id: number;
  slug: string | null;
  status: "published" | "draft";
  category: string;
  title: string;
  subtitle: string;
  question: string;
  summary: string;
  urgency: number;
  severity: number;
  impact: number;
  whyNow: string;
  rootCauses: string;
  keyFacts: string;
  whoIsAffected: string;
  stakeholders: string;
  existingEfforts: string;
  tradeoffs: string;
  openQuestions: string;
  solutionDirections: string;
  pilotIdea: string;
  successMetric: string;
  riskNote: string;
  placeLabel: string;
  latitude: string;
  longitude: string;
  tags: string[];
  sourceUrls: string;
  imageUrl: string;
  imageAlt: string;
  imageCredit: string;
  imageLicense: string;
  imageSourceUrl: string;
  imageProvider: string;
  featured: boolean;
  featuredRank: string;
  geoLevel: GeoLevel;
  city: string;
  state: string;
  country: string;
};

export type FeaturedSlot = { id: number; title: string; rank: number | null };

export async function problemFormOptions() {
  const empty = { categories: [...CATEGORIES], titles: [] as { id: number; title: string }[], featured: [] as FeaturedSlot[] };
  const db = shp();
  if (!db) return empty;
  const { data } = await db.from("issues").select("id, title, category, featured, featured_rank").order("title");
  const rows = data ?? [];
  return {
    categories: categoryOptions([...CATEGORIES, ...rows.map(row => row.category)]),
    titles: rows.map((row) => ({ id: Number(row.id), title: String(row.title ?? "") })),
    featured: rows
      .filter((row) => row.featured === true)
      .map((row) => ({
        id: Number(row.id),
        title: String(row.title ?? ""),
        rank: row.featured_rank == null ? null : Number(row.featured_rank),
      })),
  };
}

function textField(value: unknown) {
  return value == null ? "" : String(value);
}

export async function loadProblemEditor(id: number): Promise<EditorProblem | null> {
  const db = shp();
  if (!db || !Number.isInteger(id)) return null;
  const { data, error } = await db.from("issues").select(EDITOR_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    id: Number(row.id),
    slug: (row.slug as string | null) ?? null,
    status: row.status === "draft" ? "draft" : "published",
    category: categoryName(row.category),
    title: textField(row.title),
    subtitle: textField(row.subtitle),
    question: textField(row.question),
    summary: textField(row.summary),
    urgency: clampEditorScore(row.urgency),
    severity: clampEditorScore(row.severity),
    impact: clampEditorScore(row.impact),
    whyNow: textField(row.why_now),
    rootCauses: textField(row.root_causes),
    keyFacts: textField(row.key_facts_and_metrics),
    whoIsAffected: textField(row.who_is_affected),
    stakeholders: textField(row.key_stakeholders),
    existingEfforts: textField(row.existing_efforts),
    tradeoffs: textField(row.tradeoffs_and_obstacles),
    openQuestions: textField(row.open_questions),
    solutionDirections: textField(row.solution_directions),
    pilotIdea: textField(row.pilot_idea),
    successMetric: textField(row.success_metric),
    riskNote: textField(row.risk_note),
    placeLabel: textField(row.place_label),
    latitude: row.latitude == null ? "" : String(row.latitude),
    longitude: row.longitude == null ? "" : String(row.longitude),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    sourceUrls: Array.isArray(row.source_urls) ? row.source_urls.map(String).join("\n") : "",
    imageUrl: textField(row.image_url),
    imageAlt: textField(row.image_alt),
    imageCredit: textField(row.image_credit),
    imageLicense: textField(row.image_license),
    imageSourceUrl: textField(row.image_source_url),
    imageProvider: textField(row.image_provider),
    featured: row.featured === true,
    featuredRank: row.featured_rank == null ? "" : String(row.featured_rank),
    geoLevel: isGeoLevel(row.geo_level) ? row.geo_level : "city",
    city: textField(row.city),
    state: textField(row.state),
    country: textField(row.country),
  };
}

function clampEditorScore(value: unknown) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 5) return 3;
  return number;
}

export async function saveManualProblem(input: ProblemDraftInput, id?: number) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const fields = manualFieldErrors(input);
  if (Object.keys(fields).length) {
    return { saved: false as const, error: Object.values(fields)[0] ?? "Check the form.", fields };
  }
  const record = problemRecord(input);
  const duplicate = await duplicatePhotoMessage(String(record.image_url || ""), { kind: "problem", id: id ? String(id) : "" });
  if (duplicate) return { saved: false as const, error: duplicate };
  if (record.featured) {
    const blocked = await assertFeaturedRoom(db, id);
    if (blocked) return { saved: false as const, error: blocked, fields: { featured: blocked } };
  }
  const { data: titles } = await db.from("issues").select("id, title");
  const warning = titleWarning(
    record.title,
    (titles ?? []).map((row) => ({ id: Number(row.id), title: String(row.title ?? "") })),
    id ?? null,
  );
  if (!id) {
    const created = await insertProblem(db, record);
    if (!created.saved) return created;
    refreshPublished(created.id, created.slug, String(record.status ?? ""));
    return { ...created, warning };
  }
  const existing = await db.from("issues").select("id, slug").eq("id", id).maybeSingle();
  if (existing.error || !existing.data) return { saved: false as const, error: existing.error?.message ?? "Problem not found." };
  const slug = existing.data.slug ? String(existing.data.slug) : await uniqueSlug(db, record.title, id);
  const { data, error } = await db.from("issues").update({ ...editorialUpdate(record), slug }).eq("id", id).select("id, slug").maybeSingle();
  if (error || !data) return { saved: false as const, error: error?.message ?? "Could not save the problem." };
  await syncProblemPin(db, id, record);
  refreshPublished(id, String(data.slug), String(record.status ?? ""));
  return { saved: true as const, id, slug: String(data.slug), warning };
}

function refreshPublished(id: number, slug: string | null, status: string) {
  if (status !== "published") return;
  try { revalidatePublicProblems([`/problems/${id}`, ...(slug ? [`/problems/${slug}`] : [])]); }
  catch { /* The problem is already saved. A later request refreshes the public pages. */ }
}

/** Ideas live on shp.posts (kind 3) plus shp.plans. There is no shp.ideas table. */
export async function saveSourcedIdea(input: {
  issueId: number;
  body: string;
  shortTitle?: string;
  metric: string;
  risk: string;
  imageUrl?: unknown;
  imageAlt?: unknown;
  imageCredit?: unknown;
  imageLicense?: unknown;
  imageSourceUrl?: unknown;
  imageProvider?: unknown;
}) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const issueId = positiveInt(input.issueId);
  if (!issueId) return { saved: false as const, error: "Pick a problem." };
  const body = input.body.trim();
  if (!body) return { saved: false as const, error: "The idea is empty." };
  const present = await db.from("issues").select("id").eq("id", issueId).maybeSingle();
  if (present.error || !present.data) return { saved: false as const, error: present.error?.message ?? "We couldn't find that problem." };
  const shortTitle = String(input.shortTitle || "").trim();
  const duplicate = await duplicatePhotoMessage(String(input.imageUrl || ""), { kind: "post", id: "" });
  if (duplicate) return { saved: false as const, error: duplicate };
  const row = { issue_id: issueId, kind: 3, author: "SHP AI", body, example: false, ...imageColumns(input), ...(shortTitle ? { short_title: shortTitle.slice(0, 80) } : {}) };
  let inserted = await db.from("posts").insert(row).select("id").single();
  if (inserted.error && shortTitle && /short_title/i.test(inserted.error.message)) {
    const { short_title: _shortTitle, ...withoutTitle } = row;
    inserted = await db.from("posts").insert(withoutTitle).select("id").single();
  }
  const post = inserted.data;
  const error = inserted.error;
  if (error || !post) return { saved: false as const, error: error?.message ?? "Could not save the idea." };
  const postId = Number(post.id);
  const { error: planError } = await db.from("plans").insert({
    post_id: postId,
    stage: 0,
    metric: String(input.metric || "").trim() || null,
    risk: String(input.risk || "").trim() || null,
    sample: false,
    targets: [issueId],
    sources: [],
    notes: [],
    unmapped: false,
  });
  if (planError) return { saved: false as const, error: planError.message };
  return { saved: true as const, id: postId, issueId };
}

export async function saveSourcedLocation(input: { label: string; latitude: unknown; longitude: unknown; issueId?: number | null }) {
  const db = shp();
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  const label = input.label.trim();
  if (!label) return { saved: false as const, error: "Name the place." };
  const lat = finiteOrNull(input.latitude, -90, 90);
  const lng = finiteOrNull(input.longitude, -180, 180);
  if (lat == null || lng == null) return { saved: false as const, error: "That place needs real coordinates." };
  const issueId = positiveInt(input.issueId);
  const id = `loc-${slugify(label)}-${Math.random().toString(36).slice(2, 7)}`;
  if (!id.trim()) return { saved: false as const, error: "Could not name that place." };
  const { error } = await db.from("locations").insert({
    id,
    label,
    lat,
    lng,
    kind: locationKind(issueId),
  });
  if (error) return { saved: false as const, error: error.message };
  return { saved: true as const, id };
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
