import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { brainStructured } from "./research";
import { handleNews, type BrainEvent } from "./brain";
import { articleJudgeSchema, articleReadSchema, assessNews, matchNewsProblem, NEWS_CALLS_AFTER, NEWS_CALLS_BEFORE, newsAssessmentSchema, newsMatchSchema, newsModelCalls, newsProblemFailure, newsReviewReadiness, supportedNewsProblem } from "./news-review";
import { cnnDiscoveryFeed, resolveNewsPage } from "./news-source";
import type { Problem, Target } from "./policy";
import type { SourcePage } from "./web";

const signal = AbortSignal.timeout(60_000);
const quote = "Residents still face unsafe drinking water while repairs remain unfunded.";
const page: SourcePage = { url: "https://www.cnn.com/2026/12/14/us/water", title: "Residents still face unsafe drinking water", text: `${quote} California officials are considering options.`, html: "", checkedAt: new Date().toISOString() };
const target: Target = { id: "state|united states|california|", geo_level: "state", city: null, state: "California", country: "United States", enabled: true, requested: false, min_problems: 3, last_checked_at: null };
const assessment = { concreteProblem: true, ongoing: true, relevant: true, solvable: true, articleKind: "civic_problem" as const, placeClear: true, geoLevel: "state" as const, city: null, state: "California", country: "United States", tooVague: false, tooNarrow: false, topic: "drinking water safety", problem: "Unsafe drinking water", affected: "Residents", harm: "Unsafe water remains in use", reason: "Repairs are not funded and the unsafe water condition continues.", evidence: [{ url: page.url, quote }] };
const problem = (id: number, status = "published"): Problem => ({ id, title: "Drinking water is unsafe", question: "How can residents get safe drinking water?", summary: quote, category: "Environment", slug: "water", status, geo_level: "state", city: null, state: "California", country: "United States", source_urls: [], illustrative: false });
const feed = "https://news.google.com/rss/search?q=site%3Acnn.com%20when%3A14d&hl=en-US";

test("news needs continuing harm, a named affected group and exact publisher evidence", async () => {
  assert.equal(supportedNewsProblem(assessment, page), true);
  for (const change of [{ ongoing: false }, { concreteProblem: false }, { relevant: false }, { affected: "" }, { harm: "" }, { evidence: [] }, { evidence: [{ url: page.url, quote: "A fabricated quotation that does not occur in the actual source article." }] }]) {
    assert.equal(supportedNewsProblem({ ...assessment, ...change }, page), false);
  }
  const model: typeof brainStructured = async schema => schema.parse({ ...assessment, ongoing: false });
  assert.equal((await assessNews(page, target, signal, model)).supported, false);
  assert.match(newsProblemFailure({ ...assessment, ongoing: false }, page)!, /still ongoing/);
  assert.match(newsProblemFailure({ ...assessment, relevant: false }, page)!, /coverage area/);
  assert.match(newsProblemFailure({ ...assessment, evidence: [] }, page)!, /could not verify a supporting passage/);
  assert.doesNotMatch(newsProblemFailure({ ...assessment, evidence: [] }, page)!, /No verified ongoing civic problem/);
});

test("semantic matching reads every database batch, including drafts and broader scopes", async () => {
  const inventory = Array.from({ length: 161 }, (_, i) => problem(i + 1));
  inventory[160] = { ...problem(161, "draft"), geo_level: "country", state: null };
  let calls = 0;
  const model: typeof brainStructured = async (schema, prompt) => {
    calls++;
    const batch = JSON.parse(prompt.split("\nDatabase ")[1]) as Problem[];
    return schema.parse(batch.some(p => p.id === 161) ? { outcome: "existing", issueId: 161, reason: "An unpublished nationwide water brief already covers this condition." } : { outcome: "distinct", issueId: null, reason: "No matching problem appears in this database batch." });
  };
  const match = await matchNewsProblem(assessment, target, inventory, signal, model);
  assert.equal(calls, 3); assert.equal(match.issueId, 161);
});

test("duplicate ambiguity and invented IDs never allow a new problem", async () => {
  for (const answer of [{ outcome: "uncertain", issueId: null, reason: "The geographic scope is ambiguous and needs human review." }, { outcome: "existing", issueId: 999, reason: "This refers to a record not present in the database." }, { outcome: "distinct", issueId: 1, reason: "A contradictory result must not be trusted as distinct." }]) {
    const model: typeof brainStructured = async schema => schema.parse(answer);
    assert.equal((await matchNewsProblem(assessment, target, [problem(1)], signal, model)).outcome, "uncertain");
  }
});

