"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Modal, Section, Segmented } from "./modal";
import { RecordPhoto } from "./problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";
import { deriveIdeaTitle, IDEA_TITLE_LIMIT, ideaDetail, ideaHeadline } from "@/lib/idea-title";
import { useCommunity, useReloadIfMissing } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { FORMATS, STAGES, miles } from "@/lib/model";
import { GEO_LEVELS, geoBadge, legacyScope, type GeoLevel } from "@/lib/geo";
import type { FlowIntent, VoteChoice } from "@/lib/types";

const CATEGORIES = ["Housing", "Environment", "Health", "Infrastructure", "Economy", "Society"];
const VOTES: VoteChoice[] = ["Support", "Oppose", "Abstain"];

export function Dialogs() {
  const store = useCommunity();
  const dialog = store.dialog;
  if (!dialog) return null;
  if (dialog.type === "idea") return <IdeaDetails id={dialog.id} />;
  if (dialog.type === "progress") return <ProgressDialog id={dialog.id} />;
  if (dialog.type === "problem") return <ProblemDialog />;
  if (dialog.type === "pick") return <ProblemPicker intent={dialog.intent} lat={dialog.lat} lng={dialog.lng} label={dialog.label} />;
  if (dialog.type === "ideaForm") return <IdeaForm />;
  if (dialog.type === "meeting") return <MeetingForm />;
  if (dialog.type === "meetingDetail") return <MeetingDetail id={dialog.id} />;
  if (dialog.type === "profile") return <ProfileDialog />;
  if (dialog.type === "search") return <SearchDialog />;
  if (dialog.type === "connect") return <ConnectDialog issueId={dialog.issueId} />;
  if (dialog.type === "help") return <HelpDialog />;
  if (dialog.type === "agenda") return <AgendaDialog issueId={dialog.issueId} />;
  if (dialog.type === "drop") return <DropDialog lat={dialog.lat} lng={dialog.lng} />;
  return null;
}

