"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { BriefPhoto } from "@/components/problem-photo";
import { useCommunity } from "@/lib/store";
import { eventWhen, formatWhen, ideasFor, issueLinks, openQuestions, roomPosts, sceneFor } from "@/lib/model";

const TABS = [
  [0, "Overview"],
  [3, "Ideas"],
  [1, "Research"],
  [2, "Debate"],
  [4, "Actions"],
  [5, "Outcomes"],
] as const;

export function BriefView({ id }: { id: number }) {
  const params = useSearchParams();
  const { data, user, open, addPost, toggleSaved } = useCommunity();
  const issue = data.issues.find((item) => item.id === id);
  const [tab, setTab] = useState(Number(params.get("tab") ?? 0));
  const [body, setBody] = useState("");
  if (!issue) return <section className="wrap"><p>That problem is not on the desk.</p></section>;
  const ideas = ideasFor(data, id);
  const lead = ideas[0];
  const plan = lead ? data.plans[lead.id] : undefined;
  const pin = data.locations[`p${id}`];
  const meetings = data.events.filter((event) => event.issueId === id);
  const questions = openQuestions(data, id);
  const related = issueLinks(data.edges, id);
  const kind = tab === 1 ? 1 : tab === 2 ? 2 : tab === 4 ? 4 : tab === 5 ? 5 : 0;
  const posts = data.posts.filter((post) => post.issueId === id && post.kind === kind);

  function publish(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    addPost({ issueId: id, body: body.trim(), kind, type: tab === 5 ? "Action" : "Message" });
    setBody("");
  }

  return (
    <article className="brief wrap detailPage">
      <div className="split breadcrumb">
        <Link href="/problems" className="textLink"><ArrowLeft aria-hidden /> Problems</Link>
        <span className="scopeBadge">{issue.scope}</span>
      </div>
      <BriefPhoto src={issue.imageUrl} alt={issue.imageAlt || issue.title} credit={issue.imageCredit} />
      <div className="briefTop">
        <div>
          <h1>{issue.title}</h1>
          <p>{issue.question}</p>
          <div className="briefActions">
            <Link className="primary" href={`/chat?room=${id}`}>Join chat</Link>
            <button type="button" className="textLink" onClick={() => open({ type: "ideaForm", problemId: id })}>Share an idea</button>
            <Link className="textLink" href={`/connections?focus=${id}`}>Explore connections</Link>
            <button type="button" className={user.saved.includes(id) ? "marked" : ""} onClick={() => toggleSaved(id)}>{user.saved.includes(id) ? "Saved" : "Save"}</button>
          </div>
        </div>
        <div className="scene" dangerouslySetInnerHTML={{ __html: sceneFor(id) }} />
      </div>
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
                <h3>{lead.body}</h3>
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
                  <b>{idea.body}</b>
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
            <p>{issue.category} · {issue.scope}</p>
            {pin ? <Link href={`/map?at=${pin.id}`}>{issue.illustrative ? "Example location · " : ""}{pin.label} ↗</Link> : <p>Urgency {issue.urgency}/5 · Severity {issue.severity}/5 · Impact {issue.impact}/5</p>}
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
