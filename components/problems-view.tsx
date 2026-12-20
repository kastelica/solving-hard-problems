"use client";

import { ProblemGoalsLink } from "./goals/problem-goals";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { categoryOptions, sameCategory } from "@/lib/categories";
import { useCommunity } from "@/lib/store";
import { TRACKING, compareIssues, ideasFor, presentIssue } from "@/lib/model";
import { CategoryLink, PlaceBadge, PlaceText } from "@/components/browse-links";
import { geoBadge, readGeoQuery, type GeoLevel } from "@/lib/geo";
import { findPlace, matchesScope, placeCatalog, problemHref, type PlaceChoice } from "@/lib/places";
import type { Issue, LayoutMode } from "@/lib/types";
import { Plus } from "lucide-react";
import { ProblemThumb } from "./problem-photo";
import { CompactToolbar } from "./compact-toolbar";
import { GEO_FILTER_LABEL, ListHeader, SheetField, type FilterChip } from "./list-header";
import { GeoLevelPills } from "./geo-filters";
import { PlaceSelect } from "./place-select";

export function ProblemsView({ initialIssues = [] }: { initialIssues?: Issue[] }) {
  const params = useSearchParams();
  const { data, user, open, setLayout, setGroup, toggleSaved, moveProblem } = useCommunity();
  const issues = useMemo(() => (data.issues.length ? data.issues : initialIssues).map(presentIssue), [data.issues, initialIssues]);
  const initial = readGeoQuery(params.get("geo"), params.get("place"), params.get("scope"));
  const [level, setLevel] = useState<"all" | GeoLevel>(initial.level);
  const [placeKey, setPlaceKey] = useState(initial.place);
  const [savedOnly, setSavedOnly] = useState(initial.saved);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("");
  const layout = user.layouts.problems;
  const place = useMemo(() => findPlace(placeCatalog(issues), placeKey, level), [issues, placeKey, level]);
  const categories = categoryOptions(issues.map(issue => issue.category));
  const rows = useMemo(() => {
    let list = issues.filter((issue) => matchesScope(issue, level, place));
    if (savedOnly) list = list.filter((issue) => user.saved.includes(issue.id));
    if (category) list = list.filter((issue) => sameCategory(issue.category, category));
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((issue) => [issue.title, issue.question, issue.category, issue.city, issue.state, issue.country, data.locations[`p${issue.id}`]?.label ?? ""].join(" ").toLowerCase().includes(q));
    if (sort === "urgency") list.sort((a, b) => b.urgency - a.urgency || a.id - b.id);
    else if (sort === "severity") list.sort((a, b) => b.severity - a.severity || a.id - b.id);
    else if (sort === "impact") list.sort((a, b) => b.impact - a.impact || a.id - b.id);
    else if (sort === "place") list.sort((a, b) => geoBadge(a).localeCompare(geoBadge(b)) || a.id - b.id);
    else list.sort(compareIssues);
    return list;
  }, [data, issues, level, place, query, category, sort, user.saved, savedOnly]);

  function chooseLevel(next: "all" | GeoLevel) {
    setLevel(next);
    if (!place || next === "all" || place.level !== next) setPlaceKey("");
  }

  function choosePlace(key: string, choice: PlaceChoice | null) {
    setPlaceKey(key);
    if (choice) setLevel(choice.level);
  }

  const sortLabel: Record<string, string> = { place: "Sort by place", urgency: "Urgency", severity: "Severity", impact: "Impact" };
  const chips: FilterChip[] = [];
  if (place) chips.push({ id: "place", label: place.label, onRemove: () => { setPlaceKey(""); setLevel("all"); } });
  else if (level !== "all") chips.push({ id: "level", label: GEO_FILTER_LABEL[level], onRemove: () => { setLevel("all"); setPlaceKey(""); } });
  if (category) chips.push({ id: "category", label: category, onRemove: () => setCategory("") });
  if (savedOnly) chips.push({ id: "saved", label: "Saved", onRemove: () => setSavedOnly(false) });
  if (sortLabel[sort]) chips.push({ id: "sort", label: sortLabel[sort], onRemove: () => setSort("") });
  if (layout === "Board" && user.layouts.problemsGroup === "topic") chips.push({ id: "group", label: "Group by topic", onRemove: () => setGroup("problems", "stage") });

  function clearFilters() {
    setLevel("all");
    setPlaceKey("");
    setCategory("");
    setSavedOnly(false);
    setSort("");
    if (user.layouts.problemsGroup !== "stage") setGroup("problems", "stage");
  }

  const sheet = (
    <>
      <SheetField label="Geography">
        <GeoLevelPills level={level} onLevel={chooseLevel} />
      </SheetField>
      <SheetField label="Place">
        <PlaceSelect issues={issues} value={place?.key ?? ""} onChange={choosePlace} />
      </SheetField>
      <SheetField label="Category">
        <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </SheetField>
      <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)}>
        Saved
      </button>
      <SheetField label="Sort">
        <select aria-label="Sort problems" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="">Featured first</option>
          <option value="place">Place</option>
          <option value="urgency">Urgency</option>
          <option value="severity">Severity</option>
          <option value="impact">Impact</option>
        </select>
      </SheetField>
      {layout === "Board" ? (
        <SheetField label="Group">
          <select aria-label="Group by" value={user.layouts.problemsGroup} onChange={(event) => setGroup("problems", event.target.value as "stage" | "topic")}>
            <option value="stage">Group by stage</option>
            <option value="topic">Group by topic</option>
          </select>
        </SheetField>
      ) : null}
    </>
  );

  return (
    <section className="wrap catalogue">
      <ListHeader
        title="Problems"
        desktop={
          <>
            <div className="pageHead">
              <div className="pageHeadBar">
                <h1>Problems</h1>
                <div className="row">
                  <Link className="outline" href="/map?view=connections">
                    Connections
                  </Link>
                  <button className="primary" type="button" onClick={() => open({ type: "problem" })}>
                    <Plus aria-hidden /> Add
                  </button>
                </div>
              </div>
            </div>
            <p className="browseHint">
              Browse by <Link href="/topics">topic</Link> or <Link href="/places">place</Link> · <Link href="/coverage">Request local coverage</Link>
            </p>
            <CompactToolbar
        issues={issues}
        level={level}
        onLevel={chooseLevel}
        placeKey={place?.key ?? ""}
        onPlace={choosePlace}
        types={[{ value: "", label: "All categories" }, ...categories.map((item) => ({ value: item, label: item }))]}
        typeValue={category}
        onType={setCategory}
        typeLabel="Category"
        query={query}
        onQuery={setQuery}
        searchLabel="Find a problem"
        countLabel={`${rows.length} ${rows.length === 1 ? "problem" : "problems"}`}
        views={[
          { id: "Cards", label: "Cards" },
          { id: "List", label: "List" },
          { id: "Board", label: "Board" },
        ]}
        view={layout}
        onView={(value) => setLayout("problems", value as LayoutMode)}
        extra={
          <>
            <button type="button" className={savedOnly ? "segmentOn" : ""} aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)}>
              Saved
            </button>
            <select aria-label="Sort problems" value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="">Featured first</option>
              <option value="place">Place</option>
              <option value="urgency">Urgency</option>
              <option value="severity">Severity</option>
              <option value="impact">Impact</option>
            </select>
            {layout === "Board" ? (
              <select aria-label="Group by" value={user.layouts.problemsGroup} onChange={(event) => setGroup("problems", event.target.value as "stage" | "topic")}>
                <option value="stage">Group by stage</option>
                <option value="topic">Group by topic</option>
              </select>
            ) : null}
          </>
        }
      />
          </>
        }
        actions={
          <>
            <Link className="outline" href="/map?view=connections">
              Connections
            </Link>
            <button className="primary" type="button" onClick={() => open({ type: "problem" })}>
              <Plus aria-hidden /> Add
            </button>
          </>
        }
        query={query}
        onQuery={setQuery}
        searchLabel="Find a problem"
        chips={chips}
        onClear={clearFilters}
        countLabel={`${rows.length} ${rows.length === 1 ? "problem" : "problems"}`}
        views={[
          { id: "Cards", label: "Cards" },
          { id: "List", label: "List" },
          { id: "Board", label: "Board" },
        ]}
        view={layout}
        onView={(value) => setLayout("problems", value as LayoutMode)}
        filters={sheet}
        sheetExtra={
          <>
            Browse by <Link href="/topics">topic</Link> or <Link href="/places">place</Link>
            {" · "}
            <Link href="/coverage">Request local coverage</Link>
          </>
        }
      />
      <Catalogue layout={layout} group={user.layouts.problemsGroup} rows={rows} render={(issue) => <ProblemRow key={issue.id} issue={issue} layout={layout} onSave={() => toggleSaved(issue.id)} saved={user.saved.includes(issue.id)} column={user.tracking[issue.id] ?? 0} onMove={(column) => moveProblem(issue.id, column)} />} />
    </section>
  );
}

