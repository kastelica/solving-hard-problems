import test from "node:test";
import assert from "node:assert/strict";
import { zodSchema } from "ai";
import type { ZodType } from "zod";
import { AI_AUTHOR, DAY, fingerprint, planWork, targetInput, verifyQuotes, type Problem, type Target } from "./policy";
import { automationSchemas } from "./research";
import { eventsFromPage, publicAddress, readSource, sourceUrl, type SourcePage } from "./web";

const now = Date.parse("2026-12-15T12:00:00Z");
const target: Target = { id: "san-diego", geo_level: "city", city: "San Diego", state: "California", country: "United States", requested: true, enabled: true, min_problems: 2, last_checked_at: null };
const problem: Problem = { id: 1, title: "Groceries cost too much", slug: null, status: "published", summary: "How can people make food more affordable?", question: "What could help?", category: "Affordability", geo_level: "city", city: "San Diego", state: "California", country: "United States", source_urls: [], illustrative: false };

test("coverage normalizes geography and produces stable keys", () => {
  const a = targetInput({ geoLevel: "state", city: "Should disappear", state: "CA", country: "USA", requested: true });
  assert.equal(a.id, "state|united states|california|");
  assert.equal(a.city, null);
  assert.equal(fingerprint(" Food   Costs "), fingerprint("food costs"));
});
test("planner excludes drafts and illustrative problems, rotates checked targets, and does not fill imaginary gaps", () => {
  const plan = planWork({ targets: [{ ...target, last_checked_at: new Date(now - DAY / 2).toISOString() }], problems: [{ ...problem, status: "draft" }], posts: [], events: [], history: [], now });
  assert.deepEqual(plan, []);
});
test("requested places get priority and room starters never manufacture an AI conversation", () => {
  const other = { ...problem, id: 2, city: "Boston", state: "Massachusetts" };
  const plan = planWork({ targets: [target], problems: [other, problem], posts: [{ issue_id: 1, kind: 0, author: AI_AUTHOR, created_at: new Date(now - 60 * DAY).toISOString(), example: false }], events: [], history: [], now });
  assert.equal(plan.some(t => t.kind === "chat" && t.problem?.id === 1), false);
  assert.equal(plan.some(t => t.kind === "chat" && t.problem?.id === 2), true);
  assert.equal(plan.find(t => t.kind === "meeting")?.problem?.id, 1);
});
test("a recent human conversation does not get an automated starter", () => {
  const plan = planWork({ targets: [], problems: [problem], posts: [{ issue_id: 1, kind: 0, author: "Maya", created_at: new Date(now - 1000).toISOString(), example: false }], events: [], history: [], now });
  assert.equal(plan.some(t => t.kind === "chat"), false);
});
test("quotes require a fetched source and an exact normalized match", () => {
  const quote = "Households identified the price of food as an important concern.";
  assert.equal(verifyQuotes([{ url: "https://city.gov/report", quote }], [{ url: "https://city.gov/report", text: quote }]), true);
  assert.equal(verifyQuotes([{ url: "https://invented.gov/report", quote }], [{ url: "https://city.gov/report", text: quote }]), false);
  assert.equal(verifyQuotes([{ url: "https://city.gov/report", quote: "This completely invented statistic is not in the original report." }], [{ url: "https://city.gov/report", text: quote }]), false);
});
test("research blocks private addresses, alternate ports, credentials and unsafe protocols", async () => {
  for (const address of ["127.0.0.1", "169.254.169.254", "10.0.0.1", "172.16.0.1", "192.168.1.1", "100.64.0.1", "::1", "::ffff:127.0.0.1", "fc00::1", "fe80::1", "2001:db8::1"]) assert.equal(publicAddress(address), false, address);
  assert.equal(publicAddress("8.8.8.8"), true);
  for (const address of ["192.0.78.24", "192.0.78.25", "192.2.1.1", "198.51.99.1", "203.0.114.1"]) assert.equal(publicAddress(address), true, address);
  for (const address of ["192.0.0.1", "192.0.2.1", "198.51.100.1", "203.0.113.1", "198.18.1.1"]) assert.equal(publicAddress(address), false, address);
  assert.equal(publicAddress("2606:4700:4700::1111"), true);
  for (const url of ["http://example.com", "https://user:pass@example.com", "https://localhost", "https://127.0.0.1", "https://example.com:8443", "file:///etc/passwd"]) assert.throws(() => sourceUrl(url));
  await assert.rejects(readSource("https://127.0.0.1"));
});

function page(event: Record<string, unknown>): SourcePage {
  return { url: "https://city.gov/meeting", title: "Public meeting", text: "A real event source with public information.", html: `<script type="application/ld+json">${JSON.stringify(event)}</script>`, checkedAt: new Date(now).toISOString() };
}
const event = { "@type": "Event", name: "Food access public workshop", startDate: "2026-12-20T18:00:00-08:00", organizer: { name: "City Food Office", url: "https://city.gov/food" }, location: { "@type": "Place", name: "Central Library", address: { streetAddress: "1 Main St", addressLocality: "San Diego", addressRegion: "California" } } };
test("public meetings need a future zoned time, organizer, and actual location", () => {
  const found = eventsFromPage(page(event), now);
  assert.equal(found.length, 1);
  assert.equal(found[0].startsAt, "2026-12-21T02:00:00.000Z");
  assert.equal(found[0].sourceUrl, "https://city.gov/meeting");
  for (const changes of [{ startDate: "2026-12-20" }, { startDate: "2026-12-20T18:00:00" }, { startDate: "2020-01-01T18:00:00Z" }, { organizer: {} }, { location: {} }, { eventStatus: "https://schema.org/EventCancelled" }]) assert.equal(eventsFromPage(page({ ...event, ...changes }), now).length, 0, JSON.stringify(changes));
});
test("online events require an actual registration or meeting URL", () => {
  assert.equal(eventsFromPage(page({ ...event, location: { "@type": "VirtualLocation" } }), now).length, 0);
  assert.equal(eventsFromPage(page({ ...event, location: { "@type": "VirtualLocation", url: "https://city.gov/register" } }), now).length, 1);
});
test("strict model output schemas declare all object properties required", async () => {
  function check(value: unknown) {
    if (!value || typeof value !== "object") return;
    const row = value as Record<string, unknown>;
    if (row.properties) assert.deepEqual([...(row.required as string[])].sort(), Object.keys(row.properties as object).sort());
    Object.values(row).forEach(v => Array.isArray(v) ? v.forEach(check) : check(v));
  }
  for (const schema of Object.values(automationSchemas)) check(await zodSchema(schema as ZodType).jsonSchema);
});
