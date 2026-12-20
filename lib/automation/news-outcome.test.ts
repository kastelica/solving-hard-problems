import test from "node:test";
import assert from "node:assert/strict";
import { newsDecisionSummary } from "./news-outcome";

test("a reviewed article is a new draft, an attachment, or a skip", () => {
  assert.deepEqual(newsDecisionSummary({ action: "new_problem", reason: "No existing problem shares this place and topic.", issueTitle: "Unsafe water" }), {
    kind: "draft", label: "New draft created", detail: "No existing problem shares this place and topic.",
  });
  assert.equal(newsDecisionSummary({ action: "attach", reason: "Same place and the wording is very close.", issueTitle: "Drinking water is unsafe" }).label, "Attached to Drinking water is unsafe");
  const skipped = newsDecisionSummary({ action: "ignore", reason: "This reads as celebrity news.", issueTitle: null });
  assert.equal(skipped.kind, "skip");
  assert.match(skipped.detail, /celebrity news/);
  assert.doesNotMatch(JSON.stringify([skipped, newsDecisionSummary({ action: "problem", reason: null, issueTitle: null })]), /desk/i);
});
