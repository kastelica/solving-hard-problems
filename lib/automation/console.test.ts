import test from "node:test";
import assert from "node:assert/strict";
import { consoleState, reviewFailure, waitingReason } from "./console";
import { previewNewsArticle } from "./preview";
import { brainDashboard } from "./brain-admin";

const now = Date.parse("2026-12-14T18:00:00Z");
type PreviewDependencies = NonNullable<Parameters<typeof previewNewsArticle>[1]>;
const base = { enabled: true, lockUntil: null, pending: 167, remaining: 10, news: true, community: true, now };
test("the console distinguishes a collected queue from an active or completed worker", () => {
  assert.match(consoleState({ ...base, enabled: false }).description, /167 queued items are waiting, not being reviewed/);
  assert.equal(consoleState({ ...base, enabled: false }).canReview, false);
  assert.equal(consoleState({ ...base, lockUntil: new Date(now + 60_000).toISOString() }).mode, "working");
  assert.equal(consoleState({ ...base, lockUntil: new Date(now - 1).toISOString() }).mode, "ready");
  assert.equal(consoleState({ ...base, remaining: 0 }).mode, "limited");
  assert.equal(consoleState({ ...base, inspectionRemaining: 0 }).canReview, false);
  assert.equal(consoleState({ ...base, eligiblePending: 0 }).canReview, false);
  assert.equal(consoleState({ ...base, news: false, community: false }).canReview, false);
  assert.equal(consoleState({ ...base, lastRunStatus: "failed" }).mode, "attention");
  assert.equal(consoleState({ ...base, pending: 0 }).canReview, false);
  assert.match(consoleState(base).description, /Enabling publishing alone does not start a run/);
  assert.match(consoleState({ ...base, enabled: false, lockUntil: new Date(now + 1).toISOString() }).description, /current review may finish/);
});

test("waiting items explain the actual publishing or input blocker", () => {
  const waiting = { enabled: true, news: true, community: true, table: "news_articles", error: null };
  assert.match(waitingReason({ ...waiting, enabled: false }), /publishing is paused/);
  assert.match(waitingReason({ ...waiting, news: false }), /input is paused/);
  assert.match(waitingReason({ ...waiting, error: "The source was unavailable." }), /another attempt/);
  assert.match(waitingReason(waiting), /has not been assessed/);
});

test("a preview captures the real proposed action while publishing is paused, without writing any data", async () => {
  let commits = 0, loads = 0;
  const db = {} as ReturnType<PreviewDependencies["db"]>;
  const result = await previewNewsArticle("article-id", {
    db: () => db,
    load: async () => { loads++; return { settings: { enabled: false } } as Awaited<ReturnType<PreviewDependencies["load"]>>; },
    review: async (event, snapshot, actualDb, _signal, commit, reload, _dependencies, progress) => {
      await progress!("Checking original publisher evidence.");
      assert.equal(event.entity_id, "article-id"); assert.equal(snapshot.settings.enabled, false); assert.equal(actualDb, db);
      await reload();
      const captured = await commit("problem", "react:-1", { title: "Water is unsafe", summary: "A source-supported continuing water problem." }, [{ url: "https://example.org/report", title: "Original reporting", checkedAt: "now" }]);
      commits++; assert.equal(captured, "preview-only");
      return { action: "new_problem", reason: "Verified ongoing harm with no existing match.", itemId: captured, issueId: null, city: null, state: null, quote: null };
    },
  });
  assert.equal(loads, 2); assert.equal(commits, 1); assert.equal(result.writes, 0);
  assert.deepEqual(result.checks, ["Checking original publisher evidence."]);
  assert.equal(result.output?.kind, "problem"); assert.equal(result.output?.title, "Water is unsafe");
  assert.equal(result.output?.sources[0].url, "https://example.org/report");
});

test("a skipped preview is a visible decision rather than fake published output", async () => {
  const result = await previewNewsArticle("article-id", {
    db: () => ({}) as never, load: async () => ({}) as never,
    review: async () => ({ action: "ignore", reason: "The original article does not establish an ongoing civic problem.", itemId: null }),
  });
  assert.equal(result.output, null); assert.equal(result.action, "ignore"); assert.equal(result.writes, 0);
});

