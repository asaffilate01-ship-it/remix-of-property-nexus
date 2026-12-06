import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { isAppRole } from "@/lib/roles";
import { canManageWorkOrders, isWorkOrderAssigneeRole } from "@/lib/work-order-state";
import { activeVisitOrder, createVisitSecret, isVisitSecret, visitSecretDigest, visitLinkState, sameLinkedVisit, visitMediaPath, parseVisitMediaPath, visitStorageMatches, pngSignature, VISIT_MEDIA_EXTENSIONS, VISIT_UPLOAD_LIMIT } from "@/lib/visit-link-security";

import { reviewVisitMedia, reviewSignaturePath, evidenceReviewFlags } from "@/lib/visit-evidence-review";

const MAX_DISTANCE_M = 150;

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

type Client = SupabaseClient<Database>;

async function readOrder(db:Client,id:string){
  const result=await db.from("work_orders").select("id,agency_id,property_id,contact_id,status,title,description,scheduled_for").eq("id",id).maybeSingle();
  if(result.error||!result.data)throw new Error("Work order unavailable.");
  return result.data;
}
async function visitRole(db:Client,userId:string){
  const [profile,roles]=await Promise.all([db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),db.from("user_roles").select("role").eq("user_id",userId)]);
  if(profile.error||roles.error)throw new Error("Unable to verify visit permissions.");
  const role=profile.data?.primary_role==="admin"||roles.data?.some(r=>r.role==="admin")?"admin":profile.data?.primary_role;
  if(!isAppRole(role))throw new Error("Visit access unavailable.");
  if(role==="admin"){const status=await db.rpc("current_platform_admin_security_status").maybeSingle();if(status.error||!status.data?.is_authorized)throw new Error("Verify administrator access first.");}
  return role;
}
async function visitActor(db:Client,userId:string,order:Awaited<ReturnType<typeof readOrder>>){
  const role=await visitRole(db,userId);
  if(canManageWorkOrders(role)){
    const check=await db.rpc("is_agency_member",{_agency:order.agency_id,_user:userId});
    if(check.error||check.data!==true)throw new Error("Agency membership unavailable.");
  }else if(isWorkOrderAssigneeRole(role)){
    const contacts=await db.rpc("current_user_contact_ids");
    if(contacts.error||!order.contact_id||!contacts.data?.includes(order.contact_id))throw new Error("This work order is not assigned to you.");
  }else throw new Error("Visit access unavailable.");
}
async function linkManager(db:Client,userId:string,id:string){
  const order=await readOrder(db,id),role=await visitRole(db,userId);
  if(!canManageWorkOrders(role))throw new Error("Link management is restricted to agency managers.");
  const [owner,member]=await Promise.all([
    db.from("agencies").select("id").eq("id",order.agency_id).eq("owner_id",userId).maybeSingle(),
    db.from("agency_members").select("id").eq("agency_id",order.agency_id).eq("user_id",userId).eq("role","manager").maybeSingle(),
  ]);
  if(owner.error||member.error||(!owner.data&&!member.data))throw new Error("Only the agency owner or manager can manage contractor links.");
  return order;
}

async function validateDistance(supabase: any, workOrderId: string, lat?: number | null, lng?: number | null) {
  const { data: wo } = await supabase.from("work_orders").select("property_id").eq("id", workOrderId).single();
  if (!wo?.property_id) return { distance: null as number | null };
  const { data: prop } = await supabase.from("properties").select("latitude,longitude").eq("id", wo.property_id).single();
  if (!prop?.latitude || !prop?.longitude || lat == null || lng == null) return { distance: null };
  const d = haversineMeters(Number(prop.latitude), Number(prop.longitude), lat, lng);
  if (d > MAX_DISTANCE_M) throw new Error(`Too far from property (${Math.round(d)}m). Must be within ${MAX_DISTANCE_M}m to check in.`);
  return { distance: d };
}

// ============ Authenticated (internal staff + contractors with login) ============

