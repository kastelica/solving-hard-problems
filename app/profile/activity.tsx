"use client";

import Link from "next/link";
import { useCommunity } from "@/lib/store";

export function ProfileActivity() {
  const { data, user, ready } = useCommunity();
  if (!ready) return <p className="hint">Loading your activity…</p>;
  const supported = Object.entries(user.votes).filter(([, choice]) => choice === "Support").map(([id]) => Number(id));
  const problems = unique(
    supported
      .map((id) => data.posts.find((post) => post.id === id))
      .filter((post) => post && post.kind !== 3)
      .map((post) => data.issues.find((issue) => issue.id === post!.issueId))
      .filter((issue): issue is NonNullable<typeof issue> => Boolean(issue)),
  );
  const plans = supported
    .map((id) => data.posts.find((post) => post.id === id && post.kind === 3))
    .filter((post): post is NonNullable<typeof post> => Boolean(post));
  const meetings = user.rsvp.map((id) => data.events.find((event) => event.id === id)).filter((event): event is NonNullable<typeof event> => Boolean(event));

  return (
    <div className="activityGrid">
      <Activity title="Upvoted problems" empty="Support a note on a problem and it will show up here.">
        {problems.map((issue) => (
          <Link key={issue.id} href={`/problems/${issue.id}`}>
            {issue.title}
          </Link>
        ))}
      </Activity>
      <Activity title="Plans" empty="Support an idea and it will show up here.">
        {plans.map((post) => (
          <Link key={post.id} href={`/ideas`}>
            {post.body}
          </Link>
        ))}
      </Activity>
      <Activity title="RSVPs" empty="RSVP to a meeting to keep it on this list.">
        {meetings.map((event) => (
          <Link key={event.id} href={`/meetings?event=${event.id}`}>
            {event.title}
          </Link>
        ))}
      </Activity>
      <Activity title="Pledges" empty="A pledge from Help Us Out will show up here.">
        {user.pledge ? (
          <p>
            ${user.pledge.amount.toFixed(2)} {user.pledge.monthly ? "monthly" : "one time"}
          </p>
        ) : null}
      </Activity>
    </div>
  );
}

function unique<T extends { id: number }>(rows: T[]) {
  const seen = new Set<number>();
  return rows.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)));
}

function Activity({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section>
      <h2>{title}</h2>
      {items.length ? <div className="activityList">{children}</div> : <p className="hint">{empty}</p>}
    </section>
  );
}
