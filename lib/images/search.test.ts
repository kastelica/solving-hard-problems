import test from "node:test";
import assert from "node:assert/strict";
import { dedupeGathered, findImages, findTopImages, imageKey, interleaveProviders, isFetchableHttps, searchWikimedia, type Gathered } from "./search";
import { keepPriorSuggestions, runPhotoQueue, type PhotoProposal } from "./bulk";
import { imageRequest, ImageRequestError } from "./client";
import { queryTiers } from "./queries";
import { probeImage } from "./probe";
import { canOptimizePhoto } from "@/lib/photos";
import { getImageProps } from "next/image";

const photo = (id: string, title = "Tap water flowing from a faucet", provider: Gathered["provider"] = "wikimedia"): Gathered => ({ url: `https://upload.wikimedia.org/${id}.jpg`, thumb: `https://upload.wikimedia.org/${id}.jpg`, width: 1600, height: 1000, credit: "Photographer", license: "CC BY 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Photo.jpg", provider, title, description: title, alt: title });
const proposal = (id: string): PhotoProposal => ({ id, candidates: [{ ...photo(id), id }], queries: ["tap water"], notes: [], status: "ready" });

test("bulk search covers all 141 selected problems, including the odd last batch", async () => {
  const items = Array.from({ length: 141 }, (_, i) => ({ id: i + 1 }));
  const searched: number[] = [], results: PhotoProposal[] = [];
  const result = await runPhotoQueue(items, { signal: new AbortController().signal, onStart: () => {}, onCancel: () => {}, onResult: (_row, result) => results.push(result),
    search: async batch => { assert.ok(batch.length <= 2); searched.push(...batch.map(row => row.id)); return { proposals: batch.map(row => proposal(String(row.id))) }; },
  });
  assert.equal(result.checked, 141); assert.equal(result.stopped, null); assert.equal(results.length, 141);
  assert.deepEqual(searched, items.map(row => row.id));
});

test("stopping an in-flight batch preserves completed suggestions and leaves unfinished work resumable", async () => {
  const active = new AbortController(), found: string[] = [], cancelled: number[] = [];
  const items = Array.from({ length: 7 }, (_, i) => ({ id: i + 1 })); let calls = 0;
  const result = await runPhotoQueue(items, { signal: active.signal, onStart: () => {}, onResult: (_row, result) => found.push(result.id), onCancel: rows => cancelled.push(...rows.map(row => row.id)),
    search: async batch => { if (++calls === 2) active.abort(); return { proposals: batch.map(row => proposal(String(row.id))) }; },
  });
  assert.equal(result.checked, 2); assert.deepEqual(found, ["1", "2"]); assert.deepEqual(cancelled, [3, 4]);
  const resumed: string[] = [];
  await runPhotoQueue(items.slice(2), { signal: new AbortController().signal, onStart: () => {}, onCancel: () => {}, onResult: (_row, p) => resumed.push(p.id), search: async rows => ({ proposals: rows.map(row => proposal(String(row.id))) }) });
  assert.deepEqual(resumed, ["3", "4", "5", "6", "7"]);
});

test("missing per-problem responses become retryable errors instead of getting stuck searching", async () => {
  const results: PhotoProposal[] = [];
  await runPhotoQueue([{ id: 1 }, { id: 2 }], { signal: new AbortController().signal, onStart: () => {}, onCancel: () => {}, onResult: (_row, result) => results.push(result), search: async () => ({ proposals: [proposal("1"), proposal("unrequested")] }) });
  assert.equal(results[0].status, "ready"); assert.equal(results[1].id, "2"); assert.equal(results[1].status, "error");
});

test("a failed or empty retry retains earlier suggestions instead of erasing them", () => {
  const previous = proposal("1");
  const merged = keepPriorSuggestions({ ...previous, candidates: [], status: "error", notes: ["Source timed out"] }, previous);
  assert.equal(merged.candidates[0].url, previous.candidates[0].url); assert.equal(merged.status, "ready");
  assert.ok(merged.notes.some(note => /Earlier suggestions are kept/.test(note)));
});

test("expired authentication stops a bulk run after one request and keeps prior results", async () => {
  let calls = 0;
  const result = await runPhotoQueue(Array.from({ length: 10 }, (_, i) => ({ id: i })), { signal: new AbortController().signal, onStart: () => {}, onCancel: () => {}, onResult: () => {}, search: async () => { calls++; throw new ImageRequestError("Sign in again", 401); } });
  assert.equal(calls, 1); assert.match(result.stopped!, /Sign in again/);
});

