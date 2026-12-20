import test from "node:test";
import assert from "node:assert/strict";
import { CHECK_EXPLANATIONS, articlePlace, decideArticleReview, lexicalReason, proposalFromReading, shortlistRelatedProblems, strongDuplicate, type ArticleSignals } from "./article-review";
import type { Problem, Target } from "./policy";

const now = Date.parse("2026-12-20T12:00:00Z");
const target: Target = { id: "state|united states|california|", geo_level: "state", city: null, state: "California", country: "United States", enabled: true, requested: false, min_problems: 3, last_checked_at: null };
const problem = (overrides: Partial<Problem> = {}): Problem => ({ id: 1, title: "Drinking water is unsafe", question: "How can residents get safe drinking water?", summary: "Unsafe water remains in use while repairs are unfunded.", category: "Environment", slug: "water", status: "published", geo_level: "state", city: null, state: "California", country: "United States", source_urls: [], illustrative: false, ...overrides });

function signals(overrides: Partial<ArticleSignals> = {}): ArticleSignals {
  const place = overrides.place || articlePlace({ geoLevel: "state", state: "California", country: "United States" });
  return { publishedAt: "2026-12-18T12:00:00Z", now, readable: true, quotesOk: true, concreteProblem: true, ongoing: true, relevant: true, solvable: true, articleKind: "civic_problem", placeClear: true, place, outsideReason: null, tooVague: false, tooNarrow: false, topic: "drinking water safety", problem: "Unsafe drinking water", affected: "Residents", harm: "Unsafe water remains in use", reason: "Repairs are not funded.", ...overrides };
}

test("shortlist keeps same-topic problems in the same place, including drafts, and drops unrelated ones", () => {
  const place = articlePlace({ geoLevel: "state", state: "California", country: "United States" });
  const hits = shortlistRelatedProblems({ topicText: "Unsafe drinking water for residents", place, inventory: [
    problem({ id: 2, status: "draft", title: "Water from the tap is not safe" }),
    problem({ id: 3, title: "Bridge maintenance is behind", question: "How are bridges maintained?", summary: "Inspections are late.", category: "Infrastructure" }),
    problem({ id: 4, city: "Oakland", state: "California", geo_level: "city", title: "Bus delays keep growing", question: "How can buses run on time?", summary: "Riders wait through long gaps.", category: "Infrastructure" }),
    problem({ id: 5, illustrative: true, title: "Unsafe drinking water" }),
    problem({ id: 6, country: "Canada", state: null, geo_level: "country", title: "Drinking water is unsafe" }),
  ] });
  assert.deepEqual(hits.map(hit => hit.problem.id), [2]);
  assert.equal(strongDuplicate(hits[0]), true);
  assert.match(lexicalReason(hits[0]), /Same place/);
});

test("a city story can see a broader state problem, but a different city is not treated as the same problem", () => {
  const place = articlePlace({ geoLevel: "city", city: "San Diego", state: "California", country: "United States" });
  const hits = shortlistRelatedProblems({ topicText: "San Diego residents still face unsafe drinking water", place, inventory: [
    problem({ id: 7, title: "Drinking water is unsafe" }),
    problem({ id: 8, geo_level: "city", city: "Oakland", state: "California", title: "Drinking water is unsafe", question: "How can Oakland residents get safe drinking water?", summary: "Unsafe drinking water remains in use." }),
  ] });
  assert.equal(hits.some(hit => hit.problem.id === 7 && strongDuplicate(hit)), true);
  const otherCity = hits.find(hit => hit.problem.id === 8);
  assert.equal(otherCity?.differentCity, true);
  assert.equal(otherCity ? strongDuplicate(otherCity) : false, false);
});

test("quality failures skip even if a model would open a new problem", () => {
  const review = decideArticleReview({ signals: signals({ articleKind: "celebrity", solvable: false, concreteProblem: false }), shortlist: [], judgment: { outcome: "new", issueId: null, reason: "This should not be trusted.", matches: [] }, sourceUrl: "https://example.org/a", sourceTitle: "A celebrity visit" });
  assert.equal(review.outcome, "skip");
  const solvable = review.checks.find(check => check.id === "solvable");
  assert.equal(solvable?.tone, "fail");
  assert.match(solvable?.explanation || "", /celebrity news/);
  assert.equal(review.checks.find(check => check.id === "fresh")?.tone, "pass");
});

test("a clear duplicate is skipped even when the model calls it new", () => {
  const place = articlePlace({ geoLevel: "state", state: "California", country: "United States" });
  const [hit] = shortlistRelatedProblems({ topicText: "Unsafe drinking water", place, inventory: [problem()] });
  const review = decideArticleReview({ signals: signals({ place }), shortlist: [hit], judgment: { outcome: "new", issueId: null, reason: "This wording looks new.", matches: [{ issueId: 1, relation: "different", reason: "The model tried to separate them." }] }, sourceUrl: "https://example.org/a", sourceTitle: "Water" });
  assert.equal(review.outcome, "skip");
  assert.equal(review.issueId, 1);
  assert.match(review.reason, /Already have/);
  assert.equal(review.issueId, 1);
  assert.equal(review.matches[0].status, "published");
});

test("stale, vague, narrow, and unclear articles each fail the check they describe", () => {
  const staleReview = decideArticleReview({ signals: signals({ publishedAt: "2026-01-01T00:00:00Z", readable: false }), shortlist: [], judgment: null, sourceUrl: null, sourceTitle: null });
  assert.equal(staleReview.outcome, "skip");
  assert.equal(staleReview.checks.find(check => check.id === "fresh")?.tone, "fail");
  assert.match(staleReview.checks.find(check => check.id === "solvable")?.detail || "", /older than 14 days/);
  const vague = decideArticleReview({ signals: signals({ tooVague: true }), shortlist: [], judgment: null, sourceUrl: "https://example.org/a", sourceTitle: "Trouble" });
  assert.match(vague.checks.find(check => check.id === "size")?.detail || "", /too vague/);
  const narrow = decideArticleReview({ signals: signals({ tooNarrow: true }), shortlist: [], judgment: null, sourceUrl: "https://example.org/a", sourceTitle: "One dispute" });
  assert.match(narrow.checks.find(check => check.id === "size")?.detail || "", /too narrow/);
  const unclear = decideArticleReview({ signals: signals({ placeClear: false, place: articlePlace({ geoLevel: "unclear" }), relevant: false }), shortlist: [], judgment: null, sourceUrl: "https://example.org/a", sourceTitle: "Somewhere" });
  assert.equal(unclear.checks.find(check => check.id === "place")?.tone, "fail");
  assert.match(unclear.checks.find(check => check.id === "place")?.detail || "", /does not make the place clear/);
});

test("an empty shortlist with passing checks recommends a new draft and a proposal stays a draft shape", () => {
  const reading = signals();
  const review = decideArticleReview({ signals: reading, shortlist: [], judgment: null, sourceUrl: "https://example.org/water", sourceTitle: "Unsafe water" });
  assert.equal(review.outcome, "new");
  assert.match(review.checks.find(check => check.id === "related")?.detail || "", /No published problem or draft/);
  const proposal = proposalFromReading({ signals: reading, target, sourceUrl: "https://example.org/water", sourceTitle: "Unsafe water" });
  assert.equal(proposal.geoLevel, "state");
  assert.equal(proposal.state, "California");
  assert.doesNotMatch(JSON.stringify(CHECK_EXPLANATIONS) + review.reason + proposal.summary, /desk/i);
});
