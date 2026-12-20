import test from "node:test";
import assert from "node:assert/strict";
import { expireReason, HANDLED_REASON, STALE_REASON } from "./queue-expire";
import type { Problem } from "./policy";

const problem = { id: 4, title: "Shelter beds fill up before dark", question: "Where can people sleep tonight?", summary: "Overnight shelter is full.", category: "Housing", geo_level: "city", city: "San Diego", state: "California", country: "United States", illustrative: false } as Problem;

test("a stale headline is expired and a close match names the problem", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(expireReason({ now, title: "Old shelter story", publishedAt: "2026-11-01T00:00:00Z", place: { geoLevel: "city", city: "San Diego", state: "California", country: "United States", label: "San Diego" }, problems: [problem] }), STALE_REASON);
  assert.match(expireReason({ now, title: "Shelter beds fill up before dark again", summary: "Overnight shelter is full.", publishedAt: "2026-12-18T00:00:00Z", place: { geoLevel: "city", city: "San Diego", state: "California", country: "United States", label: "San Diego" }, problems: [problem] }) || "", /Already have Shelter beds/);
  assert.equal(HANDLED_REASON.includes("headline"), true);
});
