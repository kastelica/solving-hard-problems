import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/repository";

export const dynamic = "force-dynamic";

type Profile = {
  display_name: string | null;
  handle: string | null;
  bio: string | null;
  city: string | null;
  skills: string | null;
  website: string | null;
};

export default async function PublicProfile({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const admin = supabaseAdmin();
  if (!admin) notFound();
  const { data } = await admin.schema("shp").from("profiles").select("display_name, handle, bio, city, skills, website").eq("handle", handle.toLowerCase()).maybeSingle();
  const profile = data as Profile | null;
  if (!profile) notFound();
  const skills = (profile.skills || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return (
    <article className="profilePage wrap publicProfile">
      <p className="eyebrow">Member</p>
      <h1>{profile.display_name || profile.handle}</h1>
      <p className="lede">
        @{profile.handle}
        {profile.city ? ` · ${profile.city}` : ""}
      </p>
      {profile.bio ? <p className="profileBio">{profile.bio}</p> : <p className="hint">No bio yet.</p>}
      {skills.length ? (
        <ul className="skillList">
          {skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      ) : null}
      {profile.website ? (
        <p>
          <a className="textLink" href={profile.website}>
            {profile.website.replace(/^https?:\/\//, "")}
          </a>
        </p>
      ) : null}
    </article>
  );
}
