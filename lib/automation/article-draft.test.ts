import test from "node:test";
import assert from "node:assert/strict";
import { draftIssueRow, httpsUrls, mergedNotes, mergedSourceUrls, newsDraftCommit, recordNewsDraft } from "./article-draft";
import type { ArticleProposal } from "./article-review";

const proposal: ArticleProposal = { title: "Drinking water is unsafe", question: "How can residents get safe drinking water?", summary: "Unsafe water remains in use while repairs are unfunded.", category: "Environment", whyNow: "Repairs are unfunded.", rootCauses: "", geoLevel: "state", city: null, state: "California", country: "United States", sourceUrl: "https://example.org/water", sourceTitle: "Water report" };

test("news drafts are always drafts and require a real source link", () => {
  const row = draftIssueRow({ proposal: { ...proposal, sourceUrl: "http://example.org/no" }, slug: "water", sources: [{ url: "https://example.org/water" }], note: "Drafted for review.", key: "react:1" });
  assert.equal(row.status, "draft");
  assert.deepEqual(row.source_urls, ["https://example.org/water"]);
  assert.equal(row.geo_level, "state");
  assert.equal(row.city, null);
  assert.equal(newsDraftCommit("problem", { draft: true }), true);
  assert.equal(newsDraftCommit("problem", {}), false);
  assert.equal(newsDraftCommit("chat", { draft: true }), false);
  assert.deepEqual(mergedSourceUrls(["https://example.org/water"], ["https://example.org/water", "https://example.org/more"]), ["https://example.org/water", "https://example.org/more"]);
  assert.equal(mergedNotes("Existing note", "Existing note"), "Existing note");
  assert.deepEqual(httpsUrls(["http://no", "https://yes"]), ["https://yes"]);
});

test("recording a news problem writes a draft issue and no public post", async () => {
  const tables: Record<string, Record<string, unknown>[]> = { issues: [], automation_items: [], posts: [] };
  const db = { from(table: string) { const query = { eq: () => query, neq: () => query, gte: () => query, select: () => query, order: () => query, limit: () => query, maybeSingle: async () => ({ data: table === "automation_items" ? null : null, error: null }), single: async () => ({ data: { id: table === "issues" ? 44 : "item-1", daily_limit: 10 }, error: null }), insert(row: Record<string, unknown>) { tables[table].push(row); return query; }, update(row: Record<string, unknown>) { tables[table].push({ update: row }); return query; }, then: undefined as unknown }; return query; } };
  const saved = await recordNewsDraft(db, { runId: "run-1", kind: "problem", key: "react:1", enforceLimit: false, targetId: "state|california", sources: [{ url: proposal.sourceUrl, title: proposal.sourceTitle }], payload: { ...proposal, draft: true, slug: "water-1" } });
  assert.equal(saved.created, true);
  assert.equal(tables.issues[0].status, "draft");
  assert.equal(tables.automation_items[0].status, "draft");
  assert.equal(tables.automation_items[0].kind, "problem");
  assert.equal(tables.posts.length, 0);
});

test("attaching to a published problem waits for an explicit apply, and a draft receives the link", async () => {
  const writes: { table: string; row: Record<string, unknown> }[] = [];
  function dbFor(issue: Record<string, unknown>) {
    return { from(table: string) { const query = { eq: () => query, select: () => query, maybeSingle: async () => ({ data: table === "issues" ? issue : table === "automation_items" ? null : null, error: null }), single: async () => ({ data: { id: "item" }, error: null }), insert(row: Record<string, unknown>) { writes.push({ table, row }); return query; }, update(row: Record<string, unknown>) { writes.push({ table, row: { update: row } }); return query; } }; return query; } };
  }
  await recordNewsDraft(dbFor({ id: 5, status: "published", source_urls: [], curation_notes: null, illustrative: false }), { runId: "run", kind: "research_update", key: "react:2", targetId: null, sources: [{ url: "https://example.org/water" }], payload: { draft: true, attach: true, applySource: false, issueId: 5, sourceUrl: "https://example.org/water", note: "Hold this source." } });
  assert.equal(writes.some(write => write.table === "issues"), false);
  assert.equal(writes.some(write => write.table === "posts"), false);
  writes.length = 0;
  await recordNewsDraft(dbFor({ id: 6, status: "draft", source_urls: ["https://example.org/old"], curation_notes: "Earlier note", illustrative: false }), { runId: "run", kind: "research_update", key: "react:3", targetId: null, sources: [{ url: "https://example.org/new" }], payload: { draft: true, attach: true, applySource: true, issueId: 6, sourceUrl: "https://example.org/new", note: "Added to the draft." } });
  const update = writes.find(write => write.table === "issues")?.row.update as { source_urls: string[]; curation_notes: string };
  assert.deepEqual(update.source_urls, ["https://example.org/old", "https://example.org/new"]);
  assert.match(update.curation_notes, /Earlier note/);
  assert.match(update.curation_notes, /Added to the draft/);
  assert.equal(writes.some(write => write.table === "posts"), false);
});
