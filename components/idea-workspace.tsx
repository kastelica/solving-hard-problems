"use client";
import { useGoals } from "@/lib/goals-client";
import { LinkedText } from "./linked-text";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Field, Modal, Segmented } from "./modal";
import { RecordPhoto } from "./problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";
import { geoBadge } from "@/lib/geo";
import { ideaHeadline } from "@/lib/idea-title";
import {
  SUPPORT_LABELS,
  SUPPORT_ROLES,
  agendaFromSteps,
  cleanStepLabel,
  combineLocal,
  meetingTitleForIdea,
  peopleInLabel,
  starterSteps,
  stepsProgress,
  type IdeaStep,
  type MindNote,
  type SupportRole,
} from "@/lib/idea-workspace";
import { VOTE_CHOICES, emptyTally, normalizeVoteChoice, splitTotal, turnoutLabel, type VoteChoice } from "@/lib/idea-votes";
import { STAGES, eventWhen } from "@/lib/model";
import { problemHref } from "@/lib/places";
import { getClientKey, useCommunity, useReloadIfMissing } from "@/lib/store";

const PREVIEW = 5;

export function IdeaWorkspace({ id }: { id: number }) {
  const { data, user, close, open, vote, toggleRsvp, scheduleIdeaMeeting, ready } = useCommunity();
  const catalog=useGoals();
  const goal=catalog.goals.find(goal=>goal.ideaIds.includes(id));
  const post = data.posts.find((item) => item.id === id);
  const record = useReloadIfMissing(ready && !post, String(id));
  const [steps, setSteps] = useState<IdeaStep[] | null>(null);
  const [supportCount, setSupportCount] = useState<number | null>(null);
  const [role, setRole] = useState<SupportRole | null>(null);
  const [reasons, setReasons] = useState<MindNote[]>([]);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [showAllReasons, setShowAllReasons] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [meetTitle, setMeetTitle] = useState("");
  const [meetDay, setMeetDay] = useState("");
  const [meetTime, setMeetTime] = useState("");
  const [meetOnline, setMeetOnline] = useState("0");
  const [meetLink, setMeetLink] = useState("");
  const [meetAgenda, setMeetAgenda] = useState("");
  const [meetError, setMeetError] = useState("");
  const [copied, setCopied] = useState(false);
  const savedReason = user.voteReasons?.[id] ?? "";
  const [reasonDraft, setReasonDraft] = useState(savedReason);

  useEffect(() => {
    setReasonDraft(savedReason);
  }, [id, savedReason]);

  useEffect(() => {
    let cancel = false;
    const key = getClientKey();
    setSteps(null);
    setShowAllSteps(false);
    setExpanded(false);
    setScheduling(false);
    setNote("");
    fetch(`/api/ideas/workspace?postId=${id}&client=${encodeURIComponent(key)}`)
      .then((response) => response.json())
      .then((payload: { steps?: IdeaStep[]; supportCount?: number; role?: SupportRole | null; reasons?: MindNote[] }) => {
        if (cancel) return;
        setSteps(Array.isArray(payload.steps) ? payload.steps : []);
        setSupportCount(typeof payload.supportCount === "number" ? payload.supportCount : 0);
        setRole(payload.role ?? null);
        setReasons(Array.isArray(payload.reasons) ? payload.reasons : []);
      })
      .catch(() => {
        if (cancel) return;
        setSteps([]);
        setSupportCount(0);
        setRole(null);
        setReasons([]);
      });
    return () => {
      cancel = true;
    };
  }, [id]);

  const nextMeeting = useMemo(() => {
    const now = Date.now();
    return (
      data.events
        .filter((event) => event.ideaPostId === id && eventWhen(event).getTime() > now)
        .sort((a, b) => eventWhen(a).getTime() - eventWhen(b).getTime())[0] ?? null
    );
  }, [data.events, id]);

  if (!post && record !== "missing") return null;
  if (!post) {
    return (
      <Modal eyebrow="Idea" title="Idea not found" onClose={close}>
        <p>We couldn't find that idea.</p>
      </Modal>
    );
  }

  const plan = data.plans[id];
  const issue = data.issues.find((item) => item.id === post.issueId);
  const headline = ideaHeadline(post);
  const stage = plan?.stage ?? 0;
  const place = issue?.placeLabel?.trim() || (issue ? geoBadge(issue) : "");
  const choice = normalizeVoteChoice(user.votes[id] ?? null);
  const tally = data.voteTallies?.[id] ?? emptyTally();
  const split = splitTotal(tally);
  const showingStarters = steps !== null && steps.length === 0;
  const visibleSteps = showingStarters ? starterSteps() : (steps ?? []);
  const shownSteps = showAllSteps ? visibleSteps : visibleSteps.slice(0, PREVIEW);
  const doneCount = visibleSteps.filter((step) => step.done).length;
  const body = post.body.trim();
  const longBody = body.length > 280 || body.split(/\n/).length > 5;
  const targets = plan?.targets?.length ? plan.targets : [post.issueId];
  const shownReasons = showAllReasons ? reasons : reasons.slice(0, 4);

  async function call(action: string, extra: Record<string, unknown>) {
    const response = await fetch("/api/ideas/workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, postId: id, clientKey: getClientKey(), ...extra }),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      steps?: IdeaStep[];
      step?: IdeaStep;
      role?: SupportRole | null;
      supportCount?: number;
      persisted?: boolean;
    };
    if (!response.ok) throw new Error(payload.error || "Could not save that.");
    return payload;
  }

  async function toggleStep(step: IdeaStep) {
    if (busy) return;
    setNote("");
    setBusy(true);
    try {
      const savedLocally = (steps ?? []).some((item) => item.id === step.id);
      if (step.id < 0 && savedLocally) {
        setSteps((current) => (current ?? []).map((item) => (item.id === step.id ? { ...item, done: !item.done } : item)));
      } else if (step.id < 0) {
        const payload = await call("seed-steps", { doneLabel: step.label });
        setSteps(payload.steps ?? starterSteps(step.label));
      } else {
        const next = !step.done;
        setSteps((current) => (current ?? []).map((item) => (item.id === step.id ? { ...item, done: next } : item)));
        const payload = await call("toggle-step", { stepId: step.id, done: next });
        if (payload.step) setSteps((current) => (current ?? []).map((item) => (item.id === step.id ? payload.step! : item)));
      }
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  async function addStep(event: FormEvent) {
    event.preventDefault();
    const label = cleanStepLabel(draft);
    if (!label.ok) {
      setNote(label.error);
      return;
    }
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const payload = await call("add-step", { label: label.label });
      const step = payload.step ?? { id: -Date.now(), postId: id, label: label.label, done: false, position: visibleSteps.length, suggested: false };
      setSteps((current) => [...(current ?? []).filter((item) => item.id > 0 || item.label !== step.label), step]);
      setDraft("");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not add that step.");
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (busy || supportCount == null) return;
    const next = role ? null : "supporter";
    const previous = { role, count: supportCount };
    setRole(next);
    setSupportCount(next ? supportCount + 1 : Math.max(0, supportCount - 1));
    setBusy(true);
    setNote("");
    try {
      const payload = await call("support", { role: next });
      if (typeof payload.supportCount === "number") setSupportCount(payload.supportCount);
      if ("role" in payload) setRole(payload.role ?? null);
    } catch (error) {
      setRole(previous.role);
      setSupportCount(previous.count);
      setNote(error instanceof Error ? error.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseRole(next: SupportRole) {
    if (next === role || busy) return;
    const previous = role;
    setRole(next);
    try {
      const payload = await call("support", { role: next });
      if ("role" in payload) setRole(payload.role ?? next);
    } catch (error) {
      setRole(previous);
      setNote(error instanceof Error ? error.message : "Could not save that.");
    }
  }

  function chooseVote(next: VoteChoice) {
    if (choice === next) {
      vote(id, null);
      return;
    }
    vote(id, next, next === "Not yet" ? reasonDraft : null);
  }

  function saveReason() {
    if (choice !== "Not yet") return;
    const next = reasonDraft.replace(/\s+/g, " ").trim();
    if (next === savedReason) return;
    if ([...next].length > 280) {
      setNote("Keep the note to 280 characters.");
      return;
    }
    vote(id, "Not yet", next || null);
    setReasons((list) => {
      const without = savedReason ? list.filter((item) => item.text !== savedReason) : list;
      return next ? [{ text: next, at: new Date().toISOString() }, ...without] : without;
    });
  }

  function openSchedule() {
    const labels = (showingStarters ? starterSteps() : (steps ?? [])).map((step) => step.label);
    setMeetTitle(meetingTitleForIdea(headline));
    setMeetAgenda(agendaFromSteps(labels));
    setMeetError("");
    setScheduling(true);
  }

  async function schedule(event: FormEvent) {
    event.preventDefault();
    if (!post) return;
    const when = combineLocal(meetDay, meetTime);
    if (!when) {
      setMeetError("Choose a date and time.");
      return;
    }
    setBusy(true);
    setMeetError("");
    const result = await scheduleIdeaMeeting({
      postId: id,
      issueId: post.issueId,
      title: meetTitle,
      startsAt: when.toISOString(),
      online: meetOnline === "1",
      joinUrl: meetLink,
      agenda: meetAgenda,
    });
    setBusy(false);
    if ("error" in result) {
      setMeetError(result.error);
      return;
    }
    setScheduling(false);
  }

  async function copyLink() {
    const url = `${window.location.origin}/ideas?idea=${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setNote(url);
    }
  }

  const supportPct = split ? Math.round((100 * tally.support) / split) : 0;

  return (
    <Modal sheet className="ideaWorkspace" focusTitle eyebrow={plan?.sample ? "Example idea" : "Idea"} title={headline} onClose={close}>
      {goal?<p className="ideaGoalContext">Working toward <Link href={`/goals/${goal.id}`} onClick={close}>{goal.title} →</Link></p>:null}
      <div className="ideaMeta">
        {issue ? (
          <a href={problemHref(issue)}>{issue.title}</a>
        ) : null}
        {place ? <span>{place}</span> : null}
      </div>
      <RecordPhoto src={post.imageUrl} alt={post.imageAlt || headline} credit={formatPhotoCredit(post)} sourceUrl={post.imageSourceUrl} />
      <div className="ideaStatusLine"><span>Current status: <strong>{STAGES[stage] ?? "Idea"}</strong></span><button type="button" className="textLink" onClick={() => open({ type: "progress", id })}>Update status</button></div>

      <div className="ideaLayout">
        <div className="ideaStory">
          <h3>The idea</h3>
          {body ? <p className={expanded || !longBody ? "ideaCopy" : "ideaCopy clamped"}><LinkedText text={body} /></p> : null}
          {longBody ? (
            <button type="button" className="textLink" onClick={() => setExpanded((value) => !value)}>
              {expanded ? "Show less" : "Read more"}
            </button>
          ) : null}
          {plan?.metric?.trim() ? (
            <div className="ideaFact">
              <h3>How we'd know it worked</h3>
              <p>{plan.metric.trim()}</p>
            </div>
          ) : null}
          {plan?.risk?.trim() ? (
            <div className="ideaFact">
              <h3>Main tradeoff</h3>
              <p>{plan.risk.trim()}</p>
            </div>
          ) : null}
        </div>

      <section id="idea-vote" className="ideaVote" aria-labelledby="idea-vote-title">
        <div className="ideaVoteHeading"><div><h3 id="idea-vote-title">Should we try this approach?</h3><p>Vote on this approach. The goal has a separate vote.</p></div><p className="ideaTurnout" aria-live="polite">{turnoutLabel(tally)}</p></div>
        <div className="voteSeg" role="group" aria-label="Your vote">
          {VOTE_CHOICES.map((item) => (
            <button key={item} type="button" aria-pressed={choice === item} onClick={() => chooseVote(item)}>
              <span className="voteChoiceTop"><strong>{item === "Not yet" ? "Needs work" : item}</strong><b>{item === "Support" ? tally.support : item === "Not yet" ? tally.notYet : tally.abstain}</b></span>
              <span className="voteChoiceDetail">{item === "Support" ? "Worth exploring" : item === "Not yet" ? "I have a concern" : "Not enough information"}</span>
              {choice === item ? <span className="voteChoiceSelected">Your vote ✓</span> : null}
            </button>
          ))}
        </div>
        {choice ? <button type="button" className="textLink clearVote" onClick={() => chooseVote(choice)}>Clear my vote</button> : null}
        {choice === "Not yet" ? (
          <label className="field ideaReason" id="idea-reason">
            <span>What would change your mind?</span>
            <textarea maxLength={280} value={reasonDraft} onChange={(event) => setReasonDraft(event.target.value)} onBlur={saveReason} />
            <small className="titleCount">{[...reasonDraft].length}/280</small>
          </label>
        ) : null}
        {split > 0 ? (
          <>
            <div className="voteBar" role="img" aria-label={`${tally.support} support, ${tally.notYet} need work`}>
              <span className="voteBarSupport" style={{ width: `${supportPct}%` }} />
              <span className="voteBarLater" style={{ width: `${100 - supportPct}%` }} />
            </div>
            <ul className="voteLegend">
              <li><i className="swatchSupport" /> Support · {tally.support}</li>
              <li><i className="swatchLater" /> Needs work · {tally.notYet}</li>
            </ul>
          </>
        ) : null}
        {reasons.length ? (
          <details className="ideaNotes">
            <summary>What would change minds</summary>
            {shownReasons.map((item) => (
              <p key={`${item.at}-${item.text}`}>{item.text}</p>
            ))}
            {reasons.length > 4 ? (
              <button type="button" className="textLink" onClick={() => setShowAllReasons((openNotes) => !openNotes)}>
                {showAllReasons ? "Show fewer" : "Show all"}
              </button>
            ) : null}
          </details>
        ) : null}
      </section>


        <section id="idea-needs" className="ideaNeeds" aria-labelledby="idea-needs-title">
          <div className="between">
            <h3 id="idea-needs-title">What it needs</h3>
            <p className="stepProgress">{steps == null ? "Loading…" : stepsProgress(doneCount, visibleSteps.length)}</p>
          </div>
          {showingStarters ? <p className="hint">A few places to start. Check one to keep the list.</p> : null}
          <ul className="stepList">
            {shownSteps.map((step) => (
              <li key={step.id}>
                <label className="stepRow">
                  <input type="checkbox" checked={step.done} disabled={busy || steps == null} onChange={() => void toggleStep(step)} />
                  <span>{step.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {visibleSteps.length > PREVIEW ? (
            <button type="button" className="textLink" onClick={() => setShowAllSteps((value) => !value)}>
              {showAllSteps ? "Show fewer" : "Show all"}
            </button>
          ) : null}
          <form className="stepAdd" onSubmit={(event) => void addStep(event)}>
            <Field label={showingStarters ? "Add your own" : "Add a step"}>
              <input
                value={draft}
                maxLength={140}
                placeholder="A concrete step"
                aria-label={showingStarters ? "Add your own step" : "Add a step"}
                onChange={(event) => setDraft(event.target.value)}
              />
            </Field>
            <button type="submit" className="outline" disabled={busy || !draft.trim()}>
              Add
            </button>
          </form>
          {draft ? <p className="titleCount">{[...draft].length}/140</p> : null}
        </section>

        <div className="ideaSide">
          <section id="idea-join" className="ideaPanel" aria-labelledby="idea-join-title">
            <h3 id="idea-join-title">I'm in</h3>
            {supportCount != null ? <p>{peopleInLabel(supportCount)}</p> : <p className="hint">Loading…</p>}
            <button type="button" className="primary ideaJoinButton" aria-pressed={Boolean(role)} disabled={busy || supportCount == null} onClick={() => void join()}>
              {role ? "You're in" : "I'm in"}
            </button>
            {role ? (
              <div className="helpChoices" role="group" aria-label="How would you help?">
                <p className="hint">How would you help?</p>
                {SUPPORT_ROLES.map((item) => (
                  <button key={item} type="button" className="outline" aria-pressed={role === item} onClick={() => void chooseRole(item)}>
                    {SUPPORT_LABELS[item]}
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <section id="idea-meeting" className="ideaPanel" aria-labelledby="idea-meeting-title">
            <h3 id="idea-meeting-title">Next meeting</h3>
            {nextMeeting ? (
              <>
                <p className="meetTitle">{nextMeeting.title}</p>
                <p>{eventWhen(nextMeeting).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}</p>
                <p>{nextMeeting.online ? "Online" : "In person"}</p>
                {nextMeeting.joinUrl ? <p><a href={nextMeeting.joinUrl}>Join link</a></p> : null}
                <div className="meetActions">
                  <button type="button" className={user.rsvp.includes(nextMeeting.id) ? "primary" : "outline"} onClick={() => toggleRsvp(nextMeeting.id)}>
                    {user.rsvp.includes(nextMeeting.id) ? "Going" : "RSVP"}
                  </button>
                  <Link className="textLink" href={`/meetings?event=${nextMeeting.id}`}>View on Meetings</Link>
                </div>
              </>
            ) : scheduling ? (
              <form onSubmit={(event) => void schedule(event)}>
                <Field label="Meeting name">
                  <input required maxLength={140} value={meetTitle} onChange={(event) => setMeetTitle(event.target.value)} />
                </Field>
                <div className="two">
                  <Field label="Date">
                    <input required type="date" value={meetDay} onChange={(event) => setMeetDay(event.target.value)} />
                  </Field>
                  <Field label="Time">
                    <input required type="time" value={meetTime} onChange={(event) => setMeetTime(event.target.value)} />
                  </Field>
                </div>
                <Segmented
                  label="Where"
                  value={meetOnline}
                  options={[
                    { value: "0", label: "In person" },
                    { value: "1", label: "Online" },
                  ]}
                  onChange={setMeetOnline}
                />
                <Field label="Link, if you have one">
                  <input type="url" placeholder="https://" value={meetLink} onChange={(event) => setMeetLink(event.target.value)} />
                </Field>
                <Field label="Agenda">
                  <textarea value={meetAgenda} maxLength={2000} onChange={(event) => setMeetAgenda(event.target.value)} />
                </Field>
                {meetError ? <p role="status">{meetError}</p> : null}
                <div className="meetActions">
                  <button type="submit" className="primary" disabled={busy}>Schedule meeting</button>
                  <button type="button" className="outline" onClick={() => setScheduling(false)}>Cancel</button>
                </div>
              </form>
            ) : (
              <>
                <p>No meeting yet</p>
                <button type="button" className="outline" onClick={openSchedule}>Schedule a meeting</button>
              </>
            )}
          </section>
        </div>

        <details className="ideaMore">
          <summary>More details</summary>
          <div className="ideaMoreBody">
            <h3>Addresses</h3>
            <div className="addressList">
              {targets.map((issueId) => {
                const target = data.issues.find((item) => item.id === issueId);
                if (!target) return null;
                return (
                  <a key={issueId} href={problemHref(target)}>
                    {target.title}
                    <small className="scopeBadge">{geoBadge(target)}</small>
                  </a>
                );
              })}
            </div>
            {plan?.sources?.length ? (
              <>
                <h3>Sources</h3>
                {plan.sources.map((sourceId) => {
                  const source = data.posts.find((item) => item.id === sourceId);
                  if (!source) return null;
                  return <p key={sourceId}>{source.kind === 3 ? ideaHeadline(source) : source.body}</p>;
                })}
              </>
            ) : null}
            {plan?.notes.length ? (
              <>
                <h3>Notes</h3>
                {plan.notes.map((item, index) => (
                  <p key={`${item.at}-${index}`}>
                    <b>
                      {STAGES[item.stage]} · {new Date(item.at).toLocaleDateString()}
                    </b>
                    <br />
                    {item.body}
                  </p>
                ))}
              </>
            ) : null}
            {post.createdAt ? <p>Added {new Date(post.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</p> : null}
            <div className="addressList">
              {targets.map((issueId) => {
                const pin = data.locations[`p${issueId}`];
                return pin ? (
                  <a key={issueId} href={`/map?at=${pin.id}`}>SHP Map · {pin.label}</a>
                ) : null;
              })}
            </div>
            <div className="quietLinks">
              <button type="button" className="textLink" onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
              <button type="button" className="textLink" onClick={() => open({ type: "progress", id })}>Update progress</button>
              <button type="button" className="textLink" onClick={() => open({ type: "ideaForm", goalId: goal?.id, problemId: post.issueId, parentId: id })}>Build on this idea</button>
            </div>
          </div>
        </details>
      </div>
      {note ? <p role="status">{note}</p> : null}
    </Modal>
  );
}
