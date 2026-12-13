"use client";

import { useMemo, useState } from "react";
import { CoverFrame } from "@/components/problem-photo";
import type { IssueCuration } from "@/lib/desk";

export function CurationDesk({ initial }: { initial: IssueCuration[] }) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("All");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [photoOnly, setPhotoOnly] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, Pick<IssueCuration, "imageUrl" | "imageAlt" | "imageCredit" | "featuredRank">>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const scopes = useMemo(() => ["All", ...new Set(rows.map((row) => row.siteScope || row.scope).filter(Boolean))].sort((a, b) => (a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b))), [rows]);
  const shown = rows.filter((row) => {
    const label = row.siteScope || row.scope;
    if (scope !== "All" && label !== scope) return false;
    if (featuredOnly && !row.featured) return false;
    if (photoOnly && !row.imageUrl) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [row.title, row.scope, row.siteScope, row.placeLabel, row.question].join(" ").toLowerCase().includes(q);
  });

  function draftOf(row: IssueCuration) {
    return drafts[row.id] ?? { imageUrl: row.imageUrl, imageAlt: row.imageAlt, imageCredit: row.imageCredit, featuredRank: row.featuredRank };
  }

  function setDraft(id: number, patch: Partial<IssueCuration>) {
    setDrafts((current) => {
      const row = rows.find((item) => item.id === id);
      const base = current[id] ?? {
        imageUrl: row?.imageUrl ?? null,
        imageAlt: row?.imageAlt ?? null,
        imageCredit: row?.imageCredit ?? null,
        featuredRank: row?.featuredRank ?? null,
      };
      return { ...current, [id]: { ...base, ...patch } };
    });
  }

  async function save(id: number, body: Record<string, unknown>, note: string) {
    setNotes((current) => ({ ...current, [id]: "Saving…" }));
    const response = await fetch(`/api/admin/issues/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) {
      setNotes((current) => ({ ...current, [id]: payload.error || "Could not save." }));
      return;
    }
    setRows((current) => current.map((row) => (row.id === id ? payload.issue : row)));
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setNotes((current) => ({ ...current, [id]: note }));
  }

  return (
    <>
      <div className="curationTools">
        <label>
          Search
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title or scope" aria-label="Search problems" />
        </label>
        <label>
          Scope
          <select value={scope} onChange={(event) => setScope(event.target.value)} aria-label="Filter by scope">
            {scopes.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button type="button" className="filterToggle" aria-pressed={featuredOnly} onClick={() => setFeaturedOnly((value) => !value)}>
          Featured only
        </button>
        <button type="button" className="filterToggle" aria-pressed={photoOnly} onClick={() => setPhotoOnly((value) => !value)}>
          Has photo
        </button>
        <p className="hint">
          {shown.length} of {rows.length}
        </p>
      </div>
      <div className="curationList">
        {shown.map((row) => {
          const draft = draftOf(row);
          return (
            <article key={row.id} className="curationRow">
              <CoverFrame className="curationPreview" src={draft.imageUrl} alt={draft.imageAlt || row.title} />
              <div>
                <h3>{row.title}</h3>
                <p>
                  <span className="scopeBadge">{(row.siteScope || row.scope).toUpperCase()}</span>
                  {row.placeLabel ? <span className="featuredPlace"> {row.placeLabel}</span> : null}
                </p>
                <div className="curationFlags">
                  <button
                    type="button"
                    className="featureToggle"
                    aria-pressed={row.featured}
                    onClick={() => save(row.id, { featured: !row.featured }, row.featured ? "Removed from featured." : "Featured on the home page.")}
                  >
                    Featured
                  </button>
                  <label className="rankField">
                    Rank
                    <input
                      type="number"
                      min={1}
                      max={6}
                      inputMode="numeric"
                      aria-label={`Featured rank for ${row.title}`}
                      value={draft.featuredRank ?? ""}
                      onChange={(event) => setDraft(row.id, { featuredRank: event.target.value === "" ? null : Number(event.target.value) })}
                      onBlur={() => {
                        if ((draft.featuredRank ?? null) === (row.featuredRank ?? null)) return;
                        save(row.id, { featuredRank: draft.featuredRank }, "Rank saved.");
                      }}
                    />
                  </label>
                </div>
                <label className="field">
                  Image URL
                  <input value={draft.imageUrl ?? ""} placeholder="https://" onChange={(event) => setDraft(row.id, { imageUrl: event.target.value || null })} />
                </label>
                <div className="two">
                  <label className="field">
                    Alt text
                    <input value={draft.imageAlt ?? ""} onChange={(event) => setDraft(row.id, { imageAlt: event.target.value || null })} />
                  </label>
                  <label className="field">
                    Photo credit
                    <input value={draft.imageCredit ?? ""} onChange={(event) => setDraft(row.id, { imageCredit: event.target.value || null })} />
                  </label>
                </div>
                <button
                  type="button"
                  className="outline"
                  onClick={() =>
                    save(
                      row.id,
                      { imageUrl: draft.imageUrl, imageAlt: draft.imageAlt, imageCredit: draft.imageCredit },
                      "Photo saved.",
                    )
                  }
                >
                  Save photo
                </button>
                {notes[row.id] ? <p className="curationNote">{notes[row.id]}</p> : null}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
