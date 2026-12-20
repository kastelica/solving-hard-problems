import test from "node:test";
import assert from "node:assert/strict";
import { GET as cron } from "@/app/api/cron/content/route";
import { GET as auto } from "@/app/api/cron/auto/route";
import { POST as react } from "@/app/api/ai/react/route";
import { POST as news } from "@/app/api/ai/news/route";

test("automation endpoints fail closed when secrets are not configured", async () => {
  const previous = { cron: process.env.CRON_SECRET, reaction: process.env.SHP_REACTION_SECRET };
  delete process.env.CRON_SECRET; delete process.env.SHP_REACTION_SECRET;
  try {
    const responses = await Promise.all([cron(new Request("https://example.org/api/cron/content")), auto(new Request("https://example.org/api/cron/auto")), react(new Request("https://example.org/api/ai/react",{method:"POST"})), news(new Request("https://example.org/api/ai/news",{method:"POST"}))]);
    assert.deepEqual(responses.map(r=>r.status),[401,401,401,401]);
  } finally {
    if(previous.cron===undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET=previous.cron;
    if(previous.reaction===undefined) delete process.env.SHP_REACTION_SECRET; else process.env.SHP_REACTION_SECRET=previous.reaction;
  }
});
test("preview deployments cannot run scheduled or webhook publication", async () => {
  const previous = { cron: process.env.CRON_SECRET, reaction: process.env.SHP_REACTION_SECRET, environment:process.env.VERCEL_ENV };
  process.env.CRON_SECRET="test-only"; process.env.SHP_REACTION_SECRET="test-only"; process.env.VERCEL_ENV="preview";
  try {
    for(const [handler,path,method] of [[cron,"cron/content","GET"],[auto,"cron/auto","GET"],[react,"ai/react","POST"],[news,"ai/news","POST"]] as const) {
      const response=await handler(new Request(`https://example.org/api/${path}`,{method,headers:{authorization:"Bearer test-only"}}));
      assert.equal((await response.json()).skipped,true);
    }
  } finally {
    for(const [key,value] of Object.entries({CRON_SECRET:previous.cron,SHP_REACTION_SECRET:previous.reaction,VERCEL_ENV:previous.environment})) { if(value===undefined) delete process.env[key]; else process.env[key]=value; }
  }
});
