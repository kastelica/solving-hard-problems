import assert from "node:assert/strict";
import test from "node:test";
import { zodSchema } from "ai";
import type { ZodType } from "zod";
import { formatPhotoCredit, imageColumns } from "@/lib/images/credit";
import { assembleQueries, concreteQueries, imageFinderSchemas, queryPrompt, queryTiers } from "@/lib/images/queries";
import { isFetchableHttps, rejectReason } from "@/lib/images/search";

function assertRequiredMatchesProperties(schema: unknown, path: string) {
  if (!schema || typeof schema !== "object") return;
  const node = schema as Record<string, unknown>;
  if (node.type === "object" && node.properties && typeof node.properties === "object") {
    const keys = Object.keys(node.properties as object).sort();
    assert.ok(Array.isArray(node.required), `${path} required must be an array`);
    assert.deepEqual([...(node.required as string[])].sort(), keys, `${path} required must list every property`);
    for (const [key, value] of Object.entries(node.properties as Record<string, unknown>)) {
      assertRequiredMatchesProperties(value, `${path}.${key}`);
    }
  }
  if (node.items) assertRequiredMatchesProperties(node.items, `${path}[]`);
  for (const combiner of ["anyOf", "oneOf", "allOf"] as const) {
    const options = node[combiner];
    if (Array.isArray(options)) options.forEach((option, index) => assertRequiredMatchesProperties(option, `${path}/${combiner}/${index}`));
  }
}

test("image finder schemas require every property", () => {
  for (const [name, schema] of Object.entries(imageFinderSchemas)) {
    assertRequiredMatchesProperties(zodSchema(schema as ZodType).jsonSchema, name);
  }
});

const PFAS = {
  title: "'Forever chemicals' in drinking water",
  question: "How do forever chemicals get into the tap?",
  keywords: "drinking water",
  geoLevel: "country",
  city: "",
  state: "",
  country: "United States",
};

test("PFAS fallback queries use the keywords and do not invent a city", () => {
  const queries = concreteQueries(PFAS);
  const prompt = queryPrompt(PFAS, 1);
  assert.equal(queries[0], "drinking water");
  assert.ok(queries.every((query) => query.split(" ").length <= 3));
  assert.equal(/chicago|boston|san francisco|seattle/i.test(queries.join(" ")), false);
  assert.match(prompt, /drinking water/i);
  assert.match(prompt, /do not name a city/i);
  assert.match(prompt, /1 to 3/);
  assert.equal(/chicago|boston|san francisco|seattle/i.test(prompt), false);
  const merged = assembleQueries(PFAS, ["Chicago river shoreline water", "drinking water treatment plant"]);
  assert.equal(merged[0], "drinking water");
  assert.equal(merged.some((query) => /chicago/i.test(query)), false);
  assert.ok(merged.some((query) => /drinking water/.test(query)));
});

test("affordable housing with no keywords uses short visual words", () => {
  const tiers = queryTiers({
    title: "Affordable housing",
    question: "Where can people find a home they can pay for?",
    category: "Housing",
    city: "",
    state: "",
    country: "United States",
  });
  const queries = tiers.flat();
  assert.ok(queries.includes("apartment building"));
  assert.ok(queries.includes("housing construction"));
  assert.ok(queries.includes("townhouses"));
  assert.equal(queries.some((query) => /\b(modern|urban|affordable|multifamily)\b/i.test(query)), false);
  assert.ok(queries.every((query) => query.split(" ").length >= 1 && query.split(" ").length <= 3));
  const prompt = queryPrompt({ title: "Affordable housing", category: "Housing" }, 1);
  assert.match(prompt, /do not use the words modern, urban, affordable, or multifamily/i);
});

test("a city on the record can be used and a missing city is not invented", () => {
  const queries = concreteQueries({
    title: "Housing crisis near trolley apartments",
    category: "Housing",
    city: "San Diego",
    state: "California",
    country: "United States",
  });
  assert.ok(queries.length >= 2);
  assert.match(queries.join(" "), /San Diego/);
  assert.equal(queries[0].toLowerCase().startsWith("san diego"), false);
  assert.equal(/chicago|boston|seattle/i.test(queries.join(" ")), false);
  assert.equal(queries.some((query) => /crisis|community|inequality/i.test(query)), false);
});

