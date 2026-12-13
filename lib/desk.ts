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

const SCOPES = ["San Diego", "California", "National"] as const;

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
    problems: { "San Diego": 0, California: 0, National: 0, other: 0, total: 0 },
    locations: 0,
    edges: 0,
    profiles: 0,
    outreach: 0,
    promo: 0,
  };
  if (!db) return empty;
  const [issues, locations, edges, profiles, outreach, promo] = await Promise.all([
    db.from("issues").select("scope, site_scope"),
    db.from("locations").select("id", { count: "exact", head: true }),
    db.from("edges").select("id", { count: "exact", head: true }),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("outreach_targets").select("id", { count: "exact", head: true }),
    db.from("promo_posts").select("id", { count: "exact", head: true }),
  ]);
  const problems = { "San Diego": 0, California: 0, National: 0, other: 0, total: 0 };
  for (const row of issues.data ?? []) {
    const scope = String(row.site_scope || row.scope || "");
    problems.total += 1;
    if (scope === "San Diego" || scope === "California" || scope === "National") problems[scope] += 1;
    else problems.other += 1;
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
  scope: string;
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
  const scope = SCOPES.includes(input.scope as (typeof SCOPES)[number]) ? input.scope : "National";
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
