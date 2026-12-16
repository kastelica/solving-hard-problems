import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
let db:PGlite;let imported:number;
const admin="00000000-0000-4000-8000-000000000001",member="00000000-0000-4000-8000-000000000002",other="00000000-0000-4000-8000-000000000003";
const draft={title:"Make a grocery budget go further",outcome:"Households can obtain the food they need with less financial and travel burden.",metric:"Weekly cost of a consistent basket of groceries.",primaryIssueId:900,relatedIssueIds:[901],baseline:100,target:80,unit:"dollars per week",dueDate:null};
async function action(actor:string,kind:string,goal:number|null,data:unknown={}){return(await db.query<{result:{goalId:number;id:number}}>("select shp.goal_action($1::uuid,$2,$3,$4::jsonb) result",[actor,kind,goal,JSON.stringify(data)])).rows[0].result;}
before(async()=>{
 db=new PGlite();await db.exec("create role anon;create role authenticated;create role service_role bypassrls;");
 for(const file of ["001_shp_initial.sql","002_profiles_and_admin.sql","003_problem_images_and_featured.sql","004_geo_taxonomy.sql","005_subscribers.sql","006_images.sql","006_support_pledge_source.sql","007_idea_short_title.sql","008_content_automation.sql","shp_009_idea_workspace.sql","shp_010_richer_votes.sql","shp_011_ai_brain.sql"]){await db.exec(await readFile(new URL(`../supabase/migrations/${file}`,import.meta.url),"utf8"));}
 await db.exec(`insert into shp.profiles(id,display_name,role) values('${admin}','Admin','admin'),('${member}','Member','member'),('${other}','Other','member');insert into shp.issues(id,title,question,category,scope) values(900,'Groceries cost too much','What can help?','Economy','National'),(901,'Food access gaps','What could change?','Society','National'),(902,'A future problem','What would help?','Society','National');insert into shp.posts(id,issue_id,kind,body,short_title) values(900,900,3,'Compare prices across neighborhood grocery stores.','Compare prices'),(901,900,3,'Try a small neighborhood buying group.','A buying group');insert into shp.plans(post_id,metric,risk,targets) values(900,'Basket cost','Missing prices',array[900,901]);insert into shp.votes(client_key,post_id,choice) values('legacy-client',900,'Support');insert into shp.idea_steps(post_id,label,done) values(900,'Recruit households',true);insert into shp.events(id,title,format,starts_at,day_offset,hour,minute,issue_id,idea_post_id) values(900,'Compare grocery approaches',1,now()+interval '2 days',0,12,0,900,900);`);
 await db.exec(await readFile(new URL('../supabase/migrations/shp_012_goals.sql',import.meta.url),'utf8'));
 imported=(await db.query<{id:number}>("select id from shp.goals where legacy_key='problem:900'")).rows[0].id;
});
after(async()=>{await db?.close();});
test("grouping preserves existing ideas, votes, tasks and meeting references without inventing goal votes",async()=>{
 assert.equal((await db.query("select id from shp.posts where goal_id=$1",[imported])).rows.length,2);
 assert.equal((await db.query<{choice:string}>("select choice from shp.votes where post_id=900")).rows[0].choice,"Support");
 assert.equal((await db.query<{done:boolean}>("select done from shp.idea_steps where post_id=900")).rows[0].done,true);
 assert.equal((await db.query<{goal_id:number}>("select goal_id from shp.events where id=900")).rows[0].goal_id,imported);
 assert.equal((await db.query("select * from shp.goal_votes")).rows.length,0);
 assert.equal((await db.query("select * from shp.goal_related_issues where goal_id=$1 and issue_id=901",[imported])).rows.length,1);
});
test("member proposals require admin approval and unrelated members cannot interact with private proposals",async()=>{
 const {goalId}=await action(member,"propose",null,draft);
 await assert.rejects(action(member,"review",goalId,{decision:"approved"}),/Admins review/);
 await assert.rejects(action(member,"vote",goalId,{choice:"Support"}),/approved first/);
 await assert.rejects(action(other,"revise",goalId,draft),/Goal not found/);
 await action(admin,"review",goalId,{decision:"approved"});
 await action(member,"vote",goalId,{choice:"Support"});await action(member,"vote",goalId,{choice:"Not yet"});
 assert.equal((await db.query("select * from shp.goal_votes where goal_id=$1",[goalId])).rows.length,1);
 await action(member,"vote",goalId,{choice:null});assert.equal((await db.query("select * from shp.goal_votes where goal_id=$1",[goalId])).rows.length,0);
});
test("declines explain revisions and resubmission returns to pending review",async()=>{
 const {goalId}=await action(member,"propose",null,draft);
 await assert.rejects(action(admin,"review",goalId,{decision:"declined",note:""}),/Explain/);
 await action(admin,"review",goalId,{decision:"declined",note:"Please narrow the success measure."});
 await action(member,"revise",goalId,draft);
 assert.equal((await db.query<{approval_status:string}>("select approval_status from shp.goals where id=$1",[goalId])).rows[0].approval_status,"pending");
});
test("new ideas attach to approved goals and uncovered automated goals remain pending",async()=>{
 const saved=await action(member,"add-idea",imported,{title:"Try a shared order",body:"Test a shared order with willing households and a local store.",metric:"Basket cost",risk:"Handling time"});
 assert.equal((await db.query<{goal_id:number}>("select goal_id from shp.posts where id=$1",[saved.id])).rows[0].goal_id,imported);
 await db.exec("insert into shp.posts(issue_id,kind,author,body) values(902,3,'SHP AI','A proposed pilot.');");
 assert.equal((await db.query<{approval_status:string}>("select approval_status from shp.goals where primary_issue_id=902")).rows[0].approval_status,"pending");
 await assert.rejects(db.exec(`insert into shp.posts(issue_id,kind,body,goal_id) values(902,3,'Wrong goal',${imported})`),/does not address/);
});
test("actions have assignments and completion never substitutes for an achieved result",async()=>{
 const {id}=await action(member,"add-step",imported,{label:"Measure the baseline basket"});
 await action(member,"claim-step",imported,{stepId:id,claimed:true});
 await assert.rejects(action(other,"step",imported,{stepId:id,done:true}),/assigned to another/);
 await action(member,"step",imported,{stepId:id,done:true});
 await assert.rejects(action(admin,"stage",imported,{stage:"achieved"}),/Record a result/);
 await action(member,"update",imported,{kind:"result",body:"The first measured basket cost was recorded.",value:95,sourceUrl:"https://example.org/result"});
 await action(admin,"stage",imported,{stage:"achieved"});
});
test("meeting creation needs actual host logistics and links to the goal",async()=>{
 const payload={title:"Compare the grocery pilots",startsAt:new Date(Date.now()+86400000).toISOString(),online:true,joinUrl:"https://example.org/room",hostConfirmed:true,agenda:"Compare the approaches and choose a small next step."};
 await assert.rejects(action(member,"meeting",imported,{...payload,hostConfirmed:false}),/host must confirm/);
 const {id}=await action(member,"meeting",imported,payload);
 assert.equal((await db.query<{goal_id:number}>("select goal_id from shp.events where id=$1",[id])).rows[0].goal_id,imported);
});
test("migration is repeatable without approving new pending goals or duplicating imported groups",async()=>{
 await db.exec(await readFile(new URL('../supabase/migrations/shp_012_goals.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select * from shp.goals where legacy_key='problem:900'")).rows.length,1);
 assert.equal((await db.query<{approval_status:string}>("select approval_status from shp.goals where primary_issue_id=902")).rows[0].approval_status,"pending");
});
test("goal tables and mutations keep direct anonymous and authenticated database access disabled",async()=>{
 for(const role of ["anon","authenticated"]){await db.exec(`set role ${role}`);try{await assert.rejects(db.query("select * from shp.goals"));await assert.rejects(action(member,"propose",null,draft));}finally{await db.exec("reset role");}}
});

test("catalogue keeps proposals private and reports original idea checklist totals",async()=>{
 const {goalId}=await action(member,"propose",null,draft);
 const catalog=async(actor:string|null)=>(await db.query<{value:Record<string,unknown>}>("select value from shp.goal_catalog($1::uuid) value",[actor])).rows.map(r=>r.value);
 assert.ok(!(await catalog(null)).some(g=>g.id===goalId));
 assert.ok(!(await catalog(other)).some(g=>g.id===goalId));
 assert.ok((await catalog(member)).some(g=>g.id===goalId));
 assert.ok((await catalog(admin)).some(g=>g.id===goalId));
 const grouped=(await catalog(null)).find(g=>g.id===imported)!;
 assert.equal(grouped.ideaStepCount,1);assert.equal(grouped.ideaDoneCount,1);
 assert.equal(grouped.vote,null);assert.equal(grouped.voteReason,"");assert.equal(grouped.canEdit,false);
});
test("AI observer queues approved goal activity and excludes unapproved proposals",async()=>{
 const {goalId}=await action(member,"propose",null,draft);
 assert.equal((await db.query("select * from shp.brain_events where entity_table='goals' and entity_id=$1",[String(goalId)])).rows.length,0);
 await action(admin,"review",goalId,{decision:"approved"});
 assert.equal((await db.query("select * from shp.brain_events where entity_table='goals' and entity_id=$1",[String(goalId)])).rows.length,1);
});
test("database and UI suggestions agree on specific outcomes",async()=>{
 const {suggestedGoal}=await import("./goals");
 for(const title of ["Healthcare access","Plastic packaging waste","Edible food going to waste","Climate resilience","Aging bridges","Small business fees","Renters need legal support","Disaster recovery delays"]){
  const result=(await db.query<{title:string;outcome:string;metric:string}>("select shp.goal_suggest_title($1) title,shp.goal_suggest_outcome($1) outcome,shp.goal_suggest_metric($1) metric",[title])).rows[0];
  assert.deepEqual(result,suggestedGoal({title,category:"Society"}));
  if(title==="Aging bridges")assert.match(result.title,/public services/);
  if(title==="Renters need legal support")assert.match(result.title,/homes/);
 }
});
