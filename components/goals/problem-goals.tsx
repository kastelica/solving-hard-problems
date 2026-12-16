"use client";
import Link from "next/link";
import {useGoals} from "@/lib/goals-client";
import {GoalCard} from "./goals-view";
import styles from "./goals.module.css";
export function ProblemGoalsLink({problemId,label='Goals'}:{problemId:number;label?:string}){const {goals,ready}=useGoals();const count=goals.filter(g=>g.approval==='approved'&&(g.primaryIssueId===problemId||g.relatedIssueIds.includes(problemId))).length;return <Link href={`/goals?problem=${problemId}`}>{label}{ready?` · ${count}`:''}</Link>;}
export function ProblemGoals({problemId,preview=false}:{problemId:number;preview?:boolean}){
 const {goals,ready,error}=useGoals();const related=goals.filter(g=>g.approval==='approved'&&(g.primaryIssueId===problemId||g.relatedIssueIds.includes(problemId)));
 return <section className={styles.problemGoals}><header><h2>{preview?'What are we aiming to change?':'Goals for this problem'}</h2><Link href={`/goals?problem=${problemId}`}>All goals →</Link></header><p className={styles.help}>A goal names the outcome. Inside it, compare ideas, vote, take actions and record what changed.</p>{!ready?<p>Loading goals…</p>:error?<p>{error}</p>:related.length?(preview?related.slice(0,1):related).map(g=><GoalCard key={g.id} goal={g} compact/>):<p>No approved goal yet. Propose a clear outcome for the group to work toward.</p>}<Link className="outline" href={`/goals?propose=1&problem=${problemId}`}>Propose a goal</Link></section>;
}

export function HomeGoals(){const {goals,ready}=useGoals();const rows=goals.filter(g=>g.approval==='approved').slice(0,3);return ready&&rows.length?<section className={`wrap ${styles.problemGoals}`}><header><h2>Goals to work toward</h2><Link href="/goals">Explore goals →</Link></header><p className={styles.help}>Shared outcomes, with ideas to compare and practical ways to help.</p><div className={styles.deck}>{rows.map(g=><GoalCard key={g.id} goal={g} compact/>)}</div></section>:null;}