export const startVisit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({
    work_order_id: z.string().uuid(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    accuracy_m: z.number().nonnegative().optional().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const wo=await readOrder(supabase,data.work_order_id);
    await visitActor(supabase,userId,wo);
    if(!activeVisitOrder(wo.status))throw new Error("Work order is closed.");
    if(data.latitude==null||data.longitude==null)throw new Error("Location is required to check in.");
    const dist = await validateDistance(supabase, data.work_order_id, data.latitude, data.longitude);

    const current=await supabase.from("work_order_visits").select("id").eq("work_order_id",wo.id).eq("agency_id",wo.agency_id).eq("worker_user_id",userId).eq("status","checked_in").limit(2);
    if(current.error||!current.data||current.data.length>1)throw new Error("Unable to verify your active visit.");
    if(current.data.length===1)return {ok:true,visit_id:current.data[0].id};
    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
    const { data: ins, error } = await supabase.from("work_order_visits").insert({
      work_order_id: wo.id,
      agency_id: wo.agency_id,
      property_id: wo.property_id,
      worker_user_id: userId,
      worker_contact_id: wo.contact_id,
      worker_name: profile?.full_name || null,
      status: "checked_in",
      check_in_lat: data.latitude ?? null,
      check_in_lng: data.longitude ?? null,
      check_in_accuracy_m: data.accuracy_m ?? null,
      check_in_distance_m: dist.distance,
      source: "internal",
    }).select("id").single();
    if (error) throw new Error(error.message);

    // The visit row is the source of truth. Changing job status is a separate reviewed action.
    return { ok: true, visit_id: ins.id };
  });

export const endVisit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({
    visit_id: z.string().uuid(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    accuracy_m: z.number().nonnegative().optional().nullable(),
    notes: z.string().max(4000).optional().nullable(),
    signature_data_url: z.string().max(500_000).optional().nullable(),
    mark_completed: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: visit, error: vErr } = await supabase.from("work_order_visits").select("*").eq("id", data.visit_id).single();
    if(vErr||!visit||visit.worker_user_id!==userId||visit.source!=="internal")throw new Error("Visit unavailable.");
    const order=await readOrder(supabase,visit.work_order_id);
    await visitActor(supabase,userId,order);
    if(order.agency_id!==visit.agency_id)throw new Error("Visit agency mismatch.");
    if(data.mark_completed)throw new Error("Save the visit and review the separate work order status.");
    if(visit.status==="completed")return {ok:true};
    if(visit.status!=="checked_in")throw new Error("Visit is not active.");

    let signaturePath: string | null = null;
    if(data.signature_data_url){
      const bytes=pngSignature(data.signature_data_url);
      const path=visit.agency_id+"/"+visit.work_order_id+"/visit-"+visit.id+"-"+crypto.randomUUID()+"-signature.png";
      const up=await supabase.storage.from("job-media").upload(path,bytes,{contentType:"image/png",upsert:false});
      if(up.error)throw new Error("Unable to save signature.");
      signaturePath=path;
    }

    const checkOut = new Date();
    const duration = visit.check_in_at ? Math.round((checkOut.getTime() - new Date(visit.check_in_at).getTime()) / 60000) : null;
    const { data: saved,error } = await supabase.from("work_order_visits").update({
      status: "completed",
      check_out_at: checkOut.toISOString(),
      check_out_lat: data.latitude ?? null,
      check_out_lng: data.longitude ?? null,
      check_out_accuracy_m: data.accuracy_m ?? null,
      notes: data.notes ?? visit.notes,
      signature_path: signaturePath ?? visit.signature_path,
      duration_minutes: duration,
    }).eq("id",visit.id).eq("agency_id",visit.agency_id).eq("worker_user_id",userId).eq("status","checked_in").select("id").maybeSingle();
    if(error||!saved)throw new Error("Unable to confirm checkout. Refresh before retrying.");
    return {ok:true};
  });

// ============ Agency-managed contractor capability links ============
export const createShareToken=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({
   work_order_id:z.string().uuid(),
   contractor_name:z.string().trim().min(1).max(200),
   expires_in_days:z.number().int().min(1).max(14).default(7),
 }).strict())
 .handler(async({data,context})=>{
   const order=await linkManager(context.supabase,context.userId,data.work_order_id);
   if(!activeVisitOrder(order.status))throw new Error("Only active work orders can receive a link.");
   const {enforceRateLimit}=await import("./rate-limit.server");
   await enforceRateLimit("contractor_link_create",20,3600,context.userId,true);
   const secret=createVisitSecret(),digest=await visitSecretDigest(secret);
   const expires_at=new Date(Date.now()+data.expires_in_days*86400000).toISOString();
   const result=await context.supabase.from("work_order_share_tokens").insert({
     work_order_id:order.id,agency_id:order.agency_id,token:digest,contractor_name:data.contractor_name,expires_at,created_by:context.userId,
   }).select("id").single();
   if(result.error||!result.data)throw new Error("Link creation could not be confirmed. Refresh the link list before retrying.");
   const {getServerSiteUrl}=await import("./site-url.server");
   return {url:new URL("/visit/"+secret,getServerSiteUrl()).toString(),expires_at,id:result.data.id};
 });

