import test from "node:test";
import assert from "node:assert/strict";
import { RETRY_REASON, countItems, fieldNames, runSummaryLine } from "./run-items";

test("the summary leads with problem work and does not invent a found count", () => {
  assert.equal(runSummaryLine({ worked: 3, reviewed: 1 }), "Last run: worked on 3 problems, checked 1 headline.");
  assert.equal(runSummaryLine({ worked: 1, reviewed: 0 }), "Last run: worked on 1 problem, checked 0 headlines.");
  assert.doesNotMatch(runSummaryLine({ worked: 0, reviewed: 2 }), /Found/);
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
