import { cache } from "react";
import type { MemberRole, Viewer } from "./member";
import { supabaseAdmin } from "./repository";
import { createAuthServer } from "./supabase/server";

export type { MemberRole, Viewer } from "./member";

type ProfileRow = {
  id: string;
  email: string | null;
  handle: string | null;
  display_name: string | null;
  bio: string | null;
  city: string | null;
  skills: string | null;
  website: string | null;
  role: string | null;
};

export function adminEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function viewerFrom(row: ProfileRow, fallbackEmail: string): Viewer {
  const email = (row.email || fallbackEmail || "").toLowerCase();
  const listed = adminEmails().includes(email);
  const role: MemberRole = listed || row.role === "admin" ? "admin" : "member";
  return {
    id: row.id,
    email,
    displayName: row.display_name?.trim() || email.split("@")[0] || "Member",
    handle: row.handle,
    bio: row.bio,
    city: row.city,
    skills: row.skills,
    website: row.website,
    role,
  };
}

async function loadProfile(id: string) {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.schema("shp").from("profiles").select("*").eq("id", id).maybeSingle();
  if (error) return null;
  return (data as ProfileRow | null) ?? null;
}

export async function saveProfile(row: Partial<ProfileRow> & { id: string }) {
  const admin = supabaseAdmin();
  if (!admin) return { saved: false as const, error: "Supabase is not configured on the server." };
  const payload = { ...row, updated_at: new Date().toISOString() };
  const { error } = await admin.schema("shp").from("profiles").upsert(payload);
  if (error) return { saved: false as const, error: error.message };
  return { saved: true as const };
}

export const getViewer = cache(async (): Promise<Viewer | null> => {
  try {
    const supabase = await createAuthServer();
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims?.sub) return null;
    const id = String(data.claims.sub);
    const email = String(data.claims.email ?? "").trim().toLowerCase();
    const meta = data.claims.user_metadata as { display_name?: string } | undefined;
    const existing = await loadProfile(id);
    const listed = adminEmails().includes(email);
    if (!existing) {
      const created: ProfileRow = {
        id,
        email,
        handle: null,
        display_name: meta?.display_name?.trim() || email.split("@")[0] || "Member",
        bio: null,
        city: null,
        skills: null,
        website: null,
        role: listed ? "admin" : "member",
      };
      await saveProfile({ ...created, created_at: new Date().toISOString() } as Partial<ProfileRow> & { id: string });
      return viewerFrom(created, email);
    }
    if (listed && existing.role !== "admin") {
      await saveProfile({ id, role: "admin", email: email || existing.email });
      existing.role = "admin";
    }
    if (email && existing.email !== email) {
      await saveProfile({ id, email });
      existing.email = email;
    }
    return viewerFrom(existing, email);
  } catch {
    return null;
  }
});
