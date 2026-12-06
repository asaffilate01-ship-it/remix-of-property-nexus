import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { collectPages } from "./portfolio-summary";
import { AUTOMATION_TRIGGER_OPTIONS, ENTITY_TABLES, validateAutomationTrigger, validateAutomationAction, validateAutomationDelay, SUPPORTED_ACTIONS } from "./automation-execution";

type Client=SupabaseClient<Database>;
async function operator(db:Client,userId:string){
  const [profile,roles]=await Promise.all([
    db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),
    db.from("user_roles").select("role").eq("user_id",userId),
  ]);
  if(profile.error||roles.error)throw new Error("Unable to verify automation access.");
  if(profile.data?.primary_role==="admin"||roles.data?.some(r=>r.role==="admin")){
    const {data,error}=await db.rpc("current_platform_admin_security_status").maybeSingle();
    if(error||!data?.is_authorized)throw new Error("Verify administrator access first.");
    return;
  }
  if(profile.data?.primary_role!=="agent")throw new Error("Automation management is unavailable for this role.");
}
async function membership(db:Client,userId:string,agency:string){
  const result=await db.rpc("is_agency_member",{_agency:agency,_user:userId});
  if(result.error)throw new Error("Unable to verify agency membership.");
  if(result.data===true)return;
  const owner=await db.from("agencies").select("id").eq("id",agency).eq("owner_id",userId).maybeSingle();
  if(owner.error||!owner.data)throw new Error("Agency unavailable.");
}
async function templateFor(db:Client,userId:string,id:string){
  await operator(db,userId);
  const result=await db.from("track_templates").select("*").eq("id",id).maybeSingle();
  if(result.error||!result.data)throw new Error("Workflow unavailable.");
  await membership(db,userId,result.data.agency_id);
  return result.data;
}
async function stepsFor(db:Client,id:string){
  return collectPages((from,to)=>db.from("track_steps").select("*").eq("template_id",id).order("step_order").order("id").range(from,to));
}
async function unused(db:Client,id:string){
  const r=await db.from("track_runs").select("id",{count:"exact",head:true}).eq("template_id",id);
  if(r.error||r.count===null)throw new Error("Unable to verify workflow history.");
  return r.count===0;
}
export const getAutomationEditor=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase;
   const template=await templateFor(db,context.userId,data.id);
   const [steps,neverRun]=await Promise.all([stepsFor(db,data.id),unused(db,data.id)]);
   return {template,steps,editable:!template.is_active&&neverRun};
 });
export const listAutomationWorkspace=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .handler(async({context})=>{
   const db=context.supabase,userId=context.userId;
   await operator(db,userId);
   const [owned,member]=await Promise.all([
     collectPages((from,to)=>db.from("agencies").select("id,name").eq("owner_id",userId).order("id").range(from,to)),
     collectPages((from,to)=>db.from("agency_members").select("agency_id").eq("user_id",userId).order("id").range(from,to)),
   ]);
   const ids=[...new Set([...owned.map(a=>a.id),...member.map(a=>a.agency_id)])];
   const groups=await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>collectPages((from,to)=>db.from("track_templates").select("id,agency_id,name,description,trigger_event,entity_type,is_active,updated_at,created_at").in("agency_id",ids.slice(i*50,(i+1)*50)).order("id").range(from,to))));
   const templates=groups.flat().sort((a,b)=>b.created_at.localeCompare(a.created_at)||a.id.localeCompare(b.id));
   return {templates,owned};
 });
export const createAutomationDraft=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({agencyId:z.string().uuid(),name:z.string().trim().min(1).max(120),triggerIndex:z.number().int().min(0).max(AUTOMATION_TRIGGER_OPTIONS.length-1)}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase;
   await operator(db,context.userId);
   const owner=await db.from("agencies").select("id").eq("id",data.agencyId).eq("owner_id",context.userId).maybeSingle();
   if(owner.error||!owner.data)throw new Error("Only the agency owner can create workflows.");
   const trigger=AUTOMATION_TRIGGER_OPTIONS[data.triggerIndex];
   const result=await db.from("track_templates").insert({agency_id:data.agencyId,name:data.name,trigger_event:trigger.event,entity_type:trigger.entity,is_active:false,created_by:context.userId}).select("id").single();
   if(result.error||!result.data)throw new Error("Unable to create workflow.");
   return {id:result.data.id};
 });
