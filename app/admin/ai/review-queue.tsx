"use client";

import { useState } from "react";
import Link from "next/link";
import type { QueueItem } from "@/lib/automation/review-queue";
import styles from "./view.module.css";

const labels = { problem: "Problem", goal: "Goal", idea: "Idea", comment: "Comment", meeting: "Meeting" };

export function ReviewQueue({ items, busy, onAct, startEditing = null }: { items: QueueItem[]; busy: boolean; onAct: (body: unknown, message: string) => void; startEditing?: string | null }) {
  const start = items.find((item) => `${item.type}:${item.id}` === startEditing);
  const [editing, setEditing] = useState<string | null>(startEditing);
  const [title, setTitle] = useState(start?.title || "");
  const [body, setBody] = useState(start?.detail || "");
  return (
    <section className={styles.section} aria-label="To review">
      <h2>To review {items.length ? `(${items.length})` : ""}</h2>
      {items.length ? <ul className={styles.reviewList}>{items.map((item) => {
        const key = `${item.type}:${item.id}`;
        return <li className={styles.reviewRow} key={key}>
          <strong>{labels[item.type]}</strong>
          <span className={styles.inlineActions}>
            <button type="button" className="textLink" disabled={busy} onClick={() => onAct({ action: "reviewApprove", type: item.type, id: item.id }, "Approved.")}>Approve</button>
            <button type="button" className="textLink" disabled={busy} onClick={() => { setEditing(key); setTitle(item.title); setBody(item.detail); }}>Edit</button>
            <button type="button" className="textLink" disabled={busy} onClick={() => onAct({ action: "reviewDiscard", type: item.type, id: item.id }, "Discarded.")}>Discard</button>
          </span>
          <div className={styles.reviewBody}>
            <span className={styles.reviewTitle}><Link href={item.href}>{item.title}</Link></span>
            {item.problemTitle ? <span className={styles.reviewFor}>For: {item.problemTitle}</span> : null}
          </div>
          {editing === key ? <form className={styles.reviewEdit} onSubmit={(event) => { event.preventDefault(); onAct({ action: "reviewEdit", type: item.type, id: item.id, title, body }, "Saved."); setEditing(null); }}>
            <label className="field">Title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label className="field">Text<textarea value={body} rows={6} onChange={(event) => { setBody(event.target.value); event.target.style.height = "auto"; event.target.style.height = `${event.target.scrollHeight}px`; }} /></label>
            <div className={styles.reviewActions}><button className="primary" disabled={busy}>Save</button><button type="button" className="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</button></div>
          </form> : null}
        </li>;
      })}</ul> : <p className={styles.small}>Nothing is waiting.</p>}
    </section>
  );
}
