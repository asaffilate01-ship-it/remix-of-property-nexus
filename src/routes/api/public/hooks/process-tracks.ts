import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest } from "@/lib/security.server";
import { AUTOMATION_ENTITIES, ENTITY_TABLES, entityLink, validateAutomationAction, runOutcome, type AutomationEntity, type StepOutcome } from "@/lib/automation-execution";
import { collectPages } from "@/lib/portfolio-summary";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Admin = SupabaseClient<Database>;
type Run = Database["public"]["Tables"]["track_runs"]["Row"];
type Step = Database["public"]["Tables"]["track_steps"]["Row"];
type Claimed = { id:string;run_id:string;step_id:string;step_order:number;executed_at:string|null;status:StepOutcome };
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
const MAX_STEPS=20;
const MAX_CANDIDATES=200;

export const Route=createFileRoute("/api/public/hooks/process-tracks")({
  server:{handlers:{POST:async({request})=>{
    const unauthorized=authorizeCronRequest(request);
    if(unauthorized)return unauthorized;
    const {supabaseAdmin:admin}=await import("@/integrations/supabase/client.server");
    let attempted=0,done=0,failed=0,uncertain=0;
    try {
      // The historical claim_due_track_steps RPC leaves the status pending,
      // so it cannot provide an exclusive durable claim after the transaction.
      // Use a conditional write against a null executed_at instead.
      const {data:candidates,error}=await admin.from("track_run_steps")
        .select("id,run_id,step_id,step_order,track_runs!inner(status,track_templates!inner(is_active))")
        .eq("status","pending").is("executed_at",null)
        .lte("scheduled_for",new Date().toISOString())
        .eq("track_runs.status","running").eq("track_runs.track_templates.is_active",true)
        .order("scheduled_for").order("step_order").order("id").limit(MAX_CANDIDATES);
      if(error||!candidates)throw new Error("candidate_read_failed");
      for(const candidate of candidates){
        if(attempted>=MAX_STEPS)break;
        const prior=await admin.from("track_run_steps").select("id",{count:"exact",head:true})
          .eq("run_id",candidate.run_id).lt("step_order",candidate.step_order).in("status",["pending","failed"]);
        if(prior.error||prior.count===null)throw new Error("predecessor_check_failed");
        if(prior.count>0)continue;
        const stamp=new Date().toISOString();
        const {data:claimed,error:claimError}=await admin.from("track_run_steps")
          .update({executed_at:stamp,error:null}).eq("id",candidate.id).eq("run_id",candidate.run_id)
          .eq("status","pending").is("executed_at",null).lte("scheduled_for",stamp)
          .select("id,run_id,step_id,step_order,executed_at,status").maybeSingle();
        if(claimError)throw new Error("step_claim_failed");
        if(!claimed)continue; // another worker claimed this step
        attempted++;
        let outcome:"done"|"failed"|"skipped"="failed";
        let errorCode:string|null=null;
        try {
          const {data:run,error:runError}=await admin.from("track_runs").select("*").eq("id",claimed.run_id).maybeSingle();
          if(runError||!run)throw new Error("run_unavailable");
          if(run.status!=="running")outcome="skipped";
          else{
            const [template,step]=await Promise.all([
              admin.from("track_templates").select("id,agency_id,entity_type,is_active").eq("id",run.template_id).maybeSingle(),
              admin.from("track_steps").select("*").eq("id",claimed.step_id).eq("template_id",run.template_id).maybeSingle(),
            ]);
            if(template.error||step.error||!template.data||!step.data||template.data.agency_id!==run.agency_id||template.data.entity_type!==run.entity_type)throw new Error("workflow_scope_mismatch");
            if(step.data.step_order!==claimed.step_order)throw new Error("workflow_step_changed");
            if(!template.data.is_active){
              // No side effect was attempted. Allow future execution if resumed.
              const released=await admin.from("track_run_steps").update({executed_at:null})
                .eq("id",claimed.id).eq("status","pending").eq("executed_at",stamp).select("id").maybeSingle();
              if(released.error||!released.data){uncertain++;break;}
              continue;
            }
            await dispatch(admin,run,step.data,claimed);
            outcome="done";
          }
        }catch(e){
          // Persist only controlled codes, never provider response or user data.
          const known=new Set(["invalid_action_configuration","invalid_entity","unsupported_action_for_entity","unsupported_action","run_unavailable","workflow_scope_mismatch","workflow_step_changed","entity_scope_mismatch","property_scope_mismatch","recipient_not_verified","email_queue_failed","task_write_failed","alert_write_failed","webhook_failed","webhook_not_enabled"]);
          errorCode=e instanceof Error&&known.has(e.message)?e.message:"execution_failed";
        }
        const acknowledgement=await admin.from("track_run_steps")
          .update({status:outcome,error:errorCode,executed_at:new Date().toISOString()})
          .eq("id",claimed.id).eq("run_id",claimed.run_id).eq("status","pending").eq("executed_at",stamp)
          .select("id").maybeSingle();
        if(acknowledgement.error||!acknowledgement.data){
          // Do not release or retry an action with an uncertain outcome.
          uncertain++;break;
        }
        if(outcome==="done")done++;
        if(outcome==="failed")failed++;
        const statuses=await collectPages((from,to)=>admin.from("track_run_steps").select("status").eq("run_id",claimed.run_id).order("id").range(from,to));
        const state=runOutcome(statuses.map(s=>s.status));
        if(state!=="running"){
          const result=await admin.from("track_runs").update({status:state,completed_at:new Date().toISOString()})
            .eq("id",claimed.run_id).eq("status","running").select("id").maybeSingle();
          if(result.error){uncertain++;break;}
          // A concurrent cancellation/completion can legitimately produce no row.
        }
      }
      return reply({ok:uncertain===0,attempted,done,failed,uncertain},uncertain?503:200);
    }catch{
      return reply({ok:false,attempted,done,failed,uncertain,error:"automation_processing_unavailable"},503);
    }
  }}}
});

