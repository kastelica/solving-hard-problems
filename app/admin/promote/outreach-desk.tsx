"use client";

import { useMemo, useState } from "react";
import type { IssueOption, OutreachStatus, OutreachTarget } from "@/lib/desk";

const CATEGORIES = ["civic group", "journalist", "newsletter", "local community", "podcast", "elected or civic leader"];
const STATUSES: OutreachStatus[] = ["researching", "drafted", "contacted", "replied", "partnered"];

const blank = { name: "", category: "civic group", scope: "San Diego", contact: "", status: "researching" as OutreachStatus, notes: "", issueId: "" };

export function OutreachDesk({ initial, issues }: { initial: OutreachTarget[]; issues: IssueOption[] }) {
  const [rows, setRows] = useState(initial);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [letter, setLetter] = useState<{ subject: string; body: string; targetId: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const issueTitle = useMemo(() => new Map(issues.map((issue) => [issue.id, issue.title])), [issues]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/outreach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, id: editing, issueId: form.issueId ? Number(form.issueId) : null }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setRows((current) => {
      const next = current.filter((row) => row.id !== payload.target.id);
      return [payload.target, ...next];
    });
    setForm(blank);
    setEditing(null);
  }

  async function remove(id: number) {
    const response = await fetch("/api/admin/outreach", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    if (response.ok) setRows((current) => current.filter((row) => row.id !== id));
  }

  function edit(row: OutreachTarget) {
    setEditing(row.id);
    setForm({
      name: row.name,
      category: row.category,
      scope: row.scope || "",
      contact: row.contact || "",
      status: row.status,
      notes: row.notes || "",
      issueId: row.issueId ? String(row.issueId) : "",
    });
  }

  async function write(row: OutreachTarget) {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/source", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "outreach", target: row.name, category: row.category, contact: row.contact, issueId: row.issueId }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not write the note.");
    setLetter({ subject: payload.letter.subject, body: payload.letter.body, targetId: row.id });
  }

  async function markDrafted() {
    if (!letter) return;
    const row = rows.find((item) => item.id === letter.targetId);
    if (!row) return;
    await fetch("/api/admin/outreach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...row, id: row.id, issueId: row.issueId, status: "drafted", notes: row.notes }),
    });
    setRows((current) => current.map((item) => (item.id === row.id ? { ...item, status: "drafted" } : item)));
  }

  return (
    <div className="studio">
      <div className="promoteBar">
        <a className="outline" href="/api/admin/outreach/export">
          Export CSV
        </a>
      </div>
      <form className="stackForm" onSubmit={save}>
        <div className="two">
          <label className="field">
            Name or organization
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </label>
          <label className="field">
            Category
            <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {CATEGORIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="two">
          <label className="field">
            Scope
            <input value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })} />
          </label>
          <label className="field">
            Email or URL
            <input value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} />
          </label>
        </div>
        <div className="two">
          <label className="field">
            Status
            <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as OutreachStatus })}>
              {STATUSES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Linked problem
            <select value={form.issueId} onChange={(event) => setForm({ ...form, issueId: event.target.value })}>
              <option value="">None</option>
              {issues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          Notes
          <textarea value={form.notes} rows={3} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
        </label>
        <button className="primary" type="submit">
          {editing ? "Update target" : "Add target"}
        </button>
      </form>
      {error ? <p className="authNote">{error}</p> : null}
      <div className="reviewList">
        {rows.map((row) => (
          <article key={row.id} className="reviewCard">
            <h3>{row.name}</h3>
            <p>
              {row.category} · {row.scope || "No scope"} · {row.status}
            </p>
            {row.contact ? <p>{row.contact}</p> : null}
            {row.issueId ? <p>Problem: {issueTitle.get(row.issueId) || row.issueId}</p> : null}
            {row.notes ? <p>{row.notes}</p> : null}
            <div className="row">
              <button type="button" className="outline" onClick={() => edit(row)}>
                Edit
              </button>
              <button type="button" className="outline" disabled={busy} onClick={() => write(row)}>
                Write outreach
              </button>
              <button type="button" onClick={() => remove(row.id)}>
                Remove
              </button>
            </div>
          </article>
        ))}
        {!rows.length ? <p className="hint">No outreach targets yet.</p> : null}
      </div>
      {letter ? (
        <article className="reviewCard">
          <h3>{letter.subject}</h3>
          <pre className="copyBlock">{letter.body}</pre>
          <div className="row">
            <button type="button" className="outline" onClick={() => navigator.clipboard.writeText(`${letter.subject}\n\n${letter.body}`)}>
              Copy
            </button>
            <button type="button" className="primary" onClick={markDrafted}>
              Mark drafted
            </button>
          </div>
        </article>
      ) : null}
    </div>
  );
}
