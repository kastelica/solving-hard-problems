"use client";
import { LinkedText } from "./linked-text";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bookmark, Waypoints } from "lucide-react";
import { BriefPhoto, PhotoLightbox } from "@/components/problem-photo";
import { CategoryLink, PlaceText } from "@/components/browse-links";
import { formatPhotoCredit } from "@/lib/images/credit";
import { GeoLabel } from "@/components/geo-label";
import { isHttpsPhoto } from "@/lib/photos";
import { useCommunity, useReloadIfMissing } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { ideaCardModel } from "@/lib/idea-card";
import { IdeaCard } from "./idea-card";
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

const NOTE_PROMPTS = {
  1: {
    title: "What should we know?",
    detail: "Add a source, a fact, or a short note.",
    label: "Post a note",
    placeholder: "A source, a fact, or a short note",
  },
  2: {
    title: "Where do you disagree?",
    detail: "Name the concern in a sentence or two.",
    label: "Post a concern",
    placeholder: "The concern, in a sentence or two",
  },
  4: {
    title: "What could someone try?",
    detail: "Suggest a next step others can take.",
    label: "Post an action",
    placeholder: "A next step someone could take",
  },
  5: {
    title: "What happened?",
    detail: "Share a result, even a small one.",
    label: "Post an outcome",
    placeholder: "What changed, even a little",
  },
} as const;

