"use client";

import Link from "next/link";
import { useState } from "react";
import { formatPhotoCredit } from "@/lib/images/credit";
import { imageRequest } from "@/lib/images/client";
import type { ImageCandidate } from "@/lib/images/search";
import { sharedCoverReport, type CoverOwner } from "@/lib/images/used";
import { CandidatePhoto } from "./candidate-photo";
import styles from "./image-tools.module.css";

const noMatch = "No good photo match for this topic and place.";

export function SharedPhotos({ problems, otherUrls }: { problems: CoverOwner[]; otherUrls: string[] }) {
  const report = sharedCoverReport(problems, otherUrls);
  const usedUrls = [...problems.map((problem) => problem.imageUrl || ""), ...otherUrls].filter(Boolean);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<Record<number, boolean>>({});
  const [candidates, setCandidates] = useState<Record<number, ImageCandidate[]>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function find(owner: CoverOwner) {
    if (busy[owner.id]) return;
    setBusy((current) => ({ ...current, [owner.id]: true }));
    setOpen((current) => ({ ...current, [owner.id]: true }));
    setNotes((current) => ({ ...current, [owner.id]: "" }));
    try {
      const payload = await imageRequest<{ candidates: ImageCandidate[]; notes: string[] }>({
        mode: "find",
        kind: "problem",
        title: owner.title,
        question: owner.question || "",
        summary: owner.summary || "",
        category: owner.category || "",
        geoLevel: owner.geoLevel || "",
        city: owner.city || "",
        state: owner.state || "",
        country: owner.country || "",
        excludeUrls: usedUrls.slice(0, 200),
      }, AbortSignal.timeout(65000));
      const photos = Array.isArray(payload.candidates) ? payload.candidates : [];
      setCandidates((current) => ({ ...current, [owner.id]: photos }));
      setSelected((current) => ({ ...current, [owner.id]: 0 }));
      if (!photos.length) setNotes((current) => ({ ...current, [owner.id]: payload.notes?.[0] || noMatch }));
    } catch (error) {
      setNotes((current) => ({ ...current, [owner.id]: error instanceof Error ? error.message : "The search could not finish. Try again." }));
    } finally {
      setBusy((current) => ({ ...current, [owner.id]: false }));
    }
  }

  async function usePhoto(owner: CoverOwner) {
    const photo = candidates[owner.id]?.[selected[owner.id] || 0];
    if (!photo || saving[owner.id]) return;
    setSaving((current) => ({ ...current, [owner.id]: true }));
    try {
      const response = await fetch(`/api/admin/issues/${owner.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageUrl: photo.url,
          imageAlt: photo.caption || photo.alt || owner.title,
          imageCredit: photo.credit,
          imageLicense: photo.license,
          imageSourceUrl: photo.sourceUrl,
          imageProvider: photo.provider,
        }),
        signal: AbortSignal.timeout(20000),
      });
      const payload = await response.json();
      if (!response.ok || !payload.saved) throw new Error(payload.error || "Could not save this photo.");
      setSaved((current) => ({ ...current, [owner.id]: true }));
      setNotes((current) => ({ ...current, [owner.id]: "Saved. Reload the page to refresh the shared-photo list." }));
      if (photo.provider === "unsplash" && photo.photoId) void imageRequest({ mode: "track", provider: "unsplash", photoId: photo.photoId }).catch(() => {});
    } catch (error) {
      setNotes((current) => ({ ...current, [owner.id]: error instanceof Error ? error.message : "The save could not finish." }));
    } finally {
      setSaving((current) => ({ ...current, [owner.id]: false }));
    }
  }

  const summary = report.problemsSharing
    ? `${report.problemsSharing} ${report.problemsSharing === 1 ? "problem uses" : "problems use"} a cover photo that is also on another problem.`
    : report.problemsSharingAny
      ? `${report.problemsSharingAny} ${report.problemsSharingAny === 1 ? "problem uses" : "problems use"} a photo that is also on an idea or meeting.`
      : `No problem shares its cover photo. ${report.problemsWithImage} ${report.problemsWithImage === 1 ? "problem has" : "problems have"} a cover photo, and each photo is used only once.`;

  return <section className={styles.bulk} aria-label="Shared cover photos">
    <div className={styles.heading}>
      <div>
        <h2>Shared cover photos</h2>
        <p>{summary} Finding a replacement does not change the saved photo until you choose one.</p>
      </div>
    </div>
    {!report.groups.length ? <p className={styles.help}>When the same photo is saved on more than one problem, it is listed here with a way to search for a different one.</p> : <div className={styles.bulkGrid}>{report.groups.flatMap((group) => group.owners.map((owner) => {
      const photos = candidates[owner.id] || [];
      const current = photos[selected[owner.id] || 0];
      const place = [owner.city, owner.state, owner.country].filter(Boolean).join(", ");
      return <article key={`${group.imageKey}-${owner.id}`} className={styles.bulkCard}>
        <div className={styles.cardHeading}>
          <small>{saved[owner.id] ? "Replacement saved" : "Shared photo"}</small>
          <h3>{owner.title}</h3>
          <p>{place}{owner.status === "draft" ? " · Draft" : ""}</p>
        </div>
        <img className={styles.photo} src={owner.imageUrl || ""} alt={owner.imageAlt || owner.title} />
        <div className={styles.cardBody}>
          <p className={styles.caption}>{owner.imageAlt || "Current cover photo"}</p>
          <p className={styles.credit}>{formatPhotoCredit(owner) || "Photo credit is stored with this cover."}</p>
          <div className={styles.actions}>
            <button className="outline" type="button" disabled={busy[owner.id]} onClick={() => void find(owner)}>{busy[owner.id] ? "Searching…" : "Find a different photo"}</button>
            <Link href={`/admin/problems/${owner.id}/edit`}>Open editor</Link>
          </div>
          {open[owner.id] ? <>
            {current ? <>
              <CandidatePhoto candidate={current} />
              {photos.length > 1 ? <div className={styles.options} aria-label={`Replacement photos for ${owner.title}`}>{photos.map((photo, index) => <button key={photo.url} type="button" aria-pressed={current.url === photo.url} onClick={() => setSelected((value) => ({ ...value, [owner.id]: index }))}>{index + 1}</button>)}</div> : null}
              <p className={styles.caption}>{current.caption || current.title || current.alt}</p>
              <p className={styles.credit}>{formatPhotoCredit({ imageCredit: current.credit, imageLicense: current.license, imageProvider: current.provider })}</p>
              <button className="primary" type="button" disabled={saving[owner.id] || saved[owner.id]} onClick={() => void usePhoto(owner)}>{saving[owner.id] ? "Saving…" : saved[owner.id] ? "Saved" : "Use this photo"}</button>
            </> : !busy[owner.id] ? <p className={styles.help}>{notes[owner.id] || noMatch}</p> : null}
          </> : null}
          {notes[owner.id] && current ? <p className={styles.help} role="status">{notes[owner.id]}</p> : null}
        </div>
      </article>;
    }))}</div>}
  </section>;
}
