import test from "node:test";
import assert from "node:assert/strict";
import { verifyQuotes } from "./policy";
import { groundEvidence, sourcePassages } from "./evidence";
import { readableSourceText, plainText, type SourcePage } from "./web";
import { assessNews } from "./news-review";
import type { brainStructured } from "./research";
import type { Target } from "./policy";
const quote = "The court’s public services remain disrupted while the investigation is ongoing.";
const page: SourcePage = {url:"https://example.org/court",title:"Court services disrupted",text:quote,html:"",checkedAt:"2026-12-15"};
const signal = AbortSignal.timeout(60000);
test("evidence tolerates typography but preserves negation, numbers, wording and source URLs", () => {
  assert.equal(verifyQuotes([{url:page.url,quote:quote.replace("’", "'")}],[page]),true);
  for (const fake of [quote.replace("remain disrupted","are restored"),quote.replace("ongoing","complete")]) assert.equal(verifyQuotes([{url:page.url,quote:fake}],[page]),false);
  assert.equal(verifyQuotes([{url:"https://evil.example/court",quote}],[page]),false);
  assert.equal(verifyQuotes([{url:page.url,quote:"There were 20 affected services in the court system."}],[{...page,text:"There were 200 affected services in the court system."}]),false);
});
test("quote repair selects real passages by ID and rejects unsupported or invented selections", async () => {
  let calls=0;
  const model: typeof brainStructured = async schema => { calls++; return schema.parse({supported:true,reason:"The original passage establishes continuing disruption.",passages:[0]}); };
  const repaired=await groundEvidence({harm:"Disrupted public services"},[{url:page.url,quote:"A generated paraphrase is not an exact source quotation."}],[page],signal,model);
  assert.deepEqual(repaired,[{url:page.url,quote}]); assert.equal(calls,1);
  await groundEvidence({},repaired!,[page],signal,model); assert.equal(calls,1);
  for(const selection of [{supported:false,reason:"Claims unsupported.",passages:[0]},{supported:true,reason:"Bad selection.",passages:[999]}]) {
    const invalid: typeof brainStructured=async schema=>schema.parse(selection);
    assert.equal(await groundEvidence({},[],[page],signal,invalid),null);
  }
});
test("article extraction prioritizes publisher article and decodes typographic entities", () => {
  const body=(quote+" ").repeat(6), nav="Subscription and navigation. ".repeat(1200);
  assert.equal(readableSourceText(`<nav>${nav}</nav><article>${body}</article><aside>${nav}</aside>`),body.trim());
  assert.equal(plainText('court&rsquo;s &#x2014; &ldquo;open&rdquo;'), 'court’s — “open”');
  assert.equal(sourcePassages([page])[0].quote,quote);
});
test("a failed initial quote can recover without bypassing the ongoing problem gates", async () => {
  const assessment={concreteProblem:true,ongoing:true,relevant:true,solvable:true,articleKind:"civic_problem",placeClear:true,geoLevel:"city",city:"San Diego",state:"California",country:"United States",tooVague:false,tooNarrow:false,topic:"court services",problem:"Court services remain disrupted",affected:"Court users",harm:"Users cannot access some public services",reason:"The investigation and disruptions continue.",evidence:[{url:page.url,quote:"The article says some court services remain offline for users."}]};
  let calls=0;
  const model: typeof brainStructured=async schema=>{ calls++;return schema.parse(calls===1?assessment:{supported:true,reason:"The source confirms ongoing disruption.",passages:[0]}); };
  const result=await assessNews(page,{geo_level:"city",city:"San Diego",state:"California",country:"United States"} as Target,signal,model);
  assert.equal(result.supported,true);assert.equal(calls,2);assert.equal(result.assessment.evidence[0].quote,quote);
  calls=0;
  const resolved:typeof brainStructured=async schema=>{calls++;return schema.parse({...assessment,ongoing:false});};
  assert.equal((await assessNews(page,{} as Target,signal,resolved)).supported,false);assert.equal(calls,1);
});
