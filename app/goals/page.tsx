import {Suspense} from "react";
import {GoalsView} from "@/components/goals/goals-view";
import {pageMetadata} from "@/lib/seo";
export const metadata=pageMetadata({title:"Goals",description:"Shared outcomes for real problems, with ideas, votes, actions and recorded results.",path:"/goals"});
export default function Page(){return <Suspense fallback={<p className="wrap">Loading goals…</p>}><GoalsView/></Suspense>;}
