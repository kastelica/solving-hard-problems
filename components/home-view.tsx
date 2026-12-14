"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { firstName } from "@/lib/member";
import { CoverFrame, ProblemThumb } from "@/components/problem-photo";
import { IdeaEventChip } from "@/components/idea-event-chip";
import { PlaceBadge } from "@/components/browse-links";
import { formatPhotoCredit } from "@/lib/images/credit";
import { GeoLabel } from "@/components/geo-label";
import { clip, compareIssues, eventWhen, featuredIssues, formatWhen, openQuestions, upcomingEvents } from "@/lib/model";
import { problemHref } from "@/lib/places";
import type { EventRec, Issue } from "@/lib/types";

const EXPLORE_PAGE = 5;
const EXPLORE_SORTS = [
  ["featured", "Featured"],
  ["newest", "Newest"],
  ["urgent", "Most urgent"],
] as const;
const EXPLORE_GEOS = [
  ["all", "All"],
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["global", "Global"],
] as const;

type ExploreSort = (typeof EXPLORE_SORTS)[number][0];
type ExploreGeo = (typeof EXPLORE_GEOS)[number][0];

function isListed(issue: Issue) {
  const status = issue.status?.trim() ?? "";
  return status === "" || status === "published";
}

export function HomeView({ initialIssues = [], initialEvents = [] }: { initialIssues?: Issue[]; initialEvents?: EventRec[] }) {
  const { data, user, ready } = useCommunity();
  const viewer = useViewer();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [peek, setPeek] = useState<"Latest" | "Unread" | "Questions">("Latest");
  const [exploreSort, setExploreSort] = useState<ExploreSort>("featured");
  const [exploreGeo, setExploreGeo] = useState<ExploreGeo>("all");
  const [explorePage, setExplorePage] = useState(0);
  const now = useMemo(() => new Date(), []);
  const issues = ready && data.issues.length ? data.issues : initialIssues;
  const events = ready && data.events.length ? data.events : initialEvents;
  const meetings = upcomingEvents({ ...data, events }, now).slice(0, 3);
  const questions = openQuestions(data);
  const pilots = data.posts.filter((post) => post.kind === 3 && (data.plans[post.id]?.stage ?? 0) < 4);
  const listed = useMemo(() => issues.filter(isListed), [issues]);
  const featured = useMemo(() => featuredIssues(listed), [listed]);
  const exploreRows = useMemo(() => {
    const rows = listed.filter((issue) => exploreGeo === "all" || issue.geoLevel === exploreGeo);
    if (exploreSort === "newest") return rows.sort((a, b) => b.id - a.id);
    if (exploreSort === "urgent") return rows.sort((a, b) => b.urgency - a.urgency || b.severity - a.severity || a.id - b.id);
    return rows.sort(compareIssues);
  }, [listed, exploreGeo, exploreSort]);
  const explorePages = Math.max(1, Math.ceil(exploreRows.length / EXPLORE_PAGE));
  const exploreIndex = exploreRows.length ? Math.min(explorePage, explorePages - 1) : 0;
  const exploreSlice = exploreRows.slice(exploreIndex * EXPLORE_PAGE, exploreIndex * EXPLORE_PAGE + EXPLORE_PAGE);
  useEffect(() => {
    setExplorePage(0);
  }, [exploreSort, exploreGeo]);

  function search(event: FormEvent) {
    event.preventDefault();
    router.push(`/problems?q=${encodeURIComponent(query.trim())}`);
  }

  const preview = data.posts
    .filter((post) => {
      if (post.kind === 3) return false;
      const meta = data.chatMeta[post.id];
      if (peek === "Questions" && (meta?.type !== "Question" || meta.resolved)) return false;
      if (peek === "Unread" && (!post.author || post.id <= (user.seen[post.issueId] ?? -1))) return false;
      return true;
    })
    .slice()
    .reverse()
    .slice(0, 4);

  return (
    <>
      <section className="front wrap">
        <div className="coast">
          <Image src="/illustrations/hero.svg" alt="" fill priority sizes="(max-width: 800px) 110vw, 64vw" />
        </div>
        <div className="welcome heroWelcome">
          {viewer ? <p className="heroGreeting">Welcome back, {firstName(viewer.displayName, viewer.email)}</p> : null}
          <h1>Less outrage. More fixes.</h1>
          <p className="lede">Search real local and national problems, compare ideas, and organize what works.</p>
          <form className="heroSearch" onSubmit={search}>
            <label className="sr" htmlFor="hero-search">
              Search problems
            </label>
            <input
              id="hero-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search problems, places, or questions"
            />
            <button className="primary" type="submit">
              Search
            </button>
          </form>
          <div className="geoPills homeGeo">
            <Link href="/problems">All</Link>
            <Link href="/problems?geo=city">City</Link>
            <Link href="/problems?geo=state">State</Link>
            <Link href="/problems?geo=country">Country</Link>
            <Link href="/problems?geo=global">Global</Link>
            <Link href="/map">SHP Map</Link>
          </div>
          {listed.length ? <p className="heroMeta">{deskLine(listed, pilots.length, upcomingEvents({ ...data, events }, now).length, questions.length)}</p> : null}
        </div>
      </section>
      {featured.length ? (
        <section className="wrap featuredShelf" aria-labelledby="featured-heading">
          <div className="between featuredHead">
            <h2 id="featured-heading">Featured problems</h2>
            <Link href="/problems" className="textLink">
              Explore all <ArrowRight aria-hidden />
            </Link>
          </div>
          <div className="featuredGrid">
            {featured.map((issue, index) => {
              const excerpt = (issue.summary || issue.question || "").replace(/\s+/g, " ").trim();
              return (
                <Link key={issue.id} href={problemHref(issue)} className="featuredCard">
                  <CoverFrame src={issue.imageUrl} alt={issue.imageAlt || issue.title} priority={index === 0} sizes="(max-width: 800px) 100vw, 33vw" />
                  {formatPhotoCredit(issue) ? <span className="featuredCredit">{formatPhotoCredit(issue)}</span> : null}
                  <span className="featuredKicker">
                    <GeoLabel issue={issue} />
                  </span>
                  <h3>{issue.title}</h3>
                  <p className="featuredExcerpt">{excerpt}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
      <div className="wrap grid">
        <section>
          <div className="between">
            <h2>Explore problems</h2>
            <Link href="/problems" className="textLink">
              Explore all <ArrowRight aria-hidden />
            </Link>
          </div>
          <ExploreControls
            sort={exploreSort}
            geo={exploreGeo}
            onSort={setExploreSort}
            onGeo={setExploreGeo}
          />
          {exploreSlice.length ? (
            <div className="exploreList" key={`${exploreSort}-${exploreGeo}-${exploreIndex}`}>
              {exploreSlice.map((issue) => (
                <article className="exploreRow" key={issue.id}>
                  <Link href={problemHref(issue)} className="exploreThumb" aria-label={issue.title}>
                    <ProblemThumb issue={issue} variant="row" />
                  </Link>
                  <div>
                    <PlaceBadge issue={issue} />
                    <h3>
                      <Link href={problemHref(issue)}>{issue.title}</Link>
                    </h3>
                    <p>{clip(issue.question, 140)}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mutedEmpty">No problems in this view.</p>
          )}
          {exploreRows.length ? (
            <nav className="explorePager" aria-label="Explore pages">
              <button type="button" aria-label="Previous page" disabled={exploreIndex === 0} onClick={() => setExplorePage(exploreIndex - 1)}>
                <ChevronLeft aria-hidden />
              </button>
              <span>
                {exploreIndex + 1} of {explorePages}
              </span>
              <button type="button" aria-label="Next page" disabled={exploreIndex >= explorePages - 1} onClick={() => setExplorePage(exploreIndex + 1)}>
                <ChevronRight aria-hidden />
              </button>
            </nav>
          ) : null}
        </section>
        <aside>
          <div className="between">
            <h2>Upcoming meetings</h2>
            <Link href="/meetings" className="textLink">
              View all <ArrowRight aria-hidden />
            </Link>
          </div>
          {meetings.length ? (
            <div className="panel">
              {meetings.map((event) => {
                const when = eventWhen(event, now);
                return (
                  <div key={event.id} className="meeting meetingStack">
                    <Link href={`/meetings?event=${event.id}`} className="meetingLink">
                      <div className="date">
                        {formatWhen(when, { month: "short" })}
                        <strong>{when.getDate()}</strong>
                      </div>
                      <div>
                        <b>{event.title}</b>
                        <div className="meta">
                          {["Town hall", "Working group", "Expert panel", "AI roundtable"][event.format]} ·{" "}
                          {formatWhen(when, { hour: "numeric", minute: "2-digit" })}
                          {user.rsvp.includes(event.id) ? " · Going" : ""}
                        </div>
                      </div>
                    </Link>
                    <IdeaEventChip postId={event.ideaPostId} />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mutedEmpty">No upcoming meetings.</p>
          )}
          <div className="between">
            <h2>Chat</h2>
            <Link href="/chat" className="textLink">
              Open chat
            </Link>
          </div>
          <div className="chatChoices">
            {(["Latest", "Unread", "Questions"] as const).map((item) => (
              <button key={item} type="button" className={peek === item ? "chosenPeek" : ""} onClick={() => setPeek(item)}>
                {item}
              </button>
            ))}
          </div>
          {preview.length ? (
            preview.map((post) => {
              const issue = data.issues.find((item) => item.id === post.issueId);
              return (
                <article className="peek" key={post.id}>
                  <div>
                    <Link href={`/chat?room=${post.issueId}`} className="peekTopic">
                      {issue?.title}
                    </Link>
                    <small>{post.example ? "Sample" : "New"}</small>
                  </div>
                  <Link href={`/chat?room=${post.issueId}&jump=${post.id}`} className="peekText">
                    <span>
                      <strong>{post.author || user.name}</strong> {clip(post.body, 110)}
                    </span>
                  </Link>
                </article>
              );
            })
          ) : (
            <p className="emptyPeek">{peek === "Unread" ? "You’re caught up." : "No open questions yet."}</p>
          )}
        </aside>
      </div>
    </>
  );
}

function ExploreControls({
  sort,
  geo,
  onSort,
  onGeo,
}: {
  sort: ExploreSort;
  geo: ExploreGeo;
  onSort: (sort: ExploreSort) => void;
  onGeo: (geo: ExploreGeo) => void;
}) {
  return (
    <div className="exploreSwitch">
      <div className="exploreTabs" role="tablist" aria-label="Sort problems">
        {EXPLORE_SORTS.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={sort === value} onClick={() => onSort(value)}>
            {label}
          </button>
        ))}
      </div>
      <div className="exploreGeo" role="group" aria-label="Geography">
        {EXPLORE_GEOS.map(([value, label], index) => (
          <span key={value} className="exploreGeoItem">
            {index > 0 ? <span aria-hidden="true">·</span> : null}
            <button type="button" aria-pressed={geo === value} onClick={() => onGeo(value)}>
              {label}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function deskLine(issues: Issue[], pilots: number, meetings: number, questions: number) {
  const cities = [...new Set(issues.filter((issue) => issue.geoLevel === "city" && issue.city).map((issue) => issue.city!))];
  const states = [...new Set(issues.filter((issue) => issue.geoLevel === "state" && issue.state).map((issue) => issue.state!))];
  const places = [...cities.slice(0, 3), ...states.slice(0, 2)];
  if (issues.some((issue) => issue.geoLevel === "country")) places.push("the U.S.");
  if (cities.length > 3) places.push(`${cities.length - 3} more cities`);
  const where = places.length ? ` across ${joinPlaces(places)}` : "";
  const extras = [
    pilots > 0 ? `${pilots} ${pilots === 1 ? "pilot" : "pilots"}` : "",
    meetings > 0 ? `${meetings} upcoming ${meetings === 1 ? "meeting" : "meetings"}` : "",
    questions > 0 ? `${questions} open ${questions === 1 ? "question" : "questions"}` : "",
  ].filter(Boolean);
  const extra = extras.length ? ` · ${extras.join(" · ")}` : "";
  const count = issues.length;
  return `${count} active ${count === 1 ? "problem" : "problems"}${where}${extra}.`;
}

function joinPlaces(places: string[]) {
  if (places.length === 1) return places[0];
  if (places.length === 2) return `${places[0]} & ${places[1]}`;
  return `${places.slice(0, -1).join(", ")} & ${places[places.length - 1]}`;
}
