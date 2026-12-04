import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { collectPages } from "./portfolio-summary";
import { diaryBounds, diaryDay, viewingConflict, viewingDuration, validateViewingOutcome, VIEWING_STATUSES, VIEWING_FEEDBACK } from "./agency-diary";
import { validateMaintenanceSchedule } from "./maintenance-review";

type Client=SupabaseClient<Database>;
async function diaryRole(db:Client,userId:string){
  const [profile,roles]=await Promise.all([db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),db.from("user_roles").select("role").eq("user_id",userId)]);
  if(profile.error||roles.error)throw new Error("Unable to verify diary access.");
  const role=profile.data?.primary_role==="admin"||roles.data?.some(r=>r.role==="admin")?"admin":profile.data?.primary_role;
  if(role!=="admin"&&role!=="agent")throw new Error("Agency diary is unavailable for this role.");
  if(role==="admin"){const security=await db.rpc("current_platform_admin_security_status").maybeSingle();if(security.error||!security.data?.is_authorized)throw new Error("Verify administrator access first.");}
  return role;
}
async function diaryAgencies(db:Client,userId:string){
  await diaryRole(db,userId);
  const [owned,member]=await Promise.all([
    collectPages((from,to)=>db.from("agencies").select("id,name").eq("owner_id",userId).order("id").range(from,to)),
    collectPages((from,to)=>db.from("agency_members").select("agency_id").eq("user_id",userId).in("role",["manager","agent"]).order("id").range(from,to)),
  ]);
  const ids=[...new Set(member.map(m=>m.agency_id))];
  const others=await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>collectPages((from,to)=>db.from("agencies").select("id,name").in("id",ids.slice(i*50,(i+1)*50)).order("id").range(from,to))));
  return [...new Map([...owned,...others.flat()].map(a=>[a.id,a])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
async function agencyAccess(db:Client,userId:string,agencyId:string){
  await diaryRole(db,userId);
  const [owner,member]=await Promise.all([
    db.from("agencies").select("id").eq("id",agencyId).eq("owner_id",userId).maybeSingle(),
    db.from("agency_members").select("id,role").eq("agency_id",agencyId).eq("user_id",userId).in("role",["manager","agent"]).maybeSingle(),
  ]);
  if(owner.error||member.error||(!owner.data&&!member.data))throw new Error("Agency unavailable or diary permission denied.");
  return {manageAll:!!owner.data||member.data?.role==="manager"};
}
export const listDiaryAgencies=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>({agencies:await diaryAgencies(context.supabase,context.userId)}));

export const fetchAgencyDiary=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({agencyId:z.string().uuid(),start:z.string().regex(/^20\d{2}-\d{2}-\d{2}$/),length:z.union([z.literal(1),z.literal(7)])}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase,id=data.agencyId;
   const access=await agencyAccess(db,context.userId,id);
   const bounds=diaryBounds(data.start,data.length);
   const days=new Set(bounds.days);
   const [viewings,work,listingOptions]=await Promise.all([
     collectPages((from,to)=>db.from("viewings").select("id,applicant_name,agent_name,agent_user_id,owner_id,listing_id,property_id,scheduled_at,duration_minutes,status,feedback,notes,updated_at,listings(title,address,city,agency_id)").eq("agency_id",id).gte("scheduled_at",bounds.from).lt("scheduled_at",bounds.to).order("scheduled_at").order("id").range(from,to)),
     collectPages((from,to)=>db.from("work_orders").select("id,title,category,status,scheduled_for,properties(address,city,agency_id)").eq("agency_id",id).gte("scheduled_for",bounds.from).lt("scheduled_for",bounds.to).order("scheduled_for").order("id").range(from,to)),
     collectPages((from,to)=>db.from("listings").select("id,title,address,city").eq("agency_id",id).eq("status","published").order("title").order("id").range(from,to)),
   ]);
   return {
     checkedAt:new Date().toISOString(),days:bounds.days,
     viewings:viewings.filter(v=>days.has(diaryDay(v.scheduled_at))).map(({listings,owner_id,...v})=>({...v,canEdit:access.manageAll||v.agent_user_id===context.userId||owner_id===context.userId,listing:listings?.agency_id===id?{title:listings.title,address:listings.address,city:listings.city}:null})),
     work:work.filter(w=>w.scheduled_for&&days.has(diaryDay(w.scheduled_for))).map(({properties,...w})=>({...w,location:properties?.agency_id===id?[properties.address,properties.city].filter(Boolean).join(", "):null})),
     listingOptions,
   };
 });
