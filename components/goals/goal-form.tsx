"use client";
import {useState,type FormEvent} from "react";
import {Modal,Field} from "../modal";
import {useCommunity} from "@/lib/store";
import {useGoals,goalCommand} from "@/lib/goals-client";
import {goalDraftSchema,suggestedGoal,type Goal} from "@/lib/goals";
import {geoBadge} from "@/lib/geo";
import styles from "./goals.module.css";

export function GoalForm({goal,problemId,onClose,onSaved}:{goal?:Goal;problemId?:number;onClose:()=>void;onSaved:(id:number)=>void}){
 const {data}=useCommunity(),catalog=useGoals();
 const [primary,setPrimary]=useState(goal?.primaryIssueId??problemId??data.issues[0]?.id??-1),[title,setTitle]=useState(goal?.title??""),[outcome,setOutcome]=useState(goal?.outcome??""),[metric,setMetric]=useState(goal?.metric??""),[due,setDue]=useState(goal?.dueDate??""),[baseline,setBaseline]=useState(goal?.baseline==null?"":String(goal.baseline)),[target,setTarget]=useState(goal?.target==null?"":String(goal.target)),[unit,setUnit]=useState(goal?.unit??""),[related,setRelated]=useState<number[]>(goal?.relatedIssueIds??[]),[query,setQuery]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const issue=data.issues.find(i=>i.id===primary);
 function suggest(){if(issue){const next=suggestedGoal(issue);setTitle(next.title);setOutcome(next.outcome);setMetric(next.metric);}}
 async function submit(event:FormEvent){event.preventDefault();setError("");const parsed=goalDraftSchema.safeParse({primaryIssueId:primary,title,outcome,metric,baseline,target,unit,dueDate:due||null,relatedIssueIds:related.filter(id=>id!==primary)});if(!parsed.success){setError(parsed.error.issues[0].message);return;}setBusy(true);try{const saved=await goalCommand(goal?.id??null,goal?"revise":"propose",parsed.data);await catalog.refresh();onSaved(saved.goalId);}catch(e){setError(e instanceof Error?e.message:"Could not save the goal.");}finally{setBusy(false);}}
 return <Modal wide title={goal?"Refine this goal":"Propose a goal"} onClose={onClose} footer={<><button className="outline" onClick={onClose}>Cancel</button><button form="goal-form" type="submit" className="primary" disabled={busy}>{busy?"Saving…":goal?"Save changes":"Submit for review"}</button></>}>
  <p className={styles.explanation}>{goal?.approval==='approved'?"Describe the outcome and how the group will judge progress.":"An admin reviews the outcome, scope and success measure before this goal appears publicly."}</p>
  <form id="goal-form" onSubmit={event=>void submit(event)} className={styles.form}>
   <Field label="Primary problem"><select required value={primary} onChange={e=>setPrimary(Number(e.target.value))}>{data.issues.map(i=><option key={i.id} value={i.id}>{i.title} · {geoBadge(i)}</option>)}</select></Field>
   <p className={styles.help}>The goal inherits its primary problem’s location. Other affected problems can be linked below.</p>
   {!goal&&issue?<button className="textLink" type="button" onClick={suggest}>Use an outcome suggestion to start</button>:null}
   <Field label="What should change?"><input required maxLength={140} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Make a healthy grocery budget go further"/></Field>
   <p className={styles.help}>Name an outcome for people. The possible approaches will become ideas inside this goal.</p>
   <Field label="Describe the outcome"><textarea required minLength={30} maxLength={2000} value={outcome} onChange={e=>setOutcome(e.target.value)} placeholder="Who should benefit, and what would be better for them?"/></Field>
   <Field label="How would we know it worked?"><textarea required minLength={10} maxLength={600} value={metric} onChange={e=>setMetric(e.target.value)} placeholder="Track the cost of the same grocery basket, including travel."/></Field>
   <p className={styles.help}>Choose an observable measure. Numbers can be added after establishing a baseline.</p>
   <details><summary>Add a numeric target or target date</summary><div className={styles.three}><Field label="Baseline"><input type="number" step="any" value={baseline} onChange={e=>setBaseline(e.target.value)}/></Field><Field label="Target"><input type="number" step="any" value={target} onChange={e=>setTarget(e.target.value)}/></Field><Field label="Unit"><input maxLength={80} value={unit} onChange={e=>setUnit(e.target.value)} placeholder="dollars per week"/></Field></div><Field label="Target date (optional)"><input type="date" value={due} onChange={e=>setDue(e.target.value)}/></Field></details>
   <details><summary>Link other related problems ({related.filter(id=>id!==primary).length})</summary><input aria-label="Find related problems" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search titles or places"/><div className={styles.relatedChoices}>{data.issues.filter(i=>i.id!==primary&&`${i.title} ${geoBadge(i)}`.toLowerCase().includes(query.toLowerCase())).map(i=><label key={i.id}><input type="checkbox" checked={related.includes(i.id)} disabled={!related.includes(i.id)&&related.length>=12} onChange={e=>setRelated(current=>e.target.checked?[...current,i.id]:current.filter(id=>id!==i.id))}/><span>{i.title}<small>{geoBadge(i)}</small></span></label>)}</div></details>
   {error?<p className={styles.error} role="alert">{error}</p>:null}
  </form>
 </Modal>;
}