test("repeated per-problem provider outages stop the queue rather than making hundreds of failing requests", async () => {
  let calls = 0;
  const result = await runPhotoQueue(Array.from({ length: 141 }, (_, i) => ({ id: i })), { signal: new AbortController().signal, onStart: () => {}, onCancel: () => {}, onResult: () => {}, search: async rows => { calls++; return { proposals: rows.map(row => ({ ...proposal(String(row.id)), candidates: [], status: "error" })) }; } });
  assert.equal(calls, 3); assert.equal(result.checked, 6); assert.match(result.stopped!, /Photo sources repeatedly failed/);
});

function dependencies() {
  return { plan: async () => ({ queries: ["tap water"], source: "model" as const }),
    search: async () => [photo("water"), photo("unrelated", "A city skyline")], confirm: async (items: Gathered[]) => items,
    rank: async (items: Gathered[]) => items, now: () => 0 } as NonNullable<Parameters<typeof findImages>[1]>;
}
test("AI-rejected photos never return through the heuristic fallback", async () => {
  const deps = dependencies(); deps.rank = async () => [];
  const result = await findImages({ title: "Unsafe tap water" }, deps);
  assert.equal(result.candidates.length, 0); assert.ok(result.notes.some(note => /none passed/.test(note)));
});

test("a model outage keeps only topic-matched photos and labels them as keyword matches", async () => {
  const deps = dependencies(); deps.rank = async () => null;
  const result = await findImages({ title: "Unsafe tap water" }, deps);
  assert.equal(result.candidates.length, 1); assert.match(result.candidates[0].url, /water/);
  assert.equal(result.candidates[0].review, "metadata-only"); assert.ok(result.notes.some(note => /AI relevance review unavailable/.test(note)));
});

test("an off-topic photo from the wrong place is not returned, and the caption stays short", async () => {
  const car = "Not sure (European?) vintage car in Danielito neighborhood streets, Santa Clara, Cuba | Maquina vieja estacionada en las calles del barrio Danielito, Santa Clara, Cuba";
  const deps = dependencies();
  deps.plan = async () => ({ queries: ["grocery store", "food bank"], source: "model" });
  deps.search = async () => [photo("car", car), photo("grocery", "Grocery store produce aisle")];
  deps.rank = async (items: Gathered[]) => items;
  const result = await findImages({ title: "Food access that works for Delridge households", question: "Which change would make existing food support easier to use in Delridge?", city: "Seattle", state: "Washington", country: "United States" }, deps);
  assert.equal(result.candidates.length, 1);
  assert.match(result.candidates[0].url, /grocery/);
  assert.equal(result.candidates[0].caption?.includes("|"), false);
  assert.ok((result.candidates[0].caption || "").length <= 90);
  assert.equal(result.candidates[0].credit, "Photographer");
  deps.search = async () => [photo("car", car)];
  const empty = await findImages({ title: "Food access that works for Delridge households", city: "Seattle", state: "Washington", country: "United States" }, deps);
  assert.equal(empty.candidates.length, 0);
  assert.ok(empty.notes.some((note) => /No good photo match for this topic and place/.test(note)));
});

test("two problems in one batch do not receive the same photo", async () => {
  const shared = "https://upload.wikimedia.org/shared.jpg";
  const seen: string[][] = [];
  const result = await findTopImages([
    { id: "1", title: "Food access that works for Delridge households" },
    { id: "2", title: "Getting Seattle utility assistance to households that qualify" },
  ], undefined, async (input) => {
    seen.push([...(input.excludeUrls || [])]);
    const own = input.title?.includes("utility") ? "utility" : "food";
    return { candidates: [{ ...photo("shared"), url: shared, id: "shared", review: "ai-reviewed" as const }, { ...photo(own), id: own, review: "ai-reviewed" as const }], queries: ["subject"], notes: [], querySource: "fallback" as const };
  });
  assert.equal(result.proposals[0].candidates.some((item) => item.url === shared), true);
  assert.equal(result.proposals[1].candidates.some((item) => item.url === shared), false);
  assert.ok(seen[1].includes(shared));
  assert.equal(result.proposals[0].candidates.length > 0 && result.proposals[1].candidates.length > 0, true);
});

test("flickr size variants are one photo and provider cache entries are not shared by reference", async () => {
  const large = "https://live.staticflickr.com/65535/51555412505_4bdd3805e4_b.jpg";
  const small = "https://live.staticflickr.com/65535/51555412505_4bdd3805e4_m.jpg";
  assert.equal(imageKey(large), imageKey(small));
  assert.notEqual(imageKey(large), imageKey("https://live.staticflickr.com/65535/999_abcdef_b.jpg"));
});