function IdeaDetails({ id }: { id: number }) {
  const { data, user, close, open, vote, ready } = useCommunity();
  const post = data.posts.find((item) => item.id === id);
  const record = useReloadIfMissing(ready && !post, String(id));
  const plan = data.plans[id];
  if (!post && record !== "missing") return null;
  if (!post) {
    return (
      <Modal eyebrow="Idea" title="Not on the desk" onClose={close}>
        <p>That idea is not on the desk.</p>
      </Modal>
    );
  }
  const stage = plan?.stage ?? 0;
  const targets = plan?.targets ?? [post.issueId];
  const choice = user.votes[id];
  const headline = ideaHeadline(post);
  const detail = ideaDetail(post);
  return (
    <Modal
      sheet
      eyebrow={plan?.sample ? "Example idea" : "Idea"}
      title={headline}
      onClose={close}
      footer={
        <div className="ideaFoot">
          <div>
            <div className="voteSeg" role="group" aria-label="Vote">
              {VOTES.map((item) => (
                <button key={item} type="button" aria-pressed={choice === item} onClick={() => vote(id, item)}>
                  {item}
                </button>
              ))}
            </div>
            <p className="voteState">{choice ? `Your vote · ${choice}` : "No vote yet"}</p>
          </div>
          <div className="cluster">
            <button type="button" className="outline" onClick={() => open({ type: "progress", id })}>
              Update progress
            </button>
            <button type="button" className="primary" onClick={() => open({ type: "ideaForm", problemId: post.issueId, parentId: id })}>
              + Build on this idea
            </button>
          </div>
        </div>
      }
    >
      {detail ? <p className="ideaCopy">{post.body.trim()}</p> : null}
      <RecordPhoto src={post.imageUrl} alt="" credit={formatPhotoCredit(post)} sourceUrl={post.imageSourceUrl} />
      <ol className="stageTrack">
        {STAGES.map((name, index) => (
          <li key={name} className={index === stage ? "on" : index < stage ? "done" : ""}>
            {name}
          </li>
        ))}
      </ol>
      <div className="measureGrid">
        <div>
          <h3>Measure</h3>
          <p>{plan?.metric || "No measure recorded yet."}</p>
        </div>
        <div>
          <h3>Tradeoff</h3>
          <p>{plan?.risk || "No tradeoff recorded yet."}</p>
        </div>
      </div>
      <Section title="Addresses">
        <div className="addressList">
          {targets.map((issueId) => {
            const issue = data.issues.find((item) => item.id === issueId);
            if (!issue) return null;
            return (
              <button key={issueId} type="button" className="textLink badgeLine" onClick={() => (close(), (location.href = `/problems/${issueId}`))}>
                <span>{issue.title}</span>
                <small className="scopeBadge">{geoBadge(issue)}</small>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="On the map">
        <div className="addressList">
          {targets.map((issueId) => {
            const pin = data.locations[`p${issueId}`];
            const issue = data.issues.find((item) => item.id === issueId);
            return pin ? (
              <a key={issueId} href={`/map?at=${pin.id}`}>
                SHP Map · {pin.label}
              </a>
            ) : (
              <span key={issueId}>{issue ? geoBadge(issue) : "Problem"} · No pin yet</span>
            );
          })}
        </div>
      </Section>
      {plan?.notes.length ? (
        <Section title="Progress">
          {plan.notes.map((note, index) => (
            <p key={index}>
              <b>
                {STAGES[note.stage]} · {new Date(note.at).toLocaleDateString()}
              </b>
              <br />
              {note.body}
            </p>
          ))}
        </Section>
      ) : null}
    </Modal>
  );
}

function ProblemPicker({ intent, lat, lng, label }: { intent: FlowIntent; lat?: number; lng?: number; label?: string }) {
  const { data, close, open } = useCommunity();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [creating, setCreating] = useState(false);
  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.issues
      .map((issue) => {
        const pin = data.locations[`p${issue.id}`];
        const distance = lat != null && lng != null && pin ? miles(lat, lng, pin.lat, pin.lng) : null;
        return { issue, pin, distance };
      })
      .filter(({ issue, pin }) => {
        if (!q) return true;
        return [issue.title, issue.question, issue.scope, issue.city, issue.state, issue.country, issue.category, pin?.label ?? ""].join(" ").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (lat != null) return (a.distance ?? 99999) - (b.distance ?? 99999);
        const rank = (level: string) => (level === "city" ? 0 : level === "state" ? 1 : level === "country" ? 2 : 3);
        return rank(a.issue.geoLevel) - rank(b.issue.geoLevel) || a.issue.title.localeCompare(b.issue.title);
      });
  }, [data, query, lat, lng]);
  const exact = data.issues.some((issue) => issue.title.toLowerCase() === query.trim().toLowerCase());

  function continueWith(problemId: number) {
    if (intent === "pin") {
      close();
      return;
    }
    if (intent === "meeting") open({ type: "meeting", issueId: problemId, lat, lng, label });
    else open({ type: "ideaForm", problemId, lat, lng, label });
  }

  if (creating) {
    return <ProblemFields draftTitle={query.trim()} lat={lat} lng={lng} label={label} next={intent} onBack={() => setCreating(false)} />;
  }

  return (
    <Modal
      eyebrow={lat != null ? "From a map pin" : "Start from a problem"}
      title="Which problem could this help?"
      badge={label}
      onClose={close}
      footer={
        <button type="button" className="outline" onClick={close}>
          Cancel
        </button>
      }
    >
      <Section title="Find a problem" hint={lat != null ? "Nearby and local problems are listed first." : "San Diego and local problems are listed first."}>
        <Field label="Search">
          <input
            value={query}
            placeholder="Title, place, or scope"
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setCursor((value) => Math.min(value + 1, ranked.length - 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setCursor((value) => Math.max(value - 1, 0));
              }
              if (event.key === "Enter" && ranked[cursor]) {
                event.preventDefault();
                continueWith(ranked[cursor].issue.id);
              }
            }}
          />
        </Field>
        <div className="picker" role="listbox" aria-label="Problems">
          {ranked.slice(0, 12).map((item, index) => (
            <button key={item.issue.id} type="button" className="result" data-active={index === cursor} onClick={() => continueWith(item.issue.id)}>
              <span className="resultText">
                <b>{item.issue.title}</b>
                {item.pin || item.distance != null ? (
                  <small>
                    {item.pin ? item.pin.label : ""}
                    {item.distance != null ? `${item.pin ? " · " : ""}${item.distance.toFixed(1)} mi` : ""}
                  </small>
                ) : null}
              </span>
              <span className="scopeBadge">{geoBadge(item.issue)}</span>
            </button>
          ))}
          {!ranked.length ? <p>No problems match that search.</p> : null}
        </div>
        {!exact ? (
          <button type="button" className="createRow" onClick={() => setCreating(true)}>
            + Create a new problem{query.trim() ? ` “${query.trim()}”` : ""}
          </button>
        ) : null}
      </Section>
    </Modal>
  );
}

function ProblemDialog() {
  const dialog = useCommunity().dialog;
  if (dialog?.type !== "problem") return null;
  return <ProblemFields draftTitle={dialog.draftTitle} lat={dialog.lat} lng={dialog.lng} label={dialog.label} next={dialog.next} />;
}

function ProblemFields({
  draftTitle,
  lat,
  lng,
  label,
  next,
  onBack,
}: {
  draftTitle?: string;
  lat?: number;
  lng?: number;
  label?: string;
  next?: FlowIntent | null;
  onBack?: () => void;
}) {
  const { close, open, addIssue, addPin } = useCommunity();
  const [title, setTitle] = useState(draftTitle ?? "");
  const [question, setQuestion] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [geoLevel, setGeoLevel] = useState<GeoLevel>("city");
  const [city, setCity] = useState(lat != null ? "San Diego" : "");
  const [stateName, setStateName] = useState(lat != null ? "California" : "");
  const [country, setCountry] = useState("United States");
  const [urgency, setUrgency] = useState("3");
  const [severity, setSeverity] = useState("3");
  const [impact, setImpact] = useState("3");
  const [place, setPlace] = useState(label ?? "");
  const [tradeoff, setTradeoff] = useState("");
  const [ask, setAsk] = useState("");

  function save(event: FormEvent) {
    event.preventDefault();
    const geo = {
      geoLevel,
      city: city.trim() || null,
      state: stateName.trim() || null,
      country: country.trim() || null,
    };
    const id = addIssue({
      title,
      question: question || title,
      category,
      scope: legacyScope(geo),
      geoLevel: geo.geoLevel,
      city: geo.city,
      state: geo.state,
      country: geo.country,
      placeLabel: place.trim() || null,
      urgency: Number(urgency),
      severity: Number(severity),
      impact: Number(impact),
      pin: lat != null && lng != null ? { id: "auto", label: place || label || "Dropped pin", lat, lng, kind: "problem" } : null,
    });
    if (ask.trim()) {
      /* recorded as the problem question already when question is empty; keep tradeoff on the idea if next is idea */
    }
    if (lat != null && lng != null && !place) addPin({ id: `p${id}`, label: label || "Dropped pin", lat, lng, kind: "problem" });
    if (next === "idea") open({ type: "ideaForm", problemId: id, draft: tradeoff ? `Tradeoff to test: ${tradeoff}` : undefined, lat, lng, label: place || label });
    else if (next === "meeting") open({ type: "meeting", issueId: id, lat, lng, label: place || label });
    else close();
  }

  const levels = [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) }));
  return (
    <Modal
      eyebrow={next ? "Step 2 · New problem" : "Community desk"}
      title="Add a problem"
      badge={geoBadge({ geoLevel, city, state: stateName, country })}
      onClose={close}
      footer={
        <>
          <button type="button" className="outline" onClick={onBack ?? close}>
            {onBack ? "Back" : "Cancel"}
          </button>
          <button type="submit" form="problem-form" className="primary">
            {next ? "Save and continue" : "Create problem"}
          </button>
        </>
      }
    >
      <form id="problem-form" onSubmit={save}>
        <Section index="01" title="Title & summary" hint="Name the problem the way a neighbor would recognize it.">
          <Field label="Problem name">
            <input required value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="What needs to change?">
            <textarea required value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="A question the community can actually work on." />
          </Field>
        </Section>
        <Section index="02" title="Scope & location" hint={lat != null ? "This pin’s coordinates will be saved with the problem." : "A pin is optional. You can drop one later from the map."}>
          <Segmented
            label="Geography"
            value={geoLevel}
            options={GEO_LEVELS.map((item) => ({ value: item, label: item[0].toUpperCase() + item.slice(1) }))}
            onChange={(value) => setGeoLevel(value as GeoLevel)}
          />
          <div className="two">
            <Field label="City">
              <input value={city} placeholder="San Diego" onChange={(event) => setCity(event.target.value)} />
            </Field>
            <Field label="State">
              <input value={stateName} placeholder="California" onChange={(event) => setStateName(event.target.value)} />
            </Field>
          </div>
          <Field label="Country">
            <input value={country} placeholder="United States" onChange={(event) => setCountry(event.target.value)} />
          </Field>
          <Field label="Place name">
            <input value={place} placeholder="Neighborhood, city, or venue" onChange={(event) => setPlace(event.target.value)} />
          </Field>
          {lat != null && lng != null ? (
            <p className="hint">
              Pin ready · {lat.toFixed(3)}, {lng.toFixed(3)}
              {place ? ` · ${place}` : ""}
            </p>
          ) : null}
        </Section>
        <Section index="03" title="Category & stakes" hint="3 is a reasonable start. Higher numbers sort to the top.">
          <Field label="Category">
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <div className="meters">
            <Segmented label="Urgency" value={urgency} options={levels} onChange={setUrgency} />
            <Segmented label="Severity" value={severity} options={levels} onChange={setSeverity} />
            <Segmented label="Impact" value={impact} options={levels} onChange={setImpact} />
          </div>
        </Section>
        <Section index="04" title="First question or tradeoff" hint="Optional. It gives the next conversation a place to start.">
          <Field label="Open question">
            <input value={ask} placeholder="What do we still need to find out?" onChange={(event) => setAsk(event.target.value)} />
          </Field>
          <Field label="Key tradeoff">
            <input value={tradeoff} placeholder="What could go wrong, or who might be left out?" onChange={(event) => setTradeoff(event.target.value)} />
          </Field>
        </Section>
      </form>
    </Modal>
  );
}

