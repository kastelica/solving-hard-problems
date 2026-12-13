"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ImageFinder } from "@/components/admin/image-finder";
import type { IssueOption } from "@/lib/desk";
import { emptyStoredImage, type StoredImage } from "@/lib/images/credit";
import { applyGeoLevel, type GeoLevel } from "@/lib/geo";
import type { SourcedDiscussion, SourcedIdea, SourcedLocation, SourcedMeeting, SourcedProblem } from "@/lib/ai/source";
import { clampScore } from "@/lib/sourcing-payload";
import { useCommunity } from "@/lib/store";

const GEO_LEVELS = [
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["global", "Global"],
] as const;
const TOPIC_PLACEHOLDER: Record<GeoLevel, string> = {
  global: "Antibiotic resistance, ocean plastics, grid-scale storage...",
  country: "Childcare affordability, bridge maintenance, wildfire insurance...",
  state: "Housing permitting, water infrastructure, transit bottlenecks...",
  city: "Housing permitting, water infrastructure, transit bottlenecks...",
};
const FORMATS = ["Town hall", "Working group", "Expert panel", "AI roundtable"] as const;
const POST_TYPES = ["Message", "Question", "Evidence", "Concern", "Action"] as const;
const SCORES = [1, 2, 3, 4, 5];

type CardState = { status: "saving" } | { status: "saved"; href?: string; detail: string } | { status: "error"; message: string };
type SaveResult = { ok: boolean; message: string; href?: string };

function useRefreshAfterSave() {
  const { reload } = useCommunity();
  return async function refresh<T extends SaveResult>(result: T) {
    if (result.ok) await reload().catch(() => undefined);
    return result;
  };
}

type ProblemDraft = {
  draftId: string;
  title: string;
  question: string;
  summary: string;
  category: string;
  stakes: string;
  rootCauses: string;
  placeLabel: string;
  latitude: number | null;
  longitude: number | null;
  relatedSlugs: string[];
  urgency: number;
  severity: number;
  impact: number;
  geoLevel: GeoLevel;
  city: string;
  state: string;
  country: string;
} & StoredImage;

