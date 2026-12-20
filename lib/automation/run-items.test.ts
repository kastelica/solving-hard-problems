import test from "node:test";
import assert from "node:assert/strict";
import { RETRY_REASON, countItems, fieldNames, headlineLine } from "./run-items";

test("a large import is not described as if every headline was reviewed", () => {
  assert.equal(headlineLine(98, 2), "Checked 98 headlines. Reviewed 2.");
  assert.equal(headlineLine(2, 2), "Reviewed 2 headlines.");
  assert.doesNotMatch(headlineLine(98, 2), /Found 98/);
});

test("empty fields use plain names and a busy item stays retryable", () => {
  assert.deepEqual(fieldNames(["latitude", "longitude", "image_url", "image_alt", "summary", "category"]), ["place", "photo", "summary", "topic"]);
  const counts = countItems([
    { action: "skipped", title: "A late vote", href: "/problems/4", reason: "Already have Shelter beds fill up.", fields: [] },
    { action: "worked", title: "Buses are late", href: "/problems/8", reason: "Idea: A weekend pilot.", fields: ["idea"] },
    { action: "retry", title: "Water rates", href: "https://example.org/water", reason: RETRY_REASON, fields: [] },
  ]);
  assert.equal(counts.skipped, 1);
  assert.equal(counts.worked, 1);
  assert.equal(counts.reviewed, 1);
  assert.equal(RETRY_REASON, "Will retry next run");
});
