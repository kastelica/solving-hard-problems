"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useGoals } from "@/lib/goals-client";
import { useCommunity } from "@/lib/store";
import { compareIssues } from "@/lib/model";
import { geoCaption } from "@/lib/geo";
import { problemHref } from "@/lib/places";
import { formatPhotoCredit } from "@/lib/images/credit";
import { isHttpsPhoto } from "@/lib/photos";
import type { Goal } from "@/lib/goals";
import type { Issue } from "@/lib/types";
import { CategoryLink } from "./browse-links";
import { CoverFrame } from "./problem-photo";
import { GeoLabel } from "./geo-label";
import { GoalCard } from "./goals/goals-view";
import { GeoLevelPills } from "./geo-filters";
import { FilterChips, FilterSheet, FiltersButton, GEO_FILTER_LABEL, SheetField, type FilterChip } from "./list-header";

const GEOGRAPHIES = [["all", "All"], ["city", "City"], ["state", "State"], ["country", "Country"], ["global", "Global"]] as const;
type Geography = (typeof GEOGRAPHIES)[number][0];
const PROBLEM_SORTS = [["featured", "Featured"], ["newest", "Newest"], ["urgent", "Most urgent"]] as const;
const GOAL_SORTS = [["active", "Most active"], ["newest", "Newest"], ["support", "Needs support"]] as const;
type ProblemSort = (typeof PROBLEM_SORTS)[number][0];
type GoalSort = (typeof GOAL_SORTS)[number][0];

function Controls<T extends string>({ kind, tabs, sort, geo, onSort, onGeo, children }: {
  kind: string; tabs: readonly (readonly [T, string])[]; sort: T; geo: Geography;
  onSort: (value: T) => void; onGeo: (value: Geography) => void; children?: ReactNode;
}) {
  return <div className="homeExploreControls">
    <div className="exploreSwitch">
      <div className="exploreTabs" role="group" aria-label={`Sort ${kind}`}>
        {tabs.map(([value, label]) => <button key={value} type="button" aria-pressed={sort === value} onClick={() => onSort(value)}>{label}</button>)}
      </div>
      <div className="exploreGeo" role="group" aria-label={`${kind === "problems" ? "Problem" : "Goal"} geography`}>
        {GEOGRAPHIES.map(([value, label], index) => <span key={value} className="exploreGeoItem">
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          <button type="button" aria-pressed={geo === value} onClick={() => onGeo(value)}>{label}</button>
        </span>)}
      </div>
    </div>
    {children}
  </div>;
}

