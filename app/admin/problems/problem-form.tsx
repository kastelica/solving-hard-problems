"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ImageFinder } from "@/components/admin/image-finder";
import { CoverFrame } from "@/components/problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";
import { cities, states } from "@/lib/gazetteer";
import { alignedPlaceLabel, applyGeoLevel, geoBadge, legacyScope, type GeoLevel } from "@/lib/geo";
import type { EditorProblem, FeaturedSlot } from "@/lib/desk";
import { isHttpsPhoto } from "@/lib/photos";
import { manualFieldErrors, titleWarning } from "@/lib/sourcing-payload";
import { PlacePicker } from "./place-picker";

const LEVELS: { value: GeoLevel; label: string }[] = [
  { value: "city", label: "City" },
  { value: "state", label: "State" },
  { value: "country", label: "Country" },
  { value: "global", label: "Global" },
];
const SCORES = [1, 2, 3, 4, 5];
const NEW_CATEGORY = "__new__";
const DETAILS = [
  ["whyNow", "Why now"],
  ["rootCauses", "Root causes"],
  ["keyFacts", "Key facts and metrics"],
  ["whoIsAffected", "Who is affected"],
  ["stakeholders", "Key stakeholders"],
  ["existingEfforts", "Existing efforts"],
  ["tradeoffs", "Tradeoffs and obstacles"],
  ["openQuestions", "Open questions"],
  ["solutionDirections", "Solution directions"],
  ["pilotIdea", "Pilot idea"],
  ["successMetric", "Success metric"],
  ["riskNote", "Risk note"],
] as const;

type DetailKey = (typeof DETAILS)[number][0];
type FormValues = Omit<EditorProblem, "id" | "slug">;
type Options = {
  categories: string[];
  titles: { id: number; title: string }[];
  featured: FeaturedSlot[];
};

const blank = (): FormValues => ({
  status: "published",
  category: "",
  title: "",
  subtitle: "",
  question: "",
  summary: "",
  urgency: 3,
  severity: 3,
  impact: 3,
  whyNow: "",
  rootCauses: "",
  keyFacts: "",
  whoIsAffected: "",
  stakeholders: "",
  existingEfforts: "",
  tradeoffs: "",
  openQuestions: "",
  solutionDirections: "",
  pilotIdea: "",
  successMetric: "",
  riskNote: "",
  placeLabel: "",
  latitude: "",
  longitude: "",
  tags: [],
  sourceUrls: "",
  imageUrl: "",
  imageAlt: "",
  imageCredit: "",
  imageLicense: "",
  imageSourceUrl: "",
  imageProvider: "",
  featured: false,
  featuredRank: "",
  geoLevel: "city",
  city: "",
  state: "",
  country: "",
});

