"use server";

import { redirect } from "next/navigation";
import { getViewer, saveProfile } from "@/lib/auth";
import { normalizeHandle, validHandle } from "@/lib/member";
import { supabaseAdmin } from "@/lib/repository";

export async function updateProfile(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/profile");
  const displayName = String(formData.get("displayName") ?? "").trim();
  const handle = normalizeHandle(String(formData.get("handle") ?? ""));
  const website = String(formData.get("website") ?? "").trim();
  if (!displayName) redirect("/profile?error=name");
  if (handle && !validHandle(handle)) redirect("/profile?error=handle");
  if (website && !/^https?:\/\//i.test(website)) redirect("/profile?error=website");
  if (handle) {
    const admin = supabaseAdmin();
    if (admin) {
      const { data } = await admin.schema("shp").from("profiles").select("id").eq("handle", handle).maybeSingle();
      if (data && data.id !== viewer.id) redirect("/profile?error=taken");
    }
  }
  const saved = await saveProfile({
    id: viewer.id,
    display_name: displayName,
    handle: handle || null,
    bio: String(formData.get("bio") ?? "").trim() || null,
    city: String(formData.get("city") ?? "").trim() || null,
    skills: String(formData.get("skills") ?? "").trim() || null,
    website: website || null,
    email: viewer.email,
  });
  if (!saved.saved) redirect("/profile?error=save");
  redirect(handle ? `/u/${handle}` : "/profile?saved=1");
}
