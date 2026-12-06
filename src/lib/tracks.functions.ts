import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { ENTITY_TABLES, validateAutomationAction, validateAutomationTrigger, validateAutomationDelay } from "./automation-execution";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { collectPages } from "./portfolio-summary";

type Client = SupabaseClient<Database>;
async function requireOperator(db:Client,userId:string){
  const [profile,roles]=await Promise.all([db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),db.from("user_roles").select("role").eq("user_id",userId)]);
  if(profile.error||roles.error)throw new Error("Unable to verify workflow permissions.");
  if(profile.data?.primary_role==="admin"||roles.data?.some(r=>r.role==="admin")){
    const security=await db.rpc("current_platform_admin_security_status").maybeSingle();
    if(security.error||!security.data?.is_authorized)throw new Error("Verify administrator access first.");
  }else if(profile.data?.primary_role!=="agent")throw new Error("Workflow management is unavailable for this role.");
}
async function requireTemplate(db:Client,userId:string,id:string){
  await requireOperator(db,userId);
  const t=await db.from("track_templates").select("*").eq("id",id).maybeSingle();
  if(t.error||!t.data)throw new Error("Workflow unavailable.");
  const m=await db.rpc("is_agency_member",{_agency:t.data.agency_id,_user:userId});
  if(m.error)throw new Error("Unable to verify agency membership.");
  if(!m.data){const owner=await db.from("agencies").select("id").eq("id",t.data.agency_id).eq("owner_id",userId).maybeSingle();if(owner.error||!owner.data)throw new Error("Agency unavailable.");}
  return t.data;
}
async function requireUnused(db:Client,id:string){
  const count=await db.from("track_runs").select("id",{count:"exact",head:true}).eq("template_id",id);
  if(count.error||count.count!==0)throw new Error("Recorded execution history must be preserved.");
}
async function validateSavedSteps(db:Client,t:Database["public"]["Tables"]["track_templates"]["Row"]){
  validateAutomationTrigger(t.trigger_event,t.entity_type);
  const steps=await collectPages((from,to)=>db.from("track_steps").select("*").eq("template_id",t.id).order("step_order").order("id").range(from,to));
  if(!steps.length||steps.length>50)throw new Error("Save 1–50 valid steps first.");
  for(const step of steps){validateAutomationDelay(step.delay_amount,step.delay_unit);validateAutomationAction(step.action_type,t.entity_type,step.action_config);}
}

async function resolveAgencyId(supabase: any, userId: string): Promise<string | null> {
  await requireOperator(supabase,userId);
  const [owned,mem]=await Promise.all([supabase.from("agencies").select("id").eq("owner_id",userId).limit(2),supabase.from("agency_members").select("agency_id").eq("user_id",userId).limit(2)]);
  if(owned.error||mem.error)throw new Error("Unable to verify agency access.");
  const ids=[...new Set<string>([...(owned.data??[]).map((r:{id:string})=>r.id),...(mem.data??[]).map((r:{agency_id:string})=>r.agency_id)])];
  if(ids.length>1)throw new Error("Choose an agency in the automation workspace.");
  return ids[0]??null;
}

export const TRIGGER_EVENTS = [
  "manual","lead_created","listing_created","viewing_booked","viewing_completed",
  "offer_received","offer_accepted","tenancy_started","tenancy_ending",
  "contact_created","deal_created",
] as const;

export const ENTITY_TYPES = ["lead","listing","viewing","offer","tenancy","contact","deal"] as const;

export const ACTION_TYPES = ["send_email","create_task","create_alert","send_sms","add_tag","assign_to","webhook","wait"] as const;

export const DELAY_UNITS = ["minutes","hours","days"] as const;

const templateSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional().nullable(),
  trigger_event: z.enum(TRIGGER_EVENTS),
  entity_type: z.enum(ENTITY_TYPES),
  is_active: z.boolean().optional(),
});

const stepSchema = z.object({
  id: z.string().uuid().optional(),
  step_order: z.number().int().min(1).max(100),
  delay_amount: z.number().int().min(0).max(10000),
  delay_unit: z.enum(DELAY_UNITS),
  action_type: z.enum(ACTION_TYPES),
  action_config: z.record(z.string(), z.unknown()).default({}),
});

export const listTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const agencyId = await resolveAgencyId(context.supabase, context.userId);
    if (!agencyId) return { templates: [], agencyId: null as string | null };
    const { data, error } = await context.supabase
      .from("track_templates")
      .select("*, steps:track_steps(count), runs:track_runs(count)")
      .eq("agency_id", agencyId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { templates: data ?? [], agencyId };
  });

export const getTemplate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const tpl = await requireTemplate(context.supabase, context.userId, data.id);
    const { data: steps, error: serr } = await context.supabase
      .from("track_steps").select("*").eq("template_id", data.id).order("step_order");
    if (serr) throw new Error(serr.message);
    return { template: tpl, steps: steps ?? [] };
  });