export const listWorkOrderVisitLinks=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({work_order_id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const order=await linkManager(context.supabase,context.userId,data.work_order_id);
   const [links,visits]=await Promise.all([
     context.supabase.from("work_order_share_tokens").select("id,token,contractor_name,expires_at,revoked_at,created_at").eq("agency_id",order.agency_id).eq("work_order_id",order.id).order("created_at",{ascending:false}).order("id").limit(100),
     context.supabase.from("work_order_visits").select("id,agency_id,work_order_id,source,worker_user_id,status,check_in_at,check_out_at,duration_minutes").eq("agency_id",order.agency_id).eq("work_order_id",order.id).eq("source","tokenised").order("check_in_at",{ascending:false}).order("id").limit(100),
   ]);
   if(links.error||visits.error||!links.data||!visits.data)throw new Error("Unable to verify contractor links.");
   return {canCreate:activeVisitOrder(order.status),limited:links.data.length===100||visits.data.length===100,links:links.data.map(({token,...row})=>{
     const matched=visits.data.find(v=>sameLinkedVisit({id:row.id,agency_id:order.agency_id,work_order_id:order.id},v));
     return {...row,state:visitLinkState({...row,token}),visit:matched?{status:matched.status,checkIn:matched.check_in_at,checkOut:matched.check_out_at,duration:matched.duration_minutes}:null};
   })};
 });

export const revokeShareToken=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({work_order_id:z.string().uuid(),link_id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const order=await linkManager(context.supabase,context.userId,data.work_order_id);
   const row=await context.supabase.from("work_order_share_tokens").select("id,revoked_at").eq("id",data.link_id).eq("work_order_id",order.id).eq("agency_id",order.agency_id).maybeSingle();
   if(row.error||!row.data)throw new Error("Link unavailable.");
   if(row.data.revoked_at)return {ok:true};
   const saved=await context.supabase.from("work_order_share_tokens").update({revoked_at:new Date().toISOString()}).eq("id",row.data.id).eq("work_order_id",order.id).eq("agency_id",order.agency_id).is("revoked_at",null).select("id").maybeSingle();
   if(saved.error||!saved.data)throw new Error("Unable to confirm revocation. Refresh before retrying.");
   return {ok:true};
 });


const evidenceInput=z.object({work_order_id:z.string().uuid(),link_id:z.string().uuid()}).strict();
async function reviewableVisit(db:Client,userId:string,workOrderId:string,linkId:string){
  const order=await linkManager(db,userId,workOrderId);
  const link=await db.from("work_order_share_tokens").select("id,agency_id,work_order_id,token")
    .eq("id",linkId).eq("agency_id",order.agency_id).eq("work_order_id",order.id).maybeSingle();
  if(link.error||!link.data||!/^v2:[0-9a-f]{64}$/.test(link.data.token))throw new Error("This linked visit is unavailable.");
  const scope={id:linkId,agency_id:order.agency_id,work_order_id:order.id};
  const visit=await db.from("work_order_visits").select("id,agency_id,work_order_id,property_id,source,worker_user_id,status,check_in_at,check_out_at,duration_minutes,notes,signature_path")
    .eq("id",scope.id).eq("agency_id",scope.agency_id).eq("work_order_id",scope.work_order_id).maybeSingle();
  if(visit.error||!visit.data||!sameLinkedVisit(scope,visit.data)||visit.data.property_id!==order.property_id)throw new Error("This linked visit is unavailable.");
  return {scope,visit:visit.data,propertyId:order.property_id};
}
const reviewColumns="id,agency_id,work_order_id,visit_id,property_id,kind,stage,storage_path,mime_type,file_size,created_at,captured_at,has_overlay,has_exif_gps" as const;

