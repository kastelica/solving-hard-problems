import assert from "node:assert/strict";
import test from "node:test";
import { deriveIdeaTitle, ideaDetail, ideaHeadline } from "./idea-title";

const EXAMPLE =
  "Audit the barriers to using local gathering spaces with residents who currently feel excluded. Compare hours, cost, transport and accessibility, then test one resident-selected change with a willing venue.";

test("long ideas become a short first-sentence headline", () => {
  const title = deriveIdeaTitle(EXAMPLE);
  assert.ok(title.endsWith("…"));
  assert.ok(title.length <= 70);
  assert.match(title, /^Audit the barriers/);
  assert.equal(title.includes("willing venue"), false);
});

test("a stored short title wins, and matching text is not repeated", () => {
  assert.equal(ideaHeadline({ shortTitle: "Open the library rooms", body: EXAMPLE }), "Open the library rooms");
  assert.equal(ideaDetail({ shortTitle: "Plant shade trees.", body: "Plant shade trees." }), "");
  assert.equal(ideaDetail({ shortTitle: "Open the library rooms", body: EXAMPLE }), EXAMPLE);
  const detail = ideaDetail({ body: EXAMPLE });
  assert.equal(detail.startsWith("Compare hours"), true);
  assert.equal(detail.includes("Audit the barriers"), false);
});
