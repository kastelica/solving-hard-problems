import { ideaHeadline } from "./idea-title";
import type { Community } from "./types";
import type { GeoLevel } from "./geo";
import { matchesScope, problemHref, type PlaceChoice } from "./places";

export type MapKind = -1 | 0 | 1 | 2;

export type MapItem = {
  key: string;
  name: string;
  kind: 0 | 1 | 2;
  lat: number;
  lng: number;
  issueId: number | null;
  href: string | null;
  place: string;
};

export type MapFilters = {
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

export function collectMapItems(data: Community, filters: MapFilters): MapItem[] {
  const items: MapItem[] = [];
  if (filters.kind === -1 || filters.kind === 0) {
    for (const event of data.events) {
      const pin = data.locations[`m${event.id}`];
      const issue = data.issues.find((row) => row.id === event.issueId);
      if (!pin) continue;
      if (issue && !matchesScope(issue, filters.level, filters.place)) continue;
      if (!issue && (filters.place || filters.level !== "all")) continue;
      if (!textHit(filters.query, [event.title, "Meeting", issue?.title, issue?.city, issue?.state])) continue;
      items.push({
        key: pin.id,
        name: event.title,
        kind: 0,
        lat: pin.lat,
        lng: pin.lng,
        issueId: issue?.id ?? null,
        href: issue ? problemHref(issue) : null,
        place: issue ? issue.city || issue.state || issue.country || "Meeting" : "Meeting",
      });
    }
  }
  if (filters.kind === -1 || filters.kind === 1) {
    for (const issue of data.issues) {
      const pin = data.locations[`p${issue.id}`];
      if (!pin || !matchesScope(issue, filters.level, filters.place)) continue;
      if (!textHit(filters.query, [issue.title, issue.question, issue.category, issue.city, issue.state, issue.country, issue.placeLabel, issue.regionDetail])) continue;
      items.push({
        key: pin.id,
        name: issue.title,
        kind: 1,
        lat: pin.lat,
        lng: pin.lng,
        issueId: issue.id,
        href: problemHref(issue),
        place: issue.city || issue.state || issue.country || "Problem",
      });
    }
  }
  if (filters.kind === -1 || filters.kind === 2) {
    for (const post of data.posts) {
      if (post.kind !== 3) continue;
      const target = data.plans[post.id]?.targets?.[0] ?? post.issueId;
      const issue = data.issues.find((row) => row.id === target);
      const pin = data.locations[`p${target}`];
      if (!pin || (issue && !matchesScope(issue, filters.level, filters.place))) continue;
      if (!textHit(filters.query, [post.shortTitle, post.body, "Idea", issue?.title, issue?.city])) continue;
      items.push({
        key: `i${post.id}`,
        name: ideaHeadline(post),
        kind: 2,
        lat: pin.lat,
        lng: pin.lng,
        issueId: issue?.id ?? null,
        href: issue ? problemHref(issue) : null,
        place: "Idea",
      });
    }
  }
  return items;
}

export function issueInMapFilters(issue: Community["issues"][number], data: Community, filters: MapFilters) {
  if (!matchesScope(issue, filters.level, filters.place)) return false;
  if (filters.kind === 0 && !data.events.some((event) => event.issueId === issue.id)) return false;
  if (filters.kind === 2 && !data.posts.some((post) => post.kind === 3 && ((data.plans[post.id]?.targets ?? [post.issueId]).includes(issue.id)))) return false;
  return textHit(filters.query, [issue.title, issue.question, issue.category, issue.summary, issue.city, issue.state, issue.country]);
}
