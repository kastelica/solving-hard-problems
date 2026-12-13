"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/member";
import { createAuthServer } from "@/lib/supabase/server";

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""), "/profile");
  const supabase = await createAuthServer();
  if (!supabase) redirect(`/login?error=config&next=${encodeURIComponent(next)}`);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=invalid&next=${encodeURIComponent(next)}`);
  redirect(next);
}