function IdeaForm() {
  const dialog = useCommunity().dialog;
  const { data, user, close, addIdea } = useCommunity();
  const viewer = useViewer();
  const draft = dialog?.type === "ideaForm" ? dialog.draft ?? "" : "";
  const [title, setTitle] = useState(() => (draft ? deriveIdeaTitle(draft) : ""));
  const [details, setDetails] = useState(draft);
  const [metric, setMetric] = useState("");
  const [risk, setRisk] = useState("");
  if (dialog?.type !== "ideaForm") return null;
  const form = dialog;
  const issue = data.issues.find((item) => item.id === form.problemId);
  const parent = form.parentId != null ? data.posts.find((item) => item.id === form.parentId) : null;
  function save(event: FormEvent) {
    event.preventDefault();
    const headline = title.trim();
    const body = details.trim() || headline;
    if (!headline || headline.length > IDEA_TITLE_LIMIT) return;
    const id = addIdea({
      problemId: form.problemId,
      body,
      shortTitle: headline,
      metric,
      risk,
      targets: [form.problemId],
      parentId: form.parentId,
      author: viewer?.displayName || user.name,
    });
    close();
    location.href = `/ideas?idea=${id}`;
  }
  return (
    <Modal
      eyebrow={parent ? "Build on an idea" : issue ? geoBadge(issue) : "Idea"}
      title={parent ? "Build on this idea" : "Share an idea"}
      badge={issue?.title}
      onClose={close}
      footer={
        <>
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="submit" form="idea-form">
            Share idea
          </button>
        </>
      }
    >
      {parent ? <p className="hint">Original · {ideaHeadline(parent)}</p> : null}
      <form id="idea-form" onSubmit={save}>
        <Section title="What should we try?" hint="Name who it would help and the smallest test.">
          <label className="field">
            <span className="fieldLabel">
              Title
              <span className="titleCount" data-full={title.length >= IDEA_TITLE_LIMIT}>
                {title.length}/{IDEA_TITLE_LIMIT}
              </span>
            </span>
            <input
              required
              maxLength={IDEA_TITLE_LIMIT}
              value={title}
              placeholder="A short name for this idea"
              onChange={(event) => setTitle(event.target.value.slice(0, IDEA_TITLE_LIMIT))}
            />
          </label>
          <Field label="Details">
            <textarea required value={details} onChange={(event) => setDetails(event.target.value)} placeholder="The full idea: who it helps, and the smallest test." />
          </Field>
        </Section>
        <Section title="How we would know">
          <div className="two">
            <Field label="Measure">
              <input required value={metric} maxLength={240} onChange={(event) => setMetric(event.target.value)} />
            </Field>
            <Field label="Tradeoff">
              <input required value={risk} maxLength={240} onChange={(event) => setRisk(event.target.value)} />
            </Field>
          </div>
        </Section>
      </form>
    </Modal>
  );
}