type ConflictCandidate={id:string;scheduled_at:string;duration_minutes:number;status:string;agent_user_id:string|null;listing_id:string|null;property_id:string|null};
async function checkConflict(db:Client,agencyId:string,proposed:ConflictCandidate){
  const resources=[["agent_user_id",proposed.agent_user_id],["listing_id",proposed.listing_id],["property_id",proposed.property_id]].filter(([,id])=>!!id);
  if(!resources.length)return false;
  for(const [,id] of resources)if(!z.string().uuid().safeParse(id).success)throw new Error("Appointment resource requires review.");
  const end=new Date(Date.parse(proposed.scheduled_at)+proposed.duration_minutes*60000).toISOString();
  const candidates=await collectPages((from,to)=>db.from("viewings").select("id,scheduled_at,duration_minutes,status,agent_user_id,listing_id,property_id")
    .eq("agency_id",agencyId).in("status",["pending","confirmed"]).lt("scheduled_at",end)
    .or(resources.map(([column,id])=>column+".eq."+id).join(",")).order("id").range(from,to));
  return viewingConflict(proposed,candidates);
}
const bookingInput=z.object({
  agencyId:z.string().uuid(),listingId:z.string().uuid(),requestId:z.string().uuid(),
  applicantName:z.string().trim().min(1).max(200),applicantEmail:z.string().trim().email().max(254).nullable(),
  applicantPhone:z.string().trim().max(60).nullable(),scheduledAt:z.string().max(40),
  duration:z.number().int().min(5).max(240),notes:z.string().trim().max(4000).nullable(),
}).strict();
export const bookAgencyViewing=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).validator(bookingInput)
 .handler(async({data,context})=>{
   const db=context.supabase,userId=context.userId;
   await agencyAccess(db,userId,data.agencyId);
   validateMaintenanceSchedule(data.scheduledAt);viewingDuration(data.duration);
   // A stable request identifier allows the same booking to be reconciled on retry.
   const prior=await db.from("viewings").select("id,agency_id,owner_id,agent_user_id,listing_id,applicant_name,applicant_email,applicant_phone,scheduled_at,duration_minutes,notes").eq("id",data.requestId).maybeSingle();
   if(prior.error)throw new Error("Unable to verify booking request.");
   if(prior.data){
     const row=prior.data;
     if(row.agency_id!==data.agencyId||row.owner_id!==userId||row.agent_user_id!==userId||row.listing_id!==data.listingId||row.applicant_name!==data.applicantName||row.applicant_email!==data.applicantEmail||row.applicant_phone!==data.applicantPhone||Date.parse(row.scheduled_at)!==Date.parse(data.scheduledAt)||row.duration_minutes!==data.duration||row.notes!==data.notes)throw new Error("Booking request changed. Start a new booking.");
     return {id:row.id};
   }
   if(Date.parse(data.scheduledAt)<=Date.now())throw new Error("Choose a future viewing appointment.");
   const listing=await db.from("listings").select("id,property_id,status").eq("id",data.listingId).eq("agency_id",data.agencyId).maybeSingle();
   if(listing.error||listing.data?.status!=="published")throw new Error("Choose an available listing in this agency.");
   if(listing.data.property_id){
     const property=await db.from("properties").select("id").eq("id",listing.data.property_id).eq("agency_id",data.agencyId).maybeSingle();
     if(property.error||!property.data)throw new Error("Listing property scope requires review.");
   }
   // Bound the candidate scan to overlapping active appointments. A database
   // exclusion/transaction is still required for cross-client atomic guarantees.
   const proposed={id:data.requestId,scheduled_at:data.scheduledAt,duration_minutes:data.duration,status:"pending" as const,agent_user_id:userId,listing_id:data.listingId,property_id:listing.data.property_id};
   if(await checkConflict(db,data.agencyId,proposed))throw new Error("This viewing overlaps a recorded active appointment for you or the property.");
   const result=await db.from("viewings").insert({...proposed,agency_id:data.agencyId,owner_id:userId,applicant_name:data.applicantName,applicant_email:data.applicantEmail,applicant_phone:data.applicantPhone,notes:data.notes}).select("id").maybeSingle();
   if(result.error||!result.data)throw new Error("Unable to confirm booking. Retry the same request.");
   return {id:result.data.id};
 });
export const updateAgencyViewing=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator(z.object({agencyId:z.string().uuid(),id:z.string().uuid(),version:z.string().min(1).max(64),status:z.enum(VIEWING_STATUSES),feedback:z.enum(VIEWING_FEEDBACK).nullable(),notes:z.string().trim().max(4000).nullable(),scheduledAt:z.string().max(40).optional(),duration:z.number().int().min(5).max(240).optional()}).strict())
 .handler(async({data,context})=>{
   const db=context.supabase;
   const access=await agencyAccess(db,context.userId,data.agencyId);
   const current=await db.from("viewings").select("id,status,scheduled_at,updated_at,feedback,notes,duration_minutes,agent_user_id,owner_id,listing_id,property_id").eq("id",data.id).eq("agency_id",data.agencyId).maybeSingle();
   if(current.error||!current.data||current.data.updated_at!==data.version)throw new Error("Viewing changed or is unavailable. Refresh before saving.");
   const row=current.data;
   if(!access.manageAll&&row.agent_user_id!==context.userId&&row.owner_id!==context.userId)throw new Error("Only the assigned agent, booking owner or agency manager may edit this appointment.");
   const scheduled=data.scheduledAt??row.scheduled_at,duration=data.duration??row.duration_minutes;
   const rescheduled=Date.parse(scheduled)!==Date.parse(row.scheduled_at)||duration!==row.duration_minutes;
   if(rescheduled){
     validateMaintenanceSchedule(scheduled);viewingDuration(duration);
     if(!["pending","confirmed"].includes(row.status)||data.status!=="pending"||Date.parse(scheduled)<=Date.now())throw new Error("Reschedule an active viewing to a future time with pending confirmation.");
     if(await checkConflict(db,data.agencyId,{...row,scheduled_at:scheduled,duration_minutes:duration}))throw new Error("This appointment overlaps a recorded active viewing.");
   }
   validateViewingOutcome(row.status,data.status,scheduled,Date.now(),data.feedback);
   if(!rescheduled&&data.status===row.status&&data.feedback===row.feedback&&data.notes===row.notes)return {changed:false};
   const result=await db.from("viewings").update({status:data.status,feedback:data.feedback,notes:data.notes,...(rescheduled?{scheduled_at:scheduled,duration_minutes:duration}:{})}).eq("id",data.id).eq("agency_id",data.agencyId).eq("updated_at",data.version).select("id").maybeSingle();
   if(result.error||!result.data)throw new Error("Unable to confirm viewing outcome. Refresh before retrying.");
   return {changed:true};
 });
