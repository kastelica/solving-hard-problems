import { z } from "zod";
import rules from "@/data/goal-outcomes.json";
import { eventWhen } from "./event-when";
import type { Community, EventRec, Issue } from "./types";
import { emptyTally, type VoteChoice, type VoteTally } from "./idea-votes";

export const GOAL_STAGES = { planning: "Planning", working: "In progress", measuring: "Measuring results", achieved: "Achieved", paused: "Paused" } as const;
export type GoalStage = keyof typeof GOAL_STAGES;
export type Goal = {
  id:number; primaryIssueId:number; relatedIssueIds:number[]; title:string; outcome:string; metric:string;
  baseline:number|null; target:number|null; unit:string; dueDate:string|null; stage:GoalStage;
  approval:"pending"|"approved"|"declined"; reviewNote:string; origin:string; createdAt:string;
  creatorName:string; mine:boolean; canEdit:boolean; ideaIds:number[]; tally:VoteTally; vote:VoteChoice|null; voteReason?:string;
  stepCount:number; doneCount:number; resultCount:number; ideaStepCount?:number; ideaDoneCount?:number;
};
export type GoalStep = {id:number;label:string;done:boolean;dueDate:string|null;assignee:string|null;mine:boolean;canChange:boolean};
export type GoalUpdate = {id:number;kind:"discussion"|"result"|"update";body:string;value:number|null;sourceUrl:string|null;author:string;createdAt:string};
export type GoalDetail = {goal:Goal;steps:GoalStep[];updates:GoalUpdate[];member:boolean;memberCount:number;ideas?:import("./types").Post[];ideaSteps?:(import("./idea-workspace").IdeaStep & {ideaTitle:string})[];latestResult?:GoalUpdate|null;concerns?:{reason:string;at:string}[]};

const optionalNumber=z.preprocess(value=>value===""||value==null?null:Number(value),z.number().finite().min(-1e12).max(1e12).nullable());
export const goalDraftFields=z.object({
  title:z.string().trim().min(8,"Give the goal a clear outcome title.").max(140),
  outcome:z.string().trim().min(30,"Describe what would change for people.").max(2000),
  metric:z.string().trim().min(10,"Describe how success would be measured.").max(600),
  primaryIssueId:z.number().int().min(0),relatedIssueIds:z.array(z.number().int().min(0)).max(12).default([]),
  baseline:optionalNumber,target:optionalNumber,unit:z.string().trim().max(80).default(""),
  dueDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
});
export const goalDraftSchema=goalDraftFields.superRefine((goal,ctx)=>{
  if(goal.relatedIssueIds.includes(goal.primaryIssueId))ctx.addIssue({code:"custom",path:["relatedIssueIds"],message:"The primary problem is already linked."});
  if((goal.baseline!==null||goal.target!==null)&& (goal.baseline===null||goal.target===null||!goal.unit))ctx.addIssue({code:"custom",path:["target"],message:"A numeric target needs a baseline, target and unit."});
  if(goal.target!==null&&goal.target===goal.baseline)ctx.addIssue({code:"custom",path:["target"],message:"The target must differ from the baseline."});
});
export type GoalDraft=z.infer<typeof goalDraftSchema>;

export function suggestedGoal(issue:Pick<Issue,"title"|"category"|"successMetric">) {
  const hit=rules.find(rule=>new RegExp(rule.pattern,"i").test(issue.title));
  return hit?{title:hit.title,outcome:hit.outcome,metric:issue.successMetric?.trim()||hit.metric}:{
    title:`Improve ${issue.category.toLowerCase()} outcomes for people affected`,
    outcome:`People affected by “${issue.title}” experience a sustained improvement in the conditions described in this problem.`,
    metric:issue.successMetric?.trim()||"Agree on a baseline and track the change experienced by people affected.",
  };
}
export function sampleGoals(data:Community):Goal[] {
  return data.issues.flatMap(issue=>{
    const ideaIds=data.posts.filter(post=>post.kind===3&&post.issueId===issue.id).map(post=>post.id);
    if(!ideaIds.length)return [];
    return [{id:issue.id+1,primaryIssueId:issue.id,relatedIssueIds:[],...suggestedGoal(issue),baseline:null,target:null,unit:"",dueDate:null,stage:"planning" as const,approval:"approved" as const,reviewNote:"",origin:"imported",createdAt:"",creatorName:"Existing community work",mine:false,canEdit:false,ideaIds,tally:emptyTally(),vote:null,stepCount:0,doneCount:0,resultCount:0}];
  });
}
/** Short, real vote status for a goal card. Counts come only from the stored tally. */
export function goalVoteStatus(goal: Pick<Goal, "tally" | "vote">): string {
  const { support, notYet, abstain } = goal.tally;
  const weighed = support + notYet + abstain;
  const publicLabel =
    support > 0
      ? support === 1 ? "1 support" : `${support} support`
      : weighed === 0
        ? "No votes yet"
        : weighed === 1
          ? notYet === 1 ? "1 not yet" : "1 abstain"
          : `${weighed} weighed in`;
  if (goal.vote === "Support") return `You support this · ${publicLabel}`;
  if (goal.vote === "Not yet") return `You said not yet · ${publicLabel}`;
  if (goal.vote === "Abstain") return `You abstained · ${publicLabel}`;
  return publicLabel;
}

/** Next real meeting linked to this goal or one of its ideas. Illustrative sessions are not meetings. */
export function nextGoalMeeting(events: EventRec[], goal: Pick<Goal, "id" | "ideaIds">, now = new Date()) {
  return events
    .filter((event) => !event.illustrative && (event.goalId === goal.id || (event.ideaPostId != null && goal.ideaIds.includes(event.ideaPostId))))
    .filter((event) => eventWhen(event, now).getTime() > now.getTime())
    .sort((a, b) => eventWhen(a, now).getTime() - eventWhen(b, now).getTime())[0] ?? null;
}

/** Numeric progress uses recorded outcomes, never task completion or support votes. */
export function measuredProgress(goal:Pick<Goal,"baseline"|"target">, value:number|null) {
  if(goal.baseline===null||goal.target===null||value===null||goal.baseline===goal.target)return null;
  return Math.max(0,Math.min(100,Math.round((value-goal.baseline)/(goal.target-goal.baseline)*100)));
}
export function publicGoal(goal:Pick<Goal,"approval">){return goal.approval==="approved";}
