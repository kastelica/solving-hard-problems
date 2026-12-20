import { categoryName } from "./categories";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isGeoLevel, normalizeGeo } from "./geo";
import { addTally, emptyTally, normalizeVoteChoice } from "./idea-votes";
import { sampleCommunity } from "./model";
import type { ChatMeta, Community, EventRec, Issue, Pin, Plan, Post, VoteChoice, VoteTally } from "./types";

export function supabaseAdmin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function db(client: SupabaseClient) {
  return client.schema("shp");
}

type Row = Record<string, unknown>;

function text(value: unknown) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

/** Public pages only show published problems. Blank status matches the column default. */
export function isPublicProblem(status: unknown) {
  if (status == null) return true;
  const value = String(status).trim();
  return value === "" || value === "published";
}

function issueFromRow(row: Row): Issue {
  const rank = row.featured_rank == null || row.featured_rank === "" ? null : Number(row.featured_rank);
  return {
    id: Number(row.id),
    slug: text(row.slug),
    status: text(row.status) ?? undefined,
    category: categoryName(row.category),
    title: String(row.title ?? ""),
    subtitle: text(row.subtitle),
    question: String(row.question ?? ""),
    summary: text(row.summary),
    interest: Number(row.interest ?? 0),
    signals: Number(row.signals ?? 0),
    scope: String(row.scope ?? ""),
    siteScope: text(row.site_scope),
    regionDetail: text(row.region_detail),
    ...normalizeGeo({
      scope: String(row.scope ?? ""),
      siteScope: text(row.site_scope),
      placeLabel: text(row.place_label),
      regionDetail: text(row.region_detail),
      geoLevel: isGeoLevel(row.geo_level) ? row.geo_level : null,
      city: text(row.city),
      state: text(row.state),
      country: text(row.country),
    }),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    urgency: Number(row.urgency ?? 3),
    severity: Number(row.severity ?? 3),
    impact: Number(row.impact ?? 3),
    placeLabel: text(row.place_label),
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    sourceUrls: Array.isArray(row.source_urls) ? row.source_urls.map(String).filter(Boolean) : [],
    lastReviewed: text(row.last_reviewed),
    backgroundUrl: text(row.background_url),
    illustrative: Boolean(row.illustrative),
    imageUrl: text(row.image_url),
    imageAlt: text(row.image_alt),
    imageCredit: text(row.image_credit),
    imageLicense: text(row.image_license),
    imageSourceUrl: text(row.image_source_url),
    imageProvider: text(row.image_provider),
    featured: row.featured === true,
    featuredRank: rank != null && Number.isFinite(rank) ? rank : null,
  };
}