export function BriefView({ id: rawId, preview, seed }: { id: string; preview?: Issue; seed?: Issue }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { data, user, open, addPost, toggleSaved, ready, setPriority } = useCommunity();
  const viewer = useViewer();
  const openedShare = useRef(false);
  const stored = data.issues.find((item) => item.slug === rawId || String(item.id) === rawId);
  const record = useReloadIfMissing(ready && !preview && !seed && !stored, rawId);
  const issue = stored ?? preview ?? seed;
  const [tab, setTab] = useState(Number(params.get("tab") ?? 0));
  const [body, setBody] = useState("");
  const [lightbox, setLightbox] = useState(false);
  const issueId = issue?.id;
  useEffect(() => {
    if (issueId == null || openedShare.current || !viewer || params.get("share") !== "1") return;
    openedShare.current = true;
    const parentRaw = params.get("parent");
    const parent = parentRaw != null && /^\d+$/.test(parentRaw) ? Number(parentRaw) : null;
    open({ type: "ideaForm", problemId: issueId, ...(parent != null ? { parentId: parent } : {}) });
    const next = new URLSearchParams(params.toString());
    next.delete("share");
    next.delete("parent");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [issueId, open, params, pathname, router, viewer]);
  if (!issue && (!ready || record === "pending")) return <section className="wrap"><p>Loading brief…</p></section>;
  if (!issue) return <section className="wrap"><p>We couldn't find that problem.</p></section>;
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

  function shareIdea(parentId?: number) {
    if (!viewer) {
      const next = new URLSearchParams(params.toString());
      next.set("tab", "3");
      next.set("share", "1");
      if (parentId != null) next.set("parent", String(parentId));
      else next.delete("parent");
      router.push(`/login?next=${encodeURIComponent(`${pathname}?${next.toString()}`)}`);
      return;
    }
    open({ type: "ideaForm", problemId: id, ...(parentId != null ? { parentId } : {}) });
  }

  function chooseTab(value: number, focus = false) {
    setTab(value);
    if (focus) document.getElementById(`brief-tab-${value}`)?.focus();
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TABS.findIndex(([value]) => value === tab);
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = TABS[(index + step + TABS.length) % TABS.length][0];
    chooseTab(next, true);
  }

  return (
    <article className="brief wrap detailPage">
      <div className="split breadcrumb">
        <Link href="/problems" className="textLink"><ArrowLeft aria-hidden /> Problems</Link>
      </div>
      {preview && preview.status === "draft" ? <p className="draftBanner" role="status">Draft</p> : null}
      <div className={hasPhoto ? "briefTop withPhoto" : "briefTop"}>
        <div className="briefStack">
          <div className="briefKicker">
            <GeoLabel issue={issue} linked />
          </div>
          <h1>{issue.title}</h1>
          <p className="briefQuestion">{issue.question}</p>
          {issue.summary && issue.summary.trim() && issue.summary.trim() !== issue.question.trim() ? <BriefSummary text={issue.summary.trim()} /> : null}
          <div className="briefActions">
            <Link className="primary" href={`/chat?room=${id}`}>Join chat</Link>
            <Link className="briefPill" href={`/map?view=connections&focus=${id}`}>
              <Waypoints aria-hidden /> Connections
            </Link>
            <button type="button" className={saved ? "briefPill marked" : "briefPill"} aria-pressed={saved} onClick={() => toggleSaved(id)}>
              <Bookmark aria-hidden /> {saved ? "Saved" : "Save"}
            </button>
          </div>
        </div>
        {hasPhoto ? (
          <BriefPhoto
            src={issue.imageUrl}
            alt={issue.imageAlt || issue.title}
            credit={formatPhotoCredit(issue)}
            sourceUrl={issue.imageSourceUrl}
            priority
            onOpen={() => setLightbox(true)}
          />
        ) : null}
      </div>
      {lightbox && hasPhoto && issue.imageUrl ? (
        <PhotoLightbox src={issue.imageUrl} alt={issue.imageAlt || issue.title} credit={formatPhotoCredit(issue)} onClose={() => setLightbox(false)} />
      ) : null}
      <div className="briefTabs" role="tablist" aria-label="Problem sections" onKeyDown={onTabKey}>
        {TABS.map(([value, label]) => (
          <button
            key={value}
            id={`brief-tab-${value}`}
            type="button"
            role="tab"
            className={tab === value ? "here" : ""}
            aria-selected={tab === value}
            aria-controls={`brief-panel-${value}`}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => chooseTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="briefBody">
        <div id={`brief-panel-${tab}`} role="tabpanel" aria-labelledby={`brief-tab-${tab}`}>
          {tab === 0 ? (
            lead ? (
              <section className="pilot">
                <IdeaCard idea={ideaCardModel(lead, data.issues, plan)} layout="brief" problemId={id} />
                <button type="button" className="primary briefFollow" onClick={() => shareIdea(lead.id)}>
                  Build on this idea
                </button>
              </section>
            ) : (
              <IdeaPrompt onShare={() => shareIdea()} />
            )
          ) : null}
          {tab === 3 ? (
            <>
              <IdeaPrompt onShare={() => shareIdea()} />
              {ideas.map((idea) => {
                const picked = user.priority?.[id] === idea.id;
                return (
                  <div key={idea.id} className="ideaAttempt">
                    <IdeaCard idea={ideaCardModel(idea, data.issues, data.plans[idea.id])} layout="brief" problemId={id} />
                    <button type="button" className="tryFirst" aria-pressed={picked} onClick={() => setPriority(id, picked ? null : idea.id)}>
                      {picked ? "Your first try" : "Try this first"}
                    </button>
                  </div>
                );
              })}
            </>
          ) : null}
          {tab !== 0 && tab !== 3 ? (
            <NotePrompt prompt={NOTE_PROMPTS[tab as 1 | 2 | 4 | 5]} body={body} onBody={setBody} onSubmit={publish} empty={!posts.length} />
          ) : null}
          {tab !== 3 && posts.slice(0, 4).map((post) => (
            <p key={post.id}><b>{post.author || user.name}</b> — <LinkedText text={post.body} /></p>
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
            {!meetings.length ? <p className="tabEmpty">No meetings scheduled.</p> : null}
            <button type="button" className="primary briefSideAction" onClick={() => open({ type: "meeting", issueId: id })}>
              Suggest a meeting
            </button>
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
              <p key={post.id}><b>{post.author || user.name}</b> <LinkedText text={post.body} /></p>
            ))}
            <Link href={`/chat?room=${id}`}>Open room</Link>
          </section>
        </aside>
      </div>
    </article>
  );
}

function BriefSummary({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [needsToggle, setNeedsToggle] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const mobile = window.matchMedia("(max-width: 767px)");
    const measure = () => {
      const lines = mobile.matches ? 3 : 2;
      const clone = node.cloneNode(true) as HTMLParagraphElement;
      clone.style.position = "absolute";
      clone.style.visibility = "hidden";
      clone.style.pointerEvents = "none";
      clone.style.display = "block";
      clone.style.webkitLineClamp = "unset";
      clone.style.overflow = "visible";
      clone.style.height = "auto";
      clone.style.maxHeight = "none";
      clone.style.width = `${node.clientWidth}px`;
      node.parentElement?.appendChild(clone);
      const full = clone.getBoundingClientRect().height;
      clone.remove();
      const line = parseFloat(getComputedStyle(node).lineHeight) || 24;
      setNeedsToggle(full > line * lines + 4);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    mobile.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", measure);
    };
  }, [text, open]);

  const clamped = needsToggle && !open;
  return (
    <div className={clamped ? "briefSummary isClamped" : open ? "briefSummary isOpen" : "briefSummary"}>
      <p id="brief-background" ref={ref} className="briefSummaryText">
        {text}
      </p>
      {needsToggle ? (
        <button type="button" className="briefMore" aria-expanded={open} aria-controls="brief-background" onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : "Read more"}
        </button>
      ) : null}
    </div>
  );
}

function IdeaPrompt({ onShare }: { onShare: () => void }) {
  return (
    <section className="tabPrompt">
      <div>
        <h2>Have a fix for this?</h2>
        <p>Share an idea in a sentence or two. Others can vote and build on it.</p>
      </div>
      <button type="button" className="primary" onClick={onShare}>
        Share an idea
      </button>
    </section>
  );
}

function NotePrompt({
  prompt,
  body,
  onBody,
  onSubmit,
  empty,
}: {
  prompt: (typeof NOTE_PROMPTS)[keyof typeof NOTE_PROMPTS];
  body: string;
  onBody: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  empty: boolean;
}) {
  return (
    <section className="tabPrompt isStack">
      <div>
        <h2>{prompt.title}</h2>
        <p>{empty ? `Nothing here yet. ${prompt.detail}` : prompt.detail}</p>
      </div>
      <form onSubmit={onSubmit}>
        <label className="sr" htmlFor={`brief-note-${prompt.label}`}>
          {prompt.label}
        </label>
        <textarea id={`brief-note-${prompt.label}`} value={body} onChange={(event) => onBody(event.target.value)} placeholder={prompt.placeholder} />
        <button className="primary" type="submit">
          {prompt.label}
        </button>
      </form>
    </section>
  );
}
