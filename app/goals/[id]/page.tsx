import {Suspense} from "react";
import {GoalWorkspace} from "@/components/goals/goal-workspace";
import {loadGoalDetail} from "@/lib/goals-server";
import {getViewer} from "@/lib/auth";
import {pageMetadata} from "@/lib/seo";
export const dynamic="force-dynamic";
type Props={params:Promise<{id:string}>};
export async function generateMetadata({params}:Props){const {id}=await params;const detail=await loadGoalDetail(Number(id),await getViewer()).catch(()=>null);return pageMetadata({title:detail?.goal.title??"Goal",description:detail?.goal.approval==='approved'?detail.goal.outcome:"A shared outcome for a problem on Solving Hard Problems.",path:`/goals/${id}`,noindex:!detail||detail.goal.approval!=='approved'});}
export default async function Page({params}:Props){const {id}=await params;return <Suspense fallback={<p className="wrap">Loading goal…</p>}><GoalWorkspace id={Number(id)}/></Suspense>;}
