"use client";

import { HomeGoalExplorer, HomeProblems } from "./home-explorers";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { firstName } from "@/lib/member";
import { IdeaEventChip } from "@/components/idea-event-chip";
import { normalizeCountryName } from "@/lib/geo";
import { clip, eventWhen, formatWhen, upcomingEvents } from "@/lib/model";
import type { EventRec, Issue } from "@/lib/types";

function isListed(issue: Issue) {
  const status = issue.status?.trim() ?? "";
  return status === "" || status === "published";
}

export function HomeView({
  initialIssues = [],
  initialEvents = [],
  initialIdeaCount = 0,
}: {
  initialIssues?: Issue[];
  initialEvents?: EventRec[];
  initialIdeaCount?: number;
}) {
  const { data, user, ready } = useCommunity();
  const viewer = useViewer();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [peek, setPeek] = useState<"Latest" | "Unread" | "Questions">("Latest");
  const now = useMemo(() => new Date(), []);
  const issues = ready && data.issues.length ? data.issues : initialIssues;
  const events = ready && data.events.length ? data.events : initialEvents;
  const meetings = upcomingEvents({ ...data, events }, now).slice(0, 3);
  const ideaCount = ready ? data.posts.filter((post) => post.kind === 3).length : initialIdeaCount;
  const meetingCount = upcomingEvents({ ...data, events }, now).length;
  const listed = useMemo(() => issues.filter(isListed), [issues]);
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
          <p className="lede">Find real problems, choose shared goals, and work out how to reach them.</p>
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
          {listed.length ? (
            <p className="heroMeta">
              <SummaryLine issues={listed} ideas={ideaCount} meetings={meetingCount} />
            </p>
          ) : null}
        </div>
      </section>
      <HomeProblems issues={listed} />
      <div className="wrap grid homeWorkGrid">
        <HomeGoalExplorer issues={listed} />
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

const CITY_LIMIT = 3;
const STATE_LIMIT = 2;

function problemsHref(geo: "city" | "state" | "country" | "global", place?: string) {
  const params = new URLSearchParams({ geo });
  if (place) params.set("place", place);
  return `/problems?${params.toString()}`;
}

function rankedNames(issues: Issue[], level: Issue["geoLevel"], field: "city" | "state" | "country") {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    if (issue.geoLevel !== level) continue;
    const raw = issue[field]?.trim();
    if (!raw) continue;
    const name = field === "country" ? normalizeCountryName(raw) ?? raw : raw;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

function countryPhrase(name: string) {
  if (name === "United States" || name === "United Kingdom") return `the ${name}`;
  return name;
}

function SummaryLine({ issues, ideas, meetings }: { issues: Issue[]; ideas: number; meetings: number }) {
  const cities = rankedNames(issues, "city", "city");
  const states = rankedNames(issues, "state", "state");
  const countries = rankedNames(issues, "country", "country");
  const shownCities = cities.slice(0, CITY_LIMIT);
  const extraCities = cities.length - shownCities.length;
  const shownStates = states.slice(0, STATE_LIMIT);
  const extraStates = states.length - shownStates.length;
  const places: { key: string; href: string; label: string }[] = [
    ...shownCities.map((name) => ({ key: `city:${name}`, href: problemsHref("city", name), label: name })),
  ];
  if (extraCities > 0) {
    places.push({
      key: "more-cities",
      href: problemsHref("city"),
      label: `${extraCities} more ${extraCities === 1 ? "city" : "cities"}`,
    });
  }
  const broader: { key: string; href: string; label: string }[] = [
    ...shownStates.map((name) => ({ key: `state:${name}`, href: problemsHref("state", name), label: name })),
  ];
  if (extraStates > 0) {
    broader.push({
      key: "more-states",
      href: problemsHref("state"),
      label: `${extraStates} more ${extraStates === 1 ? "state" : "states"}`,
    });
  }
  for (const name of countries) {
    broader.push({ key: `country:${name}`, href: problemsHref("country", name), label: countryPhrase(name) });
  }
  if (issues.some((issue) => issue.geoLevel === "global")) {
    broader.push({ key: "worldwide", href: problemsHref("global"), label: "worldwide" });
  }
  const extras = [
    ideas > 0 ? `${ideas} ${ideas === 1 ? "idea" : "ideas"}` : "",
    meetings > 0 ? `${meetings} upcoming ${meetings === 1 ? "meeting" : "meetings"}` : "",
  ].filter(Boolean);
  const count = issues.length;
  return (
    <>
      <span className="heroSummaryFull">
        {count} active {count === 1 ? "problem" : "problems"}
        {places.length ? <> in {joinLinks(places)}</> : null}
        {broader.length ? (
          <>
            {places.length ? ", plus " : " in "}
            {joinLinks(broader)}
          </>
        ) : null}
        {extras.length ? ` · ${extras.join(" · ")}` : ""}. <Link href="/map" className="heroMap">See them on the SHP Map →</Link>
      </span>
      <ShortSummary count={count} ideas={ideas} meetings={meetings} />
    </>
  );
}

function ShortSummary({ count, ideas, meetings }: { count: number; ideas: number; meetings: number }) {
  const parts: { key: string; href: string; label: string }[] = [
    { key: "problems", href: "/problems", label: `${count} ${count === 1 ? "problem" : "problems"}` },
  ];
  if (ideas > 0) parts.push({ key: "ideas", href: "/goals", label: `${ideas} ${ideas === 1 ? "idea" : "ideas"}` });
  if (meetings > 0) parts.push({ key: "meetings", href: "/meetings", label: `${meetings} ${meetings === 1 ? "meeting" : "meetings"}` });
  return (
    <span className="heroSummaryShort">
      {parts.map((part, index) => (
        <span key={part.key} className="heroCount">
          {index > 0 ? " · " : null}
          <Link href={part.href}>{part.label}</Link>
        </span>
      ))}
      <span className="heroCount">
        {" · "}
        <Link href="/map" className="heroMap">
          SHP Map →
        </Link>
      </span>
    </span>
  );
}

function joinLinks(items: { key: string; href: string; label: string }[]) {
  return items.map((item, index) => {
    const last = index === items.length - 1;
    const separator = index === 0 ? null : last ? " and " : ", ";
    return (
      <span key={item.key}>
        {separator}
        <Link href={item.href}>{item.label}</Link>
      </span>
    );
  });
}
