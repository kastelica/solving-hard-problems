import { supabaseAdmin } from "./repository";
import { sampleCommunity } from "./model";
import { sampleGoals, type Goal, type GoalDetail } from "./goals";
import type { Viewer } from "./member";

type Row=Record<string,unknown>;
export async function loadGoals(viewer:Viewer|null) {
  const client=supabaseAdmin();
  if(!client)return{goals:sampleGoals(sampleCommunity()),configured:false};
  const result=await client.schema("shp").rpc("goal_catalog",{p_actor:viewer?.id??null});
  if(result.error)throw new Error("Goals are being prepared. Please try again shortly.");
  return{goals:(result.data??[]) as Goal[],configured:true};
}
export async function loadGoalDetail(id:number,viewer:Viewer|null):Promise<GoalDetail|null>{
  const catalog=await loadGoals(viewer),goal=catalog.goals.find(g=>g.id===id);
  if(!goal)return null;
  const client=supabaseAdmin();
  if(!client)return{goal,steps:[],updates:[],member:false,memberCount:0};
  const db=client.schema("shp");
  const [steps,updates,members,ideas,lastResult,concerns,ideaSteps,results]=await Promise.all([
    db.from("goal_steps").select("*").eq("goal_id",id).order("position").order("id"),
    db.from("goal_updates").select("*").eq("goal_id",id).neq("kind","result").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
    db.from("goal_members").select("user_id").eq("goal_id",id),
    db.from("posts").select("id,issue_id,goal_id,kind,author,body,short_title,example,created_at").eq("goal_id",id).eq("kind",3).order("id"),
    db.from("goal_updates").select("*").eq("goal_id",id).eq("kind","result").not("measured_value","is",null).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1),
    goal.canEdit?db.from("goal_votes").select("reason,updated_at").eq("goal_id",id).eq("choice","Not yet").neq("reason","").order("updated_at",{ascending:false}).limit(50):Promise.resolve({data:[],error:null}),
    goal.ideaIds.length?db.from("idea_steps").select("id,post_id,label,done,position,suggested").in("post_id",goal.ideaIds).order("post_id").order("position"):Promise.resolve({data:[],error:null}),
    db.from("goal_updates").select("*").eq("goal_id",id).eq("kind","result").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  ]);
  if(results.error||steps.error||updates.error||members.error||ideas.error||lastResult.error||concerns.error||ideaSteps.error)throw new Error("Could not load this goal’s actions and updates. Please retry.");
  const rows=[...(steps.data??[]),...(updates.data??[]),...(results.data??[]),...(lastResult.data??[])],ids=[...new Set(rows.flatMap(row=>[row.user_id,row.assignee_id].filter(Boolean)))];
  const names=ids.length?await db.from("profiles").select("id,display_name").in("id",ids):{data:[]};
  const name=(id:unknown)=>names.data?.find(p=>p.id===id)?.display_name||"Member";
  const mapUpdate=(row:Row)=>({id:Number(row.id),kind:row.kind as "discussion"|"result"|"update",body:String(row.body),value:row.measured_value==null?null:Number(row.measured_value),sourceUrl:row.source_url?String(row.source_url):null,author:name(row.user_id),createdAt:String(row.created_at)});
  return{goal,ideaSteps:(ideaSteps.data??[]).map(row=>({id:Number(row.id),postId:Number(row.post_id),label:row.label,done:row.done,position:row.position,suggested:row.suggested,ideaTitle:ideas.data?.find(idea=>idea.id===row.post_id)?.short_title||"Idea"})),ideas:(ideas.data??[]).map(row=>({id:row.id,issueId:row.issue_id,goalId:row.goal_id,kind:3,author:row.author,body:row.body,shortTitle:row.short_title,example:row.example,createdAt:row.created_at})),latestResult:lastResult.data?.[0]?mapUpdate(lastResult.data[0]):null,concerns:concerns.data?.map(row=>({reason:row.reason,at:row.updated_at})),steps:(steps.data as Row[]).map(row=>({id:Number(row.id),label:String(row.label),done:row.done===true,dueDate:row.due_date?String(row.due_date):null,assignee:row.assignee_id?name(row.assignee_id):null,mine:row.assignee_id===viewer?.id,canChange:Boolean(viewer&&(!row.assignee_id||row.assignee_id===viewer.id||goal.canEdit))})),
    updates:([...(updates.data??[]),...(results.data??[])].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))) as Row[]).map(row=>({id:Number(row.id),kind:row.kind as "discussion"|"result"|"update",body:String(row.body),value:row.measured_value==null?null:Number(row.measured_value),sourceUrl:row.source_url?String(row.source_url):null,author:name(row.user_id),createdAt:String(row.created_at)})),member:members.data.some(row=>row.user_id===viewer?.id),memberCount:members.data.length};
}
