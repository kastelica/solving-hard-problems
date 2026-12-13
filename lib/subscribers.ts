import { supabaseAdmin } from "./repository";

export type SubscriberSource = "popup" | "fab" | "support" | "support-pledge";

export type SubscriberRow = {
  id: number;
  email: string;
  source: string;
  pagePath: string | null;
  place: string | null;
  userId: string | null;
  createdAt: string;
  unsubscribedAt: string | null;
};

const SOURCES = new Set<SubscriberSource>(["popup", "fab", "support", "support-pledge"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const buckets = new Map<string, number[]>();

export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email)) return null;
  return email;
}

export function subscriberSource(value: unknown): SubscriberSource {
  return typeof value === "string" && SOURCES.has(value as SubscriberSource) ? (value as SubscriberSource) : "popup";
}

export function subscriberPath(value: unknown) {
  if (typeof value !== "string") return null;
  const path = value.split("?")[0]?.trim().slice(0, 200) ?? "";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.includes("://")) return null;
  return path;
}

export function subscriberPlace(value: unknown) {
  if (typeof value !== "string") return null;
  const place = value.replace(/\s+/g, " ").trim().slice(0, 80);
  return place || null;
}

export function subscriberUserId(value: string | null | undefined) {
  if (!value || !UUID.test(value)) return null;
  return value;
}

export function rateLimited(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return true;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 2000) buckets.clear();
  return false;
}

function db() {
  const client = supabaseAdmin();
  if (!client) return null;
  return client.schema("shp");
}

function mapRow(row: Record<string, unknown>): SubscriberRow {
  return {
    id: Number(row.id),
    email: String(row.email ?? ""),
    source: String(row.source ?? ""),
    pagePath: row.page_path == null ? null : String(row.page_path),
    place: row.place == null ? null : String(row.place),
    userId: row.user_id == null ? null : String(row.user_id),
    createdAt: String(row.created_at ?? ""),
    unsubscribedAt: row.unsubscribed_at == null ? null : String(row.unsubscribed_at),
  };
}

export async function viewerIsSubscribed(viewer: { id: string; email: string }) {
  try {
    const client = db();
    if (!client) return false;
    const email = viewer.email.trim().toLowerCase();
    const userId = subscriberUserId(viewer.id);
    const [byUser, byEmail] = await Promise.all([
      userId
        ? client.from("subscribers").select("id").eq("user_id", userId).is("unsubscribed_at", null).limit(1)
        : Promise.resolve({ data: [], error: null }),
      email
        ? client.from("subscribers").select("id").eq("email", email).is("unsubscribed_at", null).limit(1)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (byUser.error || byEmail.error) return false;
    return Boolean(byUser.data?.length || byEmail.data?.length);
  } catch {
    return false;
  }
}

export async function saveSubscriber(input: {
  email: string;
  source: SubscriberSource;
  pagePath: string | null;
  place: string | null;
  userId: string | null;
}) {
  const client = db();
  if (!client) return { ok: false as const, status: 503, error: "Signup isn't available right now." };
  const row = {
    email: input.email,
    source: input.source,
    page_path: input.pagePath,
    place: input.place,
    user_id: input.userId,
    unsubscribed_at: null,
  };
  const existing = await client.from("subscribers").select("id").eq("email", input.email).maybeSingle();
  if (existing.error) {
    console.error("[subscribe]", existing.error.code);
    return { ok: false as const, status: 503, error: "Signup isn't available right now." };
  }
  if (existing.data) {
    const updated = await client.from("subscribers").update(row).eq("id", existing.data.id);
    if (updated.error) {
      console.error("[subscribe]", updated.error.code);
      return { ok: false as const, status: 503, error: "Signup isn't available right now." };
    }
    return { ok: true as const };
  }
  const inserted = await client.from("subscribers").insert(row);
  if (inserted.error?.code === "23505") {
    const updated = await client.from("subscribers").update(row).eq("email", input.email);
    if (updated.error) {
      console.error("[subscribe]", updated.error.code);
      return { ok: false as const, status: 503, error: "Signup isn't available right now." };
    }
    return { ok: true as const };
  }
  if (inserted.error) {
    console.error("[subscribe]", inserted.error.code);
    return { ok: false as const, status: 503, error: "Signup isn't available right now." };
  }
  return { ok: true as const };
}

function searchNeedle(query: string) {
  return query.trim().toLowerCase().replace(/[^a-z0-9@.+_-]/g, "").slice(0, 80);
}

export async function listSubscribers(query: string, limit = 200) {
  const client = db();
  if (!client) return { configured: false, error: null as string | null, active: 0, rows: [] as SubscriberRow[] };
  const needle = searchNeedle(query);
  let rowsQuery = client
    .from("subscribers")
    .select("id,email,source,page_path,place,user_id,created_at,unsubscribed_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (needle) rowsQuery = rowsQuery.or(`email.ilike.%${needle}%,page_path.ilike.%${needle}%,place.ilike.%${needle}%`);
  const [activeResult, listed] = await Promise.all([
    client.from("subscribers").select("id", { count: "exact", head: true }).is("unsubscribed_at", null),
    rowsQuery,
  ]);
  if (activeResult.error || listed.error) {
    const error = activeResult.error ?? listed.error;
    return { configured: true, error: error?.message ?? "Could not load subscribers.", active: 0, rows: [] as SubscriberRow[] };
  }
  return {
    configured: true,
    error: null as string | null,
    active: activeResult.count ?? 0,
    rows: (listed.data ?? []).map((row) => mapRow(row as Record<string, unknown>)),
  };
}

export function subscribersCsv(rows: SubscriberRow[]) {
  const header = ["email", "source", "page_path", "place", "user_id", "created_at", "unsubscribed_at"];
  const lines = rows.map((row) =>
    [row.email, row.source, row.pagePath ?? "", row.place ?? "", row.userId ?? "", row.createdAt, row.unsubscribedAt ?? ""].map(csvCell).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

function csvCell(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}