export function SourcingStudio({
  issues,
  gatewayReady,
  model,
  models,
  setup,
  connected = gatewayReady,
}: {
  issues: IssueOption[];
  gatewayReady: boolean;
  model: string;
  models: { id: string; label: string }[];
  setup: string;
  connected?: boolean;
}) {
  const [tab, setTab] = useState<"problems" | "ideas" | "locations" | "meetings" | "posts">("problems");
  const [chosen, setChosen] = useState(model);
  return (
    <section>
      <p className="eyebrow">Vercel AI</p>
      <h1>AI Sourcing</h1>
      <p className="lede">Draft candidates, edit them, then save the ones that belong on the desk. Nothing is written until you save.</p>
      {connected ? <p className="statusOk">{setup || `Gateway ready · ${chosen}`}</p> : <p className="authNote">{setup}</p>}
      <label className="field">
        Model
        <select aria-label="Gateway model" value={chosen} onChange={(event) => setChosen(event.target.value)}>
          {models.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented" role="tablist" aria-label="Sourcing">
        <div>
          {(
            [
              ["problems", "Problems"],
              ["ideas", "Ideas"],
              ["locations", "Locations"],
              ["meetings", "Meetings"],
              ["posts", "Posts"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "problems" ? <ProblemSource disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "ideas" ? <IdeaSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "locations" ? <LocationSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "meetings" ? <MeetingSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "posts" ? <PostSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
    </section>
  );
}

function ProblemSource({ disabled, model }: { disabled: boolean; model: string }) {
  const refresh = useRefreshAfterSave();
  const drafts = useDrafts<ProblemDraft>();
  const [geoLevel, setGeoLevel] = useState<GeoLevel>("city");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [country, setCountry] = useState("");
  const [prompt, setPrompt] = useState("");
  const [count, setCount] = useState(3);

  function chooseLevel(next: GeoLevel) {
    setGeoLevel(next);
    if (next === "global") {
      setCity("");
      setStateName("");
      setCountry("");
    } else if (next === "country") {
      setCity("");
      setStateName("");
    } else if (next === "state") {
      setCity("");
    }
  }

  async function generate() {
    const geo = applyGeoLevel(geoLevel, city, stateName, country);
    drafts.setBusy(true);
    drafts.setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "problems",
        geoLevel: geo.geoLevel,
        city: geo.city,
        state: geo.state,
        country: geo.country,
        prompt,
        count: clampCount(count),
        model,
      }),
    });
    const payload = await response.json();
    drafts.setBusy(false);
    if (!response.ok) return drafts.setError(payload.error || "Could not source problems.");
    const next = ((payload.problems ?? []) as SourcedProblem[]).map((problem) => ({
      title: problem.title || "",
      question: problem.question || "",
      summary: problem.summary || "",
      category: problem.category || "Community",
      stakes: problem.stakes || "",
      rootCauses: problem.rootCauses || "",
      placeLabel: geo.geoLevel === "global" ? "Global" : problem.placeLabel || "",
      latitude: geo.geoLevel === "city" ? finiteCoord(problem.latitude, -90, 90) : null,
      longitude: geo.geoLevel === "city" ? finiteCoord(problem.longitude, -180, 180) : null,
      relatedSlugs: problem.relatedSlugs ?? [],
      urgency: clampScore(problem.urgency),
      severity: clampScore(problem.severity),
      impact: clampScore(problem.impact),
      geoLevel: geo.geoLevel,
      city: geo.city ?? "",
      state: geo.state ?? "",
      country: geo.country ?? "",
      ...emptyStoredImage(),
    }));
    drafts.replace(next);
  }

  async function save(row: ProblemDraft): Promise<SaveResult> {
    if (!row.title.trim()) return { ok: false, message: "Add a title." };
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "problem", problem: row }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved || !payload.id) return { ok: false, message: payload.error || "Could not save." };
    return refresh({ ok: true, message: "Saved.", href: `/problems/${payload.id}` });
  }

  return (
    <div className="studio">
      <GeographyFields
        geoLevel={geoLevel}
        city={city}
        stateName={stateName}
        country={country}
        onLevel={chooseLevel}
        onCity={setCity}
        onState={setStateName}
        onCountry={setCountry}
      />
      <label className="field">
        Topic or region
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} placeholder={TOPIC_PLACEHOLDER[geoLevel]} />
      </label>
      <label className="field">
        How many
        <input
          type="number"
          min={1}
          max={10}
          value={count}
          onChange={(event) => {
            const next = Number(event.target.value);
            setCount(Number.isFinite(next) ? next : 3);
          }}
        />
      </label>
      <button className="primary" type="button" disabled={disabled || drafts.busy} onClick={generate}>
        {drafts.busy ? "Sourcing…" : "Source problems"}
      </button>
      {drafts.error ? <p className="authNote">{drafts.error}</p> : null}
      <DraftList
        count={drafts.rows.length}
        pending={drafts.rows.some((row) => drafts.cards[row.draftId]?.status !== "saved")}
        onSaveAll={() => drafts.saveAll(save)}
      >
        {drafts.rows.map((row, index) => (
          <article key={row.draftId} className="reviewCard">
            <div className="reviewHead">
              <p>Draft {index + 1}</p>
            </div>
            <Field label="Title" value={row.title} onChange={(title) => drafts.patch(row.draftId, { title })} />
            <Field label="Question" value={row.question} onChange={(question) => drafts.patch(row.draftId, { question })} />
            <Field label="Summary" value={row.summary} rows={3} onChange={(summary) => drafts.patch(row.draftId, { summary })} />
            <Field label="Category" value={row.category} onChange={(category) => drafts.patch(row.draftId, { category })} />
            <GeographyFields
              geoLevel={row.geoLevel}
              city={row.city}
              stateName={row.state}
              country={row.country}
              onLevel={(level) => {
                const geo = applyGeoLevel(level, level === "city" ? row.city : "", level === "city" || level === "state" ? row.state : "", level === "global" ? "" : row.country);
                drafts.patch(row.draftId, {
                  geoLevel: geo.geoLevel,
                  city: geo.city ?? "",
                  state: geo.state ?? "",
                  country: geo.country ?? "",
                  placeLabel: geo.geoLevel === "global" ? "Global" : row.placeLabel,
                  latitude: geo.geoLevel === "city" ? row.latitude : null,
                  longitude: geo.geoLevel === "city" ? row.longitude : null,
                });
              }}
              onCity={(value) => drafts.patch(row.draftId, { city: value })}
              onState={(value) => drafts.patch(row.draftId, { state: value })}
              onCountry={(value) => drafts.patch(row.draftId, { country: value })}
            />
            {row.geoLevel === "city" ? (
              <Field label="Place label" value={row.placeLabel} onChange={(placeLabel) => drafts.patch(row.draftId, { placeLabel })} placeholder="Neighborhood or landmark, optional" />
            ) : null}
            <div className="meters">
              <ScoreField label="Urgency" value={row.urgency} onChange={(urgency) => drafts.patch(row.draftId, { urgency })} />
              <ScoreField label="Severity" value={row.severity} onChange={(severity) => drafts.patch(row.draftId, { severity })} />
              <ScoreField label="Impact" value={row.impact} onChange={(impact) => drafts.patch(row.draftId, { impact })} />
            </div>
            <Field label="What is at stake" value={row.stakes} rows={2} onChange={(stakes) => drafts.patch(row.draftId, { stakes })} />
            <Field label="Root causes" value={row.rootCauses} rows={2} onChange={(rootCauses) => drafts.patch(row.draftId, { rootCauses })} />
            <ImageFinder
              kind="problem"
              model={model}
              title={row.title}
              question={row.question}
              summary={row.summary}
              category={row.category}
              geoLevel={row.geoLevel}
              city={row.city}
              state={row.state}
              country={row.country}
              value={row}
              onChange={(image) => drafts.patch(row.draftId, image)}
            />
            <CardActions card={drafts.cards[row.draftId]} saveLabel="Save" linkLabel="Open the brief" onSave={() => drafts.saveOne(row.draftId, () => save(row))} onDismiss={() => drafts.dismiss(row.draftId)} />
          </article>
        ))}
      </DraftList>
    </div>
  );
}

function IdeaSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const refresh = useRefreshAfterSave();
  const drafts = useDrafts<SourcedIdea & StoredImage & { draftId: string }>();
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [focus, setFocus] = useState("");

  async function generate() {
    drafts.setBusy(true);
    drafts.setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "ideas", issueId, focus, model }),
    });
    const payload = await response.json();
    drafts.setBusy(false);
    if (!response.ok) return drafts.setError(payload.error || "Could not source ideas.");
    drafts.replace(((payload.ideas ?? []) as SourcedIdea[]).map((idea) => ({ ...idea, ...emptyStoredImage() })));
  }

  async function save(row: SourcedIdea): Promise<SaveResult> {
    if (!row.body.trim()) return { ok: false, message: "The idea is empty." };
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "idea", issueId, idea: row }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return { ok: false, message: payload.error || "Could not save." };
    return refresh({ ok: true, message: "Saved to the problem.", href: `/problems/${issueId}` });
  }

  return (
    <div className="studio">
      <p className="hint">Draft plans for a problem already on the desk. Ideas are saved on that problem, not as a separate list.</p>
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Focus
        <input value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="Optional, such as a pilot a church or school could host" />
      </label>
      <button className="primary" type="button" disabled={disabled || drafts.busy || !issueId} onClick={generate}>
        {drafts.busy ? "Drafting…" : "Source ideas"}
      </button>
      {drafts.error ? <p className="authNote">{drafts.error}</p> : null}
      {!issues.length ? <p className="hint">Add a problem before sourcing ideas.</p> : null}
      <DraftList count={drafts.rows.length} pending={drafts.rows.some((row) => drafts.cards[row.draftId]?.status !== "saved")} onSaveAll={() => drafts.saveAll(save)}>
        {drafts.rows.map((row, index) => (
          <article key={row.draftId} className="reviewCard">
            <div className="reviewHead">
              <p>Idea {index + 1}</p>
            </div>
            <Field label="Title" value={row.shortTitle} onChange={(shortTitle) => drafts.patch(row.draftId, { shortTitle: shortTitle.slice(0, 70) })} />
            <Field label="Idea" value={row.body} rows={3} onChange={(body) => drafts.patch(row.draftId, { body })} />
            <Field label="What to measure" value={row.metric} onChange={(metric) => drafts.patch(row.draftId, { metric })} />
            <Field label="Tradeoff" value={row.risk} onChange={(risk) => drafts.patch(row.draftId, { risk })} />
            <ImageFinder
              kind="idea"
              model={model}
              title={row.body}
              summary={issues.find((issue) => issue.id === issueId)?.summary || ""}
              question={issues.find((issue) => issue.id === issueId)?.title || ""}
              category={issues.find((issue) => issue.id === issueId)?.scope || ""}
              value={row}
              onChange={(image) => drafts.patch(row.draftId, image)}
            />
            <CardActions card={drafts.cards[row.draftId]} saveLabel="Save" linkLabel="Open the problem" onSave={() => drafts.saveOne(row.draftId, () => save(row))} onDismiss={() => drafts.dismiss(row.draftId)} />
          </article>
        ))}
      </DraftList>
    </div>
  );
}

