import { HomeView } from "@/components/home-view";
import { JsonLd } from "@/components/json-ld";
import { loadDirectory } from "@/lib/directory";
import { upcomingEvents } from "@/lib/model";
import { eventJsonLd, pageMetadata, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";

export const metadata = pageMetadata({
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  path: "/",
});

export const revalidate = 60;

export default async function Page() {
  const data = await loadDirectory();
  const meetings = upcomingEvents(data).slice(0, 12);
  const events = meetings
    .map((event) => eventJsonLd(event, data.issues.find((issue) => issue.id === event.issueId)))
    .filter(Boolean);
  return (
    <>
      {events.length ? <JsonLd data={events} /> : null}
      <HomeView
        initialIssues={data.issues}
        initialEvents={data.events}
        initialIdeaCount={data.posts.filter((post) => post.kind === 3).length}
      />
    </>
  );
}
