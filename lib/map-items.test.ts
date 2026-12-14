import assert from "node:assert/strict";
import test from "node:test";
import { issueInPlace, placeTree, resolvePlace } from "./browse";
import { countryCentroid } from "./country-centroids";
import { collectListedItems, collectMapItems, collectWorldwideItems } from "./map-items";
import { findPlace, placeCatalog } from "./places";
import type { Community, Issue } from "./types";

function issue(partial: Pick<Issue, "id" | "title"> & Partial<Issue>): Issue {
  return {
    geoLevel: "country",
    category: "Housing",
    question: "What should change?",
    interest: 0,
    signals: 0,
    scope: partial.geoLevel === "global" ? "Global" : "National",
    city: null,
    state: null,
    country: partial.geoLevel === "global" ? null : "Canada",
    urgency: 3,
    severity: 3,
    impact: 3,
    backgroundUrl: null,
    illustrative: false,
    imageUrl: null,
    imageAlt: null,
    imageCredit: null,
    imageLicense: null,
    imageSourceUrl: null,
    imageProvider: null,
    featured: false,
    featuredRank: null,
    latitude: null,
    longitude: null,
    ...partial,
  };
}

function community(issues: Issue[]): Community {
  return { issues, posts: [], plans: {}, edges: [], events: [], locations: {}, chatMeta: {}, voteTallies: {}, priorities: {} };
}

const issues = [
  issue({ id: 1161, title: "Affordable Housing Shortage in Major Canadian Cities" }),
  issue({ id: 1162, title: "Primary Care Doctor Shortage in Rural Canadian Communities", country: "canada" }),
  issue({ id: 1163, title: "Strain on Canada's Mental Health Services" }),
  issue({ id: 1158, title: "Global Plastic Pollution in Oceans", geoLevel: "global", country: null }),
  issue({ id: 1159, title: "Global Mental Health Access Gap", geoLevel: "global", country: null }),
  issue({ id: 1160, title: "Global Food Security and Supply Chain Vulnerabilities", geoLevel: "global", country: null }),
  issue({ id: 9000, title: "An unmapped country problem", country: "Atlantis" }),
];

test("place counts include coordinate-less country and global problems", () => {
  const data = community(issues);
  const catalog = placeCatalog(issues);
  const canada = findPlace(catalog, "country:Canada");
  const global = findPlace(catalog, "global");
  assert.ok(canada);
  assert.equal(canada.label, "Canada");
  assert.equal(collectListedItems(data, { level: "country", place: canada, kind: -1, query: "" }).length, 3);
  const pins = collectMapItems(data, { level: "country", place: canada, kind: -1, query: "" });
  assert.equal(pins.length, 3);
  assert.equal(pins[0]?.lat, countryCentroid("Canada")?.lat);
  assert.equal(pins.every((pin) => pin.lat === pins[0]?.lat && pin.lng === pins[0]?.lng), true);
  assert.equal(collectWorldwideItems(data, { kind: -1, query: "" }).length, 3);
  assert.equal(global && collectListedItems(data, { level: "global", place: global, kind: -1, query: "" }).length, 0);

  const atlantis = findPlace(catalog, "Atlantis");
  assert.ok(atlantis);
  assert.equal(collectListedItems(data, { level: "country", place: atlantis, kind: -1, query: "" }).length, 1);
  assert.equal(collectMapItems(data, { level: "country", place: atlantis, kind: -1, query: "" }).length, 0);
});

test("directory places count Canada and Global without coordinates", () => {
  const tree = placeTree(issues);
  assert.equal(tree.countries.find((country) => country.place.href === "/places/ca")?.count, 3);
  assert.equal(tree.global?.count, 3);
  const canada = resolvePlace(["ca"], issues);
  const global = resolvePlace(["global"], issues);
  assert.ok(canada && global);
  assert.equal(issues.filter((item) => issueInPlace(item, canada)).length, 3);
  assert.equal(issues.filter((item) => issueInPlace(item, global)).length, 3);
});
