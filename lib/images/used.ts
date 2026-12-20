import "server-only";
import { supabaseAdmin } from "@/lib/repository";
import { imageKey } from "./image-key";

export type SavedImage = { kind: "problem" | "post" | "meeting"; id: string; url: string };

function rowsOf(data: { id?: number | string; image_url?: string | null }[] | null, kind: SavedImage["kind"]): SavedImage[] {
  return (data || [])
    .map((row) => ({ kind, id: String(row.id ?? ""), url: String(row.image_url || "").trim() }))
    .filter((row) => row.url);
}

/** Saved cover photos on problems, ideas, and meetings. Null when the read fails. */
export async function listSavedImages(): Promise<SavedImage[] | null> {
  const client = supabaseAdmin();
  if (!client) return [];
  const db = client.schema("shp");
  const [issues, posts, events] = await Promise.all([
    db.from("issues").select("id, image_url").not("image_url", "is", null),
    db.from("posts").select("id, image_url").not("image_url", "is", null),
    db.from("events").select("id, image_url").not("image_url", "is", null),
  ]);
  if (issues.error || posts.error || events.error) return null;
  return [...rowsOf(issues.data, "problem"), ...rowsOf(posts.data, "post"), ...rowsOf(events.data, "meeting")];
}

export async function listSavedImageUrls() {
  const rows = await listSavedImages();
  return rows ? rows.map((row) => row.url) : [];
}

export async function listOtherImageUrls() {
  const rows = await listSavedImages();
  return rows ? rows.filter((row) => row.kind !== "problem").map((row) => row.url) : [];
}

/** Empty string when the photo is free to save. */
export async function duplicatePhotoMessage(url: string, owner: { kind: SavedImage["kind"]; id: string }) {
  if (!url.trim()) return "";
  const saved = await listSavedImages();
  if (!saved) return "Could not check whether this photo is already used. Try again.";
  const key = imageKey(url);
  const taken = saved.some((row) => imageKey(row.url) === key && !(row.kind === owner.kind && row.id === owner.id));
  return taken ? "That photo is already used on another problem, idea, or meeting." : "";
}