function PhoneExplore<T extends string>({ kind, tabs, sort, onSort, geo, onGeo, views, view, onView }: {
  kind: string; tabs: readonly (readonly [T, string])[]; sort: T; geo: Geography;
  onSort: (value: T) => void; onGeo: (value: Geography) => void;
  views?: readonly string[]; view?: string; onView?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sheetId = useId();
  const chips: FilterChip[] = geo === "all" ? [] : [{ id: "geo", label: GEO_FILTER_LABEL[geo], onRemove: () => onGeo("all") }];
  return <div className="homePhoneControls">
    <div className="homePhoneSort" role="group" aria-label={`Sort ${kind}`}>
      {tabs.map(([value, label]) => <button key={value} type="button" aria-pressed={sort === value} onClick={() => onSort(value)}>{label}</button>)}
    </div>
    <div className="homePhoneTools">
      <FiltersButton count={chips.length} expanded={open} controls={sheetId} onClick={() => setOpen(true)} buttonRef={triggerRef} />
      <FilterChips chips={chips} />
      {views && onView ? <div className="segment" role="group" aria-label={`${kind === "problems" ? "Problem" : "Goal"} layout`}>
        {views.map(value => <button key={value} type="button" aria-pressed={view === value} onClick={() => onView(value)}>{value}</button>)}
      </div> : null}
    </div>
    <FilterSheet open={open} onClose={() => setOpen(false)} triggerRef={triggerRef} sheetId={sheetId} showClear={chips.length > 0} onClear={() => onGeo("all")}>
      <SheetField label="Geography">
        <GeoLevelPills level={geo} onLevel={onGeo} />
      </SheetField>
    </FilterSheet>
  </div>;
}

function Pager({ kind, page, pages, total, onPage }: { kind: string; page: number; pages: number; total: number; onPage: (value: number) => void }) {
  if (!total) return null;
  return <nav className="explorePager" aria-label={`${kind} pages`}>
    <span className="exploreTotal">{total} {kind.toLowerCase()}{total === 1 ? "" : "s"}</span>
    {pages > 1 ? <>
      <button type="button" aria-label={`Previous ${kind.toLowerCase()} page`} disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></button>
      <span>{page + 1} of {pages}</span>
      <button type="button" aria-label={`Next ${kind.toLowerCase()} page`} disabled={page >= pages - 1} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></button>
    </> : null}
  </nav>;
}

function HomeProblemCard({ issue, priority, list }: { issue: Issue; priority: boolean; list: boolean }) {
  const href = problemHref(issue), credit = formatPhotoCredit(issue);
  const { data, ready } = useCommunity();
  const catalog = useGoals();
  const goals = catalog.ready ? catalog.goals.filter((goal) => goal.approval === "approved" && (goal.primaryIssueId === issue.id || goal.relatedIssueIds.includes(issue.id))) : [];
  const ideas = ready ? data.posts.filter((post) => post.kind === 3 && post.issueId === issue.id) : [];
  const meetings = ready ? data.events.filter((event) => event.issueId === issue.id) : [];
  const stamps = [
    ...ideas.map((post) => Date.parse(post.createdAt || "")),
    ...meetings.map((event) => Date.parse(event.createdAt || event.startsAt || "")),
    ...goals.map((goal) => Date.parse(goal.createdAt || "")),
  ].filter((value) => Number.isFinite(value));
  const latest = stamps.length ? new Date(Math.max(...stamps)) : null;
  const where = geoCaption(issue);
  return <article className="featuredCard">
    <Link href={href} className="homeProblemArt" aria-label={`View problem: ${issue.title}`}>
      <CoverFrame src={issue.imageUrl} alt={issue.imageAlt || issue.title} priority={priority} sizes={list ? "(max-width: 600px) 88px, 180px" : "(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 33vw"} />
    </Link>
    <div className="homeProblemBody">
      <h3><Link href={href}>{issue.title}</Link></h3>
      <details className="homeProblemMore">
        <summary>Read more<span aria-hidden="true">+</span></summary>
        <div className="homeProblemExcerpt">
          <p>{issue.summary || issue.question}</p>
          <div className="featuredKicker"><GeoLabel issue={issue} linked caption={false} /></div>
          <dl>
            {where ? <div><dt>Where</dt><dd>{where}</dd></div> : null}
            <div><dt>Topic</dt><dd><CategoryLink category={issue.category} /></dd></div>
            {catalog.ready && goals.length ? <div><dt>Goals</dt><dd>{goals.length}</dd></div> : null}
            {ready && ideas.length ? <div><dt>Ideas</dt><dd>{ideas.length}</dd></div> : null}
            {ready && meetings.length ? <div><dt>Meetings</dt><dd>{meetings.length}</dd></div> : null}
            {latest ? <div><dt>Latest</dt><dd>{latest.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" })}</dd></div> : null}
          </dl>
          {credit ? <p className="featuredCredit">{isHttpsPhoto(issue.imageSourceUrl) ? <a href={issue.imageSourceUrl!} target="_blank" rel="noreferrer">{credit} ↗</a> : credit}</p> : null}
          <Link className="textLink" href={href}>View the full problem <ArrowRight aria-hidden /></Link>
        </div>
      </details>
    </div>
  </article>;
}

function SectionHead({ id, title, href, hint }: { id: string; title: string; href: string; hint: string }) {
  return <header className="homeSection">
    <div className="homeSectionTitle"><h2 id={id} aria-live="polite">{title}</h2><Link href={href} className="textLink">Explore all <ArrowRight aria-hidden /></Link></div>
    <p className="homeSectionHint">{hint}</p>
  </header>;
}

export function HomeProblems({ issues }: { issues: Issue[] }) {
  const [sort, setSort] = useState<ProblemSort>("featured"), [geo, setGeo] = useState<Geography>("all"), [layout, setLayout] = useState("Cards"), [page, setPage] = useState(0);
  const rows = issues.filter(issue => (geo === "all" || issue.geoLevel === geo) && (sort !== "featured" || issue.featured)).sort(sort === "newest" ? (a, b) => b.id - a.id : sort === "urgent" ? (a, b) => b.urgency - a.urgency || b.severity - a.severity || a.id - b.id : compareIssues);
  const pages = Math.max(1, Math.ceil(rows.length / 6)), index = Math.min(page, pages - 1);
  const title = `${PROBLEM_SORTS.find(([key]) => key === sort)![1]}${geo === "all" ? "" : ` ${geo}`} problems`;
  const params = new URLSearchParams(); if (geo !== "all") params.set("geo", geo);
  const hint = sort === "newest" ? "Newest problems first." : sort === "urgent" ? "Highest urgency first." : "Problems chosen for the front page.";
  return <section className="wrap featuredShelf homeProblems" aria-labelledby="featured-heading">
    <SectionHead id="featured-heading" title={title} href={`/problems${params.size ? `?${params}` : ""}`} hint={hint} />
    <PhoneExplore kind="problems" tabs={PROBLEM_SORTS} sort={sort} geo={geo} onSort={value => { setSort(value); setPage(0); }} onGeo={value => { setGeo(value); setPage(0); }} views={["Cards", "List"]} view={layout} onView={setLayout} />
    <div className="homeWideControls">
      <Controls kind="problems" tabs={PROBLEM_SORTS} sort={sort} geo={geo} onSort={value => { setSort(value); setPage(0); }} onGeo={value => { setGeo(value); setPage(0); }}>
        <div className="homeLayout" role="group" aria-label="Problem layout">{["Cards", "List"].map(value => <button key={value} type="button" aria-pressed={layout === value} onClick={() => setLayout(value)}>{value}</button>)}</div>
      </Controls>
    </div>
    {rows.length ? <div className={`featuredGrid${layout === "List" ? " homeProblemList" : ""}`} key={`${sort}-${geo}-${index}`}>
      {rows.slice(index * 6, index * 6 + 6).map((issue, i) => <HomeProblemCard key={issue.id} issue={issue} priority={sort === "featured" && geo === "all" && index === 0 && i === 0} list={layout === "List"} />)}
    </div> : <div className="homeExploreEmpty"><p>No {sort === "featured" ? "featured " : ""}{geo === "all" ? "" : `${geo} `}problems in this view.</p><button type="button" className="textLink" onClick={() => { setSort("newest"); setGeo("all"); setPage(0); }}>Browse the newest problems →</button></div>}
    <Pager kind="Problem" page={index} pages={pages} total={rows.length} onPage={setPage} />
  </section>;
}

function activity(goal: Goal) { return goal.ideaIds.length + goal.stepCount + (goal.ideaStepCount ?? 0) + goal.resultCount * 3 + goal.tally.support + goal.tally.notYet + goal.tally.abstain; }

export function HomeGoalExplorer({ issues }: { issues: Issue[] }) {
  const catalog = useGoals();
  const [sort, setSort] = useState<GoalSort>("active"), [geo, setGeo] = useState<Geography>("all"), [page, setPage] = useState(0);
  const newest = (a: Goal, b: Goal) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || b.id - a.id;
  const rows = catalog.goals.filter(goal => goal.approval === "approved" && (geo === "all" || issues.find(issue => issue.id === goal.primaryIssueId)?.geoLevel === geo)).sort(sort === "newest" ? newest : sort === "support" ? (a, b) => a.tally.support - b.tally.support || activity(b) - activity(a) || newest(a, b) : (a, b) => activity(b) - activity(a) || newest(a, b));
  const pages = Math.max(1, Math.ceil(rows.length / 4)), index = Math.min(page, pages - 1);
  const scope = geo === "all" ? "" : `${geo} `;
  const subject = scope ? `${scope[0].toUpperCase()}${scope.slice(1)}goals` : "Goals";
  const title = sort === "newest" ? `Newest ${scope}goals` : sort === "support" ? `${subject} that need support` : `Explore ${scope}goals`;
  const hint = sort === "active" ? "Shared outcomes with ideas, actions and results to build on." : sort === "support" ? "Goals with fewer support votes come first. Open one to weigh in or help." : "The latest approved goals from the community.";
  return <section className="homeGoals" aria-labelledby="home-goals-heading">
    <SectionHead id="home-goals-heading" title={title} href="/goals" hint={hint} />
    <PhoneExplore kind="goals" tabs={GOAL_SORTS} sort={sort} geo={geo} onSort={value => { setSort(value); setPage(0); }} onGeo={value => { setGeo(value); setPage(0); }} />
    <div className="homeWideControls">
      <Controls kind="goals" tabs={GOAL_SORTS} sort={sort} geo={geo} onSort={value => { setSort(value); setPage(0); }} onGeo={value => { setGeo(value); setPage(0); }} />
    </div>
    {catalog.error ? <p role="alert">{catalog.error} <button className="textLink" onClick={() => void catalog.refresh()}>Retry</button></p> : !catalog.ready ? <p role="status">Loading goals…</p> : rows.length ? <div className="homeGoalList">{rows.slice(index * 4, index * 4 + 4).map(goal => <GoalCard key={goal.id} goal={goal} />)}</div> : <div className="homeExploreEmpty"><p>No approved goals in this area yet.</p><Link className="textLink" href="/goals?propose=1">Propose a goal →</Link></div>}
    {catalog.ready && !catalog.error ? <Pager kind="Goal" page={index} pages={pages} total={rows.length} onPage={setPage} /> : null}
  </section>;
}