export const listLinkedVisitEvidence=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator(evidenceInput)
 .handler(async({data,context})=>{
   const db=context.supabase;
   const {scope,visit,propertyId}=await reviewableVisit(db,context.userId,data.work_order_id,data.link_id);
   const result=await db.from("job_media").select(reviewColumns)
     .eq("agency_id",scope.agency_id).eq("work_order_id",scope.work_order_id).eq("visit_id",scope.id)
     .order("created_at",{ascending:false}).order("id").limit(101);
   if(result.error||!result.data)throw new Error("Unable to verify evidence records.");
   const limited=result.data.length>100;
   const rows=result.data.slice(0,100);
   const media=rows.flatMap(row=>{const item=reviewVisitMedia(scope,propertyId,row);return item?[item]:[];});
   const counts={before:media.filter(m=>m.stage==="before").length,progress:media.filter(m=>m.stage==="progress").length,after:media.filter(m=>m.stage==="after").length};
   const signature=!!reviewSignaturePath(scope,visit.signature_path);
   const unverified=rows.length-media.length+(visit.signature_path&&!signature?1:0);
   const flags=evidenceReviewFlags({status:visit.status,...counts,signature,unverified,limited});
   return {status:visit.status,checkIn:visit.check_in_at,checkOut:visit.check_out_at,duration:visit.duration_minutes,notes:visit.notes,
     signature,media,counts,unverified,limited,flags};
 });

export const previewLinkedVisitEvidence=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(evidenceInput.extend({media_id:z.string().uuid().optional(),signature:z.literal(true).optional()}).refine(input=>!!input.media_id!==!!input.signature,"Choose exactly one evidence item."))
 .handler(async({data,context})=>{
   const db=context.supabase;
   const {scope,visit,propertyId}=await reviewableVisit(db,context.userId,data.work_order_id,data.link_id);
   const {enforceRateLimit}=await import("./rate-limit.server");
   await enforceRateLimit("linked_visit_preview",120,600,context.userId,true);
   let path:string|null=null,kind:"photo"|"video"="photo";
   if(data.signature){path=reviewSignaturePath(scope,visit.signature_path);}
   else if(data.media_id){
     const result=await db.from("job_media").select(reviewColumns)
       .eq("agency_id",scope.agency_id).eq("work_order_id",scope.work_order_id).eq("visit_id",scope.id).eq("id",data.media_id).maybeSingle();
     if(result.error||!result.data)throw new Error("Evidence unavailable.");
     const review=reviewVisitMedia(scope,propertyId,result.data);
     if(review){path=result.data.storage_path;kind=review.kind;}
   }
   if(!path)throw new Error("Evidence unavailable for preview.");
   // Use the caller's storage permissions, not the service role.
   const signed=await db.storage.from("job-media").createSignedUrl(path,120);
   if(signed.error||!signed.data?.signedUrl)throw new Error("Private file could not be opened.");
   return {url:signed.data.signedUrl,kind,expiresIn:120};
 });

// Legacy consumers must not receive bearer tokens from a broad history query.
export const listVisits=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .handler(async({context})=>{
   const [visits,tokens]=await Promise.all([
     context.supabase.from("work_order_visits").select("*").order("check_in_at",{ascending:false}).limit(200),
     context.supabase.from("work_order_share_tokens").select("id,agency_id,work_order_id,contractor_name,created_at,created_by,expires_at,last_used_at,revoked_at").order("created_at",{ascending:false}).limit(100),
   ]);
   if(visits.error||tokens.error)throw new Error("Unable to verify visit records.");
   return {visits:visits.data??[],tokens:(tokens.data??[]).map(row=>({...row,token:"",contractor_email:null,contractor_phone:null}))};
 });