test("retrying can exclude earlier photos and their Wikimedia thumbnail variants", async () => {
  const original = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Tap_water.jpg";
  const thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Tap_water.jpg/1600px-Tap_water.jpg";
  assert.equal(imageKey(original), imageKey(thumb));
  assert.equal(imageKey(original), imageKey(thumb.replace("upload.wikimedia.org", "thumb.wikimedia.org")));
  const deps = dependencies(); deps.search = async () => [{ ...photo("water"), url: thumb }];
  assert.equal((await findImages({ title: "Tap water", excludeUrls: [original] }, deps)).candidates.length, 0);
  assert.equal(dedupeGathered([{ ...photo("water"), url: thumb }, { ...photo("water"), url: original }]).length, 1);
  assert.equal(dedupeGathered([photo("one"), photo("two")]).length, 2, "Different files with identical captions must remain available");
});

test("provider pooling gives other providers room instead of truncating to Commons results", () => {
  const commons = Array.from({ length: 12 }, (_, i) => photo(String(i)));
  const result = interleaveProviders([commons, [photo("ov", "Tap water", "openverse")], [photo("us", "Tap water", "unsplash")]], 8);
  assert.equal(result[1].provider, "openverse"); assert.equal(result[2].provider, "unsplash");
});

test("bulk searches use the full individual search path and isolate one failed problem", async () => {
  const result = await findTopImages([{ id: "1", title: "Tap water", summary: "Actual context" }, { id: "2", title: "Gas prices" }], undefined, async input => {
    if (input.title === "Gas prices") throw new Error("Provider failed");
    assert.equal(input.summary, "Actual context");
    return { candidates: [{ ...photo("one"), id: "one", review: "ai-reviewed" as const }, { ...photo("two"), id: "two", review: "ai-reviewed" as const }], queries: ["tap water"], notes: [], querySource: "fallback" as const };
  });
  assert.equal(result.proposals[0].candidates.length, 2); assert.equal(result.proposals[1].status, "error");
});

test("fallback terms cover common problem subjects without generic landscapes or accidental bus matches", () => {
  for (const [title, expected] of [["Groceries cost too much", "grocery store"], ["ACA marketplace coverage falls", "medical clinic"], ["Gas prices are too high", "gas pump"], ["Air traffic control runs on outdated technology", "airport control tower"]]) assert.ok(queryTiers({ title }).flat().includes(expected));
  assert.ok(!queryTiers({ title: "Small businesses need help hiring" }).flat().includes("city bus"));
  assert.ok(!queryTiers({ title: "A very abstract unknown subject" }).flat().includes("landscape"));
});

test("image probes reject private addresses, credentials and nonstandard ports before any fetch", async () => {
  for (const url of ["https://127.0.0.1/a.jpg", "https://100.64.0.1/a.jpg", "https://user:password@example.org/a.jpg", "https://example.org:444/a.jpg"]) {
    assert.equal(isFetchableHttps(url), false); await assert.rejects(probeImage(url, new AbortController().signal));
  }
});

test("photos outside the optimizer allowlist render directly without widening the proxy allowlist", () => {
  for (const url of ["https://images.unsplash.com/photo-test.jpg", "https://images.pexels.com/photos/test.jpg", "https://photos.example.org/photo.jpg"]) {
    assert.equal(canOptimizePhoto(url), false);
    const { props } = getImageProps({ src: url, alt: "A cover photo", width: 1600, height: 1000, unoptimized: !canOptimizePhoto(url) });
    assert.equal(props.src, url); assert.equal(props.srcSet, undefined);
  }
  assert.equal(canOptimizePhoto("https://upload.wikimedia.org/photo.jpg"), true);
  assert.equal(canOptimizePhoto("https://live.staticflickr.com/photo.jpg"), true);
  assert.equal(canOptimizePhoto("https://upload.wikimedia.org.evil.example/photo.jpg"), false);
});

test("unreadable network responses return a recoverable error instead of leaving the finder busy", async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html>Unavailable</html>", { status: 200 });
  try { await assert.rejects(imageRequest({ mode: "find" }), /unreadable response/); }
  finally { globalThis.fetch = previous; }
});

test("successful provider queries are reused and HTTP-200 provider errors are surfaced", async () => {
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ query: { pages: [] } }); };
  try {
    await searchWikimedia("unique-cache-test-2026"); await searchWikimedia("unique-cache-test-2026"); assert.equal(calls, 1);
    globalThis.fetch = async () => Response.json({ error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy." } });
    await assert.rejects(searchWikimedia("unique-busy-test-2026"), /too-busy/);
  } finally { globalThis.fetch = previous; }
});
