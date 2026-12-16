"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {useCommunity} from "@/lib/store";
import {useViewer} from "@/lib/viewer";
import {useGoals} from "@/lib/goals-client";
import {GOAL_STAGES,type Goal} from "@/lib/goals";
import {geoBadge,type GeoLevel} from "@/lib/geo";
import {findPlace,matchesScope,placeCatalog,problemHref,type PlaceChoice} from "@/lib/places";
import {CompactToolbar} from "../compact-toolbar";
import {GoalForm} from "./goal-form";
import styles from "./goals.module.css";

export function GoalCard({goal,compact=false}:{goal:Goal;compact?:boolean}){
 const {data}=useCommunity();const issue=data.issues.find(i=>i.id===goal.primaryIssueId);
 return <article className={compact?`${styles.card} ${styles.compact}`:styles.card}>
  <div className={styles.cardContext}><span>{issue?geoBadge(issue):""}</span><span>{GOAL_STAGES[goal.stage]}</span></div>
  <h2><Link href={`/goals/${goal.id}`}>{goal.title}</Link></h2><p className={styles.outcome}>{goal.outcome}</p>
  <div className={styles.measure}><span>Success measure</span><p>{goal.metric}</p></div>
  <div className={styles.cardNumbers}><Link href={`/goals/${goal.id}?tab=ideas`}>{goal.ideaIds.length} {goal.ideaIds.length===1?"idea":"ideas"}</Link><Link href={`/goals/${goal.id}?tab=actions`}>{goal.doneCount+(goal.ideaDoneCount??0)}/{goal.stepCount+(goal.ideaStepCount??0)} actions</Link><Link href={`/goals/${goal.id}?tab=results`}>{goal.resultCount} results</Link><span>{goal.tally.support} support</span></div>
  {issue?<Link href={problemHref(issue)} className={styles.primaryProblem}>{issue.title}</Link>:null}
 </article>;
}
export function GoalsView(){
 const params=useSearchParams(),router=useRouter(),viewer=useViewer(),{data,open}=useCommunity(),catalog=useGoals();
 const [query,setQuery]=useState(""),[stage,setStage]=useState(""),[layout,setLayout]=useState("Cards"),[level,setLevel]=useState<"all"|GeoLevel>("all"),[placeKey,setPlaceKey]=useState(""),[form,setForm]=useState(false);
 const problem=params.get('problem');const problemId=problem&&/^\d+$/.test(problem)?Number(problem):undefined;
 const place=useMemo(()=>findPlace(placeCatalog(data.issues),placeKey,level),[data.issues,placeKey,level]);
 useEffect(()=>{if(params.get('propose')==='1'&&viewer)setForm(true);const idea=params.get('idea');if(idea&&/^\d+$/.test(idea))open({type:'idea',id:Number(idea)});},[params,viewer,open]);
 const approved=catalog.goals.filter(g=>g.approval==='approved');
 const goals=approved.filter(g=>{const issue=data.issues.find(i=>i.id===g.primaryIssueId);return (!problemId||g.primaryIssueId===problemId||g.relatedIssueIds.includes(problemId))&&(!stage||g.stage===stage)&&(!issue||matchesScope(issue,level,place))&&`${g.title} ${g.outcome} ${issue?.title??''}`.toLowerCase().includes(query.trim().toLowerCase());});
 const mine=catalog.goals.filter(g=>g.mine&&g.approval!=='approved');
 function choosePlace(key:string,choice:PlaceChoice|null){setPlaceKey(key);if(choice)setLevel(choice.level);}
 return <section className={`wrap catalogue ${styles.index}`}>
  <div className={styles.pageHead}><div><h1>Goals</h1><p>Choose an outcome. Compare approaches. Work toward a result.</p></div><div className={styles.actions}>{viewer?.role==='admin'?<Link href="/admin/goals">Review proposals{catalog.goals.some(g=>g.approval==='pending')?` (${catalog.goals.filter(g=>g.approval==='pending').length})`:''}</Link>:null}{viewer?<button className="primary" onClick={()=>setForm(true)}>Propose a goal</button>:<Link className="primary" href={`/login?next=${encodeURIComponent('/goals?propose=1'+(problemId?`&problem=${problemId}`:''))}`}>Propose a goal</Link>}</div></div>
  <CompactToolbar issues={data.issues} level={level} onLevel={next=>{setLevel(next);setPlaceKey('');}} placeKey={place?.key??''} onPlace={choosePlace} types={[{value:'',label:'All stages'},...Object.entries(GOAL_STAGES).map(([value,label])=>({value,label}))]} typeValue={stage} onType={setStage} typeLabel="Goal status" query={query} onQuery={setQuery} searchLabel="Find a goal" countLabel={`${goals.length} goals`} views={[{id:'Cards',label:'Cards'},{id:'List',label:'List'},{id:'Board',label:'Board'}]} view={layout} onView={setLayout}/>
  {problemId?<p className={styles.help}>Showing goals linked to this problem. <Link href="/goals">Show all goals →</Link></p>:null}
  {catalog.error?<p className={styles.error} role="alert">{catalog.error} <button className="textLink" onClick={()=>void catalog.refresh()}>Retry</button></p>:!catalog.ready?<p>Loading goals…</p>:null}
  {catalog.ready&&!catalog.error&&!goals.length?<div className={styles.empty}><h2>No goals match this view</h2><p>Try another filter, or propose an outcome for a problem you care about.</p></div>:layout==='Board'?<div className={styles.board}>{Object.entries(GOAL_STAGES).map(([key,label])=><section key={key}><h2>{label}<small>{goals.filter(g=>g.stage===key).length}</small></h2>{goals.filter(g=>g.stage===key).map(g=><GoalCard key={g.id} goal={g} compact/>)}</section>)}</div>:<div className={layout==='List'?styles.list:styles.deck}>{goals.map(g=><GoalCard key={g.id} goal={g} compact={layout==='List'}/>)}</div>}
  {mine.length?<section className={styles.proposals}><h2>Your proposals</h2><p>These are visible to you and admins while they are reviewed.</p>{mine.map(g=><Link key={g.id} href={`/goals/${g.id}`}><strong>{g.title}</strong><span>{g.approval==='pending'?'Awaiting review':'Needs revision'}</span></Link>)}</section>:null}
  {form?<GoalForm problemId={problemId} onClose={()=>setForm(false)} onSaved={id=>{setForm(false);router.push(`/goals/${id}`);}}/>:null}
 </section>;
}
