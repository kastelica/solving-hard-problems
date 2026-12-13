import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BriefView } from "@/components/brief-view";
import { JsonLd } from "@/components/json-ld";
import { getViewer } from "@/lib/auth";
import { topicHref } from "@/lib/browse";
import { eventWhen, sampleCommunity } from "@/lib/model";
import { problemHref } from "@/lib/places";
import { isPublicProblem, lookupIssue, lookupIssueEvents } from "@/lib/repository";
import { breadcrumbJsonLd, clipMeta, eventJsonLd, pageMetadata, queryHas, SITE_DESCRIPTION } from "@/lib/seo";
import type { EventRec, Issue } from "@/lib/types";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const getIssue = cache(lookupIssue);

function sampleIssue(id: string) {
  return sampleCommunity().issues.find((issue) => issue.slug === id || String(issue.id) === id) ?? null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const query = await searchParams;
  const lookup = await getIssue(id);
  const issue = lookup.configured ? lookup.issue : sampleIssue(id);
  if (!issue || !isPublicProblem(issue.status)) {
    return pageMetadata({
      title: "Problem not found",
      description: "That problem is not on the desk.",
      path: `/problems/${id}`,
      noindex: true,
    });
  }
  const description = clipMeta(issue.summary || issue.question || SITE_DESCRIPTION);
  return pageMetadata({
    title: issue.title,
    description,
    path: problemHref(issue),
    image: issue.imageUrl,
    type: "article",
    noindex: queryHas(query, ["tab"]),
  });
}

function upcoming(events: EventRec[]) {
  const now = Date.now();
  return events.filter((event) => eventWhen(event).getTime() > now).sort((a, b) => eventWhen(a).getTime() - eventWhen(b).getTime());
}

function problemJsonLd(issue: Issue, events: EventRec[]) {
  const topic = topicHref(issue.category);
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Problems", path: "/problems" },
    ...(topic ? [{ name: issue.category, path: topic }] : []),
    { name: issue.title, path: problemHref(issue) },
  ];
  return [breadcrumbJsonLd(crumbs), ...events.map((event) => eventJsonLd(event, issue)).filter(Boolean)];
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const lookup = await getIssue(id);
  if (!lookup.configured) {
    const issue = sampleIssue(id);
    if (!issue || !isPublicProblem(issue.status)) notFound();
    const events = upcoming(sampleCommunity().events.filter((event) => event.issueId === issue.id));
    return (
      <>
        <JsonLd data={problemJsonLd(issue, events)} />
        <Suspense fallback={<p className="wrap">Loading brief…</p>}>
          <BriefView id={String(issue.id)} seed={issue} />
        </Suspense>
      </>
    );
  }
  if (!lookup.issue) notFound();
  if (!isPublicProblem(lookup.issue.status)) {
    const viewer = await getViewer();
    if (viewer?.role !== "admin") notFound();
    return (
      <Suspense fallback={<p className="wrap">Loading brief…</p>}>
        <BriefView id={id} preview={lookup.issue} />
      </Suspense>
    );
  }
  const events = upcoming(await lookupIssueEvents(lookup.issue.id));
  return (
    <>
      <JsonLd data={problemJsonLd(lookup.issue, events)} />
      <Suspense fallback={<p className="wrap">Loading brief…</p>}>
        <BriefView id={id} seed={lookup.issue} />
      </Suspense>
    </>
  );
}
