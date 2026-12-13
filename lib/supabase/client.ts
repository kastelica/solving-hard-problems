import { createBrowserClient } from "@supabase/ssr";
import { publicSupabaseEnv } from "./env";

export function createAuthBrowser() {
  const env = publicSupabaseEnv();
  if (!env) return null;
  return createBrowserClient(env.url, env.key);
}