function Catalogue<T extends { id: number }>({ layout, rows, render, group }: { layout: LayoutMode; rows: T[]; render: (row: T) => React.ReactNode; group: "stage" | "topic" }) {
  if (!rows.length) return <p>No matching items. Try changing the filters.</p>;
  if (layout !== "Board") return <div className={layout === "List" ? "compactList" : "problemDeck"}>{rows.map(render)}</div>;
  const columns = group === "topic" ? [...new Set(rows.map((row) => ("category" in row ? String((row as { category?: string }).category) : "Topic")))] : [...TRACKING];
  return (
    <div className="lanes">
      {columns.map((name, index) => (
        <section className="lane" key={name}>
          <h3>
            {group === "topic" ? <CategoryLink category={name} /> : name}{" "}
            <small>{rows.filter((row) => columnOf(row, group) === index || ("category" in row && (row as { category?: string }).category === name)).length}</small>
          </h3>
          {rows.filter((row) => (group === "topic" ? (row as { category?: string }).category === name : columnOf(row, group) === index)).map(render)}
        </section>
      ))}
    </div>
  );
}

function columnOf(row: { id: number }, group: "stage" | "topic") {
  if (group === "topic") return -1;
  return "column" in row ? Number((row as { column?: number }).column ?? 0) : 0;
}