test("photo filter keeps a wide landscape and drops maps, flags, portraits, and svgs", () => {
  const keep = rejectReason({ title: "Harbor at dusk", mime: "image/jpeg", width: 2000, height: 1200, url: "https://upload.wikimedia.org/a.jpg" });
  assert.equal(keep, null);
  assert.equal(rejectReason({ title: "Flag of California", mime: "image/png", width: 2000, height: 1200, url: "https://upload.wikimedia.org/flag.png" }), "non-photo");
  assert.equal(rejectReason({ title: "Locator map", mime: "image/jpeg", width: 2000, height: 1200, url: "https://upload.wikimedia.org/map.jpg" }), "non-photo");
  assert.equal(rejectReason({ title: "Portrait of a mayor", mime: "image/jpeg", width: 2000, height: 1200, url: "https://upload.wikimedia.org/p.jpg" }), "non-photo");
  assert.equal(rejectReason({ title: "Bridge", mime: "image/svg+xml", width: 2000, height: 1200, url: "https://upload.wikimedia.org/b.svg" }), "svg");
  assert.equal(rejectReason({ title: "Bridge", mime: "image/jpeg", width: 800, height: 500, url: "https://upload.wikimedia.org/b.jpg" }), "narrow");
  assert.equal(rejectReason({ title: "Bridge", mime: "image/jpeg", width: 1600, height: 2000, url: "https://upload.wikimedia.org/b.jpg" }), "not-landscape");
  assert.equal(rejectReason({ title: "Nearly square block", mime: "image/jpeg", width: 1000, height: 900, url: "https://upload.wikimedia.org/s.jpg" }), "not-landscape");
  assert.equal(rejectReason({ title: "Wide apartment block", mime: "image/jpeg", width: 1000, height: 800, url: "https://upload.wikimedia.org/w.jpg" }), null);
  const wide = { mime: "image/jpeg", width: 2000, height: 1200, url: "https://upload.wikimedia.org/a.jpg" };
  assert.equal(rejectReason({ ...wide, title: "MODIS satellite image of the coast" }), "archival");
  assert.equal(rejectReason({ ...wide, title: "Vintage postcard of the harbor" }), "archival");
  assert.equal(rejectReason({ ...wide, title: "Engraving of a waterworks" }), "archival");
  assert.equal(rejectReason({ ...wide, title: "Scan of a historical document" }), "archival");
  assert.equal(rejectReason({ ...wide, title: "Vintage postcard of the harbor", keywords: "postcard" }), null);
});

test("credit line names the artist, license, and provider", () => {
  assert.equal(
    formatPhotoCredit({ imageCredit: "Ada Lovelace", imageLicense: "CC BY-SA 4.0", imageProvider: "wikimedia" }),
    "Photo: Ada Lovelace / CC BY-SA 4.0 via Wikimedia Commons",
  );
  assert.equal(formatPhotoCredit({ imageCredit: "Existing credit" }), "Existing credit");
  const columns = imageColumns({
    imageUrl: "https://upload.wikimedia.org/photo.jpg",
    imageCredit: "Ada Lovelace",
    imageLicense: "CC BY 4.0",
    imageSourceUrl: "https://commons.wikimedia.org/wiki/File:Photo.jpg",
    imageProvider: "wikimedia",
  });
  assert.equal(columns.image_provider, "wikimedia");
  assert.equal(columns.image_license, "CC BY 4.0");
  assert.equal(isFetchableHttps("https://upload.wikimedia.org/photo.jpg"), true);
  assert.equal(isFetchableHttps("https://127.0.0.1/photo.jpg"), false);
  assert.equal(isFetchableHttps("http://upload.wikimedia.org/photo.jpg"), false);
});
