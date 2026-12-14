import test from "node:test";
import assert from "node:assert/strict";
import { zodSchema } from "ai";
import type { ZodType } from "zod";
import { articleUrl, discoverFeed, parseFeed } from "./news";
import { brainSchemas, eligibleReactions } from "./brain";
import { DAY, verifyQuotes } from "./policy";
import { authorizedAutomation } from "./auth";

const now = Date.parse("2026-12-15T12:00:00Z");
test("wake-up endpoints reject missing and mismatched credentials", () => {
  assert.equal(authorizedAutomation(null,undefined),false);
  assert.equal(authorizedAutomation("Bearer undefined",undefined),false);
  assert.equal(authorizedAutomation("Bearer wrong","correct"),false);
  assert.equal(authorizedAutomation("Bearer correct","correct"),true);
});
test("RSS and Atom ingestion keep recent dated public headlines and normalize tracking URLs", () => {
  const rss = `<rss version="2.0"><channel><item><title>Transit fares rise</title><link>https://news.example/story?utm_source=rss</link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate><description>A local report.</description></item><item><title>Old story</title><link>https://news.example/old</link><pubDate>Mon, 14 Dec 2020 10:00:00 GMT</pubDate></item><item><title>No date</title><link>https://news.example/undated</link></item></channel></rss>`;
  const leads = parseFeed(rss,"https://news.example/feed",now);
  assert.equal(leads.length,1); assert.equal(leads[0].url,"https://news.example/story");
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Local planning update</title><link rel="alternate" href="https://news.example/planning"/><updated>2026-12-14T10:00:00Z</updated><summary>A report.</summary></entry></feed>`;
  assert.equal(parseFeed(atom,"https://news.example/feed",now)[0].title,"Local planning update");
});
test("feed discovery resolves an advertised RSS feed and rejects document entities", () => {
  assert.equal(discoverFeed('<link rel="alternate" type="application/rss+xml" href="/rss?section=local&amp;lang=en">',"https://news.example"),"https://news.example/rss?section=local&lang=en");
  assert.throws(()=>parseFeed('<!DOCTYPE rss [<!ENTITY secret SYSTEM "file:///etc/passwd">]><rss/>',"https://news.example",now));
  assert.throws(()=>articleUrl("http://127.0.0.1/","https://news.example"));
  assert.equal(verifyQuotes([{url:"https://news.example",quote:" ".repeat(50)}],[{url:"https://news.example",text:"A source page."}]),false);
});
test("reaction eligibility preserves cooldowns and never nudges an AI-only room", () => {
  assert.deepEqual(eligibleReactions({ hasFutureMeeting:true,aiIdeaAt:now,aiChatAt:now,humanAfterAI:false,now }),["ignore"]);
  const allowed=eligibleReactions({hasFutureMeeting:false,aiIdeaAt:now-8*DAY,aiChatAt:now-2*DAY,humanAfterAI:true,now});
  assert.ok(allowed.includes("nudge")); assert.ok(allowed.includes("meeting")); assert.ok(allowed.includes("idea"));
});
test("brain decision schemas require every property for strict structured output", async () => {
  function check(v:unknown) { if(!v || typeof v!=="object") return; const row=v as Record<string,unknown>; if(row.properties) assert.deepEqual([...(row.required as string[])].sort(),Object.keys(row.properties as object).sort()); Object.values(row).forEach(x=>Array.isArray(x)?x.forEach(check):check(x)); }
  for(const schema of Object.values(brainSchemas)) check(await zodSchema(schema as ZodType).jsonSchema);
});
