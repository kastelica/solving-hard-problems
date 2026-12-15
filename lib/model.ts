import { categoryName } from "./categories";
import rawCommunity from "@/data/community.json";
import rawScenes from "@/data/scenes.json";
import { normalizeGeo } from "./geo";
import type { ChatMeta, Community, Edge, EventRec, Issue, MessageType, Plan, Post } from "./types";

export const STAGES = ["Idea", "Researching", "Pilot", "Evaluating", "Complete"] as const;
export const TRACKING = ["Inbox", "Exploring", "Working on", "Watching"] as const;
export const FORMATS = ["Town hall", "Working group", "Expert panel", "AI roundtable"] as const;
export const KINDS = ["Discussion", "Research", "Debate", "Idea", "Action", "Outcome"] as const;
export const MESSAGE_TYPES: MessageType[] = ["Message", "Question", "Evidence", "Concern", "Action"];
export const KIND_FOR: Record<MessageType, number> = {
  Message: 0,
  Question: 0,
  Evidence: 1,
  Concern: 2,
  Action: 4,
};
export const PROMPTS: Record<MessageType, string> = {
  Message: "Share a thought or experience…",
  Question: "What do we still need to find out?",
  Evidence: "What does the evidence show? Include a source.",
  Concern: "Who might be affected, and how?",
  Action: "What could someone do next?",
};
export const PROBLEM_SCOPES = ["All problems", "Saved", "Local", "San Diego", "California", "National", "Global", "Topic only"] as const;

type Raw = {
  issues: Issue[];
  posts: Post[];
  plans: Record<string, Plan>;
  edges: Edge[];
  events: EventRec[];
  locations: Record<string, Community["locations"][string]>;
  chatMeta: Record<string, Partial<ChatMeta> & { postId: number; type: MessageType }>;
};

function numRecord<T>(input: Record<string, T>): Record<number, T> {
  const out: Record<number, T> = {};
  for (const [key, value] of Object.entries(input)) out[Number(key)] = value;
  return out;
}

export function normalizeCommunity(input: Raw): Community {
  const chatMeta: Record<number, ChatMeta> = {};
  for (const [key, value] of Object.entries(input.chatMeta)) {
    chatMeta[Number(key)] = {
      postId: value.postId,
      type: value.type,
      resolved: !!value.resolved,
      example: value.example !== false,
      parentId: value.parentId ?? null,
      placeId: value.placeId ?? null,
      placeLabel: value.placeLabel ?? null,
    };
  }
  const plans = numRecord(input.plans);
  for (const plan of Object.values(plans)) {
    plan.notes = Array.isArray(plan.notes) ? plan.notes : [];
    plan.targets = plan.targets ?? [];
    plan.sources = plan.sources ?? [];
    plan.parentId = plan.parentId ?? null;
    plan.sourcePostId = plan.sourcePostId ?? null;
    plan.metric = plan.metric ?? null;
    plan.risk = plan.risk ?? null;
  }
  return {
    issues: input.issues.map(presentIssue),
    posts: input.posts,
    plans,
    edges: input.edges,
    events: input.events,
    locations: input.locations,
    chatMeta,
    voteTallies: {},
    priorities: {},
  };
}

export function sampleCommunity(): Community {
  return normalizeCommunity(structuredClone(rawCommunity) as unknown as Raw);
}

export function presentIssue(issue: Issue): Issue {
  const rank = issue.featuredRank == null ? null : Number(issue.featuredRank);
  const geo = normalizeGeo(issue);
  return {
    ...issue,
    ...geo,
    category: categoryName(issue.category),
    imageUrl: issue.imageUrl ?? null,
    imageAlt: issue.imageAlt ?? null,
    imageCredit: issue.imageCredit ?? null,
    imageLicense: issue.imageLicense ?? null,
    imageSourceUrl: issue.imageSourceUrl ?? null,
    imageProvider: issue.imageProvider ?? null,
    featured: issue.featured === true,
    featuredRank: rank != null && Number.isFinite(rank) ? rank : null,
  };
}

