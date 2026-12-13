import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BriefView } from "@/components/brief-view";
import { getViewer } from "@/lib/auth";
import { isPublicProblem, lookupIssue } from "@/lib/repository";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lookup = await lookupIssue(id);
  if (!lookup.configured) {
    const numeric = Number(id);
    if (!Number.isInteger(numeric)) notFound();
    return (
      <Suspense fallback={<p className="wrap">Loading brief…</p>}>
        <BriefView id={numeric} />
      </Suspense>
    );
  }
  if (!lookup.issue) notFound();
  if (!isPublicProblem(lookup.issue.status)) {
    const viewer = await getViewer();
    if (viewer?.role !== "admin") notFound();
    return (
      <Suspense fallback={<p className="wrap">Loading brief…</p>}>
        <BriefView id={lookup.issue.id} preview={lookup.issue} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<p className="wrap">Loading brief…</p>}>
      <BriefView id={lookup.issue.id} />
    </Suspense>
  );
}