function communityFromRows(rows: {
  issues: Row[];
  posts: Row[];
  plans: Row[];
  edges: Row[];
  events: Row[];
  locations: Row[];
  chat: Row[];
}): Community {
  const locations: Record<string, Pin> = {};
  for (const row of rows.locations) {
    const pin: Pin = {
      id: String(row.id),
      label: String(row.label),
      lat: Number(row.lat),
      lng: Number(row.lng),
      kind: row.kind as Pin["kind"],
    };
    locations[pin.id] = pin;
  }
  const plans: Record<number, Plan> = {};
  for (const row of rows.plans) {
    const notes = Array.isArray(row.notes) ? (row.notes as Plan["notes"]) : [];
    plans[Number(row.post_id)] = {
      postId: Number(row.post_id),
      stage: Number(row.stage),
      metric: (row.metric as string | null) ?? null,
      risk: (row.risk as string | null) ?? null,
      sample: Boolean(row.sample),
      parentId: row.parent_post_id == null ? null : Number(row.parent_post_id),
      sourcePostId: row.source_post_id == null ? null : Number(row.source_post_id),
      targets: (row.targets as number[]) ?? [],
      sources: (row.sources as number[]) ?? [],
      notes,
      unmapped: Boolean(row.unmapped),
    };
  }
  const chatMeta: Record<number, ChatMeta> = {};
  for (const row of rows.chat) {
    chatMeta[Number(row.post_id)] = {
      postId: Number(row.post_id),
      type: row.type as ChatMeta["type"],
      resolved: Boolean(row.resolved),
      example: Boolean(row.example),
      parentId: row.parent_post_id == null ? null : Number(row.parent_post_id),
      placeId: (row.place_id as string | null) ?? null,
      placeLabel: (row.place_label as string | null) ?? null,
    };
  }
  return {
    issues: rows.issues.map((row) => issueFromRow(row)),
    posts: rows.posts.map((row) => ({
      id: Number(row.id),
      issueId: Number(row.issue_id),
      kind: Number(row.kind),
      author: (row.author as string | null) ?? null,
      body: String(row.body),
      example: Boolean(row.example),
      goalId: row.goal_id == null ? null : Number(row.goal_id),
      shortTitle: text(row.short_title),
      imageUrl: text(row.image_url),
      imageAlt: text(row.image_alt),
      imageCredit: text(row.image_credit),
      imageLicense: text(row.image_license),
      imageSourceUrl: text(row.image_source_url),
      imageProvider: text(row.image_provider),
      createdAt: row.created_at ? String(row.created_at) : null,
    })),
    plans,
    edges: rows.edges.map((row) => ({
      id: Number(row.id),
      from: Number(row.from_issue),
      to: Number(row.to_issue),
      reason: String(row.reason),
    })),
    events: rows.events.map(eventFromRow),
    locations,
    chatMeta,
    voteTallies: {},
    priorities: {},
  };
}

type Mine = {
  votes: Record<number, VoteChoice>;
  voteReasons: Record<number, string>;
  priority: Record<number, number>;
  rsvps: number[];
  pledge: { amount: number; monthly: boolean } | null;
};

function emptyMine(): Mine {
  return { votes: {}, voteReasons: {}, priority: {}, rsvps: [], pledge: null };
}

async function selectPages(shp: ReturnType<typeof db>, table: string, columns: string) {
  const rows: Row[] = [];
  const size = 1000;
  for (let from = 0; from < 20000; from += size) {
    const { data, error } = await shp.from(table).select(columns).range(from, from + size - 1);
    if (error || !data?.length) break;
    rows.push(...(data as unknown as Row[]));
    if (data.length < size) break;
  }
  return rows;
}

async function attachParticipation(shp: ReturnType<typeof db>, data: Community, clientKey: string | undefined, mine: Mine) {
  const publicPostIds=new Set(data.posts.map(post=>post.id));
  const voteRows = await selectPages(shp, "votes", "post_id,choice");
  const tallies: Record<number, VoteTally> = {};
  for (const row of voteRows) {
    const choice = normalizeVoteChoice(row.choice);
    const postId = Number(row.post_id);
    if (!choice || !Number.isInteger(postId)||!publicPostIds.has(postId)) continue;
    tallies[postId] = addTally(tallies[postId] ?? emptyTally(), choice, 1);
  }
  data.voteTallies = tallies;

  const priorityRows = await selectPages(shp, "idea_priority", "issue_id,post_id,client_key");
  const priorities: Community["priorities"] = {};
  for (const row of priorityRows) {
    const issueId = Number(row.issue_id);
    const postId = Number(row.post_id);
    if (!Number.isInteger(issueId) || !Number.isInteger(postId)) continue;
    const bucket = priorities[issueId] ?? {};
    bucket[postId] = (bucket[postId] ?? 0) + 1;
    priorities[issueId] = bucket;
    if (clientKey && row.client_key === clientKey) mine.priority[issueId] = postId;
  }
  data.priorities = priorities;

  if (!clientKey) return;
  const withReason = await shp.from("votes").select("post_id,choice,reason").eq("client_key", clientKey);
  const votes = withReason.error && missingColumn(withReason.error.message, "reason")
    ? await shp.from("votes").select("post_id,choice").eq("client_key", clientKey)
    : withReason;
  if (votes.error || !votes.data) return;
  for (const row of votes.data as { post_id: number; choice: string; reason?: string | null }[]) {
    const choice = normalizeVoteChoice(row.choice);
    const postId = Number(row.post_id);
    if (!choice || !Number.isInteger(postId)||!publicPostIds.has(postId)) continue;
    mine.votes[postId] = choice;
    const reason = typeof row.reason === "string" ? row.reason.trim() : "";
    if (choice === "Not yet" && reason) mine.voteReasons[postId] = reason;
  }
}

