"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { PROBLEM_SCOPES, TRACKING, ideasFor, miles, sceneFor, upcomingEvents } from "@/lib/model";
import type { Issue, LayoutMode } from "@/lib/types";
import { Plus } from "lucide-react";
import { ProblemImage } from "./problem-photo";
import { PageFrame } from "./filters-panel";

export function ProblemsView() {
  const params = useSearchParams();
  const { data, user, open, setLayout, setGroup, toggleSaved, moveProblem } = useCommunity();
  const initialScope = params.get("scope") || "All problems";
  const [scope, setScope] = useState(PROBLEM_SCOPES.includes(initialScope as (typeof PROBLEM_SCOPES)[number]) ? initialScope : "All problems");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("");
  const [origin, setOrigin] = useState("");
  const [radius, setRadius] = useState(25);
  const layout = user.layouts.problems;
  const categories = [...new Set(data.issues.map((issue) => issue.category))].sort();
  const rows = useMemo(() => {
    let list = [...data.issues].reverse();
    if (scope === "Saved") list = list.filter((issue) => user.saved.includes(issue.id));
    if (["Local", "San Diego", "California", "National", "Global", "Topic only"].includes(scope)) list = list.filter((issue) => issue.scope === scope);
    if (scope === "Local" && origin) {
      const pin = data.locations[origin];
      if (pin) {
        list = list
          .map((issue) => ({ issue, distance: data.locations[`p${issue.id}`] ? miles(pin.lat, pin.lng, data.locations[`p${issue.id}`].lat, data.locations[`p${issue.id}`].lng) : null }))
          .filter((item) => item.distance != null && item.distance <= radius)
          .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
          .map((item) => item.issue);
      }
    }
    if (category) list = list.filter((issue) => issue.category === category);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((issue) => [issue.title, issue.question, issue.category, data.locations[`p${issue.id}`]?.label ?? ""].join(" ").toLowerCase().includes(q));
    if (sort === "urgency") list.sort((a, b) => b.urgency - a.urgency);
    if (sort === "severity") list.sort((a, b) => b.severity - a.severity);
    if (sort === "impact") list.sort((a, b) => b.impact - a.impact);
    return list;
  }, [data, scope, query, category, sort, user.saved, origin, radius]);

  const activeCount = Number(scope !== "All problems") + Number(Boolean(query.trim())) + Number(Boolean(category)) + Number(Boolean(sort)) + Number(Boolean(origin));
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
        <div className="scopes">
          {PROBLEM_SCOPES.map((item) => (
            <button key={item} type="button" className={scope === item ? "currentScope" : ""} onClick={() => setScope(item)}>
              {item === "All problems" ? "All" : item}
            </button>
          ))}
        </div>
        <div className="refine">
          <input value={query} placeholder="Find a problem" aria-label="Find a problem" onChange={(event) => setQuery(event.target.value)} />
          <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select aria-label="Sort problems" value={sort} onChange={(event) => setSort(event.target.value)} disabled={scope === "Local" && !!origin}>
            <option value="">{scope === "Local" && origin ? "Nearest first" : "Newest first"}</option>
            <option value="urgency">Urgency</option>
            <option value="severity">Severity</option>
            <option value="impact">Impact</option>
          </select>
        </div>
      </div>
      {scope === "Local" ? (
        <div className="nearFields">
          <label>
            Search from
            <select value={origin} onChange={(event) => setOrigin(event.target.value)}>
              <option value="">Choose an area</option>
              {Object.values(data.locations)
                .filter((pin) => pin.id.startsWith("p"))
                .map((pin) => (
                  <option key={pin.id} value={pin.id}>
                    {pin.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Within
            <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
              {[5, 10, 25, 50, 100].map((item) => (
                <option key={item} value={item}>
                  {item} miles
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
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
          {issue.scope}
          {place ? ` · ${place.label}` : ""}
        </small>
      </div>
    );
    const tools = (
      <div className="miniTools">
        <Link href={`/chat?room=${issue.id}`}>Chat</Link>
        <Link href={`/problems/${issue.id}?tab=3`}>
          {ideas.length} ideas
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
            <ProblemImage src={issue.imageUrl} alt={issue.imageAlt || ""} className="compactThumb" />
            {title}
          </div>
          <div className="byStage">{issue.category}</div>
          {tools}
        </article>
      );
    }
    const body = (
      <>
        <ProblemImage src={issue.imageUrl} alt={issue.imageAlt || ""} className="boardPhoto" />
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
        <ProblemImage src={issue.imageUrl} alt={issue.imageAlt || ""} className="cardPhoto" fallback={<span dangerouslySetInnerHTML={{ __html: sceneFor(issue.id) }} />} />
      </Link>
      <div className="subject">
        <h3>
          <Link href={`/problems/${issue.id}`}>{issue.title}</Link>
        </h3>
        <p>{issue.question}</p>
        <div className="actions">
          <Link href={`/chat?room=${issue.id}`}>Chat · {data.posts.filter((post) => post.issueId === issue.id && post.kind !== 3).length}</Link>
          <Link href={`/problems/${issue.id}?tab=3`}>{ideas.length ? `${ideas.length} ideas` : "Share idea"}</Link>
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