async function dispatch(admin:Admin,run:Run,step:Step,claimed:Claimed){
  const entity=run.entity_type;
  if(!AUTOMATION_ENTITIES.includes(entity))throw new Error("invalid_entity");
  // The worker has service-role access; a stored run cannot be trusted to
  // prove that its entity belongs to its agency.
  const scope=await admin.from(ENTITY_TABLES[entity]).select("id,agency_id").eq("id",run.entity_id).eq("agency_id",run.agency_id).maybeSingle();
  if(scope.error||!scope.data)throw new Error("entity_scope_mismatch");
  const action=validateAutomationAction(step.action_type,entity,step.action_config);
  switch(action.kind){
    case "wait":return;
    case "create_alert":{
      const result=await admin.from("alerts").upsert({
        agency_id:run.agency_id,kind:"automation_alert",severity:action.severity,title:action.title,body:action.body,
        link:entityLink(entity),entity_id:run.entity_id,entity_type:entity,dedupe_key:`track:${claimed.id}:alert`,
      },{onConflict:"agency_id,dedupe_key",ignoreDuplicates:true});
      if(result.error)throw new Error("alert_write_failed");
      return;
    }
    case "create_task":{
      const parent=entity==="tenancy"
        ? await admin.from("tenancies").select("property_id").eq("id",run.entity_id).eq("agency_id",run.agency_id).maybeSingle()
        : await admin.from("listings").select("property_id").eq("id",run.entity_id).eq("agency_id",run.agency_id).maybeSingle();
      if(parent.error||!parent.data?.property_id)throw new Error("property_scope_mismatch");
      const property=await admin.from("properties").select("id").eq("id",parent.data.property_id).eq("agency_id",run.agency_id).maybeSingle();
      if(property.error||!property.data)throw new Error("property_scope_mismatch");
      const inserted=await admin.from("work_orders").insert({
        id:claimed.id,agency_id:run.agency_id,property_id:property.data.id,tenancy_id:entity==="tenancy"?run.entity_id:null,
        title:action.title,description:action.description,priority:action.priority,status:"open",
      }).select("id").maybeSingle();
      if(inserted.error||!inserted.data)throw new Error("task_write_failed");
      return;
    }
    case "send_email":{
      // Only a verified recipient already recorded on the same agency entity.
      // Never forward arbitrary addresses supplied by stored automation config.
      const recipient=await entityEmail(admin,entity,run);
      if(!recipient||recipient.trim().toLowerCase()!==action.to)throw new Error("recipient_not_verified");
      const queued=await admin.rpc("enqueue_email",{
        queue_name:"transactional_emails",template_name:"generic-notification",recipient_email:recipient.trim(),
        template_data:{subject:action.subject,body:action.body},idempotency_key:`track:${claimed.id}:email`,
      });
      if(queued.error||!queued.data)throw new Error("email_queue_failed");
      return;
    }
    case "webhook":{
      // Do not send arbitrary run context or enable cross-agency webhooks
      // without a separately verified per-agency destination contract.
      throw new Error("webhook_not_enabled");
    }
  }
}

async function entityEmail(admin:Admin,entity:AutomationEntity,run:Run):Promise<string|null>{
  const id=run.entity_id,agency=run.agency_id;
  if(entity==="listing")return null;
  if(entity==="lead"||entity==="contact"){
    const r=await admin.from(ENTITY_TABLES[entity]).select("email").eq("id",id).eq("agency_id",agency).maybeSingle();
    return r.error?null:r.data?.email??null;
  }
  if(entity==="viewing"){
    const r=await admin.from("viewings").select("applicant_email").eq("id",id).eq("agency_id",agency).maybeSingle();
    return r.error?null:r.data?.applicant_email??null;
  }
  if(entity==="offer"){
    const r=await admin.from("offers").select("buyer_email").eq("id",id).eq("agency_id",agency).maybeSingle();
    return r.error?null:r.data?.buyer_email??null;
  }
  if(entity==="tenancy"){
    const r=await admin.from("tenancies").select("tenant_email").eq("id",id).eq("agency_id",agency).maybeSingle();
    return r.error?null:r.data?.tenant_email??null;
  }
  const r=await admin.from("deals").select("contact_email").eq("id",id).eq("agency_id",agency).maybeSingle();
  return r.error?null:r.data?.contact_email??null;
}
