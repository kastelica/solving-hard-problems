import {NextResponse} from "next/server";
import {getViewer} from "./auth";
import {supabaseAdmin} from "./repository";
import {goalCommandSchema,sameGoalOrigin} from "./goals-api";
import {goalDraftSchema} from "./goals";
import {rateLimited} from "./subscribers";

export async function mutateGoal(request:Request,id:number|null,deps={viewer:getViewer,client:supabaseAdmin}){
 if(!sameGoalOrigin(request))return NextResponse.json({error:"Refresh this page before saving."},{status:403});
 const viewer=await deps.viewer();
 if(!viewer)return NextResponse.json({error:"Sign in to contribute to goals."},{status:401});
 if(rateLimited(`goal:${viewer.id}`,60,10*60*1000))return NextResponse.json({error:"Please wait a moment before saving more changes."},{status:429});
 const parsed=goalCommandSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||"Check the goal fields."},{status:400});
 const {action,data}=parsed.data;
 if((action==='propose'&&id!==null)||(action!=='propose'&&(id===null||!Number.isSafeInteger(id)||id<=0)))return NextResponse.json({error:"Choose a goal."},{status:400});
 if((action==='review'||action==='link-idea')&&viewer.role!=='admin')return NextResponse.json({error:"Admins review goals and organize existing ideas."},{status:403});
 if(action==='review'&&data.title!==undefined){const full=goalDraftSchema.safeParse(data);if(!full.success)return NextResponse.json({error:full.error.issues[0].message},{status:400});}
 const client=deps.client();
 if(!client)return NextResponse.json({error:"Goal changes need a live connection. Nothing was saved."},{status:503});
 const saved=await client.schema("shp").rpc("goal_action",{p_actor:viewer.id,p_action:action,p_goal_id:id,p_data:data});
 if(saved.error){const message=saved.error.code==='P0001'?saved.error.message:"The change could not be saved. Check the fields and retry.";return NextResponse.json({error:message},{status:/not found/i.test(message)?404:/admins|only|assigned to another/i.test(message)?403:400});}
 return NextResponse.json({saved:true,...saved.data});
}
