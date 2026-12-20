import { unstable_cache } from "next/cache";
import { PUBLIC_DIRECTORY_TAG } from "./revalidate-public";
import { geoBadge } from "./geo";
import {
  directoryTitle,
  findTopic,
  hrefWith,
  issueInPlace,
  issueInTopic,
  parsePlaceQuery,
  placeQuery,
  placeTree,
  resolvePlace,
  topicTree,
  type BrowsePlace,
  type PlaceTree,
  type TopicNode,
} from "./browse";
import { ideaCardModel, type IdeaCardModel } from "./idea-card";
import { clip, compareIssues, eventWhen, formatWhen, openQuestions, upcomingEvents } from "./model";
import { problemHref } from "./places";
import { loadCommunity } from "./repository";
import type { Community, Issue } from "./types";

export const DIRECTORY_REVALIDATE = 60;

export const loadDirectory = unstable_cache(
  async () => (await loadCommunity()).data,
  ["shp-public-directory"],
  { revalidate: DIRECTORY_REVALIDATE, tags: [PUBLIC_DIRECTORY_TAG] },
);

export type Crumb = { label: string; href?: string };
export type DirectoryRow = { href: string; label: string; note?: string; idea?: IdeaCardModel };
export type CountedLink = { href: string; label: string; count: number };

export type BrowseModel = {
  title: string;
  description: string;
  crumbs: Crumb[];
  heading: string;
  summary: string;
  filter: { label: string; href: string; clearHref: string } | null;
  widen: { label: string; href: string } | null;
  children: { title: string; items: CountedLink[] } | null;
  topics: TopicNode[] | null;
  tree: PlaceTree | null;
  sections: { title: string; items: DirectoryRow[] }[];
};

function on(value: string | undefined) {
  return value === "1" || value === "true";
}

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function tally(counts: { problems: number; ideas: number; meetings: number; questions: number; rooms: number }, prefix?: string) {
  const parts = [
    counts.problems ? plural(counts.problems, "problem") : "",
    counts.ideas ? plural(counts.ideas, "idea") : "",
    counts.meetings ? plural(counts.meetings, "upcoming meeting") : "",
    counts.questions ? plural(counts.questions, "question") : "",
    counts.rooms ? plural(counts.rooms, "chat room") : "",
  ].filter(Boolean);
  if (!parts.length) return "";
  const line = parts.join(" · ");
  return prefix ? `${prefix} · ${line}` : line;
}

function activity(data: Community, issues: Issue[], showGeo: boolean) {
  const ids = new Set(issues.map((issue) => issue.id));
  const problems = [...issues].sort(compareIssues);
  const ideas = data.posts.filter((post) => {
    if (post.kind !== 3) return false;
    const plan = data.plans[post.id];
    const targets = plan?.targets?.length ? plan.targets : [post.issueId];
    return targets.some((id) => ids.has(id));
  });
  const meetings = upcomingEvents(data).filter((event) => ids.has(event.issueId));
  const questions = openQuestions(data)
    .filter((post) => ids.has(post.issueId))
    .sort((a, b) => b.id - a.id);
  const rooms = problems.filter((issue) => data.posts.some((post) => post.issueId === issue.id && post.kind !== 3));
  const sections: BrowseModel["sections"] = [];
  if (problems.length) {
    sections.push({
      title: "Problems",
      items: problems.map((issue) => ({
        href: problemHref(issue),
        label: issue.title,
        note: showGeo ? geoBadge(issue) : `Urgency ${issue.urgency}/5`,
      })),
    });
  }
  if (ideas.length) {
    sections.push({
      title: "Ideas",
      items: ideas.map((post) => {
        const card = ideaCardModel(post, data.issues, data.plans[post.id]);
        return { href: `/ideas?idea=${post.id}`, label: card.headline, note: card.detail || undefined, idea: card };
      }),
    });
  }
  if (meetings.length) {
    sections.push({
      title: "Upcoming meetings",
      items: meetings.map((event) => ({
        href: `/meetings?event=${event.id}`,
        label: `${formatWhen(eventWhen(event), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(event.startsAt ? { timeZone: "America/Los_Angeles" } : {}) })} · ${event.title}`,
      })),
    });
  }
  if (rooms.length) {
    sections.push({
      title: "Chat rooms",
      items: rooms.map((issue) => ({ href: `/chat?room=${issue.id}`, label: issue.title })),
    });
  }
  if (questions.length) {
    sections.push({
      title: "Recent questions",
      items: questions.map((post) => ({
        href: `/chat?room=${post.issueId}&jump=${post.id}`,
        label: clip(post.body, 160),
        note: data.issues.find((issue) => issue.id === post.issueId)?.title,
      })),
    });
  }
  return {
    sections,
    counts: { problems: problems.length, ideas: ideas.length, meetings: meetings.length, questions: questions.length, rooms: rooms.length },
  };
}

