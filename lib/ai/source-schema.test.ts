import assert from "node:assert/strict";
import test from "node:test";
import { zodSchema } from "ai";
import type { ZodType } from "zod";
import { sourcingOutputSchemas } from "@/lib/ai/source";
import { geoPrompt, normalizeCountryName, scopeFromGeoLevel, type GeoLevel } from "@/lib/geo";
import { countryCentroid } from "@/lib/country-centroids";
import { problemRecord, resolveGeo } from "@/lib/sourcing-payload";

const LEVELS: GeoLevel[] = ["city", "state", "country", "global"];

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
  for (const bucket of ["$defs", "definitions"] as const) {
    const defs = node[bucket];
    if (defs && typeof defs === "object") {
      for (const [key, value] of Object.entries(defs as Record<string, unknown>)) {
        assertRequiredMatchesProperties(value, `${path}/${bucket}/${key}`);
      }
    }
  }
}

function toJsonSchema(schema: ZodType) {
  return zodSchema(schema).jsonSchema;
}

function objectProperties(schema: unknown, path: string[]): Record<string, unknown> | null {
  let node: unknown = schema;
  for (const key of path) {
    if (!node || typeof node !== "object") return null;
    node = (node as Record<string, unknown>)[key];
  }
  if (!node || typeof node !== "object") return null;
  const properties = (node as { properties?: unknown }).properties;
  return properties && typeof properties === "object" ? (properties as Record<string, unknown>) : null;
}

test("sourcing JSON schemas require every property at every object", () => {
  for (const [name, schema] of Object.entries(sourcingOutputSchemas)) {
    assertRequiredMatchesProperties(toJsonSchema(schema), name);
  }
});

test("sourcing schemas work for every geography level and global does not require city or state", () => {
  const problemFields = objectProperties(toJsonSchema(sourcingOutputSchemas.problems), ["properties", "problems", "items"]);
  assert.ok(problemFields);
  assert.equal("city" in problemFields, false);
  assert.equal("state" in problemFields, false);
  assert.equal("urgency" in problemFields, true);

  for (const name of ["ideas", "locations", "posts"] as const) {
    const root = toJsonSchema(sourcingOutputSchemas[name]) as { properties?: Record<string, unknown> };
    for (const branch of Object.values(root.properties ?? {})) {
      const fields = objectProperties(branch, ["items"]);
      assert.ok(fields, name);
      assert.equal("city" in fields, false, name);
      assert.equal("state" in fields, false, name);
    }
  }

  const meetingFields = objectProperties(toJsonSchema(sourcingOutputSchemas.meetings), ["properties", "meetings", "items"]);
  assert.ok(meetingFields);
  assert.equal((meetingFields.city as { type?: string }).type, "string");
  assert.equal("state" in meetingFields, false);

  for (const geoLevel of LEVELS) {
    const geo = resolveGeo({ geoLevel, city: "Austin", state: "Texas", country: "United States" });
    const where = geoPrompt(geo);
    assert.equal(geo.geoLevel, geoLevel);
    if (geoLevel === "global") {
      assert.equal(geo.city, null);
      assert.equal(geo.state, null);
      assert.equal(geo.country, null);
      assert.equal(where, "Global");
    } else if (geoLevel === "country") {
      assert.equal(geo.city, null);
      assert.equal(geo.state, null);
      assert.equal(where, "United States");
    } else if (geoLevel === "state") {
      assert.equal(geo.city, null);
      assert.equal(geo.state, "Texas");
      assert.match(where, /Texas/);
    } else {
      assert.equal(geo.city, "Austin");
      assert.equal(geo.state, "Texas");
      assert.match(where, /Austin/);
    }
  }

  assert.equal(normalizeCountryName("canada"), "Canada");
  assert.equal(normalizeCountryName("CA"), "Canada");
  assert.equal(normalizeCountryName("usa"), "United States");
  assert.equal(normalizeCountryName("US"), "United States");
  assert.equal(countryCentroid("CANADA")?.lat, countryCentroid("Canada")?.lat);
  assert.equal(countryCentroid("ca")?.lng, countryCentroid("Canada")?.lng);
  const sourced = problemRecord({ geoLevel: "country", country: "canada", title: "Housing in Canada", question: "Where do people live?" }, true);
  assert.equal(sourced.country, "Canada");
  assert.equal(sourced.scope, "National");
  assert.equal(sourced.site_scope, "National");
  assert.equal(sourced.geo_level, "country");
  assert.equal(scopeFromGeoLevel("city"), "Local");
  assert.equal(scopeFromGeoLevel("state"), "State");
  assert.equal(scopeFromGeoLevel("global"), "Global");
});
