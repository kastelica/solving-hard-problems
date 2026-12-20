"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatPhotoCredit } from "@/lib/images/credit";
import { imageRequest } from "@/lib/images/client";
import { keepPriorSuggestions, runPhotoQueue, type PhotoProposal } from "@/lib/images/bulk";
import type { IssueCuration } from "@/lib/desk";
import { CandidatePhoto } from "./candidate-photo";
import styles from "./image-tools.module.css";

type Entry = Omit<PhotoProposal, "status"> & { row: IssueCuration; status: PhotoProposal["status"] | "queued" | "searching" | "saved"; attempt: number };
type Filter = "all" | "ready" | "no_match" | "error" | "saved";
const labels = { queued: "Not searched", searching: "Searching…", ready: "Suggestions ready", no_match: "No good match", error: "Retry needed", saved: "Photo saved" };
const noMatch = "No good photo match for this topic and place.";

export function MissingImages({ rows, usedUrls = [], onSaved }: { rows: IssueCuration[]; usedUrls?: string[]; onSaved: (issue: IssueCuration) => void }) {
  const missing = rows.filter(row => !row.imageUrl);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState({ checked: 0, total: 0 });
  const [filter, setFilter] = useState<Filter>("all");
  const [keywords, setKeywords] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const controller = useRef<AbortController | null>(null);
  const savingIds = useRef(new Set<number>());
  const reserved = useRef<string[]>([]);
  useEffect(() => () => controller.current?.abort(), []);
  const unsearched = missing.filter(row => !entries[row.id] || entries[row.id].status === "queued");
  const visible = Object.values(entries).filter(entry => rows.some(row => row.id === entry.row.id));
  const matches = visible.filter(entry => filter === "all" || entry.status === filter);
  const retry = visible.filter(entry => entry.status === "no_match" || entry.status === "error").map(entry => entry.row).filter(row => !rows.find(r => r.id === row.id)?.imageUrl);

  async function search(items: IssueCuration[]) {
    if (controller.current || !items.length) return;
    const active = new AbortController(); controller.current = active;
    setBusy(true); setNotice(""); setProgress({ checked: 0, total: items.length }); setFilter("all");
    try {
      const result = await runPhotoQueue(items, {
        signal: active.signal,
        onStart: batch => setEntries(current => {
          const next = { ...current };
          for (const row of batch) next[row.id] = { ...(current[row.id] || { id: String(row.id), candidates: [], queries: [], notes: [], attempt: 0 }), row, status: "searching" };
          return next;
        }),
        search: batch => imageRequest<{ proposals: PhotoProposal[] }>({ mode: "bulk", problems: batch.map(row => ({
          id: String(row.id), title: row.title, question: row.question, summary: row.summary, category: row.category,
          geoLevel: row.geoLevel, city: row.city, state: row.state, country: row.country,
          keywords: keywords[row.id] || "", query: keywords[row.id]?.trim() || "", attempt: (entries[row.id]?.attempt || 0) + 1,
          excludeUrls: [...usedUrls, ...reserved.current, ...(entries[row.id]?.candidates.map(c => c.url) || [])].slice(0, 200),
        })) }, AbortSignal.any([active.signal, AbortSignal.timeout(65000)])),
        onResult: (row, result) => {
          reserved.current = [...new Set([...reserved.current, ...result.candidates.map(candidate => candidate.url)])].slice(-200);
          setEntries(current => ({ ...current, [row.id]: { ...keepPriorSuggestions(result, current[row.id]), row, attempt: (current[row.id]?.attempt || 0) + 1 } }));
          if (result.candidates.length) setSelected(current => ({ ...current, [row.id]: 0 }));
          else if (entries[row.id]?.candidates.length) setNotes(current => ({ ...current, [row.id]: "No new usable photos. Earlier options are kept." }));
          setProgress(current => ({ ...current, checked: current.checked + 1 }));
        },
        onCancel: batch => setEntries(current => {
          const next = { ...current }; for (const row of batch) if (next[row.id]?.status === "searching") next[row.id] = { ...next[row.id], status: "queued" }; return next;
        }),
      });
      setNotice(result.stopped || `Search finished: all ${items.length} selected problems were checked. Review the suggestions before saving.`);
    } catch { setNotice("The search stopped unexpectedly. Earlier results are kept; search the remaining problems to continue."); }
    finally { controller.current = null; setBusy(false); }
  }

  async function accept(entry: Entry) {
    const row = rows.find(r => r.id === entry.row.id) || entry.row;
    const candidate = entry.candidates[selected[row.id] || 0];
    if (!candidate || broken[candidate.url] || savingIds.current.has(row.id) || row.imageUrl) return;
    savingIds.current.add(row.id); setSaving(current => ({ ...current, [row.id]: true })); setNotes(current => ({ ...current, [row.id]: "Saving…" }));
    try {
      const response = await fetch(`/api/admin/issues/${row.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ imageUrl: candidate.url, imageAlt: candidate.caption || candidate.alt || row.title, imageCredit: candidate.credit, imageLicense: candidate.license, imageSourceUrl: candidate.sourceUrl, imageProvider: candidate.provider }), signal: AbortSignal.timeout(20000) });
      const payload = await response.json();
      if (!response.ok || !payload.saved) throw new Error(payload.error || "Could not save this photo. Retry when ready.");
      onSaved(payload.issue); setEntries(current => ({ ...current, [row.id]: { ...current[row.id], row: payload.issue, status: "saved" } }));
      setNotes(current => ({ ...current, [row.id]: "Saved to the problem." }));
      if (candidate.provider === "unsplash" && candidate.photoId) void imageRequest({ mode: "track", provider: "unsplash", photoId: candidate.photoId }).catch(() => {});
    } catch (error) { setNotes(current => ({ ...current, [row.id]: error instanceof Error ? error.message : "The save could not finish. Retry when ready." })); }
    finally { savingIds.current.delete(row.id); setSaving(current => ({ ...current, [row.id]: false })); }
  }

  if (!missing.length && !visible.length && !busy) return null;
  return <section className={styles.bulk} aria-label="Find missing problem photos">
    <div className={styles.heading}><div><h2>Find photos for missing covers</h2><p>{missing.length} {missing.length === 1 ? "problem needs" : "problems need"} a photo in this view. Every search returns suggestions; nothing is saved automatically.</p></div><div className={styles.actions}>
      <button className="outline" disabled={busy || !unsearched.length} onClick={() => void search(unsearched)}>{busy ? "Searching…" : visible.length ? `Search remaining ${unsearched.length}` : `Find photos for all ${unsearched.length}`}</button>
      {busy ? <button className="outline" onClick={() => { controller.current?.abort(); setNotice("Stopping the current search. Earlier results are kept."); }}>Stop search</button> : retry.length ? <button className="textLink" onClick={() => void search(retry)}>Retry {retry.length} without a suggestion</button> : null}
    </div></div>
    <p className={styles.help}>Searches run two problems at a time across public photo sources, with broader search terms when needed. You can stop and resume. Keep this page open to retain results.</p>
    {progress.total ? <div className={styles.progress}><progress aria-label="Problems checked in this run" value={progress.checked} max={progress.total} /><p role="status">{progress.checked} of {progress.total} checked in this run{busy ? " · searching" : ""}</p></div> : null}
    {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
    {visible.length ? <><div className={styles.filters} aria-label="Filter photo results">{(["all", "ready", "no_match", "error", "saved"] as Filter[]).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "all" ? "All results" : value === "ready" ? "Suggestions" : value === "no_match" ? "No match" : value === "error" ? "Retry needed" : "Saved"}<small>{value === "all" ? visible.length : visible.filter(e => e.status === value).length}</small></button>)}</div>
    <div className={styles.bulkGrid}>{matches.map(entry => {
      const row = rows.find(r => r.id === entry.row.id) || entry.row;
      const candidate = entry.candidates[selected[row.id] || 0];
      return <article key={row.id} className={styles.bulkCard} data-state={entry.status}>
        <div className={styles.cardHeading}><small>{labels[entry.status]}</small><h3>{row.title}</h3><p>{[row.city, row.state, row.country].filter(Boolean).join(", ") || row.scope}</p></div>
        {candidate ? <CandidatePhoto candidate={candidate} onUnavailable={() => setBroken(current => ({ ...current, [candidate.url]: true }))} /> : <div className={styles.unavailable}>{entry.status === "searching" ? "Searching photo sources…" : entry.status === "queued" ? "Not searched yet. Resume the search above." : noMatch}</div>}
        <div className={styles.cardBody}>
          {entry.candidates.length > 1 ? <div className={styles.options} aria-label={`Photo options for ${row.title}`}>{entry.candidates.map((option, index) => <button key={option.url} aria-pressed={candidate?.url === option.url} onClick={() => setSelected(current => ({ ...current, [row.id]: index }))}>{index + 1}</button>)}</div> : null}
          {candidate ? <><p className={styles.caption}>{candidate.caption || candidate.title || candidate.alt}</p><p className={styles.credit}>{formatPhotoCredit({ imageCredit: candidate.credit, imageLicense: candidate.license, imageProvider: candidate.provider })}</p><div className={styles.actions}><a href={candidate.sourceUrl} target="_blank" rel="noreferrer">Source & license ↗</a><a href={candidate.url} target="_blank" rel="noreferrer">Full photo ↗</a></div><p className={styles.help}>{candidate.review === "metadata-only" ? "Keyword match; AI relevance review was unavailable. Check the subject before saving." : "Suggested cover photo. Confirm the subject and credit before saving."}</p><button className="primary" disabled={saving[row.id] || broken[candidate.url] || Boolean(row.imageUrl) || entry.status === "searching"} onClick={() => void accept(entry)}>{saving[row.id] ? "Saving…" : row.imageUrl ? "Photo saved" : "Use this photo"}</button></> : null}
          {notes[row.id] ? <p role="status" className={styles.help}>{notes[row.id]}</p> : null}
          <div className={styles.retry}><label>Search a different subject<input value={keywords[row.id] || ""} placeholder="e.g. tap water, medical clinic" onChange={e => setKeywords(current => ({ ...current, [row.id]: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (!busy) void search([row]); } }} /></label><button className="outline" disabled={busy || Boolean(row.imageUrl)} onClick={() => void search([row])}>Find more options</button></div>
          <details className={styles.details}><summary>Search details</summary>{entry.queries.length ? <p>Terms tried: {entry.queries.join(" · ")}</p> : null}{entry.notes.map((note, index) => <p key={index}>{note}</p>)}<Link href={`/admin/problems/${row.id}/edit`}>Open problem editor →</Link></details>
        </div>
      </article>;
    })}</div>{!matches.length ? <p className={styles.help}>No results in this category yet.</p> : null}</> : null}
  </section>;
}
