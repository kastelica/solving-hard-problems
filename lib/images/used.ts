import { supabaseAdmin } from "@/lib/repository";
import { imageKey } from "./search";

export type SavedImage = { kind: "problem" | "post" | "meeting"; id: string; url: string };

export type CoverOwner = {
  id: number;
  title: string;
  imageUrl: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  question?: string;
  summary?: string | null;
  category?: string;
  geoLevel?: string;
  imageAlt?: string | null;
  imageCredit?: string | null;
  imageLicense?: string | null;
  imageSourceUrl?: string | null;
  imageProvider?: string | null;
  status?: string;
};

export type SharedCoverReport = {
  problemsWithImage: number;
  problemsSharing: number;
  problemsSharingAny: number;
  sharedImageCount: number;
  groups: { imageKey: string; imageUrl: string; owners: CoverOwner[] }[];
};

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

/** Problems whose saved cover is also on another problem, idea, or meeting. */
export function sharedCoverReport(problems: CoverOwner[], otherUrls: string[]): SharedCoverReport {
  const withPhoto = problems.filter((problem) => problem.imageUrl && problem.imageUrl.trim());
  const counts = new Map<string, number>();
  for (const problem of withPhoto) counts.set(imageKey(problem.imageUrl!), (counts.get(imageKey(problem.imageUrl!)) || 0) + 1);
  const others = new Set(otherUrls.map((url) => url.trim()).filter(Boolean).map(imageKey));
  const problemOnly = withPhoto.filter((problem) => (counts.get(imageKey(problem.imageUrl!)) || 0) > 1);
  const sharing = withPhoto.filter((problem) => {
    const key = imageKey(problem.imageUrl!);
    return (counts.get(key) || 0) > 1 || others.has(key);
  });
  const groups = new Map<string, CoverOwner[]>();
  for (const problem of sharing) {
    const key = imageKey(problem.imageUrl!);
    groups.set(key, [...(groups.get(key) || []), problem]);
  }
  return {
    problemsWithImage: withPhoto.length,
    problemsSharing: problemOnly.length,
    problemsSharingAny: sharing.length,
    sharedImageCount: new Set(problemOnly.map((problem) => imageKey(problem.imageUrl!))).size,
    groups: [...groups.entries()].map(([key, owners]) => ({ imageKey: key, imageUrl: owners[0].imageUrl || "", owners })),
  };
}
