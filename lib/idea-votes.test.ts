import assert from "node:assert/strict";
import test from "node:test";
import { addTally, cleanReason, emptyTally, normalizeVoteChoice, topPickId, turnout, turnoutLabel } from "./idea-votes";

test("older vote labels map onto Support, Not yet, and Abstain", () => {
  assert.equal(normalizeVoteChoice("Support"), "Support");
  assert.equal(normalizeVoteChoice("Yes"), "Support");
  assert.equal(normalizeVoteChoice("thumbs up"), "Support");
  assert.equal(normalizeVoteChoice("👍"), "Support");
  assert.equal(normalizeVoteChoice("Oppose"), "Not yet");
  assert.equal(normalizeVoteChoice("Needs work"), "Not yet");
  assert.equal(normalizeVoteChoice("Not convinced"), "Not yet");
  assert.equal(normalizeVoteChoice("No"), "Not yet");
  assert.equal(normalizeVoteChoice("Abstain"), "Abstain");
  assert.equal(normalizeVoteChoice("maybe"), null);
});

test("turnout counts abstain, and the split does not", () => {
  const tally = addTally(addTally(addTally(emptyTally(), "Support", 8), "Not yet", 3), "Abstain", 1);
  assert.equal(turnout(tally), 12);
  assert.equal(tally.support + tally.notYet, 11);
  assert.equal(turnoutLabel(tally), "12 weighed in, including 1 abstain");
  assert.equal(turnoutLabel(emptyTally()), "No one has weighed in");
});

test("top pick needs a unique leader with at least two picks", () => {
  assert.equal(topPickId({ 4: 1 }), null);
  assert.equal(topPickId({ 4: 1, 5: 1 }), null);
  assert.equal(topPickId({ 4: 2, 5: 2 }), null);
  assert.equal(topPickId({ 4: 3, 5: 1 }), 4);
  assert.equal(topPickId(undefined), null);
});

test("reasons stay within 280 characters", () => {
  assert.deepEqual(cleanReason("  A partner.  "), { ok: true, reason: "A partner." });
  assert.deepEqual(cleanReason(""), { ok: true, reason: null });
  assert.equal(cleanReason("x".repeat(281)).ok, false);
});
