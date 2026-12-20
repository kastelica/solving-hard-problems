"use client";

import { useState } from "react";
import Link from "next/link";
import type { QueueItem } from "@/lib/automation/review-queue";
import styles from "./view.module.css";

const labels = { problem: "Problem", goal: "Goal", idea: "Idea", comment: "Comment", meeting: "Meeting" };

export function ReviewQueue({ items, busy, onAct }: { items: QueueItem[]; busy: boolean; onAct: (body: unknown, message: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  return (
    <section className={styles.section} aria-label="To review">
      <h2>To review {items.length ? `(${items.length})` : ""}</h2>
      {items.length ? <ul className={styles.runItems}>{items.map((item) => {
        const key = `${item.type}:${item.id}`;
        return <li key={key}>
          <strong>{labels[item.type]}</strong>
          <span><Link href={item.href}>{item.title}</Link>{item.problemTitle ? ` · ${item.problemTitle}` : ""}</span>
          <span className={styles.inlineActions}>
            <button type="button" className="textLink" disabled={busy} onClick={() => onAct({ action: "reviewApprove", type: item.type, id: item.id }, "Approved.")}>Approve</button>
            <button type="button" className="textLink" disabled={busy} onClick={() => { setEditing(key); setTitle(item.title); setBody(item.detail); }}>Edit</button>
            <button type="button" className="textLink" disabled={busy} onClick={() => onAct({ action: "reviewDiscard", type: item.type, id: item.id }, "Discarded.")}>Discard</button>
          </span>
          {editing === key ? <form onSubmit={(event) => { event.preventDefault(); onAct({ action: "reviewEdit", type: item.type, id: item.id, title, body }, "Saved."); setEditing(null); }}>
            <label className="field">Title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label className="field">Text<textarea value={body} onChange={(event) => setBody(event.target.value)} rows={3} /></label>
            <button className="primary" disabled={busy}>Save</button>
          </form> : null}
        </li>;
      })}</ul> : <p className={styles.small}>Nothing is waiting.</p>}
    </section>
  );
}