// ============ Public, single-visit, expiring capability ============
async function loadByToken(token:string){
  if(!isVisitSecret(token))throw new Error("This link is invalid or needs to be reissued.");
  const {enforceRateLimit,callerIdentifier}=await import("./rate-limit.server");
  await enforceRateLimit("public_visit_lookup",120,600,callerIdentifier(),true);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const digest=await visitSecretDigest(token);
  const result=await supabaseAdmin.from("work_order_share_tokens").select("id,agency_id,work_order_id,token,contractor_name,expires_at,revoked_at").eq("token",digest).maybeSingle();
  if(result.error||!result.data||visitLinkState(result.data)!=="active")throw new Error("This link is invalid, expired or revoked.");
  const tok=result.data;
  await enforceRateLimit("public_visit_link",180,3600,tok.id,true);
  const orderResult=await supabaseAdmin.from("work_orders").select("id,agency_id,property_id,title,description,status,scheduled_for").eq("id",tok.work_order_id).eq("agency_id",tok.agency_id).maybeSingle();
  if(orderResult.error||!orderResult.data||!activeVisitOrder(orderResult.data.status))throw new Error("This work order is unavailable.");
  const wo=orderResult.data;
  const property=wo.property_id?await supabaseAdmin.from("properties").select("title,address,city,postcode,latitude,longitude").eq("id",wo.property_id).eq("agency_id",tok.agency_id).maybeSingle():null;
  if(property&&(property.error||!property.data))throw new Error("Property details could not be verified.");
  return {tok,supabaseAdmin,wo,property:property?.data??null};
}
type LinkContext=Awaited<ReturnType<typeof loadByToken>>;
async function linkedVisit(ctx:LinkContext){
  const result=await ctx.supabaseAdmin.from("work_order_visits").select("*").eq("id",ctx.tok.id).eq("agency_id",ctx.tok.agency_id).eq("work_order_id",ctx.tok.work_order_id).maybeSingle();
  if(result.error||(result.data&&!sameLinkedVisit(ctx.tok,result.data)))throw new Error("Visit unavailable.");
  return result.data;
}
async function requireActiveLinkedVisit(ctx:LinkContext,id:string){
  if(id!==ctx.tok.id)throw new Error("Visit unavailable.");
  const visit=await linkedVisit(ctx);
  if(!visit||visit.status!=="checked_in")throw new Error("An active visit is required.");
  return visit;
}
const tokenField=z.string().regex(/^v2_[0-9a-f]{48}$/);
const coordinates={
  latitude:z.number().min(-90).max(90).optional().nullable(),
  longitude:z.number().min(-180).max(180).optional().nullable(),
  accuracy_m:z.number().nonnegative().max(100000).optional().nullable(),
};
export const getVisitContext=createServerFn({method:"POST"})
 .validator(z.object({token:tokenField}).strict())
 .handler(async({data})=>{
   const ctx=await loadByToken(data.token);
   const visit=await linkedVisit(ctx);
   const agency=await ctx.supabaseAdmin.from("agencies").select("name").eq("id",ctx.tok.agency_id).maybeSingle();
   if(agency.error||!agency.data)throw new Error("Agency unavailable.");
   const counts={before:0,after:0};
   if(visit){
     const result=await Promise.all((["before","after"] as const).map(stage=>ctx.supabaseAdmin.from("job_media").select("id",{count:"exact",head:true}).eq("agency_id",ctx.tok.agency_id).eq("work_order_id",ctx.tok.work_order_id).eq("visit_id",visit.id).eq("stage",stage)));
     if(result.some(r=>r.error||r.count===null))throw new Error("Unable to verify visit evidence.");
     counts.before=result[0].count!;counts.after=result[1].count!;
   }
   const p=ctx.property;
   return {contractor_name:ctx.tok.contractor_name,expires_at:ctx.tok.expires_at,agency:agency.data,work_order:{title:ctx.wo.title,description:ctx.wo.description,scheduled_for:ctx.wo.scheduled_for},property:p?{title:p.title,address:p.address,city:p.city,postcode:p.postcode}:null,visit:visit?{id:visit.id,status:visit.status,checkIn:visit.check_in_at,checkOut:visit.check_out_at,duration:visit.duration_minutes}:null,counts};
 });

