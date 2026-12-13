"use client";

import { useState } from "react";
import { CoverFrame } from "@/components/problem-photo";
import { formatPhotoCredit, type StoredImage } from "@/lib/images/credit";
import type { ImageCandidate } from "@/lib/images/search";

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
};

export function ImageFinder({ kind, title, question, summary, category, geoLevel, city, state, country, model, value, onChange }: Props) {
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
  const credit = formatPhotoCredit(value);

  async function find(options?: { attempt?: number; previous?: string[]; query?: string }) {
    const nextAttempt = options?.attempt ?? attempt;
    setBusy(true);
    setError("");
    setOpen(true);
    const response = await fetch("/api/admin/images/find", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mode: "find",
        kind,
        title,
        question,
        summary,
        category,
        geoLevel,
        city,
        state,
        country,
        keywords,
        model,
        attempt: nextAttempt,
        previousQueries: options?.previous ?? [],
        query: options?.query || "",
      }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(payload.error || "Could not find images.");
      return;
    }
    if (!options?.query) setQueries(Array.isArray(payload.queries) ? payload.queries : []);
    setCandidates(Array.isArray(payload.candidates) ? payload.candidates : []);
    setNotes(Array.isArray(payload.notes) ? payload.notes.filter((note: unknown) => typeof note === "string" && note.trim()) : []);
    if (!payload.candidates?.length) setError("No usable photos came back.");
  }

  function choose(candidate: ImageCandidate) {
    onChange({
      imageUrl: candidate.url,
      imageAlt: candidate.alt || title,
      imageCredit: candidate.credit,
      imageLicense: candidate.license,
      imageSourceUrl: candidate.sourceUrl,
      imageProvider: candidate.provider,
    });
    if (candidate.provider === "unsplash" && candidate.photoId) {
      void fetch("/api/admin/images/find", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "track", provider: "unsplash", photoId: candidate.photoId }),
      });
    }
  }

  async function usePasted() {
    setPasteBusy(true);
    setError("");
    const response = await fetch("/api/admin/images/find", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "validate", url: paste }),
    });
    const payload = await response.json();
    setPasteBusy(false);
    if (!response.ok || !payload.candidate) {
      setError(payload.error || "That URL is not a usable image.");
      return;
    }
    choose(payload.candidate as ImageCandidate);
  }

  return (
    <div className="imageFinder">
      <div className="finderBar">
        <button className="outline" type="button" disabled={busy} onClick={() => find({ attempt })}>
          {busy ? "Finding…" : "Find image"}
        </button>
        <input
          value={keywords}
          placeholder="Search keywords"
          aria-label="Image search keywords"
          onChange={(event) => setKeywords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            setAttempt(1);
            void find({ attempt: 1 });
          }}
        />
      </div>
      {value.imageUrl ? (
        <figure className="finderChosen">
          <CoverFrame className="finderPreview" src={value.imageUrl} alt={value.imageAlt || title} />
          {credit ? <figcaption>{credit}</figcaption> : <figcaption>Chosen. Add a credit before you save.</figcaption>}
        </figure>
      ) : null}
      {open ? (
        <div className="finderResults">
          <div className="finderBar">
            <button
              className="outline"
              type="button"
              disabled={busy}
              onClick={() => {
                const next = attempt + 1;
                setAttempt(next);
                void find({ attempt: next, previous: queries });
              }}
            >
              Try again
            </button>
            {queries.length ? (
              <div className="queryChips" aria-label="Searched queries">
                {queries.map((query) => (
                  <span key={query} className="queryChip">
                    <button type="button" disabled={busy} onClick={() => find({ query })}>
                      {query}
                    </button>
                    <button type="button" className="chipX" aria-label={`Remove ${query}`} onClick={() => setQueries((current) => current.filter((item) => item !== query))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          {candidates.length ? (
            <div className="candidateGrid">
              {candidates.map((candidate) => {
                const selected = value.imageUrl === candidate.url;
                const line = formatPhotoCredit({ imageCredit: candidate.credit, imageLicense: candidate.license, imageProvider: candidate.provider });
                return (
                  <button key={candidate.id + candidate.url} type="button" className="candidateCard" aria-pressed={selected} onClick={() => choose(candidate)}>
                    <img src={candidate.thumb || candidate.url} alt="" />
                    <small>{line}</small>
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="finderBar">
            <input value={paste} placeholder="https://… paste an image URL" aria-label="Paste image URL" onChange={(event) => setPaste(event.target.value)} />
            <button className="outline" type="button" disabled={pasteBusy || !paste.trim()} onClick={usePasted}>
              {pasteBusy ? "Checking…" : "Use this URL"}
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="authNote">{error}</p> : null}
      {notes.length ? <p className="hint">{notes.join(" · ")}</p> : null}
    </div>
  );
}
