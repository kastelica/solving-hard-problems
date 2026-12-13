import { ideaHeadline } from "./idea-title";
import type { Community, Post, UserState } from "./types";

export type UpdateKind = "idea" | "question" | "comment" | "meeting" | "reply";

export type UpdateItem = {
  key: string;
  kind: UpdateKind;
  issueId: number;
  sourceId: number;
  title: string;
  author: string | null;
  at: number | null;
  body: string;
  href: string;
  unread: boolean;
};

const LABELS: Record<UpdateKind, string> = {
  idea: "Idea",
  question: "Question",
  comment: "Comment",
  meeting: "Meeting",
  reply: "Reply",
};

export function updateLabel(kind: UpdateKind) {
  return LABELS[kind];
}

export function relativeTime(at: number, now = Date.now()) {
  const seconds = Math.max(0, now - at) / 1000;
  if (seconds < 45) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function updateByline(author: string | null, at: number | null, now = Date.now()) {
  const time = at == null || Number.isNaN(at) ? "" : relativeTime(at, now);
  return [author?.trim(), time].filter(Boolean).join(" · ");
}

function stamp(value: string | null | undefined) {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

function seededPost(data: Community, post: Post) {
  if (post.example) return true;
  const meta = data.chatMeta[post.id];
  if (meta?.example) return true;
  if (post.kind === 3 && data.plans[post.id]?.sample) return true;
  return false;
}

function postKind(data: Community, post: Post): UpdateKind {
  if (post.kind === 3) return "idea";
  const meta = data.chatMeta[post.id];
  if (meta?.parentId != null) return "reply";
  if (meta?.type === "Question") return "question";
  return "comment";
}

export function listUpdates(data: Community, user: UserState): UpdateItem[] {
  const issues = new Map(data.issues.map((issue) => [issue.id, issue]));
  const seenEvents = user.seenEvents ?? -1;
  const items: UpdateItem[] = [];

  for (const post of data.posts) {
    if (seededPost(data, post)) continue;
    const issue = issues.get(post.issueId);
    const kind = postKind(data, post);
    const at = stamp(post.createdAt);
    items.push({
      key: `post-${post.id}`,
      kind,
      issueId: post.issueId,
      sourceId: post.id,
      title: issue?.title || "Problem",
      author: post.author?.trim() || null,
      at,
      body: kind === "idea" ? ideaHeadline(post) : post.body.replace(/\s+/g, " ").trim(),
      href: kind === "idea" ? `/ideas?idea=${post.id}` : `/chat?room=${post.issueId}&jump=${post.id}`,
      unread: post.id > (user.seen[post.issueId] ?? -1),
    });
  }

  for (const event of data.events) {
    if (event.illustrative) continue;
    const issue = issues.get(event.issueId);
    const at = stamp(event.createdAt);
    items.push({
      key: `event-${event.id}`,
      kind: "meeting",
      issueId: event.issueId,
      sourceId: event.id,
      title: issue?.title || "Problem",
      author: null,
      at,
      body: (event.agenda || event.title).replace(/\s+/g, " ").trim(),
      href: `/meetings?event=${event.id}`,
      unread: event.id > seenEvents,
    });
  }

  items.sort((a, b) => {
    if (a.at != null && b.at != null && a.at !== b.at) return b.at - a.at;
    if (a.at != null) return -1;
    if (b.at != null) return 1;
    const meeting = Number(a.kind === "meeting") - Number(b.kind === "meeting");
    if (meeting) return meeting;
    return b.sourceId - a.sourceId;
  });

  return items;
}

export function unreadUpdateCount(data: Community, user: UserState) {
  return listUpdates(data, user).reduce((count, item) => count + (item.unread ? 1 : 0), 0);
}
