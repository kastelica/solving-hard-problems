"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ImageFinder } from "@/components/admin/image-finder";
import { MissingImages } from "@/components/admin/missing-images";
import { CoverFrame } from "@/components/problem-photo";
import { GEO_LEVELS, geoBadge, type GeoLevel } from "@/lib/geo";
import type { IssueCuration } from "@/lib/desk";

export function CurationDesk({ initial, usedUrls = [] }: { initial: IssueCuration[]; usedUrls?: string[] }) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("All");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [photoOnly, setPhotoOnly] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, Pick<IssueCuration, "imageUrl" | "imageAlt" | "imageCredit" | "imageLicense" | "imageSourceUrl" | "imageProvider" | "featuredRank">>>({});
  const [places, setPlaces] = useState<Record<number, { geoLevel: GeoLevel; city: string; state: string; country: string }>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const savingIds = useRef(new Set<number>());
  const scopes = ["All", "City", "State", "Country", "Global"];
  const shown = rows.filter((row) => {
    if (scope !== "All" && row.geoLevel !== scope.toLowerCase()) return false;
    if (featuredOnly && !row.featured) return false;
    if (photoOnly && !row.imageUrl) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [row.title, row.scope, row.city, row.state, row.country, row.placeLabel, row.question].join(" ").toLowerCase().includes(q);
  });

  function placeOf(row: IssueCuration) {
    return places[row.id] ?? { geoLevel: row.geoLevel, city: row.city ?? "", state: row.state ?? "", country: row.country ?? "" };
  }

  function setPlace(row: IssueCuration, patch: Partial<{ geoLevel: GeoLevel; city: string; state: string; country: string }>) {
    setPlaces((current) => {
      const base = current[row.id] ?? { geoLevel: row.geoLevel, city: row.city ?? "", state: row.state ?? "", country: row.country ?? "" };
      return { ...current, [row.id]: { ...base, ...patch } };
    });
  }

  function draftOf(row: IssueCuration) {
    return drafts[row.id] ?? { imageUrl: row.imageUrl, imageAlt: row.imageAlt, imageCredit: row.imageCredit, imageLicense: row.imageLicense, imageSourceUrl: row.imageSourceUrl, imageProvider: row.imageProvider, featuredRank: row.featuredRank };
  }

  function setDraft(id: number, patch: Partial<IssueCuration>) {
    setDrafts((current) => {
      const row = rows.find((item) => item.id === id);
      const base = current[id] ?? {
        imageUrl: row?.imageUrl ?? null,
        imageAlt: row?.imageAlt ?? null,
        imageCredit: row?.imageCredit ?? null,
        imageLicense: row?.imageLicense ?? null,
        imageSourceUrl: row?.imageSourceUrl ?? null,
        imageProvider: row?.imageProvider ?? null,
        featuredRank: row?.featuredRank ?? null,
      };
      return { ...current, [id]: { ...base, ...patch } };
    });
  }

  async function save(id: number, body: Record<string, unknown>, note: string) {
    if (savingIds.current.has(id)) return;
    savingIds.current.add(id);
    setNotes((current) => ({ ...current, [id]: "Saving…" }));
    try {
    const response = await fetch(`/api/admin/issues/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) {
      setNotes((current) => ({ ...current, [id]: payload.error || "Could not save." }));
      return;
    }
    setRows((current) => current.map((row) => (row.id === id ? payload.issue : row)));
    setPlaces((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setNotes((current) => ({ ...current, [id]: note }));
    } catch { setNotes(current => ({ ...current, [id]: "The save could not finish. Check your connection and retry." })); }
    finally { savingIds.current.delete(id); }
  }

  return (
    <>
      <div className="curationTools">
        <label>
          Search
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title or scope" aria-label="Search problems" />
        </label>
        <label>
          Geography
          <select value={scope} onChange={(event) => setScope(event.target.value)} aria-label="Filter by geography">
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
      <MissingImages rows={shown} usedUrls={usedUrls} onSaved={(issue) => { setRows((current) => current.map((row) => (row.id === issue.id ? issue : row))); setDrafts(current => { const next = { ...current }; delete next[issue.id]; return next; }); }} />
      <div className="curationList">
        {shown.map((row) => {
          const draft = draftOf(row);
          return (
            <article key={row.id} className="curationRow">
              <CoverFrame className="curationPreview" src={draft.imageUrl} alt={draft.imageAlt || row.title} />
              <div>
                <div className="curationTitle">
                  <h3>
                    <Link href={`/admin/problems/${row.id}/edit`}>{row.title}</Link>
                  </h3>
                  {row.status === "draft" ? <span className="draftBadge">Draft</span> : null}
                  <Link className="textLink" href={`/admin/problems/${row.id}/edit`}>
                    Edit
                  </Link>
                </div>
                <p>
                  <span className="scopeBadge">{geoBadge(placeOf(row))}</span>
                  {row.placeLabel ? <span className="featuredPlace"> {row.placeLabel}</span> : null}
                </p>
                <div className="curationGeo">
                  <label className="field">
                    Geography
                    <select
                      aria-label={`Geography level for ${row.title}`}
                      value={placeOf(row).geoLevel}
                      onChange={(event) => setPlace(row, { geoLevel: event.target.value as GeoLevel })}
                    >
                      {GEO_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level[0].toUpperCase() + level.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="two">
                    <label className="field">
                      City
                      <input value={placeOf(row).city} onChange={(event) => setPlace(row, { city: event.target.value })} />
                    </label>
                    <label className="field">
                      State
                      <input value={placeOf(row).state} onChange={(event) => setPlace(row, { state: event.target.value })} />
                    </label>
                  </div>
                  <label className="field">
                    Country
                    <input value={placeOf(row).country} onChange={(event) => setPlace(row, { country: event.target.value })} />
                  </label>
                  <button
                    type="button"
                    className="outline"
                    onClick={() => {
                      const place = placeOf(row);
                      save(row.id, { geoLevel: place.geoLevel, city: place.city, state: place.state, country: place.country }, "Geography saved.");
                    }}
                  >
                    Save geography
                  </button>
                </div>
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
                <ImageFinder
                  kind="problem"
                  title={row.title}
                  question={row.question}
                  summary={row.summary || ""}
                  category={row.category}
                  geoLevel={placeOf(row).geoLevel}
                  city={placeOf(row).city}
                  state={placeOf(row).state}
                  country={placeOf(row).country}
                  value={{
                    imageUrl: draft.imageUrl ?? "",
                    imageAlt: draft.imageAlt ?? "",
                    imageCredit: draft.imageCredit ?? "",
                    imageLicense: draft.imageLicense ?? "",
                    imageSourceUrl: draft.imageSourceUrl ?? "",
                    imageProvider: draft.imageProvider ?? "",
                  }}
                  onChange={(image) =>
                    setDraft(row.id, {
                      imageUrl: image.imageUrl || null,
                      imageAlt: image.imageAlt || null,
                      imageCredit: image.imageCredit || null,
                      imageLicense: image.imageLicense || null,
                      imageSourceUrl: image.imageSourceUrl || null,
                      imageProvider: image.imageProvider || null,
                    })
                  }
                />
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
                      { imageUrl: draft.imageUrl, imageAlt: draft.imageAlt, imageCredit: draft.imageCredit, imageLicense: draft.imageLicense, imageSourceUrl: draft.imageSourceUrl, imageProvider: draft.imageProvider },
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
