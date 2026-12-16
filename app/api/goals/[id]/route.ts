import {NextResponse} from "next/server";
import {getViewer} from "@/lib/auth";
import {loadGoalDetail} from "@/lib/goals-server";
import {mutateGoal} from "@/lib/goals-api-route";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,{params}:Context){const {id}=await params;if(!/^\d+$/.test(id))return NextResponse.json({error:"Goal not found."},{status:404});try{const result=await loadGoalDetail(Number(id),await getViewer());return result?NextResponse.json(result,{headers:{"Cache-Control":"private, no-store"}}):NextResponse.json({error:"Goal not found."},{status:404});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Could not load this goal."},{status:503});}}
export async function POST(request:Request,{params}:Context){const {id}=await params;return mutateGoal(request,/^\d+$/.test(id)?Number(id):-1);}
