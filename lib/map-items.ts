import type { Goal } from "./goals";
import { ideaHeadline } from "./idea-title";
import type { Community, Issue } from "./types";
import type { GeoLevel } from "./geo";
import { countryCentroid } from "./country-centroids";
import { matchesScope, problemHref, type PlaceChoice } from "./places";

export type MapKind = -1 | 0 | 1 | 2;

export type MapEntry = {
  key: string;
  goalId?: number;
  name: string;
  kind: 0 | 1 | 2;
  issueId: number | null;
  href: string | null;
  place: string;
};

export type MapItem = MapEntry & {
  lat: number;
  lng: number;
};

export type PinGroup = {
  key: string;
  lat: number;
  lng: number;
  items: MapItem[];
};

export type MapFilters = {
  goals?: Goal[];
  level: "all" | GeoLevel;
  place: PlaceChoice | null;
  kind: MapKind;
  query: string;
};

function textHit(query: string, parts: Array<string | null | undefined>) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts.filter(Boolean).join(" ").toLowerCase().includes(q);
}

function finitePoint(lat: number | null | undefined, lng: number | null | undefined) {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

/** A plotted point: saved pin, explicit coordinates, or a country centroid when neither exists. Global problems stay unplotted. */
export function issueMapPoint(issue: Issue, locations: Community["locations"]) {
  if (issue.geoLevel === "global") return null;
  const pin = locations[`p${issue.id}`];
  const saved = pin ? finitePoint(pin.lat, pin.lng) : null;
  if (saved) return saved;
  const own = finitePoint(issue.latitude, issue.longitude);
  if (own) return own;
  if (issue.geoLevel === "country") return countryCentroid(issue.country);
  return null;
}

function eventPoint(data: Community, event: Community["events"][number], issue: Issue | undefined) {
  const pin = data.locations[`m${event.id}`];
  const saved = pin ? finitePoint(pin.lat, pin.lng) : null;
  if (saved) return saved;
  if (!issue || issue.geoLevel === "global") return null;
  return issueMapPoint(issue, data.locations);
}

export function groupPins(items: MapItem[]): PinGroup[] {
  const groups = new Map<string, MapItem[]>();
  for (const item of items) {
    const key = `${Math.round(item.lat * 50) / 50},${Math.round(item.lng * 50) / 50}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([key, group]) => ({
    key,
    lat: group.reduce((sum, item) => sum + item.lat, 0) / group.length,
    lng: group.reduce((sum, item) => sum + item.lng, 0) / group.length,
    items: group,
  }));
}

type MapDraft = { entry: MapEntry; point: { lat: number; lng: number } | null };

/** Matching meetings, problems, and ideas. Country rows without coordinates stay in the list; pins are separate. */
function collectDrafts(data: Community, filters: MapFilters): MapDraft[] {
  const drafts: MapDraft[] = [];
  if (filters.kind === -1 || filters.kind === 0) {
    for (const event of data.events) {
      const issue = data.issues.find((row) => row.id === event.issueId);
      if (issue?.geoLevel === "global") continue;
      if (issue && !matchesScope(issue, filters.level, filters.place)) continue;
      if (!issue && (filters.place || filters.level !== "all")) continue;
      if (!textHit(filters.query, [event.title, "Meeting", issue?.title, issue?.city, issue?.state, issue?.country])) continue;
      drafts.push({
        point: eventPoint(data, event, issue),
        entry: {
          key: data.locations[`m${event.id}`]?.id ?? `m${event.id}`,
          name: event.title,
          kind: 0,
          issueId: issue?.id ?? null,
          href: issue ? problemHref(issue) : null,
          place: issue ? issue.city || issue.state || issue.country || "Meeting" : "Meeting",
        },
      });
    }
  }
  if (filters.kind === -1 || filters.kind === 1) {
    for (const issue of data.issues) {
      if (issue.geoLevel === "global" || !matchesScope(issue, filters.level, filters.place)) continue;
      if (!textHit(filters.query, [issue.title, issue.question, issue.category, issue.city, issue.state, issue.country, issue.placeLabel, issue.regionDetail])) continue;
      drafts.push({
        point: issueMapPoint(issue, data.locations),
        entry: {
          key: data.locations[`p${issue.id}`]?.id ?? `p${issue.id}`,
          name: issue.title,
          kind: 1,
          issueId: issue.id,
          href: problemHref(issue),
          place: issue.city || issue.state || issue.country || "Problem",
        },
      });
    }
  }
  if (filters.kind === -1 || filters.kind === 2) {
    if(filters.goals !== undefined) {
      for(const goal of filters.goals) {
        const issue=data.issues.find(row=>row.id===goal.primaryIssueId);
        if(goal.approval!=='approved'||!issue||issue.geoLevel==='global'||!matchesScope(issue,filters.level,filters.place))continue;
        if(!textHit(filters.query,[goal.title,goal.outcome,goal.metric,issue.title,issue.city,issue.state,issue.country]))continue;
        drafts.push({point:issueMapPoint(issue,data.locations),entry:{key:`g${goal.id}`,goalId:goal.id,name:goal.title,kind:2,issueId:issue.id,href:`/goals/${goal.id}`,place:issue.city||issue.state||issue.country||'Goal area'}});
      }
    } else
    for (const post of data.posts) {
      if (post.kind !== 3) continue;
      const target = data.plans[post.id]?.targets?.[0] ?? post.issueId;
      const issue = data.issues.find((row) => row.id === target);
      if (!issue || issue.geoLevel === "global" || !matchesScope(issue, filters.level, filters.place)) continue;
      if (!textHit(filters.query, [post.shortTitle, post.body, "Idea", issue.title, issue.city, issue.country])) continue;
      drafts.push({
        point: issueMapPoint(issue, data.locations),
        entry: {
          key: `i${post.id}`,
          name: ideaHeadline(post),
          kind: 2,
          issueId: issue.id,
          href: problemHref(issue),
          place: issue.country || "Idea",
        },
      });
    }
  }
  return drafts;
}

export function collectMapItems(data: Community, filters: MapFilters): MapItem[] {
  return collectDrafts(data, filters).flatMap((draft) =>
    draft.point ? [{ ...draft.entry, lat: draft.point.lat, lng: draft.point.lng }] : [],
  );
}

/** Same matches as the map, including country and other rows that have no coordinates to plot. */
export function collectListedItems(data: Community, filters: MapFilters): MapEntry[] {
  return collectDrafts(data, filters).map((draft) => draft.entry);
}

/** Global problems, plus the meetings and ideas on them. They are not drawn as pins. */
export function collectWorldwideItems(data: Community, filters: Pick<MapFilters, "kind" | "query" | "goals">): MapEntry[] {
  const items: MapEntry[] = [];
  const globals = data.issues.filter((issue) => issue.geoLevel === "global");
  const problemHit = (issue: Issue) =>
    textHit(filters.query, [issue.title, issue.question, issue.category, issue.summary, issue.placeLabel]);
  for (const issue of globals) {
    const showProblem = (filters.kind === -1 || filters.kind === 1) && problemHit(issue);
    if (showProblem) {
      items.push({
        key: `world-p-${issue.id}`,
        name: issue.title,
        kind: 1,
        issueId: issue.id,
        href: problemHref(issue),
        place: "Global",
      });
    }
    if (filters.kind === -1 || filters.kind === 0) {
      for (const event of data.events) {
        if (event.issueId !== issue.id) continue;
        if (!showProblem && !textHit(filters.query, [event.title, event.agenda, "Meeting", issue.title])) continue;
        items.push({
          key: `world-m-${event.id}`,
          name: event.title,
          kind: 0,
          issueId: issue.id,
          href: problemHref(issue),
          place: "Global",
        });
      }
    }
    if (filters.kind === -1 || filters.kind === 2) {
      if(filters.goals!==undefined) {
        for(const goal of filters.goals) {
          if(goal.approval!=='approved'||goal.primaryIssueId!==issue.id)continue;
          if(!showProblem&&!textHit(filters.query,[goal.title,goal.outcome,'Goal',issue.title]))continue;
          items.push({key:`world-g-${goal.id}`,goalId:goal.id,name:goal.title,kind:2,issueId:issue.id,href:`/goals/${goal.id}`,place:'Global'});
        }
      } else
      for (const post of data.posts) {
        if (post.kind !== 3) continue;
        const target = data.plans[post.id]?.targets?.[0] ?? post.issueId;
        if (target !== issue.id) continue;
        if (!showProblem && !textHit(filters.query, [post.shortTitle, post.body, "Idea", issue.title])) continue;
        items.push({
          key: `world-i-${post.id}`,
          name: ideaHeadline(post),
          kind: 2,
          issueId: issue.id,
          href: problemHref(issue),
          place: "Global",
        });
      }
    }
  }
  const order = { 1: 0, 0: 1, 2: 2 };
  return items.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
}

export function issueInMapFilters(issue: Community["issues"][number], data: Community, filters: MapFilters) {
  if (!matchesScope(issue, filters.level, filters.place)) return false;
  if (filters.kind === 0 && !data.events.some((event) => event.issueId === issue.id)) return false;
  if(filters.kind===2&&filters.goals!==undefined)return filters.goals.some(goal=>goal.approval==='approved'&&(goal.primaryIssueId===issue.id||goal.relatedIssueIds.includes(issue.id))&&textHit(filters.query,[goal.title,goal.outcome,issue.title,issue.city,issue.state,issue.country]));
  if (filters.kind === 2 && !data.posts.some((post) => post.kind === 3 && ((data.plans[post.id]?.targets ?? [post.issueId]).includes(issue.id)))) return false;
  return textHit(filters.query, [issue.title, issue.question, issue.category, issue.summary, issue.city, issue.state, issue.country]);
}