test("CNN discovery accepts original publisher pages and rejects aggregator shells and lookalike hosts", async () => {
  assert.equal(cnnDiscoveryFeed(feed), true);
  assert.equal(cnnDiscoveryFeed("https://news.google.com.evil.example/rss/search?q=site:cnn.com"), false);
  const article = { url: "https://news.google.com/rss/articles/example", title: `${page.title} - CNN` };
  let searched = false;
  const resolved = await resolveNewsPage(article, feed, signal, {
    read: async () => ({ ...page, url: article.url, title: "Google News" }),
    search: async (_objective, _signal, hosts) => {
      searched = true; assert.deepEqual(hosts, ["cnn.com"]);
      return [{ ...page, url: "https://cnn.com.evil.example/story" }, { ...page, title: "A different story about sports results" }, page];
    },
  });
  assert.equal(searched, true); assert.equal(resolved?.url, page.url);
  assert.equal(await resolveNewsPage(article, feed, signal, { read: async () => ({ ...page, url: article.url }), search: async () => [] }), null);
  assert.equal(await resolveNewsPage(article, "https://example.org/feed", signal, { read: async () => { throw new Error("Must not read an unapproved aggregator"); }, search: async () => [] }), null);
});

test("manual review explains pause, active worker, allowance and empty queue", () => {
  const ready = { enabled: true, locked: false, remaining: 10, pending: 3 };
  assert.equal(newsReviewReadiness(ready), null);
  assert.match(newsReviewReadiness({ ...ready, enabled: false })!, /paused/);
  assert.match(newsReviewReadiness({ ...ready, locked: true })!, /already running/);
  assert.match(newsReviewReadiness({ ...ready, remaining: 0 })!, /allowance/);
  assert.match(newsReviewReadiness({ ...ready, pending: 0 })!, /no eligible pending/);
});

test("news review schemas have strict required structured outputs", async () => {
  const { zodSchema } = await import("ai");
  for (const schema of [newsAssessmentSchema, newsMatchSchema, articleJudgeSchema, articleReadSchema]) {
    const json = await zodSchema(schema as z.ZodType).jsonSchema;
    assert.deepEqual([...(json.required || [])].sort(), Object.keys(json.properties || {}).sort());
  }
  const read = JSON.stringify(await zodSchema(articleReadSchema).jsonSchema);
  for (const banned of ["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum"]) assert.equal(read.includes(banned), false, banned);
});

test("a news article makes one model call, and none when a cheap check already decides", () => {
  assert.equal(newsModelCalls({ readable: true, stale: false, strongDuplicate: false }), NEWS_CALLS_AFTER.newProblem);
  assert.equal(newsModelCalls({ readable: true, stale: false, strongDuplicate: true }), NEWS_CALLS_AFTER.strongDuplicate);
  assert.equal(newsModelCalls({ readable: false, stale: false, strongDuplicate: false }), 0);
  assert.equal(newsModelCalls({ readable: true, stale: true, strongDuplicate: false }), 0);
  assert.ok(NEWS_CALLS_BEFORE.worst > NEWS_CALLS_AFTER.worst);
  assert.ok(NEWS_CALLS_BEFORE.newProblem > NEWS_CALLS_AFTER.newProblem);
});

type Snapshot = Parameters<typeof handleNews>[1];
type Dependencies = NonNullable<Parameters<typeof handleNews>[6]>;
function harness(initial: Problem[], fresh: Problem[], judgment: { outcome: "new" | "attach" | "skip"; issueId: number | null } | null = null) {
  const article = { id: "article-1", source_id: "source-1", title: page.title, url: page.url, published_at: new Date().toISOString(), summary: "" };
  const snapshot = (problems: Problem[]) => ({ problems, targets: [target], history: [], posts: [], events: [] }) as unknown as Snapshot;
  const db = { from: (table: string) => { const query = { select: () => query, eq: () => query, single: async () => ({ data: article }), maybeSingle: async () => ({ data: { name: "CNN", target_id: target.id, url: "https://www.cnn.com" } }) }; assert.ok(["news_articles", "news_sources"].includes(table)); return query; } } as unknown as Parameters<typeof handleNews>[2];
  let calls = 0, reloads = 0;
  const committed: { kind: string; payload: Record<string, unknown> }[] = [];
  const dependencies: Dependencies = {
    resolveNewsPage: async () => page,
    readArticle: async () => {
      calls++;
      const answer = judgment ?? { outcome: "new" as const, issueId: null };
      return { ...assessment, evidence: assessment.evidence, outcome: answer.outcome, issueId: answer.issueId, matchReason: "The shortlist was compared with this article.", matches: answer.issueId ? [{ issueId: answer.issueId, relation: "same" as const, reason: "Same underlying water problem." }] : [], title: "Unsafe drinking water", question: "How can residents get safe water?", summary: quote, category: "Environment", whyNow: "Repairs remain unfunded.", rootCauses: "" };
    },
  };
  const event = { id: 10, entity_id: article.id } as BrainEvent;
  return { committed, dependencies, counts: () => ({ calls, reloads }), run: () => handleNews(event, snapshot(initial), db, signal, async (kind, _key, payload) => { committed.push({ kind, payload }); return "item-1"; }, async () => { reloads++; return snapshot(fresh); }, dependencies) };
}

