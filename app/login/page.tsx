import { pageMetadata } from "@/lib/seo";
import { loginAction } from "./actions";

export const metadata = pageMetadata({
  title: "Sign in",
  description: "Sign in to pick up your profile, votes, and rooms.",
  path: "/login",
  noindex: true,
});

const ERRORS: Record<string, string> = {
  config: "Sign-in needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or the anon key).",
  invalid: "That email and password didn't match.",
  confirm: "Check your email to confirm the account, then sign in.",
  callback: "That confirmation link expired or was already used. Sign in, or join again.",
  exists: "An account with that email already exists. Sign in instead.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = params.next && params.next.startsWith("/") ? params.next : "/profile";
  const message = params.error ? ERRORS[params.error] : "";
  return (
    <section className="authCard">
      <p className="eyebrow">Your account</p>
      <h1>Sign in</h1>
      <p className="lede">Pick up your profile, your votes, and the rooms you follow.</p>
      {message ? <p className="authNote">{message}</p> : null}
      <form action={loginAction} className="stackForm">
        <input type="hidden" name="next" value={next} />
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="primary" type="submit">
          Sign in
        </button>
      </form>
      <p className="authSwitch">
        New here? <a href={`/register?next=${encodeURIComponent(next)}`}>Create an account</a>
      </p>
    </section>
  );
}
