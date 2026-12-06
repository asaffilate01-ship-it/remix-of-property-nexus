import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
import {TENANT_REPAIR_CATEGORIES,TENANT_REPAIR_PRIORITIES,prepareTenantRepair,sameTenantRepair} from "./tenant-repair";

export const submitTenantRepair=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({request_id:z.string().uuid(),tenancy_id:z.string().uuid(),category:z.enum(TENANT_REPAIR_CATEGORIES),priority:z.enum(TENANT_REPAIR_PRIORITIES),title:z.string().trim().min(1).max(160),location:z.string().trim().min(1).max(120),description:z.string().trim().min(1).max(1800)}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase,userId=context.userId;
   const [profile,tenancy]=await Promise.all([
     db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),
     db.from("tenancies").select("id,agency_id,property_id,status").eq("id",data.tenancy_id).eq("tenant_user_id",userId).maybeSingle(),
   ]);
   if(profile.error||profile.data?.primary_role!=="tenant"||tenancy.error||!tenancy.data||!tenancy.data.agency_id||tenancy.data.status!=="active")throw new Error("An authorised active tenancy is required to report repairs.");
   const t=tenancy.data;
   const agencyId=t.agency_id;
   if(!agencyId)throw new Error("The tenancy has no verified agency.");
   if(t.property_id){
     const property=await db.from("properties").select("id").eq("id",t.property_id).eq("agency_id",agencyId).maybeSingle();
     if(property.error||!property.data)throw new Error("The property association could not be verified. Contact your agent.");
   }
   const payload={...prepareTenantRepair(data),agency_id:agencyId,property_id:t.property_id,tenancy_id:t.id,reported_by:userId};
   const read=()=>db.from("work_orders").select("id,reported_by,agency_id,tenancy_id,property_id,title,description,category,priority").eq("id",data.request_id).eq("tenancy_id",t.id).eq("agency_id",agencyId).eq("reported_by",userId).maybeSingle();
   const existing=await read();
   if(existing.error)throw new Error("Unable to verify the repair request.");
   if(existing.data){if(!sameTenantRepair(existing.data,payload))throw new Error("This reference already exists. Check your recent requests.");return {id:existing.data.id,recovered:true};}
   const {enforceRateLimit}=await import("./rate-limit.server");
   await enforceRateLimit("tenant_repair_submit",12,3600,userId,true);
   const saved=await db.from("work_orders").insert({id:data.request_id,...payload,status:"open"}).select("id").single();
   if(!saved.error&&saved.data)return {id:saved.data.id,recovered:false};
   const recovered=await read();
   if(!recovered.error&&recovered.data&&sameTenantRepair(recovered.data,payload))return {id:recovered.data.id,recovered:true};
   throw new Error("Repair submission could not be confirmed. Review your requests and retry the same draft.");
 });