test("news saves a draft only after the final fresh-inventory check", async () => {
  const h = harness([], []); const result = await h.run();
  assert.equal(result.action, "new_problem"); assert.deepEqual(h.counts(), { calls: 1, reloads: 1 });
  assert.equal(h.committed[0].kind, "problem"); assert.equal(h.committed[0].payload.draft, true);
  assert.equal(h.committed[0].payload.newsCanonicalUrl, page.url);
  assert.equal(result.review?.outcome, "new");
});

test("an unpublished duplicate is attached instead of creating another problem", async () => {
  const h = harness([{ ...problem(5, "draft"), title: "Water from the tap is not safe" }], []);
  const result = await h.run();
  assert.equal(result.action, "attach"); assert.equal(h.committed.length, 1);
  assert.equal(h.committed[0].kind, "research_update"); assert.equal(h.committed[0].payload.draft, true);
  assert.equal(h.committed[0].payload.applySource, true); assert.equal(h.committed[0].payload.issueId, 5);
  assert.equal(h.counts().calls, 0);
});

test("a duplicate added during drafting is attached instead of saving a second problem", async () => {
  const h = harness([], [problem(9)]); const result = await h.run();
  assert.equal(result.action, "attach"); assert.equal(h.committed.length, 1);
  assert.equal(h.committed[0].kind, "research_update"); assert.equal(h.committed[0].payload.issueId, 9);
  assert.equal(h.committed[0].payload.draft, true); assert.equal(h.committed[0].payload.applySource, false);
  assert.match(String(h.committed[0].payload.body), /Source noted by SHP AI/);
});

test("a draft added during research receives the article instead of a second problem", async () => {
  const h = harness([], [problem(9, "draft")]); const result = await h.run();
  assert.equal(result.action, "attach"); assert.equal(h.committed[0].payload.applySource, true);
  assert.equal(h.committed[0].payload.issueId, 9); assert.equal(h.committed.filter(item => item.kind === "problem").length, 0);
});

test("unreadable articles and failed checks stop before a draft is saved", async () => {
  const unreadable = harness([], []); unreadable.dependencies.resolveNewsPage = async () => null;
  assert.match((await unreadable.run()).reason, /could not be read/); assert.equal(unreadable.counts().calls, 0); assert.equal(unreadable.committed.length, 0);
  const resolved = harness([], []);
  resolved.dependencies.readArticle = async () => ({ ...assessment, ongoing: false, evidence: assessment.evidence, outcome: "new", issueId: null, matchReason: "No match.", matches: [], title: "Unsafe drinking water", question: "How can residents get safe water?", summary: quote, category: "Environment", whyNow: "", rootCauses: "" });
  const skipped = await resolved.run();
  assert.equal(skipped.action, "ignore"); assert.equal(skipped.review?.outcome, "skip");
  assert.equal(resolved.committed.length, 0);
  assert.ok(skipped.review?.checks.some(check => check.id === "ongoing" && check.tone === "fail"));
});

test("a judge that says skip does not create a problem", async () => {
  const h = harness([{ ...problem(5), geo_level: "country", state: null }], [], { outcome: "skip", issueId: null });
  assert.equal((await h.run()).action, "ignore"); assert.equal(h.committed.length, 0); assert.equal(h.counts().calls, 1);
});

test("an attach judgment with an unknown id does not publish a new problem", async () => {
  const h = harness([{ ...problem(5), geo_level: "country", state: null }], [], { outcome: "attach", issueId: 999 });
  const result = await h.run();
  assert.equal(result.action, "ignore");
  assert.equal(h.committed.filter(item => item.kind === "problem").length, 0);
  assert.equal(result.review?.matches.some(match => match.issueId === 5), true);
});
