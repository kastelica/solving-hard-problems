"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { TRACKING, compareIssues, ideasFor, upcomingEvents } from "@/lib/model";
import { geoBadge, matchesGeo, readGeoQuery, type GeoLevel } from "@/lib/geo";
import type { Issue, LayoutMode } from "@/lib/types";
import { Plus } from "lucide-react";
import { ProblemThumb } from "./problem-photo";
import { GeoLevelPills, GeoPlaceSelect } from "./geo-filters";
import { PageFrame } from "./filters-panel";

export function ProblemsView() {
  const params = useSearchParams();
  const { data, user, open, setLayout, setGroup, toggleSaved, moveProblem } = useCommunity();
  const initial = readGeoQuery(params.get("geo"), params.get("place"), params.get("scope"));
  const [level, setLevel] = useState<"all" | GeoLevel>(initial.level);
  const [place, setPlace] = useState(initial.place);
  const [savedOnly, setSavedOnly] = useState(initial.saved);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("");
  const layout = user.layouts.problems;
  const categories = [...new Set(data.issues.map((issue) => issue.category))].sort();
  const rows = useMemo(() => {
    let list = data.issues.filter((issue) => matchesGeo(issue, level, place));
    if (savedOnly) list = list.filter((issue) => user.saved.includes(issue.id));
    if (category) list = list.filter((issue) => issue.category === category);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((issue) => [issue.title, issue.question, issue.category, issue.city, issue.state, issue.country, data.locations[`p${issue.id}`]?.label ?? ""].join(" ").toLowerCase().includes(q));
    if (sort === "urgency") list.sort((a, b) => b.urgency - a.urgency || a.id - b.id);
    else if (sort === "severity") list.sort((a, b) => b.severity - a.severity || a.id - b.id);
    else if (sort === "impact") list.sort((a, b) => b.impact - a.impact || a.id - b.id);
    else if (sort === "place") list.sort((a, b) => geoBadge(a).localeCompare(geoBadge(b)) || a.id - b.id);
    else list.sort(compareIssues);
    return list;
  }, [data, level, place, query, category, sort, user.saved, savedOnly]);

  const activeCount = Number(level !== "all") + Number(Boolean(place)) + Number(savedOnly) + Number(Boolean(query.trim())) + Number(Boolean(category)) + Number(Boolean(sort));
  return (
    <section className="wrap catalogue">
      <PageFrame
        title="Problems"
        activeCount={activeCount}
        action={
          <div className="row">
            <Link className="outline" href="/connections">
              Problem map
            </Link>
            <button className="primary" type="button" onClick={() => open({ type: "problem" })}>
              <Plus aria-hidden /> Add
            </button>
          </div>
        }
        controls={
          <>
            <div className="catalogueTools">
        <div className="geoFilterRow">
          <GeoLevelPills
            level={level}
            onLevel={(value) => {
              setLevel(value);
              setPlace("");
            }}
          />
          <button type="button" className="geoSaved" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)}>
            Saved
          </button>
        </div>
        <div className="refine">
          <input value={query} placeholder="Find a problem" aria-label="Find a problem" onChange={(event) => setQuery(event.target.value)} />
          <GeoPlaceSelect issues={data.issues} level={level} place={place} onPlace={setPlace} />
          <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select aria-label="Sort problems" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="">Featured first</option>
            <option value="place">Place</option>
            <option value="urgency">Urgency</option>
            <option value="severity">Severity</option>
            <option value="impact">Impact</option>
          </select>
        </div>
      </div>
            <ViewBar count={rows.length} noun="problem" layout={layout} onLayout={(value) => setLayout("problems", value)} group={user.layouts.problemsGroup} onGroup={(value) => setGroup("problems", value)} />
          </>
        }
      >
        <Catalogue layout={layout} group={user.layouts.problemsGroup} rows={rows} render={(issue) => <ProblemRow key={issue.id} issue={issue} layout={layout} onSave={() => toggleSaved(issue.id)} saved={user.saved.includes(issue.id)} column={user.tracking[issue.id] ?? 0} onMove={(column) => moveProblem(issue.id, column)} />} />
      </PageFrame>
    </section>
  );
}

export function ViewBar({
  count,
  noun,
  layout,
  onLayout,
  group,
  onGroup,
}: {
  count: number;
  noun: string;
  layout: LayoutMode;
  onLayout: (layout: LayoutMode) => void;
  group: "stage" | "topic";
  onGroup: (group: "stage" | "topic") => void;
}) {
  return (
    <>
      <div className="viewBar">
        <strong>
          {count} {noun}
          {count === 1 ? "" : "s"}
        </strong>
        <div role="group" aria-label="View layout">
          {(["Cards", "List", "Board"] as LayoutMode[]).map((item) => (
            <button key={item} type="button" aria-pressed={layout === item} onClick={() => onLayout(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>
      {layout === "Board" ? (
        <div className="boardOptions">
          <label>
            Group by{" "}
            <select aria-label="Group by" value={group} onChange={(event) => onGroup(event.target.value as "stage" | "topic")}>
              <option value="stage">Stage</option>
              <option value="topic">Topic</option>
            </select>
          </label>
        </div>
      ) : null}
    </>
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
            {name} <small>{rows.filter((row) => columnOf(row, group) === index || ("category" in row && (row as { category?: string }).category === name)).length}</small>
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
  const { data, user } = useCommunity();
  const place = data.locations[`p${issue.id}`];
  const ideas = ideasFor(data, issue.id);
  const next = upcomingEvents(data).find((event) => event.issueId === issue.id);
  if (layout === "List" || layout === "Board") {
    const title = (
      <div>
        <Link href={`/problems/${issue.id}`} className={layout === "List" ? "compactTitle" : "workName"}>
          {issue.title}
        </Link>
        <small>
          {geoBadge(issue)}
          {place ? ` · ${place.label}` : ""}
        </small>
      </div>
    );
    const tools = (
      <div className="miniTools">
        <Link href={`/chat?room=${issue.id}`}>Chat</Link>
        <Link href={`/problems/${issue.id}?tab=3`}>
          {ideas.length} {ideas.length === 1 ? "idea" : "ideas"}
        </Link>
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
          <div className="byStage">{issue.category}</div>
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
  return (
    <article className="problem directoryCard">
      <Link href={`/problems/${issue.id}`} className="directoryArt">
        <ProblemThumb issue={issue} variant="card" />
      </Link>
      <div className="subject">
        <span className="scopeBadge">{geoBadge(issue)}</span>
        <h3>
          <Link href={`/problems/${issue.id}`}>{issue.title}</Link>
        </h3>
        <p>{issue.question}</p>
        <div className="actions">
          <Link href={`/chat?room=${issue.id}`}>Chat · {data.posts.filter((post) => post.issueId === issue.id && post.kind !== 3).length}</Link>
          <Link href={`/problems/${issue.id}?tab=3`}>{ideas.length ? `${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}` : "Share idea"}</Link>
          {place ? <Link href={`/map?at=${place.id}`}>{place.label} ↗</Link> : null}
        </div>
      </div>
      <div className="nextStep">{next ? `Meeting · ${next.title}` : `Urgency ${issue.urgency}/5`}</div>
      <button type="button" onClick={onSave}>
        {saved ? "Saved" : "Save"}
      </button>
    </article>
  );
}
