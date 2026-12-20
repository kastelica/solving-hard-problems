import { supabaseAdmin } from "./repository";
import { revalidatePublicProblems } from "./revalidate-public";

export type DraftProblem = {
  id: number;
  title: string;
  place: string;
  summary: string | null;
  editHref: string;
  previewHref: string;
};

function shp() {
  const client = supabaseAdmin();
  if (!client) return null;
  return client.schema("shp");
}

type IssueDb = { from: (table: string) => any } | null;

function placeOf(row: { city?: string | null; state?: string | null; country?: string | null }) {
  return [row.city, row.state, row.country].filter(Boolean).join(", ");
}

export function draftLinks(id: number) {
  return { editHref: `/admin/problems/${id}/edit`, previewHref: `/problems/${id}` };
}

export async function countDraftProblems() {
  const db = shp();
  if (!db) return null;
  const result = await db.from("issues").select("id", { count: "exact", head: true }).eq("status", "draft");
  if (result.error) return null;
  return result.count ?? 0;
}

export async function listDraftProblems(): Promise<{ configured: boolean; drafts: DraftProblem[]; error: string | null }> {
  const db = shp();
  if (!db) return { configured: false, drafts: [], error: null };
  const result = await db.from("issues").select("id,title,summary,city,state,country").eq("status", "draft").order("id", { ascending: false });
  if (result.error) return { configured: true, drafts: [], error: result.error.message };
  return {
    configured: true,
    error: null,
    drafts: (result.data ?? []).filter((row) => row.id != null).map((row) => ({
      id: Number(row.id),
      title: String(row.title ?? "Untitled draft"),
      place: placeOf(row),
      summary: row.summary ? String(row.summary) : null,
      ...draftLinks(Number(row.id)),
    })),
  };
}

export async function publishDraftProblem(id: number, revalidate: (paths: string[]) => void = revalidatePublicProblems, db: IssueDb = shp()) {
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  if (!Number.isInteger(id)) return { saved: false as const, error: "Unknown problem." };
  const current = await db.from("issues").select("id,status,slug,title").eq("id", id).maybeSingle();
  if (current.error || !current.data) return { saved: false as const, error: "That problem could not be found." };
  if (current.data.status !== "draft") return { saved: false as const, error: "Only a draft can be published from here." };
  const updated = await db.from("issues").update({ status: "published" }).eq("id", id).eq("status", "draft").select("id,slug,title").maybeSingle();
  if (updated.error || !updated.data) return { saved: false as const, error: updated.error?.message || "Could not publish this draft." };
  await db.from("automation_items").update({ status: "published" }).eq("issue_id", id).eq("kind", "problem").eq("status", "draft");
  const slug = updated.data.slug ? String(updated.data.slug) : "";
  revalidate([`/problems/${id}`, ...(slug ? [`/problems/${slug}`] : [])]);
  return { saved: true as const, id, title: String(updated.data.title ?? "") };
}

export async function discardDraftProblem(id: number, db: IssueDb = shp()) {
  if (!db) return { saved: false as const, error: "Supabase is not configured." };
  if (!Number.isInteger(id)) return { saved: false as const, error: "Unknown problem." };
  const current = await db.from("issues").select("id,status,title").eq("id", id).maybeSingle();
  if (current.error || !current.data) return { saved: false as const, error: "That problem could not be found." };
  if (current.data.status !== "draft") return { saved: false as const, error: "Published problems are not discarded here." };
  await db.from("automation_items").update({ status: "rejected" }).eq("issue_id", id).eq("status", "draft");
  const removed = await db.from("issues").delete().eq("id", id).eq("status", "draft");
  if (removed.error) return { saved: false as const, error: "Could not discard this draft." };
  return { saved: true as const, id, title: String(current.data.title ?? "") };
}
