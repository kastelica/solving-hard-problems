"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { firstName } from "@/lib/member";
import { CoverFrame } from "@/components/problem-photo";
import { clip, eventWhen, featuredIssues, formatWhen, ideasFor, issueLinks, openQuestions, roomPosts, sceneFor, upcomingEvents } from "@/lib/model";

const SCOPES = ["San Diego", "California", "National"] as const;

export function HomeView() {
  const { data, user, ready } = useCommunity();
  const viewer = useViewer();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [peek, setPeek] = useState<"Latest" | "Unread" | "Questions">("Latest");
  const now = useMemo(() => new Date(), []);
  const meetings = upcomingEvents(data, now).slice(0, 3);
  const questions = openQuestions(data);
  const pilots = data.posts.filter((post) => post.kind === 3 && (data.plans[post.id]?.stage ?? 0) < 4);
  const spotlight = useMemo(() => {
    return [...data.issues].sort((a, b) => {
      const score = (issue: typeof a) => openQuestions(data, issue.id).length * 10 + issue.urgency * 3 + issue.severity;
      return score(b) - score(a);
    })[0];
  }, [data]);
  const spotlightQuestion = spotlight ? openQuestions(data, spotlight.id)[0] : undefined;
  const featured = useMemo(() => featuredIssues(data.issues), [data.issues]);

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
          <img src="/illustrations/hero.svg" alt="" />
        </div>
        <div className="welcome heroWelcome">
          <h1>
            {viewer ? (
              <>
                Welcome back, <em>{firstName(viewer.displayName, viewer.email)}.</em>
              </>
            ) : (
              <>Solve hard problems together.</>
            )}
          </h1>
          <p className="lede">{viewer ? "Pick up a problem already in motion." : "A community desk for San Diego, California, and the country."}</p>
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
          <div className="scopeJump">
            {SCOPES.map((scope) => (
              <Link key={scope} href={`/problems?scope=${encodeURIComponent(scope)}`}>
                {scope}
              </Link>
            ))}
            <Link href="/map">Local map</Link>
          </div>
          {ready && data.issues.length ? <p className="heroMeta">{deskLine(data.issues, pilots.length, upcomingEvents(data, now).length, questions.length)}</p> : null}
        </div>
      </section>
      {ready && featured.length ? (
        <section className="wrap featuredShelf" aria-labelledby="featured-heading">
          <div className="between featuredHead">
            <h2 id="featured-heading">Featured problems</h2>
            <Link href="/problems" className="textLink">
              Explore all <ArrowRight aria-hidden />
            </Link>
          </div>
          <div className="featuredGrid">
            {featured.map((issue) => {
              const place = issue.placeLabel || data.locations[`p${issue.id}`]?.label;
              const scope = (issue.siteScope || issue.scope || "Problem").toUpperCase();
              const excerpt = (issue.summary || issue.question || "").replace(/\s+/g, " ").trim();
              return (
                <Link key={issue.id} href={`/problems/${issue.id}`} className="featuredCard">
                  <CoverFrame src={issue.imageUrl} alt={issue.imageAlt || ""} />
                  <span className="featuredKicker">
                    <span className="scopeBadge">{scope}</span>
                    {place ? <span className="featuredPlace">{place}</span> : null}
                  </span>
                  <h3>{issue.title}</h3>
                  <p className="featuredExcerpt">{excerpt}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
      {ready && spotlight ? (
        <section className="wrap attention">
          <article className="spotlight">
            <p className="kicker">Needs attention</p>
            <h2>
              <Link href={`/problems/${spotlight.id}`}>{spotlight.title}</Link>
            </h2>
            <p>{spotlightQuestion ? spotlightQuestion.body : spotlight.question}</p>
            <p className="spotMeta">
              {spotlight.scope} · Urgency {spotlight.urgency}/5
              {spotlightQuestion ? " · Open question" : ""}
            </p>
            <div className="row">
              <Link className="primary" href={`/problems/${spotlight.id}`}>
                Open the brief
              </Link>
              <Link className="textLink" href={`/chat?room=${spotlight.id}`}>
                Join the room
              </Link>
            </div>
          </article>
        </section>
      ) : null}
      <div className="wrap grid">
        <section>
          <div className="between">
            <h2>{featured.length ? "On the desk" : "Featured problems"}</h2>
            <Link href="/problems" className="textLink">
              Explore all <ArrowRight aria-hidden />
            </Link>
          </div>
          {[0, 1, 2].map((id) => {
            const issue = data.issues.find((item) => item.id === id);
            if (!issue) return null;
            const ideas = ideasFor(data, id);
            const related = issueLinks(data.edges, id);
            const next = upcomingEvents(data, now).find((event) => event.issueId === id);
            const latest = roomPosts(data, id).at(-1);
            return (
              <article className="problem feature" key={id}>
                <div className="lead">
                  <Link href={`/problems/${id}`} className="featureArt" dangerouslySetInnerHTML={{ __html: sceneFor(id) }} />
                  <div className="story">
                    <h3>
                      <Link href={`/problems/${id}`}>{issue.title}</Link>
                    </h3>
                    <p>{issue.question}</p>
                    <div className="conversationLine">
                      <Link href={`/chat?room=${id}`}>Chat {roomPosts(data, id).length}</Link>
                      <Link href={`/problems/${id}?tab=3`}>{ideas.length} ideas</Link>
                    </div>
                  </div>
                </div>
                {latest ? (
                  <Link className="dispatch" href={`/chat?room=${id}&jump=${latest.id}`}>
                    <strong>{latest.author || user.name}</strong>
                    <span>“{clip(latest.body, 88)}”</span>
                  </Link>
                ) : null}
                <div className="connections">
                  <div className="links">
                    <Link href={`/connections?focus=${id}`} className="featureLabel">
                      {related.length} related problems →
                    </Link>
                    <div>
                      {related.slice(0, 2).map((link) => (
                        <Link key={link.other} href={`/problems/${link.other}`}>
                          {data.issues.find((item) => item.id === link.other)?.title}
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div className="dates">
                    <Link href={next ? `/meetings?event=${next.id}` : `/meetings?issue=${id}`} className="featureLabel">
                      {next ? "Upcoming meeting" : "Plan a meeting"} →
                    </Link>
                    {next ? (
                      <span className="nextTime">
                        {formatWhen(eventWhen(next, now), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                        {next.online ? " · Online" : ""}
                      </span>
                    ) : (
                      <small>None scheduled</small>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
        <aside>
          <div className="between">
            <h2>Upcoming meetings</h2>
            <Link href="/meetings" className="textLink">
              View all <ArrowRight aria-hidden />
            </Link>
          </div>
          <div className="panel">
            {meetings.map((event) => {
              const when = eventWhen(event, now);
              return (
                <Link key={event.id} href={`/meetings?event=${event.id}`} className="meeting">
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
              );
            })}
          </div>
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

function deskLine(issues: { scope: string; siteScope?: string | null }[], pilots: number, meetings: number, questions: number) {
  const scopes = new Set(issues.map((issue) => issue.siteScope || issue.scope));
  const places: string[] = [];
  if (scopes.has("San Diego") || scopes.has("Local")) places.push("San Diego");
  if (scopes.has("California")) places.push("California");
  if (scopes.has("National")) places.push("the U.S.");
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
