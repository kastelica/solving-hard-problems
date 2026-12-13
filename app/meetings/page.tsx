import { Suspense } from "react";
import { MeetingsView } from "@/components/meetings-view";
import { JsonLd } from "@/components/json-ld";
import { loadDirectory } from "@/lib/directory";
import { upcomingEvents } from "@/lib/model";
import { eventJsonLd, pageMetadata, queryHas } from "@/lib/seo";

export const revalidate = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const params = await searchParams;
  return pageMetadata({
    title: "Meetings",
    description: "Upcoming town halls, working groups, and panels on problems already on the desk.",
    path: "/meetings",
    noindex: queryHas(params, ["event", "q"]),
  });
}

export default async function Page() {
  const data = await loadDirectory();
  const events = upcomingEvents(data)
    .slice(0, 40)
    .map((event) => eventJsonLd(event, data.issues.find((issue) => issue.id === event.issueId)))
    .filter(Boolean);
  return (
    <>
      {events.length ? <JsonLd data={events} /> : null}
      <Suspense fallback={<p className="wrap">Loading meetings…</p>}>
        <MeetingsView />
      </Suspense>
    </>
  );
}