type LocationDraft = { draftId: string; label: string; latitude: string; longitude: string; rationale: string };

function LocationSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const refresh = useRefreshAfterSave();
  const drafts = useDrafts<LocationDraft>();
  const [issueId, setIssueId] = useState<number | "">("");
  const [topic, setTopic] = useState("");

  async function generate() {
    drafts.setBusy(true);
    drafts.setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "locations", issueId: issueId || undefined, topic, model }),
    });
    const payload = await response.json();
    drafts.setBusy(false);
    if (!response.ok) return drafts.setError(payload.error || "Could not source locations.");
    drafts.replace(
      ((payload.locations ?? []) as SourcedLocation[]).map((location) => ({
        label: location.label || "",
        latitude: location.latitude != null && Number.isFinite(location.latitude) ? String(location.latitude) : "",
        longitude: location.longitude != null && Number.isFinite(location.longitude) ? String(location.longitude) : "",
        rationale: location.rationale || "",
      })),
    );
  }

  async function save(row: LocationDraft): Promise<SaveResult> {
    if (!row.label.trim()) return { ok: false, message: "Name the place." };
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "location", issueId: issueId || null, location: row }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return { ok: false, message: payload.error || "Could not save." };
    return refresh({ ok: true, message: "Saved to the map.", href: "/map" });
  }

  return (
    <div className="studio">
      <p className="hint">Save a real place with coordinates. Empty or invalid coordinates are rejected before anything is written.</p>
      <label className="field">
        Existing problem
        <select value={issueId} onChange={(event) => setIssueId(event.target.value ? Number(event.target.value) : "")}>
          <option value="">None — use the topic</option>
          {issues.map((issue) => (
            <option key={issue.id} value={issue.id}>
              {issue.title}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Topic or region
        <input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Optional if a problem is selected" />
      </label>
      <button className="primary" type="button" disabled={disabled || drafts.busy} onClick={generate}>
        {drafts.busy ? "Looking…" : "Source locations"}
      </button>
      {drafts.error ? <p className="authNote">{drafts.error}</p> : null}
      <DraftList count={drafts.rows.length} pending={drafts.rows.some((row) => drafts.cards[row.draftId]?.status !== "saved")} onSaveAll={() => drafts.saveAll(save)}>
        {drafts.rows.map((row, index) => (
          <article key={row.draftId} className="reviewCard">
            <div className="reviewHead">
              <p>Place {index + 1}</p>
            </div>
            <Field label="Place" value={row.label} onChange={(label) => drafts.patch(row.draftId, { label })} />
            <div className="two">
              <Field label="Latitude" value={row.latitude} placeholder="32.715" onChange={(latitude) => drafts.patch(row.draftId, { latitude })} />
              <Field label="Longitude" value={row.longitude} placeholder="-117.162" onChange={(longitude) => drafts.patch(row.draftId, { longitude })} />
            </div>
            <Field label="Why it matters" value={row.rationale} rows={2} onChange={(rationale) => drafts.patch(row.draftId, { rationale })} />
            <CardActions card={drafts.cards[row.draftId]} saveLabel="Save" linkLabel="Open the map" onSave={() => drafts.saveOne(row.draftId, () => save(row))} onDismiss={() => drafts.dismiss(row.draftId)} />
          </article>
        ))}
      </DraftList>
    </div>
  );
}

function MeetingSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const refresh = useRefreshAfterSave();
  const drafts = useDrafts<SourcedMeeting & StoredImage & { draftId: string }>();
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [hint, setHint] = useState("");

  async function generate() {
    drafts.setBusy(true);
    drafts.setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "meetings", issueId, hint, model }),
    });
    const payload = await response.json();
    drafts.setBusy(false);
    if (!response.ok) return drafts.setError(payload.error || "Could not draft meetings.");
    drafts.replace(((payload.meetings ?? []) as SourcedMeeting[]).map((meeting) => ({ ...meeting, ...emptyStoredImage() })));
  }

  async function save(row: SourcedMeeting): Promise<SaveResult> {
    if (!row.title.trim()) return { ok: false, message: "Add a meeting title." };
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "meeting", issueId, meeting: row }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return { ok: false, message: payload.error || "Could not save." };
    return refresh({ ok: true, message: "Saved to meetings.", href: "/meetings" });
  }

  return (
    <div className="studio">
      <p className="hint">Draft a working-group meeting for a problem already on the desk. A missing date becomes next week at 6:00pm.</p>
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Neighborhood, format, or date hint
        <input value={hint} onChange={(event) => setHint(event.target.value)} placeholder="Optional, such as a Thursday evening in Barrio Logan" />
      </label>
      <button className="primary" type="button" disabled={disabled || drafts.busy || !issueId} onClick={generate}>
        {drafts.busy ? "Drafting…" : "Draft meetings"}
      </button>
      {drafts.error ? <p className="authNote">{drafts.error}</p> : null}
      {!issues.length ? <p className="hint">Add a problem before drafting meetings.</p> : null}
      <DraftList count={drafts.rows.length} pending={drafts.rows.some((row) => drafts.cards[row.draftId]?.status !== "saved")} onSaveAll={() => drafts.saveAll(save)}>
        {drafts.rows.map((row, index) => (
          <article key={row.draftId} className="reviewCard">
            <div className="reviewHead">
              <p>Meeting {index + 1}</p>
            </div>
            <Field label="Title" value={row.title} onChange={(title) => drafts.patch(row.draftId, { title })} />
            <Field label="Agenda" value={row.agenda} rows={4} onChange={(agenda) => drafts.patch(row.draftId, { agenda })} />
            <div className="two">
              <label className="field">
                Format
                <select value={row.format} onChange={(event) => drafts.patch(row.draftId, { format: event.target.value as SourcedMeeting["format"] })}>
                  {FORMATS.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Date and time
                <input type="datetime-local" value={toLocalInput(row.startsAt)} onChange={(event) => drafts.patch(row.draftId, { startsAt: fromLocalInput(event.target.value) })} />
              </label>
            </div>
            <div className="two">
              <Field label="Venue" value={row.venue} onChange={(venue) => drafts.patch(row.draftId, { venue })} />
              <Field label="City or neighborhood" value={row.city} onChange={(city) => drafts.patch(row.draftId, { city })} />
            </div>
            <label className="field">
              Where
              <select value={row.online ? "online" : "in-person"} onChange={(event) => drafts.patch(row.draftId, { online: event.target.value === "online" })}>
                <option value="in-person">In person</option>
                <option value="online">Online</option>
              </select>
            </label>
            {row.online ? <Field label="Join link" value={row.joinUrl} onChange={(joinUrl) => drafts.patch(row.draftId, { joinUrl })} /> : null}
            <ImageFinder
              kind="meeting"
              model={model}
              title={row.title}
              summary={row.agenda}
              question={issues.find((issue) => issue.id === issueId)?.title || ""}
              category={row.format}
              city={row.city}
              value={row}
              onChange={(image) => drafts.patch(row.draftId, image)}
            />
            <CardActions card={drafts.cards[row.draftId]} saveLabel="Save" linkLabel="Open meetings" onSave={() => drafts.saveOne(row.draftId, () => save(row))} onDismiss={() => drafts.dismiss(row.draftId)} />
          </article>
        ))}
      </DraftList>
    </div>
  );
}

function PostSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const refresh = useRefreshAfterSave();
  const drafts = useDrafts<SourcedDiscussion & StoredImage & { draftId: string }>();
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [angle, setAngle] = useState("");

  async function generate() {
    drafts.setBusy(true);
    drafts.setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "posts", issueId, angle, model }),
    });
    const payload = await response.json();
    drafts.setBusy(false);
    if (!response.ok) return drafts.setError(payload.error || "Could not draft posts.");
    drafts.replace(((payload.posts ?? []) as SourcedDiscussion[]).map((post) => ({ ...post, ...emptyStoredImage() })));
  }

  async function save(row: SourcedDiscussion): Promise<SaveResult> {
    if (!row.body.trim()) return { ok: false, message: "The post is empty." };
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "post", issueId, post: row }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return { ok: false, message: payload.error || "Could not save." };
    return refresh({ ok: true, message: "Saved to the discussion.", href: `/problems/${issueId}` });
  }

  return (
    <div className="studio">
      <p className="hint">Draft a starter note for a problem’s discussion room.</p>
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Angle
        <input value={angle} onChange={(event) => setAngle(event.target.value)} placeholder="Optional, such as what changed this month" />
      </label>
      <button className="primary" type="button" disabled={disabled || drafts.busy || !issueId} onClick={generate}>
        {drafts.busy ? "Drafting…" : "Draft posts"}
      </button>
      {drafts.error ? <p className="authNote">{drafts.error}</p> : null}
      {!issues.length ? <p className="hint">Add a problem before drafting posts.</p> : null}
      <DraftList count={drafts.rows.length} pending={drafts.rows.some((row) => drafts.cards[row.draftId]?.status !== "saved")} onSaveAll={() => drafts.saveAll(save)}>
        {drafts.rows.map((row, index) => (
          <article key={row.draftId} className="reviewCard">
            <div className="reviewHead">
              <p>Post {index + 1}</p>
            </div>
            <label className="field">
              Kind
              <select value={row.type} onChange={(event) => drafts.patch(row.draftId, { type: event.target.value as SourcedDiscussion["type"] })}>
                {POST_TYPES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <Field label="Post" value={row.body} rows={5} onChange={(body) => drafts.patch(row.draftId, { body })} />
            <Field label="Place" value={row.placeLabel} onChange={(placeLabel) => drafts.patch(row.draftId, { placeLabel })} placeholder="Optional" />
            <ImageFinder
              kind="post"
              model={model}
              title={row.body}
              summary={issues.find((issue) => issue.id === issueId)?.summary || ""}
              question={issues.find((issue) => issue.id === issueId)?.title || ""}
              category={row.type}
              city={row.placeLabel}
              value={row}
              onChange={(image) => drafts.patch(row.draftId, image)}
            />
            <CardActions card={drafts.cards[row.draftId]} saveLabel="Save" linkLabel="Open the problem" onSave={() => drafts.saveOne(row.draftId, () => save(row))} onDismiss={() => drafts.dismiss(row.draftId)} />
          </article>
        ))}
      </DraftList>
    </div>
  );
}