export const tokenStartVisit=createServerFn({method:"POST"})
 .validator(z.object({token:tokenField,...coordinates,user_agent:z.string().max(500).optional().nullable()}).strict())
 .handler(async({data})=>{
   const ctx=await loadByToken(data.token);
   const existing=await linkedVisit(ctx);
   if(existing){if(existing.status==="checked_in")return {ok:true,visit_id:existing.id};throw new Error("This link has already been used for a completed visit.");}
   if(data.latitude==null||data.longitude==null)throw new Error("Location is required to check in.");
   let distance:number|null=null;
   if(ctx.property?.latitude!=null&&ctx.property.longitude!=null){
     distance=haversineMeters(Number(ctx.property.latitude),Number(ctx.property.longitude),data.latitude,data.longitude);
     if(!Number.isFinite(distance)||distance>MAX_DISTANCE_M)throw new Error("Your recorded position is outside the property check-in radius. Check location accuracy and retry.");
   }
   // A version-2 token owns exactly one visit. A deterministic primary key
   // makes concurrent creation/retries reconcile against the same record.
   const saved=await ctx.supabaseAdmin.from("work_order_visits").insert({
     id:ctx.tok.id,work_order_id:ctx.wo.id,agency_id:ctx.tok.agency_id,property_id:ctx.wo.property_id,worker_name:ctx.tok.contractor_name,
     status:"checked_in",check_in_lat:data.latitude,check_in_lng:data.longitude,check_in_accuracy_m:data.accuracy_m??null,check_in_distance_m:distance,
     source:"tokenised",user_agent:data.user_agent??null,
   }).select("id").maybeSingle();
   if(saved.error||!saved.data){
     const recovered=await linkedVisit(ctx);
     if(recovered?.status==="checked_in")return {ok:true,visit_id:recovered.id};
     throw new Error("Unable to confirm check-in. Refresh and try again.");
   }
   return {ok:true,visit_id:saved.data.id};
 });

export const tokenEndVisit=createServerFn({method:"POST"})
 .validator(z.object({token:tokenField,visit_id:z.string().uuid(),...coordinates,notes:z.string().max(4000).optional().nullable(),signature_data_url:z.string().max(500000).optional().nullable()}).strict())
 .handler(async({data})=>{
   const ctx=await loadByToken(data.token);
   if(data.visit_id!==ctx.tok.id)throw new Error("Visit unavailable.");
   const current=await linkedVisit(ctx);
   if(current?.status==="completed")return {ok:true,alreadyCompleted:true};
   const visit=await requireActiveLinkedVisit(ctx,data.visit_id);
   let signaturePath:string|null=null;
   if(data.signature_data_url){
     const bytes=pngSignature(data.signature_data_url);
     const path=ctx.tok.agency_id+"/"+ctx.tok.work_order_id+"/"+ctx.tok.id+"/signature-"+crypto.randomUUID()+".png";
     const uploaded=await ctx.supabaseAdmin.storage.from("job-media").upload(path,bytes,{contentType:"image/png",upsert:false});
     if(uploaded.error)throw new Error("Unable to save signature.");
     signaturePath=path;
   }
   const now=new Date(),start=Date.parse(visit.check_in_at);
   if(!Number.isFinite(start)||start>now.getTime())throw new Error("Visit timing requires agency review.");
   const saved=await ctx.supabaseAdmin.from("work_order_visits").update({
     status:"completed",check_out_at:now.toISOString(),check_out_lat:data.latitude??null,check_out_lng:data.longitude??null,check_out_accuracy_m:data.accuracy_m??null,
     notes:data.notes??null,signature_path:signaturePath,duration_minutes:Math.round((now.getTime()-start)/60000),
   }).eq("id",visit.id).eq("agency_id",ctx.tok.agency_id).eq("work_order_id",ctx.tok.work_order_id).eq("status","checked_in").select("id").maybeSingle();
   if(saved.error||!saved.data){
     const recovered=await linkedVisit(ctx);
     if(recovered?.status==="completed")return {ok:true,alreadyCompleted:true};
     throw new Error("Unable to confirm checkout. Refresh before retrying.");
   }
   // Checkout does not close the work order or claim that an email was sent.
   return {ok:true,alreadyCompleted:false};
 });