function placeCrumbs(place: BrowsePlace, topicSlug?: string): Crumb[] {
  const query = { topic: topicSlug };
  const crumbs: Crumb[] = [{ label: "Places", href: "/places" }];
  if (place.level === "global") {
    crumbs.push({ label: "Global" });
    return crumbs;
  }
  const countryHref = `/places/${place.href.split("/")[2]}`;
  crumbs.push({
    label: place.country || place.label,
    href: place.level === "country" ? undefined : hrefWith(countryHref, query),
  });
  if (place.level === "state" || place.level === "city") {
    crumbs.push({
      label: place.state || place.label,
      href: place.level === "state" ? undefined : hrefWith(place.href.split("/").slice(0, 4).join("/"), query),
    });
  }
  if (place.level === "city") crumbs.push({ label: place.label });
  return crumbs;
}

export async function topicsIndexModel(): Promise<BrowseModel> {
  const data = await loadDirectory();
  const topics = topicTree(data.issues);
  const summary = `${plural(data.issues.length, "published problem")} across ${plural(topics.length, "category", "categories")}.`;
  return {
    title: directoryTitle({ index: "topics" }),
    description: summary,
    crumbs: [],
    heading: "Topics",
    summary,
    filter: null,
    widen: null,
    children: null,
    topics,
    tree: null,
    sections: [],
  };
}

export async function topicPageModel(category: string, query: { place?: string; cities?: string }): Promise<BrowseModel | null> {
  const data = await loadDirectory();
  const topic = findTopic(data.issues, category);
  if (!topic) return null;
  const placeRaw = query.place?.trim() ?? "";
  const place = placeRaw ? parsePlaceQuery(placeRaw, data.issues) : null;
  if (placeRaw && !place) return null;
  const includeCities = place?.level === "state" && on(query.cities);
  const matched = data.issues.filter((issue) => issueInTopic(issue, topic.slug) && (!place || issueInPlace(issue, place, includeCities)));
  const { sections, counts } = activity(data, matched, !place || includeCities);
  const summary = tally(counts, includeCities ? "Including cities" : undefined) || (place ? "Nothing published matches this filter." : "Nothing published in this topic yet.");
  const cityIssues = place?.level === "state" ? data.issues.filter((issue) => issue.geoLevel === "city" && issueInPlace(issue, place, true) && issueInTopic(issue, topic.slug)) : [];
  const children = place ? childLinks(placeTree(data.issues), place, data.issues, topic.slug) : null;
  return {
    title: directoryTitle({ topic: topic.label, place }),
    description: summary,
    crumbs: [
      { label: "Topics", href: "/topics" },
      { label: topic.label },
    ],
    heading: topic.label,
    summary,
    filter: place
      ? {
          label: place.label,
          href: hrefWith(place.href, { topic: topic.slug, cities: includeCities ? "1" : null }),
          clearHref: topic.href,
        }
      : null,
    widen:
      place?.level === "state" && cityIssues.length
        ? {
            label: includeCities ? "State only" : "Include cities in this state",
            href: hrefWith(`/topics/${topic.slug}`, { place: placeQuery(place), cities: includeCities ? null : "1" }),
          }
        : null,
    children,
    topics: null,
    tree: null,
    sections,
  };
}