function ProblemRow({ issue, layout, saved, onSave, column, onMove }: { issue: Issue; layout: LayoutMode; saved: boolean; onSave: () => void; column: number; onMove: (column: number) => void }) {
  const { data } = useCommunity();
  const place = data.locations[`p${issue.id}`];
  const ideas = ideasFor(data, issue.id);
  if (layout === "List" || layout === "Board") {
    const title = (
      <div>
        <Link href={problemHref(issue)} className={layout === "List" ? "compactTitle" : "workName"}>
          {issue.title}
        </Link>
        <small>
          <PlaceText issue={issue} />
        </small>
      </div>
    );
    const tools = (
      <div className="miniTools">
        <Link href={`/chat?room=${issue.id}`}>Chat</Link>
        <ProblemGoalsLink problemId={issue.id} />
        <button type="button" className={saved ? "marked" : ""} onClick={onSave}>
          {saved ? "Saved" : "Save"}
        </button>
      </div>
    );
    if (layout === "List") {
      return (
        <article className="compactItem">
          <div className="compactLead">
            <ProblemThumb issue={issue} variant="row" />
            {title}
          </div>
          <div className="byStage">
            <CategoryLink category={issue.category} />
          </div>
          {tools}
        </article>
      );
    }
    const body = (
      <>
        <ProblemThumb issue={issue} variant="board" />
        {title}
        <p>{issue.question}</p>
        {tools}
      </>
    );
    return (
      <article className="workItem" draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(issue.id))} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onMove(column); }}>
        <div className="workMeta">{TRACKING[column]}</div>
        {body}
        <select className="moveTo" aria-label="Move problem" value={column} onChange={(event) => onMove(Number(event.target.value))}>
          {TRACKING.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
      </article>
    );
  }
  const chatCount = data.posts.filter((post) => post.issueId === issue.id && post.kind !== 3).length;
  const mapHref = place ? `/map?at=${place.id}&focus=${issue.id}` : `/map?geo=${issue.geoLevel}&focus=${issue.id}`;
  return (
    <article className="problemCard">
      <Link href={problemHref(issue)} className="problemCardArt" aria-label={issue.title}>
        <ProblemThumb issue={issue} variant="card" />
      </Link>
      <div className="problemCardBody">
        <PlaceBadge issue={issue} />
        <h3>
          <Link href={problemHref(issue)}>{issue.title}</Link>
        </h3>
        <p>{issue.question}</p>
        <div className="problemCardTools">
          <span className="urgency" aria-label={`Urgency ${issue.urgency} of 5`}>
            {Array.from({ length: 5 }, (_, index) => (
              <i key={index} data-on={index < issue.urgency ? "true" : "false"} />
            ))}
            <span>Urgency {issue.urgency}/5</span>
          </span>
          <button type="button" className={saved ? "marked" : ""} onClick={onSave}>
            {saved ? "Saved" : "Save"}
          </button>
        </div>
        <div className="problemCardLinks">
          <Link href={`/chat?room=${issue.id}`}>Chat · {chatCount}</Link>
          <ProblemGoalsLink problemId={issue.id} />
          <Link href={mapHref}>View on SHP Map</Link>
        </div>
      </div>
    </article>
  );
}
