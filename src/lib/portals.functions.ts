import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { PORTALS } from "@/lib/portals";
import { safePortalRef } from "@/lib/portal-integrity";

const portalEnum=z.enum(PORTALS);
const scope=z.object({agencyId:z.string().uuid().optional()}).strict();
const channelColumns="id,agency_id,branch_id,portal,enabled,auto_publish,branch_ref,network_ref,feed_token,last_feed_at,updated_at" as const;
export const listPortalChannels=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator((input:unknown)=>scope.parse(input??{}))
 .handler(async({data,context})=>{
   const {portalAgencies,resolveAgencyId}=await import("@/lib/portals-core.server");
   const agencies=await portalAgencies(context.supabase,context.userId);
   const agencyId=data.agencyId?await resolveAgencyId(context.supabase,context.userId,data.agencyId):agencies.length===1?agencies[0].id:null;
   if(!agencyId)return {agency_id:null,agencies,channels:[],origin:""};
   const {getServerSiteUrl}=await import("@/lib/site-url.server");
   const result=await context.supabase.from("portal_channels").select(channelColumns).eq("agency_id",agencyId).is("branch_id",null).order("portal").order("id");
   if(result.error||!result.data)throw new Error("Unable to verify portal channels.");
   if(new Set(result.data.map(row=>row.portal)).size!==result.data.length)throw new Error("Duplicate agency channels require review.");
   return {agency_id:agencyId,agencies,channels:result.data,origin:getServerSiteUrl()};
 });
export const upsertPortalChannel=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({agencyId:z.string().uuid().optional(),portal:portalEnum,enabled:z.boolean().default(false),auto_publish:z.boolean().default(false),branch_ref:z.string().max(120).nullable().optional(),network_ref:z.string().max(120).nullable().optional()}).strict())
 .handler(async({data,context})=>{
   const {resolveAgencyId,randomToken}=await import("@/lib/portals-core.server");
   const db=context.supabase,agencyId=await resolveAgencyId(db,context.userId,data.agencyId);
   if(!agencyId)throw new Error("Select an authorised agency.");
   if(data.auto_publish)throw new Error("Automatic external publishing is not verified. Use reviewed manual feed selection.");
   const branchRef=safePortalRef(data.branch_ref),networkRef=safePortalRef(data.network_ref);
   if(data.enabled&&data.portal!=="gabley_site"&&!branchRef)throw new Error("Enter the issued partner branch reference before enabling.");
   const prior=await db.from("portal_channels").select("id,updated_at").eq("agency_id",agencyId).eq("portal",data.portal).is("branch_id",null).maybeSingle();
   if(prior.error)throw new Error("Unable to verify the existing channel.");
   const fields={enabled:data.enabled,auto_publish:false,branch_ref:branchRef,network_ref:networkRef};
   const result=prior.data
     ?await db.from("portal_channels").update(fields).eq("id",prior.data.id).eq("agency_id",agencyId).eq("updated_at",prior.data.updated_at).select(channelColumns).maybeSingle()
     :await db.from("portal_channels").insert({...fields,agency_id:agencyId,portal:data.portal,feed_token:randomToken()}).select(channelColumns).maybeSingle();
   if(result.error||!result.data)throw new Error("Channel changed or could not be saved.");
   return {channel:result.data};
 });
export const rotateFeedToken=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({channel_id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const {resolveAgencyId,randomToken}=await import("@/lib/portals-core.server");
   const db=context.supabase;
   const prior=await db.from("portal_channels").select("id,agency_id,updated_at").eq("id",data.channel_id).maybeSingle();
   if(prior.error||!prior.data)throw new Error("Channel unavailable.");
   await resolveAgencyId(db,context.userId,prior.data.agency_id);
   const result=await db.from("portal_channels").update({feed_token:randomToken()}).eq("id",prior.data.id).eq("agency_id",prior.data.agency_id).eq("updated_at",prior.data.updated_at).select(channelColumns).maybeSingle();
   if(result.error||!result.data)throw new Error("Channel changed or could not be rotated.");
   return {channel:result.data};
 });
export const getListingSyndication=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({listing_id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   const {resolveAgencyId}=await import("@/lib/portals-core.server");
   const db=context.supabase;
   const listing=await db.from("listings").select("id,agency_id,status").eq("id",data.listing_id).maybeSingle();
   if(listing.error||!listing.data?.agency_id)throw new Error("Listing unavailable.");
   const agencyId=await resolveAgencyId(db,context.userId,listing.data.agency_id);
   if(!agencyId)throw new Error("Agency unavailable.");
   const [channels,rows]=await Promise.all([
     db.from("portal_channels").select("id,portal,enabled").eq("agency_id",agencyId).is("branch_id",null).order("portal"),
     db.from("portal_listings").select("id,channel_id,listing_id,status,updated_at,portal_channels!inner(portal,agency_id,branch_id)").eq("listing_id",data.listing_id).eq("portal_channels.agency_id",agencyId).is("portal_channels.branch_id",null),
   ]);
   if(channels.error||rows.error||!channels.data||!rows.data)throw new Error("Unable to verify listing feed settings.");
   if(new Set(channels.data.map(c=>c.portal)).size!==channels.data.length)throw new Error("Duplicate channels require review.");
   return {rows:rows.data,channels:channels.data,agencyId};
 });
export const syndicateListing=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({listing_id:z.string().uuid(),portals:z.array(portalEnum).min(1).max(5),mode:z.enum(["publish","remove"]).default("publish")}).strict())
 .handler(async({data,context})=>{
   const {syndicate}=await import("@/lib/portals-core.server");
   return syndicate(context.supabase,context.userId,data.listing_id,data.portals,data.mode);
 });
export const listPortalEvents=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .validator((input:unknown)=>scope.parse(input??{}))
 .handler(async({data,context})=>{
   const {resolveAgencyId}=await import("@/lib/portals-core.server");
   const agencyId=await resolveAgencyId(context.supabase,context.userId,data.agencyId);
   if(!agencyId)return {events:[]};
   const result=await context.supabase.from("portal_events").select("id,action,ok,created_at,listing_id,portal_channels!inner(portal,agency_id)").eq("portal_channels.agency_id",agencyId).order("created_at",{ascending:false}).order("id").limit(50);
   if(result.error||!result.data)throw new Error("Unable to verify portal activity.");
   // Legacy provider response bodies may contain personal data; do not return them.
   return {events:result.data};
 });
