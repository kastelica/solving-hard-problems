"use client";

import { useEffect, useRef, useState } from "react";
import { CoverFrame } from "@/components/problem-photo";
import { formatPhotoCredit, type StoredImage } from "@/lib/images/credit";
import { shortCaption } from "@/lib/images/relevance";
import type { ImageCandidate } from "@/lib/images/candidate";
import { imageRequest } from "@/lib/images/client";
import { CandidatePhoto } from "./candidate-photo";
import styles from "./image-tools.module.css";

type Props = {
  kind: "problem" | "idea" | "meeting" | "post";
  title: string;
  question?: string;
  summary?: string;
  category?: string;
  geoLevel?: string;
  city?: string;
  state?: string;
  country?: string;
  model?: string;
  value: StoredImage;
  onChange: (image: StoredImage) => void;
  excludeUrls?: string[];
};

function suggestionCaption(candidate: ImageCandidate, fallback: string) {
  return candidate.caption || shortCaption(candidate.title || "", candidate.alt || "") || fallback;
}

export function ImageFinder({ kind, title, question, summary, category, geoLevel, city, state, country, model, value, onChange, excludeUrls = [] }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [keywords, setKeywords] = useState("");
  const [queries, setQueries] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<ImageCandidate[]>([]);
  const [attempt, setAttempt] = useState(1);
  const [paste, setPaste] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [providers, setProviders] = useState<{ unsplash: boolean; pexels: boolean } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const seenUrls = useRef<string[]>([]);
  useEffect(() => () => controller.current?.abort(), []);
  const credit = formatPhotoCredit(value);

  async function find(options: { more?: boolean; query?: string } = {}) {
    if (controller.current) return;
    const active = new AbortController(); controller.current = active;
    const nextAttempt = options.more ? attempt + 1 : 1;
    setAttempt(nextAttempt); setBusy(true); setError(""); setOpen(true); setNotes([]);
    if (!options.more) seenUrls.current = [];
    try {
      const payload = await imageRequest<{ candidates: ImageCandidate[]; queries: string[]; notes: string[]; providers: { unsplash: boolean; pexels: boolean } }>({
        mode: "find", kind, title, question, summary, category, geoLevel, city, state, country, keywords, model,
        attempt: nextAttempt, previousQueries: options.more ? queries : [], query: options.query || "", excludeUrls: [...excludeUrls, ...(options.more ? seenUrls.current : [])].slice(0, 200),
      }, AbortSignal.any([active.signal, AbortSignal.timeout(65000)]));
      setQueries(Array.isArray(payload.queries) ? payload.queries : []);
      const photos = Array.isArray(payload.candidates) ? payload.candidates : [];
      setCandidates(current => photos.length || !options.more ? photos : current); seenUrls.current = [...new Set([...seenUrls.current, ...photos.map(photo => photo.url)])].slice(-40);
      setNotes(Array.isArray(payload.notes) ? payload.notes : []); setProviders(payload.providers);
      if (!photos.length) setError(options.more ? "No new suitable suggestions. Earlier options are kept." : "No good photo match for this topic and place.");
    } catch (e) {
      if (active.signal.aborted) setNotes(["Search stopped. Earlier suggestions are kept."]);
      else setError(e instanceof Error && e.name === "TimeoutError" ? "The search timed out. Earlier suggestions are kept; try again." : e instanceof Error ? e.message : "The search could not finish. Try again.");
    } finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  }
  function choose(candidate: ImageCandidate) {
    onChange({ imageUrl: candidate.url, imageAlt: suggestionCaption(candidate, title), imageCredit: candidate.credit, imageLicense: candidate.license, imageSourceUrl: candidate.sourceUrl, imageProvider: candidate.provider });
    if (candidate.provider === "unsplash" && candidate.photoId) void imageRequest({ mode: "track", provider: "unsplash", photoId: candidate.photoId }).catch(() => {});
  }
  async function usePasted() {
    if (pasteBusy) return;
    setPasteBusy(true); setError("");
    try {
      const payload = await imageRequest<{ candidate: ImageCandidate }>({ mode: "validate", url: paste }, AbortSignal.timeout(20000));
      if (!payload.candidate) throw new Error("That URL is not a usable image.");
      choose(payload.candidate); setNotes(["Image selected. Add accurate alt text and photo credit, then save the form."]);
    } catch (e) { setError(e instanceof Error ? e.message : "The image URL could not be checked. Try again."); }
    finally { setPasteBusy(false); }
  }

  return <div className={styles.finder}>
    <div className={styles.searchBar}><input value={keywords} placeholder="Visible subject, e.g. grocery store" aria-label="Image search keywords" onChange={e => setKeywords(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void find(); } }} /><button className="outline" type="button" disabled={busy} onClick={() => void find()}>{busy ? "Searching…" : "Find photos"}</button>{busy ? <button className="textLink" type="button" onClick={() => controller.current?.abort()}>Stop</button> : null}</div>
    {value.imageUrl ? <figure className={styles.chosen}><CoverFrame className="finderPreview" src={value.imageUrl} alt={value.imageAlt || title} /><figcaption>{credit || "Add a photo credit before saving."}<span>Selected for this form. Save the form to apply it.</span></figcaption></figure> : null}
    {open ? <div className={styles.results}>
      <div className={styles.heading}><p className={styles.help}>{busy ? "Searching public photo sources and checking relevance…" : `${candidates.length} suggestions. Selecting a photo fills the form; it does not save it.`}</p><button className="textLink" type="button" disabled={busy} onClick={() => void find({ more: true })}>Find more options</button></div>
      {queries.length ? <div className={styles.queries} aria-label="Search terms tried">{queries.map(query => <button key={query} type="button" disabled={busy} onClick={() => void find({ query })}>{query}</button>)}</div> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.candidateGrid}>{candidates.map(candidate => {
        const selected = value.imageUrl === candidate.url;
        return <article className={styles.candidateCard} key={candidate.url} data-selected={selected}>
          <button type="button" className={styles.selectPhoto} aria-pressed={selected} disabled={broken[candidate.url]} onClick={() => choose(candidate)} aria-label={`Select photo: ${suggestionCaption(candidate, title)}`}><CandidatePhoto candidate={candidate} onUnavailable={() => setBroken(current => ({ ...current, [candidate.url]: true }))} /><span className={styles.caption}>{suggestionCaption(candidate, "Photo suggestion")}</span><span className={styles.selection}>{selected ? "Selected" : broken[candidate.url] ? "Image unavailable" : "Select this photo"}</span></button>
          <p className={styles.credit}>{formatPhotoCredit({ imageCredit: candidate.credit, imageLicense: candidate.license, imageProvider: candidate.provider })}</p><a href={candidate.sourceUrl} target="_blank" rel="noreferrer">Source & license ↗</a>{candidate.review === "metadata-only" ? <p className={styles.help}>Keyword match; check the photo’s subject.</p> : null}
        </article>;
      })}</div>
      <details className={styles.details}><summary>Search sources and notes</summary><p>Wikimedia Commons and Openverse are searched. {providers ? `Unsplash ${providers.unsplash ? "connected" : "not configured"}; Pexels ${providers.pexels ? "connected" : "not configured"}.` : "Optional stock sources depend on the configured provider connections."}</p>{notes.map((note, index) => <p key={index}>{note}</p>)}</details>
      <div className={styles.searchBar}><input value={paste} placeholder="https://… paste a direct image URL" aria-label="Paste image URL" onChange={e => setPaste(e.target.value)} /><button className="outline" type="button" disabled={pasteBusy || !paste.trim()} onClick={() => void usePasted()}>{pasteBusy ? "Checking…" : "Use this URL"}</button></div>
    </div> : error ? <p className={styles.error} role="alert">{error}</p> : null}
  </div>;
}