export const saveTemplate = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator((d:unknown)=>templateSchema.parse(d))
 .handler(async({data,context})=>{
   const db=context.supabase,userId=context.userId;
   await requireOperator(db,userId);
   if(data.is_active)throw new Error("Review saved steps before activation.");
   validateAutomationTrigger(data.trigger_event,data.entity_type);
   if(data.id){
     const t=await requireTemplate(db,userId,data.id);
     if(t.is_active)throw new Error("Pause workflow before editing.");
     await requireUnused(db,t.id);
     if(t.entity_type!==data.entity_type||t.trigger_event!==data.trigger_event)throw new Error("Create a new draft to change the trigger.");
     const result=await db.from("track_templates").update({name:data.name.trim(),description:data.description??null}).eq("id",t.id).eq("updated_at",t.updated_at).select("id").maybeSingle();
     if(result.error||!result.data)throw new Error("Workflow changed or could not be saved.");
     return {id:t.id};
   }
   const agencyId=await resolveAgencyId(db,userId);
   if(!agencyId)throw new Error("No agency.");
   const owner=await db.from("agencies").select("id").eq("id",agencyId).eq("owner_id",userId).maybeSingle();
   if(owner.error||!owner.data)throw new Error("Only an agency owner can create workflows.");
   const result=await db.from("track_templates").insert({agency_id:agencyId,name:data.name.trim(),description:data.description??null,trigger_event:data.trigger_event,entity_type:data.entity_type,is_active:false,created_by:userId}).select("id").single();
   if(result.error||!result.data)throw new Error("Unable to create workflow.");
   return {id:result.data.id};
 });

export const toggleTemplateActive=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator((d:unknown)=>z.object({id:z.string().uuid(),is_active:z.boolean()}).parse(d))
 .handler(async({data,context})=>{
   const db=context.supabase,t=await requireTemplate(db,context.userId,data.id);
   if(data.is_active)await validateSavedSteps(db,t);
   const result=await db.from("track_templates").update({is_active:data.is_active}).eq("id",t.id).eq("updated_at",t.updated_at).select("id").maybeSingle();
   if(result.error||!result.data)throw new Error("Workflow changed or could not be saved.");
   return {ok:true};
 });

export const deleteTemplate=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator((d:unknown)=>z.object({id:z.string().uuid()}).parse(d))
 .handler(async({data,context})=>{
   const db=context.supabase,t=await requireTemplate(db,context.userId,data.id);
   if(t.is_active)throw new Error("Pause workflow before deleting.");
   await requireUnused(db,t.id);
   const result=await db.from("track_templates").delete().eq("id",t.id).eq("updated_at",t.updated_at).select("id").maybeSingle();
   if(result.error||!result.data)throw new Error("Workflow changed or could not be deleted.");
   return {ok:true};
 });

// The old replace-all endpoint could delete the run-step history and lose a
// template when insertion failed. Keep an explicit failure for older clients.
export const saveSteps=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator((d:unknown)=>z.object({template_id:z.string().uuid(),steps:z.array(stepSchema).max(50)}).parse(d))
 .handler(async({data,context}):Promise<{ok:boolean}>=>{
   await requireTemplate(context.supabase,context.userId,data.template_id);
   throw new Error("Use the reviewed workflow editor to save individual steps.");
 });

export const listRuns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ status: z.string().optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const agencyId = await resolveAgencyId(context.supabase, context.userId);
    if (!agencyId) return { runs: [] };
    let q = context.supabase
      .from("track_runs")
      .select("*, template:track_templates(name, entity_type), run_steps:track_run_steps(status)")
      .eq("agency_id", agencyId)
      .order("started_at", { ascending: false })
      .limit(200);
    if (data.status) q = q.eq("status", data.status as any);
    const { data: runs, error } = await q;
    if (error) throw new Error(error.message);
    return { runs: runs ?? [] };
  });

export const getRun = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireOperator(context.supabase,context.userId);
    const { data: run, error } = await context.supabase
      .from("track_runs")
      .select("*, template:track_templates(name, entity_type, trigger_event)")
      .eq("id", data.id).single();
    if (error) throw new Error(error.message);
    await requireTemplate(context.supabase,context.userId,run.template_id);
    const { data: steps, error: serr } = await context.supabase
      .from("track_run_steps")
      .select("*, step:track_steps(action_type, action_config)")
      .eq("run_id", data.id)
      .order("step_order");
    if (serr) throw new Error(serr.message);
    return { run, steps: steps ?? [] };
  });

export const cancelRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireOperator(context.supabase,context.userId);
    const run=await context.supabase.from("track_runs").select("id,template_id,status,updated_at").eq("id",data.id).maybeSingle();
    if(run.error||!run.data||run.data.status!=="running")throw new Error("Running workflow unavailable.");
    await requireTemplate(context.supabase,context.userId,run.data.template_id);
    const result=await context.supabase.from("track_runs").update({status:"cancelled",completed_at:new Date().toISOString()}).eq("id",data.id).eq("status","running").eq("updated_at",run.data.updated_at).select("id").maybeSingle();
    if(result.error||!result.data)throw new Error("Workflow changed or could not be cancelled.");
    return {ok:true};
  });

export const enrollEntity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({
    template_id: z.string().uuid(),
    entity_id: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const t=await requireTemplate(context.supabase,context.userId,data.template_id);
    if(!t.is_active||t.trigger_event!=="manual")throw new Error("Activate a manual workflow first.");
    await validateSavedSteps(context.supabase,t);
    const entity=await context.supabase.from(ENTITY_TABLES[t.entity_type]).select("id,agency_id").eq("id",data.entity_id).eq("agency_id",t.agency_id).maybeSingle();
    if(entity.error||!entity.data)throw new Error("Record unavailable in this agency.");
    const existing=await context.supabase.from("track_runs").select("id").eq("template_id",t.id).eq("entity_id",data.entity_id).eq("status","running").limit(1);
    if(existing.error||existing.data?.length)throw new Error("Existing run could not be cleared.");
    const { data: runId, error } = await context.supabase.rpc("enroll_in_track", {
      _template_id: data.template_id,
      _entity_id: data.entity_id,
      _started_by: context.userId,
      _context: {},
    });
    if (error||!runId) throw new Error("Unable to enrol workflow.");
    return { run_id: runId as string };
  });