export async function placesIndexModel(): Promise<BrowseModel> {
  const data = await loadDirectory();
  const summary = `${plural(data.issues.length, "published problem")}. Counts are problems at that level.`;
  return {
    title: directoryTitle({ index: "places" }),
    description: summary,
    crumbs: [],
    heading: "Places",
    summary,
    filter: null,
    widen: null,
    children: null,
    topics: null,
    tree: placeTree(data.issues),
    sections: [],
  };
}

export async function placePageModel(segments: string[], query: { topic?: string; cities?: string }): Promise<BrowseModel | null> {
  if (!segments.length) return placesIndexModel();
  const data = await loadDirectory();
  const place = resolvePlace(segments, data.issues);
  if (!place) return null;
  const topicRaw = query.topic?.trim() ?? "";
  const topic = topicRaw ? findTopic(data.issues, topicRaw) : null;
  if (topicRaw && !topic) return null;
  const includeCities = place.level === "state" && on(query.cities);
  const matched = data.issues.filter((issue) => issueInPlace(issue, place, includeCities) && (!topic || issueInTopic(issue, topic.slug)));
  const { sections, counts } = activity(data, matched, includeCities);
  const tree = placeTree(data.issues);
  const children = childLinks(tree, place, data.issues, topic?.slug);
  const cityIssues = place.level === "state" ? data.issues.filter((issue) => issue.geoLevel === "city" && issueInPlace(issue, place, true) && (!topic || issueInTopic(issue, topic.slug))) : [];
  const empty =
    place.level === "state" && !includeCities
      ? "No problems filed at the state level."
      : place.level === "country"
        ? "No problems filed at the country level."
        : "Nothing published here yet.";
  const summary = tally(counts, includeCities ? "Including cities" : undefined) || (topic ? "Nothing published matches this filter." : empty);
  return {
    title: directoryTitle({ topic: topic?.label, place }),
    description: summary,
    crumbs: placeCrumbs(place, topic?.slug),
    heading: place.label,
    summary,
    filter: topic
      ? {
          label: topic.label,
          href: hrefWith(topic.href, { place: placeQuery(place), cities: includeCities ? "1" : null }),
          clearHref: hrefWith(place.href, { cities: includeCities ? "1" : null }),
        }
      : null,
    widen:
      place.level === "state" && cityIssues.length
        ? {
            label: includeCities ? "State only" : "Include cities in this state",
            href: hrefWith(place.href, { topic: topic?.slug, cities: includeCities ? null : "1" }),
          }
        : null,
    children,
    topics: null,
    tree: null,
    sections,
  };
}

function childLinks(tree: PlaceTree, place: BrowsePlace, issues: Issue[], topicSlug?: string): BrowseModel["children"] {
  if (place.level === "country") {
    const country = tree.countries.find((item) => item.place.href === place.href);
    const items = (country?.states ?? []).flatMap((state) => {
      const relevant = issues.filter((issue) => (issueInPlace(issue, state.place, false) || issueInPlace(issue, state.place, true)) && (!topicSlug || issueInTopic(issue, topicSlug)));
      if (!relevant.length) return [];
      return [{ href: hrefWith(state.place.href, { topic: topicSlug }), label: state.place.label, count: relevant.filter((issue) => issue.geoLevel === "state").length }];
    });
    return items.length ? { title: "States", items } : null;
  }
  if (place.level === "state") {
    const country = tree.countries.find((item) => item.place.country === place.country);
    const state = country?.states.find((item) => item.place.href === place.href);
    const items = (state?.cities ?? []).flatMap((city) => {
      const count = issues.filter((issue) => issueInPlace(issue, city.place) && (!topicSlug || issueInTopic(issue, topicSlug))).length;
      if (!count) return [];
      return [{ href: hrefWith(city.place.href, { topic: topicSlug }), label: city.place.label, count }];
    });
    return items.length ? { title: "Cities", items } : null;
  }
  return null;
}
