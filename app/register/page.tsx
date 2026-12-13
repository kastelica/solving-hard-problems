import { pageMetadata } from "@/lib/seo";
import { registerAction } from "./actions";

export const metadata = pageMetadata({
  title: "Join",
  description: "Create an account on Solving Hard Problems.",
  path: "/register",
  noindex: true,
});

const ERRORS: Record<string, string> = {
  config: "Joining needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or the anon key).",
  name: "Add the name you want on your profile.",
  password: "Use a password of at least 8 characters.",
  handle: "Handles use lowercase letters, numbers, and hyphens.",
  taken: "That handle is already in use.",
  invalid: "We couldn't create that account. Try a different email.",
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = params.next && params.next.startsWith("/") ? params.next : "/profile";
  const message = params.error ? ERRORS[params.error] : "";
  return (
    <section className="authCard">
      <p className="eyebrow">Your account</p>
      <h1>Join</h1>
      <p className="lede">A name is enough. A handle and a city can wait.</p>
      {message ? <p className="authNote">{message}</p> : null}
      <form action={registerAction} className="stackForm">
        <input type="hidden" name="next" value={next} />
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label className="field">
          Display name
          <input name="displayName" autoComplete="name" required />
        </label>
        <div className="two">
          <label className="field">
            Handle
            <input name="handle" placeholder="optional" autoComplete="username" />
          </label>
          <label className="field">
            City
            <input name="city" placeholder="optional" />
          </label>
        </div>
        <button className="primary" type="submit">
          Create account
        </button>
      </form>
      <p className="authSwitch">
        Already have an account? <a href={`/login?next=${encodeURIComponent(next)}`}>Sign in</a>
      </p>
    </section>
  );
}
