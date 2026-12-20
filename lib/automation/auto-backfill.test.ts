import test from "node:test";
import assert from "node:assert/strict";
import { coordinateFill, coverFill, missingText, textFill } from "./auto-backfill";

const row = { id: 1, title: "Buses are late", summary: "Riders wait a long time for the next bus in the city.", question: "What would make the buses more reliable?", category: "Infrastructure", geo_level: "city", city: "San Diego", state: "California", country: "United States", latitude: null, longitude: null, image_url: null };

test("backfill fills empty coordinates and leaves a written summary alone", () => {
  const point = coordinateFill(row);
  assert.equal(point?.latitude, 32.71);
  assert.equal(point?.longitude, -117.16);
  assert.equal(coordinateFill({ ...row, latitude: 1, longitude: 2 }), null);
  assert.equal(coordinateFill({ ...row, geo_level: "city", city: "Not A Real City", state: "California" }), null);
  const country = coordinateFill({ ...row, geo_level: "country", city: null, state: null, country: "Canada" });
  assert.equal(country?.latitude, 56.1304);
  assert.deepEqual(textFill(row, { summary: "A different summary that is long enough to replace the human one.", question: "Should this replace the question?", category: "Health" }), {});
  assert.deepEqual(textFill({ ...row, summary: "  ", question: "", category: "" }, { summary: "Riders still wait too long for a bus that does not come.", question: "How can the city make buses reliable?", category: "Infrastructure" }), {
    summary: "Riders still wait too long for a bus that does not come.",
    question: "How can the city make buses reliable?",
    category: "Infrastructure",
  });
  assert.deepEqual(missingText(row), { summary: false, question: false, topic: false });
});

test("a photo is saved only when it is relevant and not already used", () => {
  const used = ["https://upload.wikimedia.org/wikipedia/commons/a/bus.jpg?width=100"];
  assert.equal(coverFill({ currentUrl: null, candidate: { url: "https://upload.wikimedia.org/wikipedia/commons/a/bus.jpg", review: "ai-reviewed" }, usedUrls: used }), null);
  assert.equal(coverFill({ currentUrl: null, candidate: { url: "https://upload.wikimedia.org/wikipedia/commons/b/new.jpg", review: "metadata-only" }, usedUrls: [] }), null);
  assert.equal(coverFill({ currentUrl: "https://example.com/already.jpg", candidate: { url: "https://upload.wikimedia.org/wikipedia/commons/b/new.jpg", review: "ai-reviewed" }, usedUrls: [] }), null);
  assert.equal(coverFill({ currentUrl: null, candidate: { url: "https://upload.wikimedia.org/wikipedia/commons/b/new.jpg", review: "ai-reviewed" }, usedUrls: used }), "https://upload.wikimedia.org/wikipedia/commons/b/new.jpg");
});
