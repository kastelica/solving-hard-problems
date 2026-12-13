"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowLeft, Bookmark, Lightbulb, Waypoints } from "lucide-react";
import { BriefPhoto, PhotoLightbox } from "@/components/problem-photo";
import { CategoryLink, PlaceText } from "@/components/browse-links";
import { formatPhotoCredit } from "@/lib/images/credit";
import { GeoLabel } from "@/components/geo-label";
import { isHttpsPhoto } from "@/lib/photos";
import { useCommunity, useReloadIfMissing } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { ideaDetail, ideaHeadline } from "@/lib/idea-title";
import { eventWhen, formatWhen, ideasFor, issueLinks, openQuestions, roomPosts } from "@/lib/model";
import type { Issue } from "@/lib/types";

const TABS = [
  [0, "Overview"],
  [3, "Ideas"],
  [1, "Research"],
  [2, "Debate"],
  [4, "Actions"],
  [5, "Outcomes"],
] as const;

export function BriefView({ id: rawId, preview }: { id: string; preview?: Issue }) {
  const params = useSearchParams();
  const { data, user, open, addPost, toggleSaved, ready } = useCommunity();
  const viewer = useViewer();
  const stored = data.issues.find((item) => item.slug === rawId || String(item.id) === rawId);
  const record = useReloadIfMissing(ready && !preview && !stored, rawId);
  const issue = stored ?? preview;
  const [tab, setTab] = useState(Number(params.get("tab") ?? 0));
  const [body, setBody] = useState("");
  const [lightbox, setLightbox] = useState(false);
  if (!issue && (!ready || record === "pending")) return <section className="wrap"><p>Loading brief…</p></section>;
  if (!issue) return <section className="wrap"><p>That problem is not on the desk.</p></section>;
  const id = issue.id;
  const ideas = ideasFor(data, id);
  const lead = ideas[0];
  const plan = lead ? data.plans[lead.id] : undefined;
  const pin = data.locations[`p${id}`];
  const meetings = data.events.filter((event) => event.issueId === id);
  const questions = openQuestions(data, id);
  const related = issueLinks(data.edges, id);
  const kind = tab === 1 ? 1 : tab === 2 ? 2 : tab === 4 ? 4 : tab === 5 ? 5 : 0;
  const posts = data.posts.filter((post) => post.issueId === id && post.kind === kind);
  const saved = user.saved.includes(id);
  const hasPhoto = isHttpsPhoto(issue.imageUrl);

  function publish(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    addPost({ issueId: id, body: body.trim(), kind, type: tab === 5 ? "Action" : "Message", author: viewer?.displayName || user.name });
    setBody("");
  }

  return (
    <article className="brief wrap detailPage">
      <div className="split breadcrumb">
        <Link href="/problems" className="textLink"><ArrowLeft aria-hidden /> Problems</Link>
      </div>
      {preview ? <p className="draftBanner" role="status">Draft</p> : null}
      <div className={hasPhoto ? "briefTop withPhoto" : "briefTop"}>
        <div className="briefCopy">
          <GeoLabel issue={issue} linked />
          <h1>{issue.title}</h1>
          <p>{issue.question}</p>
          <div className="briefActions">
            <Link className="primary" href={`/chat?room=${id}`}>Join chat</Link>
            <button type="button" className="briefPill" onClick={() => open({ type: "ideaForm", problemId: id })}>
              <Lightbulb aria-hidden /> Share an idea
            </button>
            <Link className="briefPill" href={`/map?view=connections&focus=${id}`}>
              <Waypoints aria-hidden /> Connections
            </Link>
            <button type="button" className={saved ? "briefPill marked" : "briefPill"} onClick={() => toggleSaved(id)}>
              <Bookmark aria-hidden /> {saved ? "Saved" : "Save"}
            </button>
          </div>
        </div>
        {hasPhoto ? (
          <BriefPhoto src={issue.imageUrl} alt={issue.imageAlt || issue.title} credit={formatPhotoCredit(issue)} sourceUrl={issue.imageSourceUrl} onOpen={() => setLightbox(true)} />
        ) : null}
      </div>
      {lightbox && hasPhoto && issue.imageUrl ? (
        <PhotoLightbox src={issue.imageUrl} alt={issue.imageAlt || issue.title} credit={formatPhotoCredit(issue)} onClose={() => setLightbox(false)} />
      ) : null}
      <div className="briefTabs">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" className={tab === value ? "here" : ""} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>
      <div className="briefBody">
        <div>
          {tab === 0 ? (
            lead ? (
              <section className="pilot">
                <div className="split"><em>{plan?.sample ? "Example pilot" : "Proposed idea"}</em><small>{["Idea", "Researching", "Pilot", "Evaluating", "Complete"][plan?.stage ?? 0]}</small></div>
                <h3>{ideaHeadline(lead)}</h3>
                {ideaDetail(lead) ? <p>{lead.body.trim()}</p> : null}
                <dl>
                  <div><dt>What to measure</dt><dd>{plan?.metric || "Not set"}</dd></div>
                  <div><dt>Tradeoff</dt><dd>{plan?.risk || "Not set"}</dd></div>
                </dl>
                <div className="briefActions">
                  <button type="button" className="primary" onClick={() => open({ type: "idea", id: lead.id })}>Review & vote</button>
                  <button type="button" className="textLink" onClick={() => open({ type: "ideaForm", problemId: id, parentId: lead.id })}>Build on this idea</button>
                </div>
              </section>
            ) : (
              <p>Start with a small change. <button type="button" className="textLink" onClick={() => open({ type: "ideaForm", problemId: id })}>Share the first idea</button></p>
            )
          ) : null}
          {tab === 3 ? (
            <>
              <button type="button" className="primary" onClick={() => open({ type: "ideaForm", problemId: id })}>Share an idea</button>
              {ideas.map((idea) => (
                <article key={idea.id} className="post">
                  <b>{ideaHeadline(idea)}</b>
                  {ideaDetail(idea) ? <p>{idea.body.trim()}</p> : null}
                  <div className="chips">
                    <button type="button" className="textLink" onClick={() => open({ type: "idea", id: idea.id })}>Details & progress</button>
                  </div>
                </article>
              ))}
            </>
          ) : null}
          {tab !== 0 && tab !== 3 ? (
            <form onSubmit={publish}>
              <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Add a note to this brief" />
              <button className="primary" type="submit">Post</button>
            </form>
          ) : null}
          {tab !== 3 && posts.slice(0, 4).map((post) => (
            <p key={post.id}><b>{post.author || user.name}</b> — {post.body}</p>
          ))}
        </div>
        <aside>
          <section>
            <h2>About this problem</h2>
            <p>
              <CategoryLink category={issue.category} />
              {" · "}
              <PlaceText issue={issue} />
            </p>
            <Link href={pin ? `/map?at=${pin.id}&focus=${id}` : `/map?geo=${issue.geoLevel}&focus=${id}`}>View on SHP Map</Link>
            {!pin ? <p>Urgency {issue.urgency}/5 · Severity {issue.severity}/5 · Impact {issue.impact}/5</p> : null}
            {issue.backgroundUrl ? <p><a href={issue.backgroundUrl} target="_blank" rel="noreferrer">Background ↗</a></p> : null}
          </section>
          <section>
            <h2>Meetings</h2>
            {meetings.slice(0, 2).map((event) => (
              <Link key={event.id} href={`/meetings?event=${event.id}`} className="briefMeeting">
                <strong>{event.title}</strong>
                <span>{formatWhen(eventWhen(event), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </Link>
            ))}
            {!meetings.length ? <p>No upcoming meetings.</p> : null}
            <button type="button" className="textLink" onClick={() => open({ type: "meeting", issueId: id })}>Schedule a meeting</button>
          </section>
          {questions.length ? (
            <section>
              <h2>Open questions</h2>
              {questions.map((post) => (
                <Link key={post.id} className="openQuery" href={`/chat?room=${id}&jump=${post.id}`}>{post.body}</Link>
              ))}
            </section>
          ) : null}
          <section>
            <h2>Related problems</h2>
            {related.slice(0, 4).map((link) => (
              <div className="relation" key={link.other}>
                <Link href={`/problems/${link.other}`}>{data.issues.find((item) => item.id === link.other)?.title}</Link>
                <p>{link.reason}</p>
              </div>
            ))}
          </section>
          <section className="roomBrief">
            <h2>Chat</h2>
            {roomPosts(data, id).slice(-2).map((post) => (
              <p key={post.id}><b>{post.author || user.name}</b> {post.body}</p>
            ))}
            <Link href={`/chat?room=${id}`}>Open room</Link>
          </section>
        </aside>
      </div>
    </article>
  );
}