function MeetingForm() {
  const dialog = useCommunity().dialog;
  const { data, close, addEvent } = useCommunity();
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState("0");
  const [when, setWhen] = useState("");
  const [online, setOnline] = useState("0");
  const [url, setUrl] = useState("");
  const [agenda, setAgenda] = useState(dialog?.type === "meeting" ? dialog.agenda ?? "" : "");
  if (dialog?.type !== "meeting") return null;
  const form = dialog;
  const issue = form.issueId != null ? data.issues.find((item) => item.id === form.issueId) : undefined;
  function save(event: FormEvent) {
    event.preventDefault();
    if (!issue) return;
    const id = addEvent({
      title,
      format: Number(format),
      issueId: issue.id,
      when,
      agenda,
      online: online === "1",
      joinUrl: url,
      pin: form.lat != null && form.lng != null ? { id: `m-new`, label: form.label || "Meeting", lat: form.lat, lng: form.lng, kind: "meeting" } : null,
    });
    close();
    location.href = `/meetings?event=${id}`;
  }
  return (
    <Modal
      eyebrow="Gathering"
      title="Schedule a meeting"
      badge={issue ? geoBadge(issue) : undefined}
      onClose={close}
      footer={
        <>
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="submit" form="meeting-form">
            Schedule
          </button>
        </>
      }
    >
      <form id="meeting-form" onSubmit={save}>
        <Section title="Name & format" hint={issue ? `Linked to ${issue.title}.` : "Choose a problem from the map or the meetings page."}>
          <Field label="Meeting name">
            <input required value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Segmented label="Format" value={format} options={FORMATS.map((item, index) => ({ value: index, label: item }))} onChange={setFormat} />
        </Section>
        <Section title="When & where">
          <Field label="Local date and time">
            <input required type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
          </Field>
          <Segmented
            label="Attendance"
            value={online}
            options={[
              { value: "0", label: "In person" },
              { value: "1", label: "Online" },
            ]}
            onChange={setOnline}
          />
          {online === "1" ? (
            <Field label="HTTPS meeting link">
              <input type="url" required placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} />
            </Field>
          ) : null}
          {form.label ? <p className="hint">Location · {form.label}</p> : null}
        </Section>
        <Section title="Agenda" hint="Questions, decisions, and next steps. Pins from chat can land here.">
          <Field label="Agenda">
            <textarea value={agenda} onChange={(event) => setAgenda(event.target.value)} />
          </Field>
        </Section>
      </form>
    </Modal>
  );
}

