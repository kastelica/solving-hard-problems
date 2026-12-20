"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {useCommunity} from "@/lib/store";
import {useViewer} from "@/lib/viewer";
import {useGoals} from "@/lib/goals-client";
import {GOAL_STAGES,goalVoteStatus,nextGoalMeeting,type Goal,type GoalStage} from "@/lib/goals";
import {eventWhen,formatWhen} from "@/lib/event-when";
import type {GeoLevel} from "@/lib/geo";
import {findPlace,matchesScope,placeCatalog,type PlaceChoice} from "@/lib/places";
import {Plus} from "lucide-react";
import {CompactToolbar} from "../compact-toolbar";
import {GEO_FILTER_LABEL,ListHeader,SheetField,type FilterChip} from "../list-header";
import {GeoLevelPills} from "../geo-filters";
import {PlaceSelect} from "../place-select";
import {GoalForm} from "./goal-form";
import styles from "./goals.module.css";

export function GoalCard({goal}:{goal:Goal}){
 const {data}=useCommunity();
 const meeting=nextGoalMeeting(data.events,goal);
 const line=goal.outcome.replace(/\s+/g," ").trim();
 const href=`/goals/${goal.id}`;
 const when=meeting?formatWhen(eventWhen(meeting),{month:"short",day:"numeric"}):"";
 return <article className={styles.card}>
  <h2>{goal.title}</h2>
  {line?<p className={styles.line}>{line}</p>:null}
  <div className={styles.signals}>
   <p className={styles.signal}>{goalVoteStatus(goal)}</p>
   {meeting?<Link className={styles.meetingChip} href={`/meetings?event=${meeting.id}`} aria-label={`Upcoming meeting ${when}: ${meeting.title}`}>Meeting · {when}</Link>:null}
  </div>
  <Link className={styles.open} href={href}>Open goal<span className="sr">: {goal.title}</span></Link>
 </article>;
}
export function GoalsView(){
 const params=useSearchParams(),router=useRouter(),viewer=useViewer(),{data,open}=useCommunity(),catalog=useGoals();
 const [query,setQuery]=useState(""),[stage,setStage]=useState(""),[layout,setLayout]=useState("Cards"),[level,setLevel]=useState<"all"|GeoLevel>("all"),[placeKey,setPlaceKey]=useState(""),[form,setForm]=useState(false);
 const problem=params.get('problem');const problemId=problem&&/^\d+$/.test(problem)?Number(problem):undefined;
 const place=useMemo(()=>findPlace(placeCatalog(data.issues),placeKey,level),[data.issues,placeKey,level]);
 useEffect(()=>{if(params.get('propose')==='1'&&viewer)setForm(true);const idea=params.get('idea');if(idea&&/^\d+$/.test(idea))open({type:'idea',id:Number(idea)});},[params,viewer,open]);
 const approved=catalog.goals.filter(g=>g.approval==='approved');
 const goals=approved.filter(g=>{const issue=data.issues.find(i=>i.id===g.primaryIssueId);return (problemId==null||g.primaryIssueId===problemId||g.relatedIssueIds.includes(problemId))&&(!stage||g.stage===stage)&&(!issue||matchesScope(issue,level,place))&&`${g.title} ${g.outcome} ${issue?.title??''}`.toLowerCase().includes(query.trim().toLowerCase());});
 const mine=catalog.goals.filter(g=>g.mine&&g.approval!=='approved');
 function choosePlace(key:string,choice:PlaceChoice|null){setPlaceKey(key);if(choice)setLevel(choice.level);}
 function chooseLevel(next:"all"|GeoLevel){setLevel(next);setPlaceKey("");}
 const linked=problemId!=null?data.issues.find(issue=>issue.id===problemId):undefined;
 const pending=catalog.goals.filter(goal=>goal.approval==="pending").length;
 const proposeHref=`/login?next=${encodeURIComponent("/goals?propose=1"+(problemId!=null?`&problem=${problemId}`:""))}`;
 function clearProblem(){const next=new URLSearchParams(params.toString());next.delete("problem");const queryString=next.toString();router.push(queryString?`/goals?${queryString}`:"/goals");}
 const chips:FilterChip[]=[];
 if(place)chips.push({id:"place",label:place.label,onRemove:()=>{setPlaceKey("");setLevel("all");}});
 else if(level!=="all")chips.push({id:"level",label:GEO_FILTER_LABEL[level],onRemove:()=>{setLevel("all");setPlaceKey("");}});
 if(stage in GOAL_STAGES)chips.push({id:"stage",label:GOAL_STAGES[stage as GoalStage],onRemove:()=>setStage("")});
 if(problemId!=null)chips.push({id:"problem",label:linked?.title??"This problem",onRemove:clearProblem});
 function clearFilters(){setLevel("all");setPlaceKey("");setStage("");if(problemId!=null)clearProblem();}
 const stages=[{value:"",label:"All stages"},...Object.entries(GOAL_STAGES).map(([value,label])=>({value,label}))];
 return <section className={`wrap catalogue ${styles.index}`}>
  <ListHeader
   title="Goals"
   lede="Choose an outcome. Compare approaches. Work toward a result."
   desktop={<><div className={styles.pageHead}><div><h1>Goals</h1><p>Choose an outcome. Compare approaches. Work toward a result.</p></div><div className={styles.actions}>{viewer?.role==="admin"?<Link href="/admin/goals">Review proposals{pending?` (${pending})`:""}</Link>:null}{viewer?<button className="primary" onClick={()=>setForm(true)}>Propose a goal</button>:<Link className="primary" href={proposeHref}>Propose a goal</Link>}</div></div>
   <CompactToolbar issues={data.issues} level={level} onLevel={chooseLevel} placeKey={place?.key??""} onPlace={choosePlace} types={stages} typeValue={stage} onType={setStage} typeLabel="Goal status" query={query} onQuery={setQuery} searchLabel="Find a goal" countLabel={`${goals.length} ${goals.length===1?"goal":"goals"}`} views={[{id:"Cards",label:"Cards"},{id:"List",label:"List"},{id:"Board",label:"Board"}]} view={layout} onView={setLayout}/></>}
   actions={<>{viewer?.role==="admin"?<Link href="/admin/goals" aria-label={pending?`Review proposals, ${pending} waiting`:"Review proposals"}>Review{pending?<span className="filterCount">{pending}</span>:null}</Link>:null}{viewer?<button className="primary" type="button" aria-label="Propose a goal" onClick={()=>setForm(true)}><Plus aria-hidden/> Propose</button>:<Link className="primary" href={proposeHref} aria-label="Propose a goal"><Plus aria-hidden/> Propose</Link>}</>}
   query={query} onQuery={setQuery} searchLabel="Find a goal" chips={chips} onClear={clearFilters} countLabel={`${goals.length} ${goals.length===1?"goal":"goals"}`} views={[{id:"Cards",label:"Cards"},{id:"List",label:"List"},{id:"Board",label:"Board"}]} view={layout} onView={setLayout}
   filters={<><SheetField label="Geography"><GeoLevelPills level={level} onLevel={chooseLevel}/></SheetField><SheetField label="Place"><PlaceSelect issues={data.issues} value={place?.key??""} onChange={choosePlace}/></SheetField><SheetField label="Goal status"><select aria-label="Goal status" value={stage} onChange={event=>setStage(event.target.value)}>{stages.map(item=><option key={item.value||"all"} value={item.value}>{item.label}</option>)}</select></SheetField>{problemId!=null?<p className="listSheetNote">Showing goals linked to {linked?.title??"this problem"}. <button type="button" onClick={clearProblem}>Show all goals</button></p>:null}</>}
  />
  {problemId!=null?<p className={`${styles.help} listHidePhone`}>Showing goals linked to this problem. <Link href="/goals">Show all goals →</Link></p>:null}
  {catalog.error?<p className={styles.error} role="alert">{catalog.error} <button className="textLink" onClick={()=>void catalog.refresh()}>Retry</button></p>:!catalog.ready?<p>Loading goals…</p>:null}
  {catalog.ready&&!catalog.error&&!goals.length?<div className={styles.empty}><h2>No goals match this view</h2><p>Try another filter, or propose an outcome for a problem you care about.</p></div>:layout==='Board'?<div className={styles.board}>{Object.entries(GOAL_STAGES).map(([key,label])=><section key={key}><h2>{label}<small>{goals.filter(g=>g.stage===key).length}</small></h2>{goals.filter(g=>g.stage===key).map(g=><GoalCard key={g.id} goal={g}/>)}</section>)}</div>:<div className={layout==='List'?styles.list:styles.deck}>{goals.map(g=><GoalCard key={g.id} goal={g}/>)}</div>}
  {mine.length?<section className={styles.proposals}><h2>Your proposals</h2><p>These are visible to you and admins while they are reviewed.</p>{mine.map(g=><Link key={g.id} href={`/goals/${g.id}`}><strong>{g.title}</strong><span>{g.approval==='pending'?'Awaiting review':'Needs revision'}</span></Link>)}</section>:null}
  {form?<GoalForm problemId={problemId} onClose={()=>setForm(false)} onSaved={id=>{setForm(false);router.push(`/goals/${id}`);}}/>:null}
 </section>;
}