function useDrafts<T extends { draftId: string }>() {
  const seq = useRef(0);
  const [rows, setRows] = useState<T[]>([]);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function replace(items: Array<Omit<T, "draftId">>) {
    setRows(
      items.map((item) => {
        seq.current += 1;
        return { ...item, draftId: `draft-${seq.current}` } as T;
      }),
    );
    setCards({});
  }

  function patch(draftId: string, change: Partial<T>) {
    setRows((current) => current.map((row) => (row.draftId === draftId ? { ...row, ...change } : row)));
  }

  function dismiss(draftId: string) {
    setRows((current) => current.filter((row) => row.draftId !== draftId));
    setCards((current) => {
      const next = { ...current };
      delete next[draftId];
      return next;
    });
  }

  async function saveOne(draftId: string, run: () => Promise<SaveResult>) {
    setCards((current) => ({ ...current, [draftId]: { status: "saving" } }));
    try {
      const result = await run();
      setCards((current) => ({
        ...current,
        [draftId]: result.ok ? { status: "saved", href: result.href, detail: result.message } : { status: "error", message: result.message },
      }));
    } catch {
      setCards((current) => ({ ...current, [draftId]: { status: "error", message: "Could not save." } }));
    }
  }

  async function saveAll(run: (row: T) => Promise<SaveResult>) {
    const pending = rows.filter((row) => cards[row.draftId]?.status !== "saved");
    for (const row of pending) await saveOne(row.draftId, () => run(row));
  }

  return { rows, cards, busy, setBusy, error, setError, replace, patch, dismiss, saveOne, saveAll };
}