function MeetingDetail({ id }: { id: number }) {
  const { data, user, close, toggleRsvp, ready } = useCommunity();
  const event = data.events.find((item) => item.id === id);
  const record = useReloadIfMissing(ready && !event, String(id));
  if (!event && record !== "missing") return null;
  if (!event) {
    return (
      <Modal eyebrow="Meeting" title="Not on the desk" onClose={close}>
        <p>That meeting is not on the desk.</p>
      </Modal>
    );
  }
  const issue = data.issues.find((item) => item.id === event.issueId);
  const when = event.startsAt ? new Date(event.startsAt) : new Date();
  const pin = data.locations[`m${event.id}`];
  const going = user.rsvp.includes(event.id);
  return (
    <Modal
      eyebrow={FORMATS[event.format]}
      title={event.title}
      badge={event.online ? "Online" : "In person"}
      onClose={close}
      footer={
        <>
          <button type="button" className={going ? "primary" : "outline"} onClick={() => toggleRsvp(event.id)}>
            {going ? "Going ✓" : "RSVP"}
          </button>
          <a className="textLink" href={`/chat?room=${event.issueId}`}>
            Open chat
          </a>
        </>
      }
    >
      <RecordPhoto src={event.imageUrl} alt={event.title} credit={formatPhotoCredit(event)} sourceUrl={event.imageSourceUrl} />
      <p>{when.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" })}</p>
      <p>{pin?.label || (event.online ? "Online" : "Venue pending")}</p>
      {event.illustrative ? <p className="hint">Illustrative meeting · no confirmed venue.</p> : null}
      {issue ? (
        <p>
          <a href={`/problems/${issue.id}`}>{issue.title}</a> · {geoBadge(issue)}
        </p>
      ) : null}
      {event.agenda ? (
        <Section title="Agenda">
          <p>{event.agenda}</p>
        </Section>
      ) : null}
      {event.joinUrl ? (
        <p>
          <a href={event.joinUrl}>Join online</a>
        </p>
      ) : null}
    </Modal>
  );
}

function ProgressDialog({ id }: { id: number }) {
  const { data, close, updateProgress, open } = useCommunity();
  const post = data.posts.find((item) => item.id === id);
  const [stage, setStage] = useState(String(data.plans[id]?.stage ?? 0));
  const [note, setNote] = useState("");
  if (!post) return null;
  return (
    <Modal
      eyebrow={ideaHeadline(post)}
      title="Update progress"
      onClose={close}
      footer={
        <>
          <button type="button" className="outline" onClick={() => open({ type: "idea", id })}>
            Back to idea
          </button>
          <button
            className="primary"
            type="button"
            onClick={() => {
              if (!note.trim()) return;
              updateProgress(id, Number(stage), note.trim());
              open({ type: "idea", id });
            }}
          >
            Save update
          </button>
        </>
      }
    >
      <Section title="Stage">
        <Segmented label="Stage" value={stage} options={STAGES.map((item, index) => ({ value: index, label: item }))} onChange={setStage} />
        <Field label="What happened?">
          <textarea required value={note} onChange={(event) => setNote(event.target.value)} placeholder="Include a result or the next step." />
        </Field>
      </Section>
    </Modal>
  );
}

function ProfileDialog() {
  const { user, setName, close } = useCommunity();
  const [name, setLocal] = useState(user.name);
  return (
    <Modal
      eyebrow="This device"
      title="Your profile"
      onClose={close}
      footer={
        <>
          <a className="textLink" href="/problems?scope=Saved">
            Saved problems
          </a>
          <button
            className="primary"
            type="button"
            onClick={() => {
              setName(name);
              close();
            }}
          >
            Save name
          </button>
        </>
      }
    >
      <Section title="How should we address you?" hint="A real name or a pseudonym. It stays in this browser.">
        <Field label="Name">
          <input value={name} onChange={(event) => setLocal(event.target.value)} />
        </Field>
      </Section>
    </Modal>
  );
}

function SearchDialog() {
  const { data, close } = useCommunity();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = data.issues.filter((issue) => !q || [issue.title, issue.question, issue.scope, issue.city, issue.state, issue.country, issue.category].join(" ").toLowerCase().includes(q)).slice(0, 8);
  return (
    <Modal eyebrow="Find" title="Search problems" onClose={close}>
      <Field label="Search by title, topic, or place">
        <input value={query} placeholder="Housing, shade, Boston…" onChange={(event) => setQuery(event.target.value)} />
      </Field>
      <div className="picker">
        {matches.map((issue) => (
          <a key={issue.id} href={`/problems/${issue.id}`} className="result">
            <span className="resultText">
              <b>{issue.title}</b>
            </span>
            <span className="scopeBadge">{geoBadge(issue)}</span>
          </a>
        ))}
        {q && !matches.length ? <p>No matches.</p> : null}
      </div>
    </Modal>
  );
}

function ConnectDialog({ issueId }: { issueId: number }) {
  const { data, close, addEdge } = useCommunity();
  const issue = data.issues.find((item) => item.id === issueId);
  const [other, setOther] = useState(String(data.issues.find((item) => item.id !== issueId)?.id ?? ""));
  const [why, setWhy] = useState("");
  return (
    <Modal eyebrow="Connections" title="Link a problem" badge={issue?.title} onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          addEdge(issueId, Number(other), why);
          close();
        }}
      >
        <Section title="How are they connected?" hint="A link is a possible relationship, not a proven cause.">
          <Field label="Related problem">
            <select value={other} onChange={(event) => setOther(event.target.value)}>
              {data.issues
                .filter((item) => item.id !== issueId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {geoBadge(item)} · {item.title}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Reason">
            <textarea required value={why} onChange={(event) => setWhy(event.target.value)} />
          </Field>
        </Section>
        <button className="primary" type="submit">
          Add connection
        </button>
      </form>
    </Modal>
  );
}

function HelpDialog() {
  const { close } = useCommunity();
  return (
    <Modal
      compact
      eyebrow="Chat"
      title="How chat works"
      onClose={close}
      footer={
        <button className="primary" type="button" data-autofocus onClick={close}>
          Got it
        </button>
      }
    >
      <ol className="helpSteps">
        <li>
          <span>01</span>
          <div>
            <h3>Rooms follow problems</h3>
            <p>Every problem has a room. Filter by area, then open a room to see its place, map, and thread.</p>
          </div>
        </li>
        <li>
          <span>02</span>
          <div>
            <h3>Notes become work</h3>
            <p>Reply opens a thread. A question stays in Room notes until it is resolved. Pin a message to carry it into an agenda or a new idea.</p>
          </div>
        </li>
      </ol>
    </Modal>
  );
}

function AgendaDialog({ issueId }: { issueId: number }) {
  const { data, user, close, open } = useCommunity();
  const pins = data.posts.filter((post) => user.pins.includes(post.id) && post.issueId === issueId);
  const text = pins.map((post) => post.body).join("\n\n");
  return (
    <Modal
      eyebrow="From pinned messages"
      title="Meeting agenda"
      onClose={close}
      footer={
        <button type="button" className="primary" onClick={() => open({ type: "meeting", issueId, agenda: text })}>
          Schedule with agenda
        </button>
      }
    >
      <Section title="Pinned for discussion">
        <p className="agendaText">{text || "Pin a message in the room first."}</p>
      </Section>
    </Modal>
  );
}

function DropDialog({ lat, lng }: { lat: number; lng: number }) {
  const { close, open } = useCommunity();
  const router = useRouter();
  return (
    <Modal eyebrow="Map" title="What should this pin be?" badge={`${lat.toFixed(3)}, ${lng.toFixed(3)}`} onClose={close}>
      <Section title="Choose a next step" hint="The coordinates stay attached if you create a problem, idea, or meeting.">
        <div className="cluster">
          <button type="button" className="primary" onClick={() => open({ type: "problem", lat, lng, label: "Dropped pin" })}>
            A problem
          </button>
          <button type="button" className="outline" onClick={() => open({ type: "pick", intent: "idea", lat, lng, label: "Dropped pin" })}>
            An idea
          </button>
          <button type="button" className="outline" onClick={() => open({ type: "pick", intent: "meeting", lat, lng, label: "Dropped pin" })}>
            A meeting
          </button>
        </div>
      </Section>
      <button type="button" className="textLink" onClick={() => { close(); router.push("/map"); }}>
        Keep browsing the map
      </button>
    </Modal>
  );
}
