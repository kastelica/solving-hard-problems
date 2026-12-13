import Link from "next/link";
import { listIssueCuration } from "@/lib/desk";
import { CurationDesk } from "./curation-desk";

export const dynamic = "force-dynamic";

export default async function ProblemsAdminPage() {
  const curation = await listIssueCuration();
  return (
    <section>
      <div className="adminHead">
        <div>
          <p className="eyebrow">Problems</p>
          <h1>Featured & photos</h1>
        </div>
        <Link className="primary" href="/admin/problems/new">
          + Add problem
        </Link>
      </div>
      <p className="lede">Feature up to six problems for the home page, set city, state, country, or global geography, and attach a cover photo. Ranks run from 1 to 6. Saving writes straight to shp.issues.</p>
      {!curation.configured ? <p className="authNote">Supabase is not configured, so this page cannot load problems.</p> : null}
      {curation.error ? <p className="authNote">{curation.error}</p> : null}
      <CurationDesk initial={curation.issues} />
    </section>
  );
}