function DraftList({
  count,
  pending,
  onSaveAll,
  children,
}: {
  count: number;
  pending: boolean;
  onSaveAll: () => void;
  children: ReactNode;
}) {
  if (!count) return null;
  return (
    <div className="reviewList">
      <div className="reviewActions">
        <button className="primary" type="button" disabled={!pending} onClick={onSaveAll}>
          Save all
        </button>
        <span className="hint">{count === 1 ? "1 draft" : `${count} drafts`}</span>
      </div>
      {children}
    </div>
  );
}

function CardActions({
  card,
  saveLabel,
  linkLabel,
  onSave,
  onDismiss,
}: {
  card?: CardState;
  saveLabel: string;
  linkLabel: string;
  onSave: () => void;
  onDismiss: () => void;
}) {
  const saving = card?.status === "saving";
  return (
    <>
      <div className="reviewActions">
        {card?.status === "saved" ? (
          <p className="statusOk" role="status">
            {card.detail}{" "}
            {card.href ? (
              <Link className="textLink" href={card.href}>
                {linkLabel}
              </Link>
            ) : null}
          </p>
        ) : (
          <button className="outline" type="button" disabled={saving} onClick={onSave}>
            {saving ? "Saving…" : saveLabel}
          </button>
        )}
        <button className="outline" type="button" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
      {card?.status === "error" ? (
        <p className="authNote cardError" role="alert">
          {card.message}
        </p>
      ) : null}
    </>
  );
}

function GeographyFields({
  geoLevel,
  city,
  stateName,
  country,
  onLevel,
  onCity,
  onState,
  onCountry,
}: {
  geoLevel: GeoLevel;
  city: string;
  stateName: string;
  country: string;
  onLevel: (level: GeoLevel) => void;
  onCity: (value: string) => void;
  onState: (value: string) => void;
  onCountry: (value: string) => void;
}) {
  return (
    <div data-geography={geoLevel}>
      <label className="field">
        Geography
        <select aria-label="Geography" value={geoLevel} onChange={(event) => onLevel(event.target.value as GeoLevel)}>
          {GEO_LEVELS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {geoLevel === "city" ? (
        <>
          <div className="two">
            <PlaceInput label="City" value={city} placeholder="e.g. San Diego" onChange={onCity} />
            <PlaceInput label="State" value={stateName} placeholder="e.g. California" onChange={onState} />
          </div>
          <PlaceInput label="Country" value={country} placeholder="e.g. United States" onChange={onCountry} />
        </>
      ) : null}
      {geoLevel === "state" ? (
        <div className="two">
          <PlaceInput label="State" value={stateName} placeholder="e.g. California" onChange={onState} />
          <PlaceInput label="Country" value={country} placeholder="e.g. United States" onChange={onCountry} />
        </div>
      ) : null}
      {geoLevel === "country" ? <PlaceInput label="Country" value={country} placeholder="e.g. United States" onChange={onCountry} /> : null}
    </div>
  );
}

function PlaceInput({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      {label}
      <input value={value} placeholder={placeholder} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ScoreField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">
      {label}
      <select aria-label={label} value={clampScore(value)} onChange={(event) => onChange(clampScore(event.target.value))}>
        {SCORES.map((score) => (
          <option key={score} value={score}>
            {score}
          </option>
        ))}
      </select>
    </label>
  );
}

function ProblemPicker({ issues, value, onChange }: { issues: IssueOption[]; value: number; onChange: (id: number) => void }) {
  return (
    <label className="field">
      Problem
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {issues.map((issue) => (
          <option key={issue.id} value={issue.id}>
            {issue.title}
          </option>
        ))}
      </select>
    </label>
  );
}

function Field({
  label,
  value,
  onChange,
  rows,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {label}
      {rows ? (
        <textarea rows={rows} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      )}
    </label>
  );
}

function finiteCoord(value: number | null, min: number, max: number) {
  if (value == null || !Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

function toLocalInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function clampCount(value: number) {
  if (!Number.isFinite(value)) return 3;
  return Math.min(10, Math.max(1, Math.round(value)));
}