test("review errors offer actionable categories without returning credentials or raw provider messages", () => {
  const busy = reviewFailure(new Error("429 Too Many Requests sk-secret"));
  assert.equal(busy, "SHP AI is busy. Try again in a minute.");
  assert.doesNotMatch(busy, /allowance|sk-secret/);
  assert.match(reviewFailure(new Error("insufficient_quota")), /credit/);
  assert.match(reviewFailure(new Error("403 Forbidden Bearer secret-value")), /sign in/);
  assert.doesNotMatch(reviewFailure(new Error("403 Forbidden Bearer secret-value")), /secret-value/);
  for (const message of ["Abort timeout", "DNS ENOTFOUND private-host", "Structured output failed sk-secret"]) {
    const explanation = reviewFailure(new Error(message));
    assert.ok(explanation.length > 40); assert.doesNotMatch(explanation, /sk-secret|private-host/);
  }
});

function dashboardDb() {
  const queries: { table: string; filters: [string, unknown][] }[] = [];
  const event = { id: 1, entity_table: "news_articles", entity_id: "older-article", event_type: "insert", issue_id: null, status: "completed", decision: { action: "new_problem", reason: "Verified useful civic problem." }, error: null, item_id: "item", attempts: 1, last_seen_at: "2026-12-14T18:00:00Z" };
  const db = { from(table: string) {
    const entry = { table, filters: [] as [string, unknown][] }; queries.push(entry);
    let columns = "", head = false;
    const query = {
      select(value: string, options?: { head?: boolean }) { columns = value; head = Boolean(options?.head); return query; },
      eq(key: string, value: unknown) { entry.filters.push([key, value]); return query; },
      in(key: string, value: unknown) { entry.filters.push([`in:${key}`, value]); return query; },
      neq() { return query; }, gte() { return query; }, order() { return query; }, limit() { return query; }, single() { return query; },
      then(resolve: (value: unknown) => unknown) {
        if (head) return Promise.resolve(resolve({ data: null, count: 1, error: null }));
        const status = entry.filters.find(f => f[0] === "status")?.[1];
        const data = table === "automation_settings" ? { enabled: false, daily_limit: 10, news_enabled: true, reactive_enabled: true, lock_until: null }
          : table === "brain_events" ? status === "processing" ? [] : [event]
          : table === "news_sources" ? [{ id: "source", name: "Local newsroom", target_id: "city", enabled: true }]
          : table === "news_articles" ? entry.filters.some(f => f[0] === "in:id") ? [{ id: "older-article", title: "A real headline outside the latest forty articles", url: "https://example.org/older", source_id: "source" }] : []
          : table === "automation_targets" ? [{ id: "city", city: "San Diego", state: "California", country: "United States" }]
          : table === "automation_items" ? [{ id: "item", kind: "problem", status: "published", issue_id: 42, event_id: null, payload: { title: "The actual created problem" }, sources: [], created_at: "2026-12-14T18:00:00Z" }]
          : table === "issues" ? [{ id: 42, title: "The actual created problem", city: "San Diego", state: "California", country: "United States" }] : [];
        assert.ok(columns); return Promise.resolve(resolve({ data, count: table === "brain_events" ? 167 : 1, error: null }));
      },
    }; return query;
  } } as unknown as NonNullable<Parameters<typeof brainDashboard>[1]>;
  return { db, queries };
}

test("activity loads the actual headline even when it falls outside the latest imported articles", async () => {
  const { db } = dashboardDb(); const result = await brainDashboard({}, db);
  assert.equal(result.events[0].subject.title, "A real headline outside the latest forty articles");
  assert.equal(result.events[0].subject.sourceName, "Local newsroom");
  assert.equal(result.events[0].subject.place, "San Diego, California, United States");
  assert.equal(result.events[0].result?.href, "/problems/42");
  assert.equal(result.events[0].result?.label, "New problem");
});

test("activity filters query the database rather than filtering only the newest sixty rows", async () => {
  const { db, queries } = dashboardDb(); const result = await brainDashboard({ status: "pending" }, db);
  assert.equal(result.activityFilter, "pending"); assert.equal(result.eventTotal, 167);
  assert.ok(queries.find(q => q.table === "brain_events")?.filters.some(([key, value]) => key === "status" && value === "pending"));
});
