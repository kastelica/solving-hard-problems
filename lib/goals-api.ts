import {z} from "zod";
import {goalDraftSchema,goalDraftFields} from "./goals";
const text=z.string().trim();
const day=text.regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const https=text.url().refine(value=>new URL(value).protocol==='https:',"Use an HTTPS source or meeting link.");
export const goalCommandSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("propose"),data:goalDraftSchema}),
 z.object({action:z.literal("revise"),data:goalDraftSchema}),
 z.object({action:z.literal("review"),data:goalDraftFields.partial().extend({decision:z.enum(["approved","declined"]),note:text.max(1000).optional()})}),
 z.object({action:z.literal("vote"),data:z.object({choice:z.enum(["Support","Not yet","Abstain"]).nullable(),reason:text.max(280).optional()})}),
 z.object({action:z.literal("join"),data:z.object({joined:z.boolean()})}),
 z.object({action:z.literal("stage"),data:z.object({stage:z.enum(["planning","working","measuring","achieved","paused"])})}),
 z.object({action:z.literal("add-step"),data:z.object({label:text.min(1).max(140),dueDate:day})}),
 z.object({action:z.literal("step"),data:z.object({stepId:z.number().int().positive(),done:z.boolean()})}),
 z.object({action:z.literal("claim-step"),data:z.object({stepId:z.number().int().positive(),claimed:z.boolean()})}),
 z.object({action:z.literal("update"),data:z.object({kind:z.enum(["discussion","result","update"]),body:text.min(5).max(4000),value:z.number().finite().min(-1e12).max(1e12).nullable().optional(),sourceUrl:https.nullable().optional()})}),
 z.object({action:z.literal("add-idea"),data:z.object({title:text.min(5).max(80),body:text.min(20).max(6000),metric:text.min(5).max(600),risk:text.min(5).max(600),parentId:z.number().int().min(0).nullable().optional(),sources:z.array(z.number().int().min(0)).max(20).optional()})}),
 z.object({action:z.literal("link-idea"),data:z.object({postId:z.number().int().min(0)})}),
 z.object({action:z.literal("meeting"),data:z.object({title:text.min(5).max(140),startsAt:text.refine(value=>Number.isFinite(Date.parse(value)),"Choose a date and time."),online:z.boolean(),joinUrl:https.nullable().optional(),venue:text.max(300).optional(),agenda:text.max(2000).optional(),hostConfirmed:z.literal(true)})}),
]);
export function sameGoalOrigin(request:Request){return request.headers.get("origin")===new URL(request.url).origin;}
