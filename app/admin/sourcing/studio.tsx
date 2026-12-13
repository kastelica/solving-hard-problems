"use client";

import { useState } from "react";
import type { IssueOption } from "@/lib/desk";
import type { SourcedDiscussion, SourcedIdea, SourcedLocation, SourcedMeeting, SourcedProblem } from "@/lib/ai/source";

const GEO_LEVELS = [
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["global", "Global"],
] as const;
const FORMATS = ["Town hall", "Working group", "Expert panel", "AI roundtable"] as const;
const POST_TYPES = ["Message", "Question", "Evidence", "Concern", "Action"] as const;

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
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "problems" ? <ProblemSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "ideas" ? <IdeaSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "locations" ? <LocationSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "meetings" ? <MeetingSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
      {tab === "posts" ? <PostSource issues={issues} disabled={!gatewayReady} model={chosen} /> : null}
    </section>
  );
}

function ProblemSource({ disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const [geoLevel, setGeoLevel] = useState<(typeof GEO_LEVELS)[number][0]>("city");
  const [city, setCity] = useState("San Diego");
  const [stateName, setStateName] = useState("California");
  const [country, setCountry] = useState("United States");
  const [prompt, setPrompt] = useState("");
  const [count, setCount] = useState(3);
  const [rows, setRows] = useState<SourcedProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, string>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "problems",
        scope: [geoLevel === "city" ? city : "", geoLevel === "state" || geoLevel === "city" ? stateName : "", geoLevel === "global" ? "Global" : country].filter(Boolean).join(", "),
        prompt,
        count,
        model,
      }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not source problems.");
    setRows(payload.problems ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "problem", geoLevel, city, state: stateName, country, problem: rows[index] }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: payload.slug }));
  }

  return (
    <div className="studio">
      <label className="field">
        Geography
        <select value={geoLevel} onChange={(event) => setGeoLevel(event.target.value as (typeof GEO_LEVELS)[number][0])}>
          {GEO_LEVELS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="two">
        <label className="field">
          City
          <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="San Diego" />
        </label>
        <label className="field">
          State
          <input value={stateName} onChange={(event) => setStateName(event.target.value)} placeholder="California" />
        </label>
      </div>
      <label className="field">
        Country
        <input value={country} onChange={(event) => setCountry(event.target.value)} placeholder="United States" />
      </label>
      <label className="field">
        Topic or region
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} placeholder="Sewage at the border, shade in southeastern San Diego…" />
      </label>
      <label className="field">
        How many
        <input type="number" min={1} max={10} value={count} onChange={(event) => setCount(Number(event.target.value))} />
      </label>
      <button className="primary" type="button" disabled={disabled || busy} onClick={generate}>
        {busy ? "Sourcing…" : "Source problems"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={index} className="reviewCard">
            <Field label="Title" value={row.title} onChange={(title) => patch(setRows, index, { title })} />
            <Field label="Summary" value={row.summary} rows={3} onChange={(summary) => patch(setRows, index, { summary })} />
            <Field label="Question" value={row.question} onChange={(question) => patch(setRows, index, { question })} />
            <div className="two">
              <Field label="Category" value={row.category} onChange={(category) => patch(setRows, index, { category })} />
              <Field label="Place" value={row.placeLabel} onChange={(placeLabel) => patch(setRows, index, { placeLabel })} />
            </div>
            <Field label="What is at stake" value={row.stakes} rows={2} onChange={(stakes) => patch(setRows, index, { stakes })} />
            <Field label="Root causes" value={row.rootCauses} rows={2} onChange={(rootCauses) => patch(setRows, index, { rootCauses })} />
            {saved[index] ? <p className="statusOk">Saved as {saved[index]}</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.issues</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function IdeaSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [focus, setFocus] = useState("");
  const [rows, setRows] = useState<SourcedIdea[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "ideas", issueId, focus, model }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not source ideas.");
    setRows(payload.ideas ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "idea", issueId, idea: rows[index] }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: true }));
  }

  return (
    <div className="studio">
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Focus
        <input value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="optional, such as a pilot a church or school could host" />
      </label>
      <button className="primary" type="button" disabled={disabled || busy || !issueId} onClick={generate}>
        {busy ? "Drafting…" : "Source ideas"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={index} className="reviewCard">
            <Field label="Idea" value={row.body} rows={3} onChange={(body) => patch(setRows, index, { body })} />
            <Field label="What to measure" value={row.metric} onChange={(metric) => patch(setRows, index, { metric })} />
            <Field label="Tradeoff" value={row.risk} onChange={(risk) => patch(setRows, index, { risk })} />
            {saved[index] ? <p className="statusOk">Saved to shp.plans</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.plans</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function LocationSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const [issueId, setIssueId] = useState<number | "">("");
  const [topic, setTopic] = useState("");
  const [rows, setRows] = useState<SourcedLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "locations", issueId: issueId || undefined, topic, model }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not source locations.");
    setRows(payload.locations ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "location", issueId: issueId || null, location: rows[index] }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: true }));
  }

  return (
    <div className="studio">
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
        <input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="optional if a problem is selected" />
      </label>
      <button className="primary" type="button" disabled={disabled || busy} onClick={generate}>
        {busy ? "Looking…" : "Source locations"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={index} className="reviewCard">
            <Field label="Place" value={row.label} onChange={(label) => patch(setRows, index, { label })} />
            <p>
              {Number(row.latitude).toFixed(3)}, {Number(row.longitude).toFixed(3)}
            </p>
            <Field label="Why it matters" value={row.rationale} rows={2} onChange={(rationale) => patch(setRows, index, { rationale })} />
            {saved[index] ? <p className="statusOk">Saved to shp.locations</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.locations</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function MeetingSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [hint, setHint] = useState("");
  const [rows, setRows] = useState<SourcedMeeting[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, number>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "meetings", issueId, hint, model }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not draft meetings.");
    setRows(payload.meetings ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const row = rows[index];
    const format = Math.max(0, FORMATS.indexOf(row.format));
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "meeting", issueId, meeting: { ...row, format } }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: payload.id }));
  }

  return (
    <div className="studio">
      <p className="hint">Draft a working-group meeting for a problem already on the desk. Edit the draft, then save it to shp.events.</p>
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Neighborhood, format, or date hint
        <input value={hint} onChange={(event) => setHint(event.target.value)} placeholder="optional, such as a Thursday evening in Barrio Logan" />
      </label>
      <button className="primary" type="button" disabled={disabled || busy || !issueId} onClick={generate}>
        {busy ? "Drafting…" : "Draft meetings"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={index} className="reviewCard">
            <Field label="Title" value={row.title} onChange={(title) => patch(setRows, index, { title })} />
            <Field label="Agenda" value={row.agenda} rows={4} onChange={(agenda) => patch(setRows, index, { agenda })} />
            <div className="two">
              <label className="field">
                Format
                <select value={row.format} onChange={(event) => patch(setRows, index, { format: event.target.value as SourcedMeeting["format"] })}>
                  {FORMATS.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Date and time
                <input type="datetime-local" value={toLocalInput(row.startsAt)} onChange={(event) => patch(setRows, index, { startsAt: fromLocalInput(event.target.value) })} />
              </label>
            </div>
            <div className="two">
              <Field label="Venue" value={row.venue} onChange={(venue) => patch(setRows, index, { venue })} />
              <Field label="City or neighborhood" value={row.city} onChange={(city) => patch(setRows, index, { city })} />
            </div>
            <label className="field">
              <span>Where</span>
              <select value={row.online ? "online" : "in-person"} onChange={(event) => patch(setRows, index, { online: event.target.value === "online" })}>
                <option value="in-person">In person</option>
                <option value="online">Online</option>
              </select>
            </label>
            {row.online ? <Field label="Join link" value={row.joinUrl} onChange={(joinUrl) => patch(setRows, index, { joinUrl })} /> : null}
            {saved[index] ? <p className="statusOk">Saved to shp.events</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.events</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function PostSource({ issues, disabled, model }: { issues: IssueOption[]; disabled: boolean; model: string }) {
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [angle, setAngle] = useState("");
  const [rows, setRows] = useState<SourcedDiscussion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "posts", issueId, angle, model }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not draft posts.");
    setRows(payload.posts ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "post", issueId, post: rows[index] }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: true }));
  }

  return (
    <div className="studio">
      <p className="hint">Draft a starter note for a problem’s discussion room. Edit it, then save it to shp.posts.</p>
      <ProblemPicker issues={issues} value={issueId} onChange={setIssueId} />
      <label className="field">
        Angle
        <input value={angle} onChange={(event) => setAngle(event.target.value)} placeholder="optional, such as what changed this month" />
      </label>
      <button className="primary" type="button" disabled={disabled || busy || !issueId} onClick={generate}>
        {busy ? "Drafting…" : "Draft posts"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={index} className="reviewCard">
            <label className="field">
              Kind
              <select value={row.type} onChange={(event) => patch(setRows, index, { type: event.target.value as SourcedDiscussion["type"] })}>
                {POST_TYPES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <Field label="Post" value={row.body} rows={5} onChange={(body) => patch(setRows, index, { body })} />
            <Field label="Place" value={row.placeLabel} onChange={(placeLabel) => patch(setRows, index, { placeLabel })} />
            {saved[index] ? <p className="statusOk">Saved to shp.posts</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.posts</button>}
          </article>
        ))}
      </div>
    </div>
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

function Field({ label, value, onChange, rows }: { label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  return (
    <label className="field">
      {label}
      {rows ? <textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} /> : <input value={value} onChange={(event) => onChange(event.target.value)} />}
    </label>
  );
}

function patch<T>(setRows: React.Dispatch<React.SetStateAction<T[]>>, index: number, change: Partial<T>) {
  setRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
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
