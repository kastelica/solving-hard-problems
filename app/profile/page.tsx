import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Your account",
  description: "Your profile on Solving Hard Problems.",
  path: "/profile",
  noindex: true,
});
import { updateProfile } from "./actions";
import { ProfileActivity } from "./activity";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  name: "A display name is required.",
  handle: "Handles use lowercase letters, numbers, and hyphens.",
  taken: "That handle is already in use.",
  website: "Website links should start with http:// or https://.",
  save: "The profile could not be saved.",
};

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/profile");
  const params = await searchParams;
  return (
    <section className="profilePage wrap">
      <p className="eyebrow">Your account</p>
      <h1>{viewer.displayName}</h1>
      <p className="lede">{viewer.email}</p>
      {params.saved ? <p className="authNote">Profile saved.</p> : null}
      {params.error ? <p className="authNote">{ERRORS[params.error] ?? "Could not save."}</p> : null}
      <form action={updateProfile} className="stackForm profileForm">
        <label className="field">
          Display name
          <input name="displayName" defaultValue={viewer.displayName} required />
        </label>
        <div className="two">
          <label className="field">
            Handle
            <input name="handle" defaultValue={viewer.handle ?? ""} placeholder="your-name" />
          </label>
          <label className="field">
            City or region
            <input name="city" defaultValue={viewer.city ?? ""} />
          </label>
        </div>
        <label className="field">
          Bio
          <textarea name="bio" rows={4} defaultValue={viewer.bio ?? ""} />
        </label>
        <label className="field">
          Skills and focus areas
          <input name="skills" defaultValue={viewer.skills ?? ""} placeholder="housing, transit, organizing" />
        </label>
        <label className="field">
          Website or social URL
          <input name="website" type="url" defaultValue={viewer.website ?? ""} placeholder="https://" />
        </label>
        <button className="primary" type="submit">
          Save profile
        </button>
      </form>
      {viewer.handle ? (
        <p className="authSwitch">
          Public page: <a href={`/u/${viewer.handle}`}>solvinghardproblems.online/u/{viewer.handle}</a>
        </p>
      ) : null}
      <h2 className="activityHead">Your activity</h2>
      <ProfileActivity />
    </section>
  );
}
