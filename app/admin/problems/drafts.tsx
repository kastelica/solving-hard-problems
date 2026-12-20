"use client";

import Link from "next/link";
import { useState } from "react";
import type { DraftProblem } from "@/lib/draft-problems";

export function DraftProblems({ initial, initialPending = null }: { initial: DraftProblem[]; initialPending?: { id: number; action: "publish" | "discard" } | null }) {
  const [rows, setRows] = useState(initial);
  const [pending, setPending] = useState(initialPending);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  async function run(row: DraftProblem, action: "publish" | "discard") {
    setBusyId(row.id);
    setNotes((current) => ({ ...current, [row.id]: action === "publish" ? "Publishing…" : "Discarding…" }));
    try {
      const response = await fetch(action === "publish" ? `/api/admin/problems/${row.id}/publish` : `/api/admin/problems/${row.id}`, {
        method: action === "publish" ? "POST" : "DELETE",
        signal: AbortSignal.timeout(20000),
      });
      const payload = await response.json();
      if (!response.ok || !payload.saved) {
        setNotes((current) => ({ ...current, [row.id]: payload.error || "Could not update this draft." }));
        return;
      }
      setRows((current) => current.filter((item) => item.id !== row.id));
      setPending(null);
    } catch {
      setNotes((current) => ({ ...current, [row.id]: "Could not update this draft." }));
    } finally {
      setBusyId(null);
    }
  }

  if (!rows.length) {
    return <p className="lede">No drafts. When SHP AI reviews an article, a new problem lands here until you publish it.</p>;
  }

  return (
    <div className="draftList">
      {rows.map((row) => {
        const asking = pending?.id === row.id ? pending.action : null;
        const busy = busyId === row.id;
        return (
          <article className="draftCard" key={row.id}>
            <h2>{row.title}</h2>
            <p>{row.place || "Place not set"} · Draft, hidden from the public site</p>
            {row.summary ? <p>{row.summary}</p> : null}
            <div className="draftActions">
              <Link href={row.previewHref}>Preview</Link>
              <Link href={row.editHref}>Edit</Link>
              <button type="button" className="primary" disabled={busy} onClick={() => setPending({ id: row.id, action: "publish" })}>Publish</button>
              <button type="button" className="outline" disabled={busy} onClick={() => setPending({ id: row.id, action: "discard" })}>Discard</button>
            </div>
            {asking === "publish" ? (
              <div className="confirmNote">
                <p>Publish this problem? It will show on the public site.</p>
                <div className="draftActions">
                  <button type="button" className="primary" disabled={busy} onClick={() => void run(row, "publish")}>Publish now</button>
                  <button type="button" className="textLink" disabled={busy} onClick={() => setPending(null)}>Cancel</button>
                </div>
              </div>
            ) : null}
            {asking === "discard" ? (
              <div className="confirmNote">
                <p>Discard this draft? It will be deleted.</p>
                <div className="draftActions">
                  <button type="button" className="outline" disabled={busy} onClick={() => void run(row, "discard")}>Discard draft</button>
                  <button type="button" className="textLink" disabled={busy} onClick={() => setPending(null)}>Cancel</button>
                </div>
              </div>
            ) : null}
            {notes[row.id] ? <p className="hint">{notes[row.id]}</p> : null}
          </article>
        );
      })}
    </div>
  );
}
