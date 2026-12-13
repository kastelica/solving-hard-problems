"use client";

import { useState } from "react";
import type { IssueOption } from "@/lib/desk";
import type { SourcedIdea, SourcedLocation, SourcedProblem } from "@/lib/ai/source";

const SCOPES = ["San Diego", "California", "National"];

export function SourcingStudio({ issues, gatewayReady, model, setup }: { issues: IssueOption[]; gatewayReady: boolean; model: string; setup: string }) {
  const [tab, setTab] = useState<"problems" | "ideas" | "locations">("problems");
  return (
    <section>
      <p className="eyebrow">Vercel AI</p>
      <h1>AI Sourcing</h1>
      <p className="lede">Draft candidates, read them, then save the ones that belong on the desk. Nothing is written until you save.</p>
      {gatewayReady ? <p className="statusOk">Gateway connected · {model}</p> : <p className="authNote">{setup}</p>}
      <div className="segmented" role="tablist" aria-label="Sourcing">
        <div>
          {(
            [
              ["problems", "Source problems"],
              ["ideas", "Source ideas"],
              ["locations", "Source locations"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "problems" ? <ProblemSource issues={issues} disabled={!gatewayReady} /> : null}
      {tab === "ideas" ? <IdeaSource issues={issues} disabled={!gatewayReady} /> : null}
      {tab === "locations" ? <LocationSource issues={issues} disabled={!gatewayReady} /> : null}
    </section>
  );
}

function ProblemSource({ disabled }: { issues: IssueOption[]; disabled: boolean }) {
  const [scope, setScope] = useState("San Diego");
  const [prompt, setPrompt] = useState("");
  const [count, setCount] = useState(3);
  const [rows, setRows] = useState<SourcedProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, string>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/source", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "problems", scope, prompt, count }) });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not source problems.");
    setRows(payload.problems ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "problem", scope, problem: rows[index] }) });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: payload.slug }));
  }

  return (
    <div className="studio">
      <label className="field">
        Scope
        <select value={scope} onChange={(event) => setScope(event.target.value)}>
          {SCOPES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Topic or region
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} placeholder="Sewage at the border, shade in southeastern San Diego…" />
      </label>
      <label className="field">
        How many
        <input type="number" min={1} max={6} value={count} onChange={(event) => setCount(Number(event.target.value))} />
      </label>
      <button className="primary" type="button" disabled={disabled || busy} onClick={generate}>
        {busy ? "Sourcing…" : "Source problems"}
      </button>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row, index) => (
          <article key={`${row.title}-${index}`} className="reviewCard">
            <h3>{row.title}</h3>
            <p>{row.summary}</p>
            <p>
              <b>{row.category}</b> · {row.placeLabel || "No place yet"}
            </p>
            <p>{row.stakes}</p>
            <p>{row.rootCauses}</p>
            {saved[index] ? <p className="statusOk">Saved as {saved[index]}</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to Supabase</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function IdeaSource({ issues, disabled }: { issues: IssueOption[]; disabled: boolean }) {
  const [issueId, setIssueId] = useState(issues[0]?.id ?? 0);
  const [focus, setFocus] = useState("");
  const [rows, setRows] = useState<SourcedIdea[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/source", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "ideas", issueId, focus }) });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not source ideas.");
    setRows(payload.ideas ?? []);
    setSaved({});
  }

  async function save(index: number) {
    const response = await fetch("/api/admin/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "idea", issueId, idea: rows[index] }) });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setSaved((current) => ({ ...current, [index]: true }));
  }

  return (
    <div className="studio">
      <label className="field">
        Problem
        <select value={issueId} onChange={(event) => setIssueId(Number(event.target.value))}>
          {issues.map((issue) => (
            <option key={issue.id} value={issue.id}>
              {issue.title}
            </option>
          ))}
        </select>
      </label>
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
            <p>{row.body}</p>
            <p>
              <b>Measure.</b> {row.metric}
            </p>
            <p>
              <b>Tradeoff.</b> {row.risk}
            </p>
            {saved[index] ? <p className="statusOk">Saved to plans</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.plans</button>}
          </article>
        ))}
      </div>
    </div>
  );
}

function LocationSource({ issues, disabled }: { issues: IssueOption[]; disabled: boolean }) {
  const [issueId, setIssueId] = useState<number | "">("");
  const [topic, setTopic] = useState("");
  const [rows, setRows] = useState<SourcedLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/source", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "locations", issueId: issueId || undefined, topic }),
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
          <article key={`${row.label}-${index}`} className="reviewCard">
            <h3>{row.label}</h3>
            <p>
              {row.latitude.toFixed(3)}, {row.longitude.toFixed(3)}
            </p>
            <p>{row.rationale}</p>
            {saved[index] ? <p className="statusOk">Saved to locations</p> : <button className="outline" type="button" onClick={() => save(index)}>Save to shp.locations</button>}
          </article>
        ))}
      </div>
    </div>
  );
}