export async function loadCommunity(clientKey?: string) {
  const fallback = { source: "sample" as const, data: sampleCommunity(), mine: emptyMine() };
  const client = supabaseAdmin();
  if (!client) return fallback;
  try {
    const shp = db(client);
    const [issues, posts, plans, edges, events, locations, chat, goals] = await Promise.all([
      shp.from("issues").select("*").order("id"),
      shp.from("posts").select("*").order("id"),
      shp.from("plans").select("*"),
      shp.from("edges").select("*").order("id"),
      shp.from("events").select("*").order("id"),
      shp.from("locations").select("*"),
      shp.from("chat_meta").select("*"),
      shp.from("goals").select("id").eq("approval_status","approved"),
    ]);
    if (issues.error || !issues.data?.length) return fallback;
    const data = communityFromRows(
      publicProblemRows({
        issues: issues.data as Row[],
        posts: ((posts.data ?? []) as Row[]).filter(row=>Number(row.kind)!==3||row.goal_id==null||(!goals.error&&(goals.data??[]).some(goal=>Number(goal.id)===Number(row.goal_id)))),
        plans: (plans.data ?? []) as Row[],
        edges: (edges.data ?? []) as Row[],
        events: (events.data ?? []) as Row[],
        locations: (locations.data ?? []) as Row[],
        chat: (chat.data ?? []) as Row[],
      }),
    );
    const mine = emptyMine();
    await attachParticipation(shp, data, clientKey, mine);
    if (clientKey) {
      const [rsvps, pledges] = await Promise.all([
        shp.from("rsvps").select("event_id").eq("client_key", clientKey),
        shp.from("pledges").select("amount,monthly").eq("client_key", clientKey).order("created_at", { ascending: false }).limit(1),
      ]);
      mine.rsvps = (rsvps.data ?? []).map((row) => Number(row.event_id));
      const pledge = pledges.data?.[0];
      if (pledge) mine.pledge = { amount: Number(pledge.amount), monthly: Boolean(pledge.monthly) };
    }
    return { source: "supabase" as const, data, mine };
  } catch {
    return fallback;
  }
}

function publicProblemRows(rows: {
  issues: Row[];
  posts: Row[];
  plans: Row[];
  edges: Row[];
  events: Row[];
  locations: Row[];
  chat: Row[];
}) {
  const issues = rows.issues.filter((row) => isPublicProblem(row.status));
  const ids = new Set(issues.map((row) => Number(row.id)));
  const keptPosts = rows.posts.filter((row) => ids.has(Number(row.issue_id)));
  const postIds = new Set(keptPosts.map((row) => Number(row.id)));
  return {
    issues,
    posts: keptPosts,
    plans: rows.plans.filter((row) => postIds.has(Number(row.post_id))),
    edges: rows.edges.filter((row) => ids.has(Number(row.from_issue)) && ids.has(Number(row.to_issue))),
    events: rows.events.filter((row) => ids.has(Number(row.issue_id))),
    locations: rows.locations.filter((row) => {
      const problem = /^p(\d+)$/.exec(String(row.id ?? ""));
      return !problem || ids.has(Number(problem[1]));
    }),
    chat: rows.chat.filter((row) => postIds.has(Number(row.post_id))),
  };
}

