import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { safeNext } from "@/lib/member";
import { originFrom } from "@/lib/origin";
import { publicSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = originFrom(request.headers);
  const next = safeNext(url.searchParams.get("next"), "/profile");
  const code = url.searchParams.get("code");
  const env = publicSupabaseEnv();
  if (!code || !env) return NextResponse.redirect(`${origin}/login?error=callback`);

  const cookieStore = await cookies();
  let response = NextResponse.redirect(`${origin}${next}`);
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
          response.cookies.set(name, value, options);
        });
      },
    },
  });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${origin}/login?error=callback`);
  return response;
}