export function ProblemForm({
  options,
  problem,
  justCreated = false,
  notice = null,
}: {
  options: Options;
  problem?: EditorProblem;
  justCreated?: boolean;
  notice?: string | null;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<FormValues>(problem ? toValues(problem) : blank());
  const [customCategory, setCustomCategory] = useState(() => Boolean(problem && !options.categories.includes(problem.category)));
  const [tagDraft, setTagDraft] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: number; slug: string; created: boolean; warning: string | null } | null>(
    justCreated && problem ? { id: problem.id, slug: problem.slug ?? "", created: true, warning: notice } : null,
  );
  const [locateNote, setLocateNote] = useState("");

  const geo = applyGeoLevel(values.geoLevel, values.city, values.state, values.country);
  const placeLabel = alignedPlaceLabel(geo, values.placeLabel);
  const badge = geoBadge({ ...geo, placeLabel });
  const scope = legacyScope(geo) || "Global";
  const warning = titleWarning(values.title, options.titles, problem?.id ?? null);
  const featuredTaken = options.featured.filter((item) => item.id !== problem?.id);
  const featuredFull = featuredTaken.length >= 6;
  const rankTaken = options.featured.find((item) => item.rank != null && String(item.rank) === values.featuredRank && item.id !== problem?.id);
  const lat = numberOrBlank(values.latitude);
  const lng = numberOrBlank(values.longitude);
  const [detailOpen, setDetailOpen] = useState(() => Boolean(problem && DETAILS.some(([key]) => problem[key].trim())));

  function patch(partial: Partial<FormValues>) {
    setValues((current) => ({ ...current, ...partial }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(partial)) delete next[key];
      if ("geoLevel" in partial) {
        delete next.city;
        delete next.state;
        delete next.country;
      }
      if ("latitude" in partial || "longitude" in partial) delete next.latitude;
      return next;
    });
    setFormError("");
  }

  function addTag() {
    const next = tagDraft.trim();
    if (!next) return;
    setTagDraft("");
    setValues((current) => (current.tags.some((tag) => tag.toLowerCase() === next.toLowerCase()) ? current : { ...current, tags: [...current.tags, next] }));
  }

  function onTagKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag();
    }
  }

  function locate() {
    if (values.geoLevel === "city") {
      const match = cities().find((city) => city.name.toLowerCase() === values.city.trim().toLowerCase());
      if (!match) {
        setLocateNote("That city is not in the place list. Click the map or type coordinates.");
        return;
      }
      setLocateNote(`Using the map point for ${match.name}.`);
      patch({ latitude: String(match.lat), longitude: String(match.lng) });
      return;
    }
    if (values.geoLevel === "state") {
      const match = states().find((state) => state.name.toLowerCase() === values.state.trim().toLowerCase());
      if (!match) {
        setLocateNote("That state is not in the place list. Click the map or type coordinates.");
        return;
      }
      setLocateNote(`Using the center of ${match.name}.`);
      patch({ latitude: ((match.south + match.north) / 2).toFixed(5), longitude: ((match.west + match.east) / 2).toFixed(5) });
      return;
    }
    setLocateNote("Click the map or type coordinates.");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const payload = draftPayload(values, customCategory);
    const nextErrors = manualFieldErrors(payload);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] ?? "Check the form.");
      const name = Object.keys(nextErrors)[0];
      const node = formRef.current?.querySelector(`[data-field="${name}"]`);
      if (node instanceof HTMLElement) node.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setErrors({});
    setFormError("");
    setSaving(true);
    try {
      const response = await fetch(problem ? `/api/admin/problems/${problem.id}` : "/api/admin/problems", {
        method: problem ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.saved) {
        setFormError(result.error || "Could not save the problem.");
        if (result.fields && typeof result.fields === "object") setErrors(result.fields);
        return;
      }
      if (!problem) {
        const query = new URLSearchParams({ created: "1" });
        if (result.warning) query.set("notice", result.warning);
        router.replace(`/admin/problems/${result.id}/edit?${query.toString()}`);
        return;
      }
      setSaved({ id: result.id, slug: result.slug, created: false, warning: result.warning ?? null });
      router.refresh();
    } catch {
      setFormError("Could not save the problem.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} className="editorLayout" onSubmit={onSubmit}>
      <div className="editorMain">
        {saved ? (
          <div className="editorBanner" role="status">
            <p>{saved.created ? "Problem added." : "Saved."}</p>
            <p>
              <Link href={`/problems/${saved.id}`}>Open the brief</Link>
              {saved.slug ? <span className="hint">Slug {saved.slug}</span> : null}
              <Link href="/admin/problems/new">Add another</Link>
            </p>
            {saved.warning ? <p className="fieldWarn">{saved.warning}</p> : null}
          </div>
        ) : null}
        {formError ? (
          <p className="authNote" role="alert">
            {formError}
          </p>
        ) : null}

        <section className="editorSection">
          <h2>Basics</h2>
          <label className="field" data-field="title">
            Title
            <input value={values.title} aria-invalid={Boolean(errors.title)} onChange={(event) => patch({ title: event.target.value })} placeholder="A short name for the problem" />
            <FieldNote error={errors.title} warn={warning} />
          </label>
          <label className="field" data-field="question">
            Question
            <input value={values.question} aria-invalid={Boolean(errors.question)} onChange={(event) => patch({ question: event.target.value })} placeholder="How might we…" />
            <FieldNote error={errors.question} />
          </label>
          <label className="field" data-field="subtitle">
            Subtitle
            <input value={values.subtitle} aria-invalid={Boolean(errors.subtitle)} onChange={(event) => patch({ subtitle: event.target.value })} placeholder="Optional second line" />
            <FieldNote error={errors.subtitle} />
          </label>
          <label className="field" data-field="summary">
            Summary
            <textarea value={values.summary} aria-invalid={Boolean(errors.summary)} onChange={(event) => patch({ summary: event.target.value })} placeholder="A few sentences. The home page uses this as the excerpt." />
            <FieldNote error={errors.summary} />
          </label>
          <div className="field" data-field="category">
            <label>
              Category
              <select
                aria-invalid={Boolean(errors.category)}
                value={customCategory ? NEW_CATEGORY : values.category}
                onChange={(event) => {
                  if (event.target.value === NEW_CATEGORY) {
                    setCustomCategory(true);
                    patch({ category: "" });
                    return;
                  }
                  setCustomCategory(false);
                  patch({ category: event.target.value });
                }}
              >
                <option value="">Choose a category</option>
                {options.categories.map((category) => (
                  <option key={category}>{category}</option>
                ))}
                <option value={NEW_CATEGORY}>New category…</option>
              </select>
            </label>
            {customCategory ? (
              <input value={values.category} aria-label="New category" placeholder="Type a new category" onChange={(event) => patch({ category: event.target.value })} />
            ) : null}
            <FieldNote error={errors.category} />
          </div>
        </section>

        <section className="editorSection">
          <h2>Geography</h2>
          <div className="segmented">
            <span>Level</span>
            <div role="group" aria-label="Geography level">
              {LEVELS.map((level) => (
                <button key={level.value} type="button" aria-pressed={values.geoLevel === level.value} onClick={() => patch({ geoLevel: level.value })}>
                  {level.label}
                </button>
              ))}
            </div>
          </div>
          <p className="hint">Scope saved as {scope}. Place label: {placeLabel}.</p>
          {values.geoLevel === "city" ? (
            <div className="two">
              <label className="field" data-field="city">
                City
                <input value={values.city} placeholder="e.g. San Diego" autoComplete="off" aria-invalid={Boolean(errors.city)} onChange={(event) => patch({ city: event.target.value })} />
                <FieldNote error={errors.city} />
              </label>
              <label className="field" data-field="state">
                State
                <input value={values.state} placeholder="e.g. California" autoComplete="off" aria-invalid={Boolean(errors.state)} onChange={(event) => patch({ state: event.target.value })} />
                <FieldNote error={errors.state} />
              </label>
            </div>
          ) : null}
          {values.geoLevel === "city" ? (
            <label className="field" data-field="country">
              Country
              <input value={values.country} placeholder="e.g. United States" autoComplete="off" aria-invalid={Boolean(errors.country)} onChange={(event) => patch({ country: event.target.value })} />
              <FieldNote error={errors.country} />
            </label>
          ) : null}
          {values.geoLevel === "state" ? (
            <div className="two">
              <label className="field" data-field="state">
                State
                <input value={values.state} placeholder="e.g. California" autoComplete="off" aria-invalid={Boolean(errors.state)} onChange={(event) => patch({ state: event.target.value })} />
                <FieldNote error={errors.state} />
              </label>
              <label className="field" data-field="country">
                Country
                <input value={values.country} placeholder="e.g. United States" autoComplete="off" aria-invalid={Boolean(errors.country)} onChange={(event) => patch({ country: event.target.value })} />
                <FieldNote error={errors.country} />
              </label>
            </div>
          ) : null}
          {values.geoLevel === "country" ? (
            <label className="field" data-field="country">
              Country
              <input value={values.country} placeholder="e.g. United States" autoComplete="off" aria-invalid={Boolean(errors.country)} onChange={(event) => patch({ country: event.target.value })} />
              <FieldNote error={errors.country} />
            </label>
          ) : null}
          {values.geoLevel === "city" ? (
            <label className="field" data-field="placeLabel">
              Place label
              <input value={values.placeLabel} placeholder="Neighborhood or landmark, optional" onChange={(event) => patch({ placeLabel: event.target.value })} />
              <FieldNote error={errors.placeLabel} />
            </label>
          ) : (
            <p className="hint">State, country, and global problems use the geography name as the place label.</p>
          )}
          <div data-field="latitude">
            <div className="reviewHead">
              <p>Coordinates</p>
              {values.geoLevel === "city" || values.geoLevel === "state" ? (
                <button type="button" className="outline" onClick={locate}>
                  Auto from place
                </button>
              ) : null}
            </div>
            <PlacePicker lat={lat} lng={lng} onPick={(nextLat, nextLng) => patch({ latitude: String(nextLat), longitude: String(nextLng) })} />
            <div className="two">
              <label className="field">
                Latitude
                <input value={values.latitude} inputMode="decimal" placeholder="32.715" aria-invalid={Boolean(errors.latitude)} onChange={(event) => patch({ latitude: event.target.value })} />
              </label>
              <label className="field">
                Longitude
                <input value={values.longitude} inputMode="decimal" placeholder="-117.162" onChange={(event) => patch({ longitude: event.target.value })} />
              </label>
            </div>
            <FieldNote error={errors.latitude} />
            {locateNote ? <p className="hint">{locateNote}</p> : null}
            <p className="hint">Optional. A point with both coordinates is plotted on the SHP map.</p>
          </div>
        </section>

        <section className="editorSection">
          <h2>Scores</h2>
          <div className="scoreGrid">
            <Score name="Urgency" value={values.urgency} onChange={(urgency) => patch({ urgency })} />
            <Score name="Severity" value={values.severity} onChange={(severity) => patch({ severity })} />
            <Score name="Impact" value={values.impact} onChange={(impact) => patch({ impact })} />
          </div>
        </section>

        <details className="editorSection editorDetails" open={detailOpen} onToggle={(event) => setDetailOpen(event.currentTarget.open)}>
          <summary>
            <h2>Brief detail</h2>
          </summary>
          {DETAILS.map(([key, label]) => (
            <label key={key} className="field" data-field={key}>
              {label}
              <textarea value={values[key]} aria-invalid={Boolean(errors[key])} onChange={(event) => patch({ [key]: event.target.value })} />
              <FieldNote error={errors[key]} />
            </label>
          ))}
        </details>

        <section className="editorSection">
          <h2>Sources & tags</h2>
          <label className="field" data-field="sourceUrls">
            Source URLs
            <textarea value={values.sourceUrls} aria-invalid={Boolean(errors.sourceUrls)} placeholder={"https://example.org/report\nhttps://example.org/data"} onChange={(event) => patch({ sourceUrls: event.target.value })} />
            <FieldNote error={errors.sourceUrls} />
          </label>
          <div className="field" data-field="tags">
            <span>Tags</span>
            {values.tags.length ? (
              <div className="tagChips">
                {values.tags.map((tag) => (
                  <button key={tag} type="button" onClick={() => patch({ tags: values.tags.filter((item) => item !== tag) })}>
                    {tag} <span aria-hidden>×</span>
                    <span className="visuallyHidden">Remove {tag}</span>
                  </button>
                ))}
              </div>
            ) : null}
            <div className="tagEntry">
              <input value={tagDraft} placeholder="Add a tag and press Enter" aria-label="New tag" onChange={(event) => setTagDraft(event.target.value)} onKeyDown={onTagKey} />
              <button type="button" className="outline" onClick={addTag}>
                Add tag
              </button>
            </div>
            <FieldNote error={errors.tags} />
          </div>
        </section>

        <section className="editorSection">
          <h2>Photo</h2>
          <ImageFinder
            kind="problem"
            title={values.title}
            question={values.question}
            summary={values.summary}
            category={values.category}
            geoLevel={values.geoLevel}
            city={values.city}
            state={values.state}
            country={values.country}
            value={values}
            onChange={(image) => patch(image)}
          />
          <label className="field" data-field="imageUrl">
            Image URL
            <input value={values.imageUrl} placeholder="https://" aria-invalid={Boolean(errors.imageUrl)} onChange={(event) => patch({ imageUrl: event.target.value })} />
            <FieldNote error={errors.imageUrl} />
          </label>
          <div className="two">
            <label className="field" data-field="imageAlt">
              Alt text
              <input value={values.imageAlt} aria-invalid={Boolean(errors.imageAlt)} onChange={(event) => patch({ imageAlt: event.target.value })} />
              <FieldNote error={errors.imageAlt} />
            </label>
            <label className="field" data-field="imageCredit">
              Credit
              <input value={values.imageCredit} aria-invalid={Boolean(errors.imageCredit)} onChange={(event) => patch({ imageCredit: event.target.value })} />
              <FieldNote error={errors.imageCredit} />
            </label>
          </div>
          <CoverFrame className="editorPhoto" src={values.imageUrl} alt={values.imageAlt || values.title} />
          {formatPhotoCredit(values) ? <p className="hint">{formatPhotoCredit(values)}</p> : null}
          <div className="curationFlags" data-field="featured">
            <button
              type="button"
              className="featureToggle"
              aria-pressed={values.featured}
              disabled={featuredFull && !values.featured}
              onClick={() => patch({ featured: !values.featured })}
            >
              Featured
            </button>
            <label className="rankField" data-field="featuredRank">
              Rank
              <select aria-label="Featured rank" value={values.featuredRank} onChange={(event) => patch({ featuredRank: event.target.value })}>
                <option value="">No rank</option>
                {[1, 2, 3, 4, 5, 6].map((rank) => (
                  <option key={rank} value={rank}>
                    {rank}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {featuredFull && !values.featured ? <p className="hint">Six problems are already featured. Unfeature one on Featured & photos before featuring another.</p> : <p className="hint">Home shows at most six featured problems, ranks 1 through 6.</p>}
          {rankTaken ? <p className="fieldWarn">Rank {rankTaken.rank} is already used by “{rankTaken.title}”.</p> : null}
          <FieldNote error={errors.featured || errors.featuredRank} />
        </section>

        <section className="editorSection editorSave">
          <h2>Status</h2>
          <div className="segmented" data-field="status">
            <span>Save as</span>
            <div role="group" aria-label="Status">
              <button type="button" aria-pressed={values.status === "published"} onClick={() => patch({ status: "published" })}>
                Publish
              </button>
              <button type="button" aria-pressed={values.status === "draft"} onClick={() => patch({ status: "draft" })}>
                Save as draft
              </button>
            </div>
          </div>
          <p className="hint">Drafts stay off the public desk. Only an admin can open the brief, and it shows a Draft banner.</p>
          <button className="primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : values.status === "draft" ? "Save draft" : "Publish problem"}
          </button>
        </section>
      </div>

      <aside className="editorPreview" aria-label="Live preview">
        <p className="previewLabel">Card</p>
        <article className="previewCard">
          <CoverFrame className="previewCover" src={values.imageUrl} alt={values.imageAlt || values.title} />
          <div>
            <span className="scopeBadge">{badge}</span>
            {values.status === "draft" ? <span className="draftBadge">Draft</span> : null}
            <h3>{values.title.trim() || "Untitled problem"}</h3>
            <p>{values.question.trim() || "How might we…"}</p>
            <small>
              {values.category.trim() || "Category"} · Urgency {values.urgency}/5
            </small>
          </div>
        </article>
        <p className="previewLabel">Brief header</p>
        <div className={isHttpsPhoto(values.imageUrl) ? "previewBrief withPhoto" : "previewBrief"}>
          <div>
            <span className="scopeBadge">{badge}</span>
            <h3>{values.title.trim() || "Untitled problem"}</h3>
            <p>{values.question.trim() || "How might we…"}</p>
            {values.subtitle.trim() ? <p className="hint">{values.subtitle.trim()}</p> : null}
          </div>
          {isHttpsPhoto(values.imageUrl) ? <CoverFrame className="previewBriefPhoto" src={values.imageUrl} alt={values.imageAlt || values.title} /> : null}
        </div>
      </aside>
    </form>
  );
}

function Score({ name, value, onChange }: { name: string; value: number; onChange: (value: number) => void }) {
  return (
    <div className="segmented">
      <span>{name}</span>
      <div role="group" aria-label={name}>
        {SCORES.map((score) => (
          <button key={score} type="button" aria-pressed={value === score} onClick={() => onChange(score)}>
            {score}
          </button>
        ))}
      </div>
    </div>
  );
}

function FieldNote({ error, warn }: { error?: string; warn?: string | null }) {
  if (error) return <span className="fieldError" role="alert">{error}</span>;
  if (warn) return <span className="fieldWarn">{warn}</span>;
  return null;
}

function numberOrBlank(value: string) {
  if (!value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toValues(problem: EditorProblem): FormValues {
  const { id: _id, slug: _slug, ...values } = problem;
  return values;
}

function draftPayload(values: FormValues, customCategory: boolean) {
  return {
    ...values,
    category: customCategory ? values.category.trim() : values.category,
    featuredRank: values.featuredRank,
    latitude: values.latitude.trim(),
    longitude: values.longitude.trim(),
  };
}