function eventFromRow(row: Row): EventRec {
  return {
    id: Number(row.id),
    title: String(row.title),
    format: Number(row.format),
    dayOffset: Number(row.day_offset),
    hour: Number(row.hour),
    minute: Number(row.minute),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    issueId: Number(row.issue_id),
    agenda: (row.agenda as string | null) ?? null,
    online: Boolean(row.online),
    joinUrl: (row.join_url as string | null) ?? null,
    ideaPostId: row.idea_post_id == null ? null : Number(row.idea_post_id),
    goalId: row.goal_id == null ? null : Number(row.goal_id),
    illustrative: Boolean(row.illustrative),
    sourceUrl: text(row.source_url),
    organizerName: text(row.organizer_name),
    organizerUrl: text(row.organizer_url),
    sourceKind: text(row.source_kind),
    verifiedAt: text(row.verified_at),
    aiGenerated: Boolean(row.ai_generated),
    imageUrl: text(row.image_url),
    imageAlt: text(row.image_alt),
    imageCredit: text(row.image_credit),
    imageLicense: text(row.image_license),
    imageSourceUrl: text(row.image_source_url),
    imageProvider: text(row.image_provider),
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

export async function lookupIssueEvents(issueId: number): Promise<EventRec[]> {
  const client = supabaseAdmin();
  if (!client) return [];
  const { data, error } = await db(client).from("events").select("*").eq("issue_id", issueId);
  if (error || !data) return [];
  return (data as Row[]).map(eventFromRow);
}

export async function lookupIssue(key: string): Promise<{ configured: false } | { configured: true; issue: Issue | null }> {
  const client = supabaseAdmin();
  if (!client) return { configured: false };
  const shp = db(client);
  const numeric = /^\d+$/.test(key) ? Number(key) : null;
  const query = shp.from("issues").select("*");
  const { data, error } = numeric != null ? await query.eq("id", numeric).maybeSingle() : await query.eq("slug", key).maybeSingle();
  if (error || !data) return { configured: true, issue: null };
  return { configured: true, issue: issueFromRow(data as Row) };
}

export function missingColumn(message: string | undefined, column: string) {
  return Boolean(message && new RegExp(column, "i").test(message));
}

export async function persist(table: string, row: Record<string, unknown>, method: "insert" | "upsert" = "insert") {
  const client = supabaseAdmin();
  if (!client) return { persisted: false as const };
  const write = (payload: Record<string, unknown>) => {
    const query = db(client).from(table);
    return method === "upsert" ? query.upsert(payload) : query.insert(payload);
  };
  const result = await write(row);
  if (result.error && "short_title" in row && missingColumn(result.error.message, "short_title")) {
    const { short_title: _shortTitle, ...rest } = row;
    const retry = await write(rest);
    if (retry.error) return { persisted: false as const, error: retry.error.message };
    return { persisted: true as const };
  }
  if (result.error) return { persisted: false as const, error: result.error.message };
  return { persisted: true as const };
}

export function eventStarts(event: Pick<EventRec, "dayOffset" | "hour" | "minute">) {
  const date = new Date();
  date.setDate(date.getDate() + event.dayOffset);
  date.setHours(event.hour, event.minute ?? 0, 0, 0);
  return date.toISOString();
}


export async function publicIdea(postId:number){
 const client=supabaseAdmin();if(!client)return true;
 const db=client.schema("shp"),post=await db.from("posts").select("id,kind,issue_id,goal_id").eq("id",postId).maybeSingle();
 if(post.error||!post.data||Number(post.data.kind)!==3)return false;
 const issue=await db.from("issues").select("status").eq("id",post.data.issue_id).maybeSingle();
 if(issue.error||!issue.data||!isPublicProblem(issue.data.status))return false;
 if(post.data.goal_id==null)return true;
 const goal=await db.from("goals").select("approval_status").eq("id",post.data.goal_id).maybeSingle();
 return !goal.error&&goal.data?.approval_status==='approved';
}