export const tokenRequestUploadUrl=createServerFn({method:"POST"})
 .validator(z.object({token:tokenField,visit_id:z.string().uuid(),ext:z.enum(VISIT_MEDIA_EXTENSIONS)}).strict())
 .handler(async({data})=>{
   const ctx=await loadByToken(data.token);
   await requireActiveLinkedVisit(ctx,data.visit_id);
   const path=visitMediaPath(ctx.tok,crypto.randomUUID(),data.ext);
   const result=await ctx.supabaseAdmin.storage.from("job-media").createSignedUploadUrl(path);
   if(result.error||!result.data)throw new Error("Unable to prepare upload.");
   return {path,token:result.data.token};
 });

export const tokenRecordMedia=createServerFn({method:"POST"})
 .validator(z.object({
   token:tokenField,visit_id:z.string().uuid(),stage:z.enum(["before","progress","after"]),kind:z.enum(["photo","video"]),
   storage_path:z.string().max(500),mime_type:z.string().max(100),file_size:z.number().int().positive().max(VISIT_UPLOAD_LIMIT),
   captured_at:z.string().datetime({offset:true}).optional().nullable(),...coordinates,has_exif_gps:z.boolean().optional(),has_overlay:z.boolean().optional(),
 }).strict())
 .handler(async({data})=>{
   const ctx=await loadByToken(data.token);
   await requireActiveLinkedVisit(ctx,data.visit_id);
   const file=parseVisitMediaPath(ctx.tok,data.storage_path);
   if(file.kind!==data.kind||file.mime!==data.mime_type)throw new Error("Media type is not supported.");
   const bucket=ctx.supabaseAdmin.storage.from("job-media");
   const objects=await bucket.list(file.folder,{search:file.filename,limit:5});
   const object=objects.data?.find(row=>row.name===file.filename&&row.id!==null);
   if(objects.error||!object||!visitStorageMatches(object.metadata,data.file_size,file.mime))throw new Error("Unable to verify uploaded file metadata.");
   const lookup=()=>ctx.supabaseAdmin.from("job_media").select("id,storage_path,agency_id,work_order_id,visit_id,stage,kind").eq("id",file.id).eq("agency_id",ctx.tok.agency_id).eq("work_order_id",ctx.tok.work_order_id).eq("visit_id",ctx.tok.id).maybeSingle();
   const matches=(r:NonNullable<Awaited<ReturnType<typeof lookup>>["data"]>)=>r.storage_path===data.storage_path&&r.stage===data.stage&&r.kind===data.kind;
   const prior=await lookup();
   if(prior.error)throw new Error("Unable to verify evidence.");
   if(prior.data){if(!matches(prior.data))throw new Error("Evidence request changed.");return {ok:true};}
   const saved=await ctx.supabaseAdmin.from("job_media").insert({
     id:file.id,agency_id:ctx.tok.agency_id,work_order_id:ctx.tok.work_order_id,property_id:ctx.wo.property_id,visit_id:ctx.tok.id,stage:data.stage,kind:data.kind,storage_path:data.storage_path,
     mime_type:file.mime,file_size:data.file_size,captured_at:data.captured_at??null,latitude:data.latitude??null,longitude:data.longitude??null,accuracy_m:data.accuracy_m??null,
     source:data.has_exif_gps?"exif":"browser",has_exif_gps:data.has_exif_gps??false,has_overlay:data.has_overlay??false,
   }).select("id").maybeSingle();
   if(saved.error||!saved.data){const recovered=await lookup();if(recovered.error||!recovered.data||!matches(recovered.data))throw new Error("Unable to confirm evidence. Refresh before retrying.");}
   return {ok:true};
 });
