import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

let db: PGlite;
before(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  for (const file of ["001_shp_initial.sql", "002_profiles_and_admin.sql", "003_problem_images_and_featured.sql", "004_geo_taxonomy.sql", "005_subscribers.sql", "006_images.sql", "006_support_pledge_source.sql", "007_idea_short_title.sql", "008_content_automation.sql", "shp_009_idea_workspace.sql", "shp_010_richer_votes.sql", "shp_011_ai_brain.sql"]) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
});
beforeEach(async () => {
  await db.exec("truncate shp.automation_runs,shp.posts,shp.events cascade; update shp.automation_settings set enabled=true,daily_limit=10,lock_token=null,lock_until=null,platforms='{}'; insert into shp.issues(id,title,question,category,scope,geo_level,country) values(42,'Food costs','What could help?','Affordability','National','country','United States') on conflict(id) do nothing;");
});
after(async () => { await db?.close(); });
async function begin() { return (await db.query<{ id: string | null }>("select shp.automation_begin_run() as id")).rows[0].id; }
async function commit(run: string, key: string, kind: string, payload: Record<string, unknown>, sources: unknown[] = [], target: string | null = null) {
  return (await db.query<{ id: string }>("select shp.automation_commit_item($1::uuid,$2,$3,$4::jsonb,$5::jsonb,$6) as id", [run,key,kind,JSON.stringify(payload),JSON.stringify(sources),target])).rows[0].id;
}
test("disabled worker cannot acquire a lease and active runs exclude duplicate invocations", async () => {
  await db.exec("update shp.automation_settings set enabled=false");
  assert.equal(await begin(), null);
  await db.exec("update shp.automation_settings set enabled=true");
  assert.ok(await begin()); assert.equal(await begin(), null);
});
test("daily budget and idempotency are enforced transactionally", async () => {
  await db.exec("update shp.automation_settings set daily_limit=1");
  const run = (await begin())!;
  const id = await commit(run,"starter:42","chat",{ issueId:42,body:"Which food access constraint should people investigate first?",placeLabel:"United States" });
  assert.equal(await commit(run,"starter:42","chat",{ issueId:42,body:"A retry must not add another post." }),id);
  await assert.rejects(commit(run,"second","idea",{ issueId:42,body:"Proposed pilot",shortTitle:"A pilot",metric:"A metric",risk:"A risk" }),/Daily content limit/);
  const posts = (await db.query<{ author: string }>("select author from shp.posts")).rows;
  assert.equal(posts.length,1); assert.equal(posts[0].author,"SHP AI");
  assert.equal((await db.query("select * from shp.chat_meta")).rows.length,1);
});
test("a failed multi-table write leaves no orphan ledger or post", async () => {
  const run = (await begin())!;
  await assert.rejects(commit(run,"bad","chat",{ issueId:42,body:null }));
  assert.equal((await db.query("select * from shp.automation_items")).rows.length,0);
  assert.equal((await db.query("select * from shp.posts")).rows.length,0);
});
test("expired workers are fenced out of subsequent runs", async () => {
  const old = (await begin())!;
  await db.exec("update shp.automation_settings set lock_until=now()-interval '1 minute'");
  const next = (await begin())!; assert.notEqual(next,old);
  await assert.rejects(commit(old,"stale","chat",{ issueId:42,body:"Stale worker" }),/lease/);
  assert.equal((await db.query<{ status: string }>("select status from shp.automation_runs where id=$1",[old])).rows[0].status,"interrupted");
});
test("country coverage keeps city, state and coordinates absent", async () => {
  await db.exec("insert into shp.automation_targets(id,geo_level,country) values('country-test','country','Canada') on conflict do nothing");
  const run = (await begin())!;
  await commit(run,"canada-topic","problem",{ title:"A national topic",question:"What might help?",category:"Society",slug:"country-test-topic",summary:"A source-supported national topic.",evidence:[] },[{url:"https://www.canada.ca/report"}],"country-test");
  const row = (await db.query<{ city:null;state:null;latitude:null;country:string;scope:string }>("select * from shp.issues where slug='country-test-topic'")).rows[0];
  assert.equal(row.city,null); assert.equal(row.state,null); assert.equal(row.latitude,null); assert.equal(row.country,"Canada");
  await db.exec("delete from shp.issues where slug='country-test-topic'");
});
test("meeting proposals stay private until explicit logistics confirmation", async () => {
  const run = (await begin())!;
  const id = await commit(run,"proposal:42","meeting_proposal",{ issueId:42,title:"Food access working session",agenda:"Compare constraints and choose a pilot." });
  assert.equal((await db.query("select * from shp.events")).rows.length,0);
  const confirm = { host:"Confirmed host",hostConfirmed:true,venue:"Online room",startsAt:new Date(Date.now()+86400000).toISOString(),online:true,joinUrl:"https://example.org/room",sourceUrl:"https://example.org/event" };
  await db.query("select shp.automation_confirm_meeting($1,$2::jsonb)",[id,JSON.stringify(confirm)]);
  const event = (await db.query<{ source_kind:string;ai_generated:boolean }>("select * from shp.events")).rows[0];
  assert.equal(event.source_kind,"shp"); assert.equal(event.ai_generated,true);
  await assert.rejects(db.query("select shp.automation_confirm_meeting($1,$2::jsonb)",[id,JSON.stringify(confirm)]),/no longer/);
});
test("promotion claims are at most once, and unknown sends never auto-requeue", async () => {
  await db.exec("update shp.automation_settings set platforms=array['x'],social_enabled=true; insert into shp.events(id,title,format,starts_at,issue_id,source_url,organizer_name,source_kind) values(90,'Public workshop',0,now()+interval '2 days',42,'https://example.org/event','City Office','public')");
  const run = (await begin())!;
  const item = await commit(run,"promote:90","promotion",{ issueId:42,eventId:90,siteBody:"SHP AI found an upcoming workshop.",copy:{x:"Public workshop. Curated by SHP AI."} });
  const delivery = (await db.query<{ id:string }>("select id from shp.automation_deliveries where item_id=$1",[item])).rows[0].id;
  const claim = async () => (await db.query<{ claimed:boolean }>("select shp.automation_claim_delivery($1,$2) as claimed",[delivery,run])).rows[0].claimed;
  assert.equal(await claim(),true); assert.equal(await claim(),false);
  await db.query("update shp.automation_deliveries set status='unknown' where id=$1",[delivery]);
  assert.equal(await claim(),false);
});
test("automation tables and functions are unavailable to anonymous clients", async () => {
  const result = await db.query<{ allowed:boolean }>("select has_table_privilege('anon','shp.automation_settings','select') or has_function_privilege('anon','shp.automation_begin_run()','execute') as allowed");
  assert.equal(result.rows[0].allowed,false);
});
test("member requests preserve the coverage cursor and enforce a durable daily limit", async () => {
  const user = "00000000-0000-4000-8000-000000000001";
  await db.query("insert into shp.profiles(id,display_name) values($1,'Test member')",[user]);
  const request = async (id: string) => db.query("select shp.automation_request_place($1,$2::jsonb)",[user,JSON.stringify({ id,geo_level:"city",city:id,state:"California",country:"United States" })]);
  for (let i=0;i<10;i++) await request(`test-city-${i}`);
  await db.exec("update shp.automation_targets set last_checked_at=now(),enabled=false where id='test-city-0'");
  await request("test-city-0");
  const target = (await db.query<{ enabled:boolean;last_checked_at:unknown }>("select enabled,last_checked_at from shp.automation_targets where id='test-city-0'")).rows[0];
  assert.equal(target.enabled,false); assert.ok(target.last_checked_at);
  await assert.rejects(request("eleventh-city"),/Daily coverage/);
});
test("observer captures human contributions and suppresses AI feedback loops", async () => {
  await db.exec("insert into shp.posts(issue_id,kind,author,body) values(42,0,'SHP AI','An automated message'),(42,0,'Maya','What can we try next?')");
  const events = (await db.query<{ entity_table:string }>("select * from shp.brain_events")).rows;
  assert.equal(events.length,1); assert.equal(events[0].entity_table,"posts");
  const run = (await begin())!;
  const first = (await db.query<{ id:number }>("select id from shp.brain_claim_events($1,5)",[run])).rows;
  assert.equal(first.length,1);
  assert.equal((await db.query("select id from shp.brain_claim_events($1,5)",[run])).rows.length,0);
});
test("room nudge cooldown applies across different queued signals", async () => {
  const run = (await begin())!;
  await commit(run,"nudge-one","nudge",{issueId:42,body:"SHP AI: Which constraint should we investigate first?"});
  await assert.rejects(commit(run,"nudge-two","nudge",{issueId:42,body:"Another automatic nudge"}),/cooldown/);
});
test("deletions cannot be blocked by observer foreign keys", async () => {
  await db.exec("insert into shp.issues(id,title,question,category,scope,geo_level,country) values(99,'Temporary problem','What next?','Society','National','country','United States'); insert into shp.posts(issue_id,kind,author,body) values(99,0,'Maya','A human contribution'); delete from shp.issues where id=99");
  assert.equal((await db.query("select * from shp.brain_events where issue_id=99")).rows.length,0);
});
test("news and community queues share a bounded inspection allowance", async () => {
  const run = (await begin())!;
  await db.exec("insert into shp.brain_events(entity_table,entity_id,event_type) select 'posts','fake-'||n,'insert' from generate_series(1,10) n; insert into shp.brain_events(entity_table,entity_id,event_type) select 'news_articles','fake-'||n,'insert' from generate_series(1,10) n");
  const events = (await db.query<{ entity_table:string }>("select * from shp.brain_claim_events($1,5)",[run])).rows;
  assert.equal(events.length,5); assert.equal(events.filter(e=>e.entity_table==="news_articles").length,2);
  await db.exec("update shp.brain_events set attempts=40,claimed_at=now() where id=(select min(id) from shp.brain_events)");
  assert.equal((await db.query("select * from shp.brain_claim_events($1,5)",[run])).rows.length,0);
});
test("one outlet can supply the same story to two distinct geographic scopes", async () => {
  const sources = (await db.query<{id:string}>("insert into shp.news_sources(name,url,target_id) values('Example outlet','https://news.example/rss','state|united states|california|'),('Example outlet','https://news.example/rss','city|united states|california|san diego') returning id")).rows;
  for (const source of sources) await db.query("insert into shp.news_articles(source_id,url,title,published_at) values($1,'https://news.example/shared-story','A regional story',now()) on conflict(source_id,url) do nothing",[source.id]);
  assert.equal((await db.query("select * from shp.news_articles where url='https://news.example/shared-story'")).rows.length,2);
});