export function compareIssues(a: Issue, b: Issue) {
  if (a.featured !== b.featured) return a.featured ? -1 : 1;
  const rank = (item: Issue) => (item.featuredRank == null ? Number.MAX_SAFE_INTEGER : item.featuredRank);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const photo = (item: Issue) => (item.imageUrl ? 1 : 0);
  if (photo(a) !== photo(b)) return photo(b) - photo(a);
  if (b.urgency !== a.urgency) return b.urgency - a.urgency;
  return a.id - b.id;
}

export function presentCommunity(data: Community): Community {
  return {
    ...data,
    issues: data.issues.map(presentIssue),
    voteTallies: data.voteTallies ?? {},
    priorities: data.priorities ?? {},
    events: (data.events ?? []).map((event) => ({ ...event, ideaPostId: event.ideaPostId ?? null })),
  };
}

export function featuredIssues(issues: Issue[]) {
  return issues
    .filter((issue) => issue.featured)
    .sort((a, b) => {
      const rank = (item: Issue) => (item.featuredRank == null ? Number.MAX_SAFE_INTEGER : item.featuredRank);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (b.urgency !== a.urgency) return b.urgency - a.urgency;
      return a.id - b.id;
    })
    .slice(0, 6);
}

export function emptyCommunity(): Community {
  return { issues: [], posts: [], plans: {}, edges: [], events: [], locations: {}, chatMeta: {}, voteTallies: {}, priorities: {} };
}

const scenes = rawScenes as Record<string, string>;
export function sceneFor(id: number) {
  return scenes[String(id)] ?? "";
}

export function eventWhen(event: EventRec, now = new Date()) {
  if (event.startsAt) return new Date(event.startsAt);
  const date = new Date(now);
  date.setDate(date.getDate() + event.dayOffset);
  date.setHours(event.hour, event.minute ?? 0, 0, 0);
  return date;
}

export function miles(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function issueLinks(edges: Edge[], id: number) {
  const byOther = new Map<number, { other: number; reason: string }>();
  for (const edge of edges) {
    if (edge.from !== id && edge.to !== id) continue;
    const other = edge.from === id ? edge.to : edge.from;
    if (other === id) continue;
    const reason = edge.reason?.trim() ?? "";
    const existing = byOther.get(other);
    if (!existing) {
      byOther.set(other, { other, reason });
      continue;
    }
    if (reason && reason !== existing.reason && !existing.reason.includes(reason)) {
      existing.reason = existing.reason ? `${existing.reason} · ${reason}` : reason;
    }
  }
  return [...byOther.values()];
}

export function ideasFor(data: Community, issueId: number) {
  return data.posts.filter(
    (post) => post.kind === 3 && (data.plans[post.id]?.targets ?? [post.issueId]).includes(issueId),
  );
}

export function roomPosts(data: Community, issueId: number, parent: number | null = null) {
  return data.posts.filter((post) => {
    if (post.issueId !== issueId || post.kind === 3) return false;
    const meta = data.chatMeta[post.id];
    const owner = meta?.parentId ?? null;
    return parent === null ? owner === null : post.id === parent || owner === parent;
  });
}

export function openQuestions(data: Community, issueId?: number) {
  return data.posts.filter((post) => {
    const meta = data.chatMeta[post.id];
    if (!meta || meta.type !== "Question" || meta.resolved) return false;
    return issueId === undefined || post.issueId === issueId;
  });
}

export function upcomingEvents(data: Community, now = new Date()) {
  return data.events
    .filter((event) => eventWhen(event, now).getTime() > now.getTime())
    .sort((a, b) => eventWhen(a, now).getTime() - eventWhen(b, now).getTime());
}

export function nextId(rows: { id: number }[]) {
  return rows.reduce((max, row) => Math.max(max, row.id), -1) + 1;
}

export function monogram(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

export function formatWhen(date: Date, options: Intl.DateTimeFormatOptions) {
  return date.toLocaleString("en-US", options);
}

export function clip(text: string, length = 72) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}
