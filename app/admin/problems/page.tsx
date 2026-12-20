import Link from "next/link";
import { SharedPhotos } from "@/components/admin/shared-photos";
import { listIssueCuration } from "@/lib/desk";
import { draftLinks, type DraftProblem } from "@/lib/draft-problems";
import { sharedCoverReport } from "@/lib/images/shared-covers";
import { listOtherImageUrls } from "@/lib/images/used";
import { CurationDesk } from "./curation-desk";
import { DraftProblems } from "./drafts";

export const dynamic = "force-dynamic";

export default async function ProblemsAdminPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const query = await searchParams;
  const draftsView = query.view === "drafts";
  const curation = await listIssueCuration();
  const otherUrls = curation.configured ? await listOtherImageUrls() : [];
  const usedUrls = [...curation.issues.map((issue) => issue.imageUrl || ""), ...otherUrls].filter(Boolean);
  const drafts = curation.issues.filter((issue) => issue.status === "draft").map(toDraft);
  const published = curation.issues.filter((issue) => issue.status !== "draft");
  return (
    <section>
      <div className="adminHead">
        <div>
          <p className="eyebrow">Problems</p>
          <h1>{draftsView ? "Drafts" : "Featured & photos"}</h1>
        </div>
        <Link className="primary" href="/admin/problems/new">
          + Add problem
        </Link>
      </div>
      <nav className="adminSwitch" aria-label="Problem lists">
        <Link href="/admin/problems" aria-current={draftsView ? undefined : "page"}>Featured & photos</Link>
        <Link href="/admin/problems?view=drafts" aria-current={draftsView ? "page" : undefined}>Drafts{drafts.length ? ` (${drafts.length})` : ""}</Link>
      </nav>
      {draftsView ? <p className="lede">These problems are hidden. Preview one, edit it, then publish it when it should appear on the site.</p> : <p className="lede">Feature up to six problems for the home page, set city, state, country, or global geography, and attach a cover photo. Ranks run from 1 to 6. Saving writes straight to shp.issues.</p>}
      {!curation.configured ? <p className="authNote">Supabase is not configured, so this page cannot load problems.</p> : null}
      {curation.error ? <p className="authNote">{curation.error}</p> : null}
      {draftsView ? <DraftProblems initial={drafts} /> : <>
        <SharedPhotos report={sharedCoverReport(curation.issues, otherUrls)} usedUrls={usedUrls} />
        <CurationDesk initial={published} usedUrls={usedUrls} />
      </>}
    </section>
  );
}

function toDraft(issue: { id: number; title: string; placeLabel: string | null; summary: string | null }): DraftProblem {
  return { id: issue.id, title: issue.title, place: issue.placeLabel || "", summary: issue.summary, ...draftLinks(issue.id) };
}
