"use client";

import { useState } from "react";
import { formatPhotoCredit } from "@/lib/images/credit";
import type { ImageCandidate } from "@/lib/images/search";
import type { IssueCuration } from "@/lib/desk";

type Proposal = { id: string; candidate: ImageCandidate | null };

export function MissingImages({ rows, onSaved }: { rows: IssueCuration[]; onSaved: (issue: IssueCuration) => void }) {
  const missing = rows.filter((row) => !row.imageUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function search() {
    setBusy(true);
    setError("");
    setProposals([]);
    const queue = missing.slice(0, 12);
    const found: Proposal[] = [];
    for (let index = 0; index < queue.length; index += 4) {
      const batch = queue.slice(index, index + 4);
      const response = await fetch("/api/admin/images/find", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "bulk",
          problems: batch.map((row) => ({
            id: String(row.id),
            title: row.title,
            question: row.question,
            summary: row.summary,
            category: row.category,
            geoLevel: row.geoLevel,
            city: row.city,
            state: row.state,
            country: row.country,
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Could not search for images.");
        break;
      }
      found.push(...((payload.proposals || []) as Proposal[]));
      setProposals([...found]);
    }
    setBusy(false);
    if (!found.length && !error) setError("No problems are missing a photo.");
  }

  async function accept(row: IssueCuration, candidate: ImageCandidate) {
    setNotes((current) => ({ ...current, [row.id]: "Saving…" }));
    const response = await fetch(`/api/admin/issues/${row.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        imageUrl: candidate.url,
        imageAlt: candidate.alt || row.title,
        imageCredit: candidate.credit,
        imageLicense: candidate.license,
        imageSourceUrl: candidate.sourceUrl,
        imageProvider: candidate.provider,
      }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) {
      setNotes((current) => ({ ...current, [row.id]: payload.error || "Could not save." }));
      return;
    }
    if (candidate.provider === "unsplash" && candidate.photoId) {
      void fetch("/api/admin/images/find", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "track", provider: "unsplash", photoId: candidate.photoId }),
      });
    }
    onSaved(payload.issue);
    setNotes((current) => ({ ...current, [row.id]: "Saved." }));
  }

  if (!missing.length && !proposals?.length) return null;

  return (
    <section className="bulkImages">
      <div className="finderBar">
        <button className="outline" type="button" disabled={busy || !missing.length} onClick={search}>
          {busy ? "Finding…" : "Find images for problems missing one"}
        </button>
        <p className="hint">{missing.length === 1 ? "1 problem has no photo." : `${missing.length} problems have no photo.`}</p>
      </div>
      {error ? <p className="authNote">{error}</p> : null}
      {proposals?.length ? (
        <div className="bulkProposals">
          {proposals.map((proposal) => {
            const row = rows.find((item) => String(item.id) === proposal.id);
            if (!row) return null;
            const candidate = proposal.candidate;
            return (
              <article key={proposal.id} className="candidateCard bulkProposal">
                {candidate ? <img src={candidate.thumb || candidate.url} alt="" /> : <span className="photoFallback" />}
                <div>
                  <strong>{row.title}</strong>
                  <small>{candidate ? formatPhotoCredit(candidateImage(candidate)) : "No landscape photo matched."}</small>
                  {notes[row.id] ? <small>{notes[row.id]}</small> : null}
                  {candidate && !row.imageUrl ? (
                    <button className="outline" type="button" onClick={() => accept(row, candidate)}>
                      Use this image
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function candidateImage(candidate: ImageCandidate) {
  return { imageCredit: candidate.credit, imageLicense: candidate.license, imageProvider: candidate.provider };
}
