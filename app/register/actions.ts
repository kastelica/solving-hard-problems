"use server";

import { redirect } from "next/navigation";
import { saveProfile } from "@/lib/auth";
import { normalizeHandle, safeNext, validHandle } from "@/lib/member";
import { siteOrigin } from "@/lib/origin";
import { createAuthServer } from "@/lib/supabase/server";

export async function registerAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("displayName") ?? "").trim();
  const handleRaw = normalizeHandle(String(formData.get("handle") ?? ""));
  const city = String(formData.get("city") ?? "").trim();
  const next = safeNext(String(formData.get("next") ?? ""), "/profile");
  if (!displayName) redirect("/register?error=name");
  if (password.length < 8) redirect("/register?error=password");
  if (handleRaw && !validHandle(handleRaw)) redirect("/register?error=handle");
  const supabase = await createAuthServer();
  if (!supabase) redirect("/register?error=config");
  const origin = await siteOrigin();
  const emailRedirectTo = `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName }, emailRedirectTo },
  });
  if (error || !data.user) {
    const exists = /already/i.test(error?.message ?? "");
    redirect(exists ? "/login?error=exists" : "/register?error=invalid");
  }
  if (data.user.identities && data.user.identities.length === 0) redirect("/login?error=exists");
  const saved = await saveProfile({
    id: data.user.id,
    email,
    display_name: displayName,
    handle: handleRaw || null,
    city: city || null,
    role: "member",
  });
  if (!saved.saved && /handle|unique|duplicate/i.test(saved.error)) redirect("/register?error=taken");
  if (!data.session) redirect(`/login?error=confirm&next=${encodeURIComponent(next)}`);
  redirect(next);
}
