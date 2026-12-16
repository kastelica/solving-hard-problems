import {NextResponse} from "next/server";
import {getViewer} from "@/lib/auth";
import {loadGoals} from "@/lib/goals-server";
import {mutateGoal} from "@/lib/goals-api-route";
export const dynamic="force-dynamic";
export async function GET(){try{return NextResponse.json(await loadGoals(await getViewer()),{headers:{"Cache-Control":"private, no-store"}});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Could not load goals."},{status:503});}}
export async function POST(request:Request){return mutateGoal(request,null);}