export const setAutomationActive=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({id:z.string().uuid(),active:z.boolean(),version:z.string().min(1).max(64)}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase;
   const tpl=await templateFor(db,context.userId,data.id);
   if(tpl.updated_at!==data.version)throw new Error("Workflow changed. Refresh and try again.");
   if(data.active){
     validateAutomationTrigger(tpl.trigger_event,tpl.entity_type);
     const steps=await stepsFor(db,tpl.id);
     if(!steps.length||steps.length>50)throw new Error("Save 1–50 valid steps before activation.");
     for(const step of steps){
       validateAutomationDelay(step.delay_amount,step.delay_unit);
       validateAutomationAction(step.action_type,tpl.entity_type,step.action_config);
     }
   }
   const changed=await db.from("track_templates").update({is_active:data.active}).eq("id",tpl.id).eq("agency_id",tpl.agency_id).eq("updated_at",data.version).select("id").maybeSingle();
   if(changed.error||!changed.data)throw new Error("Workflow changed or could not be saved.");
   return {ok:true};
 });
const stepWrite=z.discriminatedUnion("operation",[
  z.object({templateId:z.string().uuid(),operation:z.literal("add")}).strict(),
  z.object({templateId:z.string().uuid(),operation:z.literal("delete"),stepId:z.string().uuid(),version:z.string().min(1).max(64)}).strict(),
  z.object({templateId:z.string().uuid(),operation:z.literal("update"),stepId:z.string().uuid(),version:z.string().min(1).max(64),delayAmount:z.number().int().min(0).max(10000),delayUnit:z.enum(["minutes","hours","days"]),actionType:z.enum(SUPPORTED_ACTIONS),config:z.record(z.string(),z.unknown())}).strict(),
]);
export const writeAutomationStep=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator((input:unknown)=>stepWrite.parse(input))
 .handler(async({data,context})=>{
   const db=context.supabase;
   const tpl=await templateFor(db,context.userId,data.templateId);
   if(tpl.is_active||!await unused(db,tpl.id))throw new Error("Only paused, unused templates can be edited. Create a new template for revisions.");
   if(data.operation==="add"){
     const steps=await stepsFor(db,tpl.id);
     const next=steps.length?Math.max(...steps.map(s=>s.step_order))+1:1;
     if(steps.length>=50||next>100)throw new Error("Workflow step limit reached.");
     const added=await db.from("track_steps").insert({template_id:tpl.id,step_order:next,delay_amount:0,delay_unit:"minutes",action_type:"wait",action_config:{}}).select("id").maybeSingle();
     if(added.error||!added.data)throw new Error("Unable to add draft step.");
   }else if(data.operation==="delete"){
     const result=await db.from("track_steps").delete().eq("id",data.stepId).eq("template_id",tpl.id).eq("updated_at",data.version).select("id").maybeSingle();
     if(result.error||!result.data)throw new Error("Step changed or could not be removed.");
   }else{
     validateAutomationDelay(data.delayAmount,data.delayUnit);
     const action=validateAutomationAction(data.actionType,tpl.entity_type,data.config);
     const cfg:Json=action.kind==="wait"?{}:action.kind==="create_alert"?{title:action.title,body:action.body,severity:action.severity}:action.kind==="create_task"?{title:action.title,description:action.description,priority:action.priority}:{to_email:action.to,subject:action.subject,body:action.body};
     const result=await db.from("track_steps").update({delay_amount:data.delayAmount,delay_unit:data.delayUnit,action_type:data.actionType,action_config:cfg}).eq("id",data.stepId).eq("template_id",tpl.id).eq("updated_at",data.version).select("id").maybeSingle();
     if(result.error||!result.data)throw new Error("Step changed or could not be saved.");
   }
   return {ok:true};
 });
export const enrollReviewedAutomation=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({templateId:z.string().uuid(),entityId:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase;
   const tpl=await templateFor(db,context.userId,data.templateId);
   if(!tpl.is_active||tpl.trigger_event!=="manual")throw new Error("Activate a manual workflow first.");
   const entity=await db.from(ENTITY_TABLES[tpl.entity_type]).select("id,agency_id").eq("id",data.entityId).eq("agency_id",tpl.agency_id).maybeSingle();
   if(entity.error||!entity.data)throw new Error("Selected record is unavailable in this agency.");
   const steps=await stepsFor(db,tpl.id);
   if(!steps.length||steps.length>50)throw new Error("Workflow steps unavailable.");
   for(const step of steps){validateAutomationDelay(step.delay_amount,step.delay_unit);validateAutomationAction(step.action_type,tpl.entity_type,step.action_config);}
   const existing=await db.from("track_runs").select("id").eq("template_id",tpl.id).eq("entity_id",data.entityId).eq("status","running").limit(1);
   if(existing.error||existing.data?.length)throw new Error("An active execution already exists or could not be checked.");
   const result=await db.rpc("enroll_in_track",{_template_id:tpl.id,_entity_id:data.entityId,_started_by:context.userId,_context:{}});
   if(result.error||!result.data)throw new Error("Unable to enrol record.");
   return {runId:result.data};
 });
