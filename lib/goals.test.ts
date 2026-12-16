import test from 'node:test';
import assert from 'node:assert/strict';
import {goalDraftSchema,suggestedGoal,measuredProgress,sampleGoals} from './goals';
import {sampleCommunity} from './model';
import {collectMapItems,collectWorldwideItems} from './map-items';
import {goalCommandSchema,sameGoalOrigin} from './goals-api';
import {mutateGoal} from './goals-api-route';
import type {Viewer} from './member';
const draft={title:'Make a grocery budget go further',outcome:'People can obtain the food they need with less cost and travel burden.',metric:'Total cost of a consistent basket.',primaryIssueId:1,relatedIssueIds:[],baseline:100,target:80,unit:'dollars per week',dueDate:null};
const viewer={id:'00000000-0000-4000-8000-000000000003',role:'member',displayName:'Member'} as Viewer;
test('goal targets need a complete baseline, target and unit, with one distinct primary problem',()=>{
 assert.equal(goalDraftSchema.safeParse(draft).success,true);
 for(const patch of [{unit:''},{target:100},{baseline:null},{relatedIssueIds:[1]},{outcome:'Too vague'}])assert.equal(goalDraftSchema.safeParse({...draft,...patch}).success,false);
 assert.equal(goalDraftSchema.safeParse({...draft,baseline:null,target:null,unit:''}).success,true);
});
test('outcome suggestions distinguish health care, packaging waste and food recovery from transport or grocery tactics',()=>{
 for(const [title,expected]of [['Healthcare access','care'],['Edible food going to waste','food to people'],['Plastic packaging waste','materials'],['Groceries cost too much','grocery budget'],['Buses are too infrequent','trips']])assert.match(suggestedGoal({title,category:'Society'}).title,new RegExp(expected,'i'));
});
test('measurement progress works in both directions and never infers results from tasks or votes',()=>{
 assert.equal(measuredProgress({baseline:100,target:80},90),50);
 assert.equal(measuredProgress({baseline:10,target:20},15),50);
 assert.equal(measuredProgress({baseline:100,target:80},null),null);
 assert.equal(measuredProgress({baseline:null,target:null},20),null);
 assert.equal(measuredProgress({baseline:100,target:80},110),0);
});
test('sample grouping keeps original ideas intact and gives every idea one outcome group',()=>{
 const data=sampleCommunity(),before=JSON.stringify(data),goals=sampleGoals(data);
 assert.equal(JSON.stringify(data),before);
 assert.equal(goals.flatMap(g=>g.ideaIds).length,data.posts.filter(p=>p.kind===3).length);
 assert.equal(new Set(goals.flatMap(g=>g.ideaIds)).size,goals.flatMap(g=>g.ideaIds).length);
 assert.ok(goals.every(g=>g.tally.support===0&&g.resultCount===0));
});
test('map goal entries link to outcomes in the primary problem area and keep global goals off the pin map',()=>{
 const data=sampleCommunity(),goals=sampleGoals(data);
 const entries=collectMapItems(data,{level:'all',place:null,query:'',kind:2,goals});
 assert.ok(entries.length>0);assert.ok(entries.every(e=>e.goalId&&e.href===`/goals/${e.goalId}`));
 const world=collectWorldwideItems(data,{kind:2,query:'',goals});assert.ok(world.every(e=>e.goalId&&e.key.startsWith('world-g-')));
 assert.ok(!entries.some(e=>world.some(w=>w.goalId===e.goalId)));
});
function request(body:unknown,origin='https://solvinghardproblems.online'){return new Request('https://solvinghardproblems.online/api/goals',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});}
test('goal mutations reject cross-origin requests and require a real member session',async()=>{
 const fake={viewer:async()=>null,client:()=>{throw new Error('Must not reach the database');}} as Parameters<typeof mutateGoal>[2];
 assert.equal(sameGoalOrigin(request({},'https://evil.example')),false);
 assert.equal((await mutateGoal(request({},'https://evil.example'),null,fake)).status,403);
 assert.equal((await mutateGoal(request({action:'propose',data:draft}),null,fake)).status,401);
});
test('member-supplied actor IDs and approval fields cannot escalate a proposal',async()=>{
 let input:Record<string,unknown>|null=null;
 const deps={viewer:async()=>viewer,client:()=>({schema:()=>({rpc:async(_name:string,args:Record<string,unknown>)=>{input=args;return{data:{goalId:7},error:null};}})})} as unknown as Parameters<typeof mutateGoal>[2];
 const response=await mutateGoal(request({action:'propose',data:{...draft,approval:'approved',createdBy:'forged'},userId:'forged'}),null,deps);
 assert.equal(response.status,200);assert.equal(input!.p_actor,viewer.id);
 assert.equal((input!.p_data as Record<string,unknown>).approval,undefined);
 assert.equal((await mutateGoal(request({action:'review',data:{decision:'approved'}}),7,deps)).status,403);
});
test('goal commands reject invented actions and unsafe evidence links',()=>{
 assert.equal(goalCommandSchema.safeParse({action:'delete-all',data:{}}).success,false);
 assert.equal(goalCommandSchema.safeParse({action:'update',data:{kind:'result',body:'A recorded outcome',sourceUrl:'javascript:alert(1)'}}).success,false);
});
