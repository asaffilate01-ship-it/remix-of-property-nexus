// Server-only, agency-scoped portal feed operations.
import { randomBytes } from "node:crypto";
import { PORTALS, PORTAL_META, type PortalId } from "@/lib/portals";
import { buildFeed, type FeedChannel, type FeedListing } from "@/lib/portals.server";
import { getServerSiteUrl } from "@/lib/site-url.server";
import { canManagePortalRole, canPublishToPortal, portalScopeMatches, validPortalToken } from "@/lib/portal-integrity";
import { collectPages } from "@/lib/portfolio-summary";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Client=SupabaseClient<Database>;
export function randomToken(){return randomBytes(24).toString("hex");}
async function roleFor(db:Client,userId:string){
  const [p,r]=await Promise.all([db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),db.from("user_roles").select("role").eq("user_id",userId)]);
  if(p.error||r.error)throw new Error("Unable to verify portal permissions.");
  const role=p.data?.primary_role==="admin"||r.data?.some(x=>x.role==="admin")?"admin":p.data?.primary_role;
  if(role!=="agent"&&role!=="admin")throw new Error("Portal management is unavailable for this role.");
  if(role==="admin"){
    const status=await db.rpc("current_platform_admin_security_status").maybeSingle();
    if(status.error||!status.data?.is_authorized)throw new Error("Verify administrator access first.");
  }
  return role;
}
export async function portalAgencies(db:Client,userId:string){
  const role=await roleFor(db,userId);
  const [owned,memberships]=await Promise.all([
    collectPages((from,to)=>db.from("agencies").select("id,name").eq("owner_id",userId).order("id").range(from,to)),
    collectPages((from,to)=>db.from("agency_members").select("agency_id,role").eq("user_id",userId).eq("role","manager").order("id").range(from,to)),
  ]);
  const ids=[...new Set(memberships.filter(m=>canManagePortalRole(role,m.role,false,role==="admin")).map(m=>m.agency_id))];
  const memberGroups=await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>collectPages((from,to)=>db.from("agencies").select("id,name").in("id",ids.slice(i*50,(i+1)*50)).order("id").range(from,to))));
  return [...new Map([...owned,...memberGroups.flat()].map(a=>[a.id,a])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export async function resolveAgencyId(db:Client,userId:string,requested?:string):Promise<string|null>{
  const allowed=await portalAgencies(db,userId);
  if(requested){if(!allowed.some(a=>a.id===requested))throw new Error("Agency unavailable or permission denied.");return requested;}
  return allowed.length===1?allowed[0].id:null;
}

export const LISTING_FEED_COLUMNS = "id,agency_id,branch_id,slug,title,description,address,city,postcode,price,price_qualifier,currency,purpose,listing_type,property_type_code,bedrooms,bathrooms,receptions,epc_rating,tenure,furnished,available_from,latitude,longitude,features,photos,floorplan_url,tour_url,status,updated_at,created_at,website_publish,is_hmo" as const;

export type SyndicationOutcome={portal:PortalId;status:"queued"|"sent"|"live"|"removed"|"error";detail:string};
export async function syndicate(db:Client,userId:string,listingId:string,portals:PortalId[],mode:"publish"|"remove"){
  const listing=await db.from("listings").select(LISTING_FEED_COLUMNS).eq("id",listingId).maybeSingle();
  if(listing.error||!listing.data?.agency_id)throw new Error("Listing unavailable.");
  const agencyId=await resolveAgencyId(db,userId,listing.data.agency_id);
  if(!agencyId)throw new Error("Agency unavailable.");
  const results:SyndicationOutcome[]=[];
  for(const portal of [...new Set(portals)]){
    // Agency-wide channels only in this manual editor; never choose a branch
    // arbitrarily when multiple channel records exist.
    const selected=await db.from("portal_channels").select("id,agency_id,branch_id,enabled").eq("agency_id",agencyId).eq("portal",portal).is("branch_id",null).maybeSingle();
    const channel=selected.data;
    if(selected.error||!channel||!portalScopeMatches(listing.data,channel)||(mode==="publish"&&!channel.enabled)){
      results.push({portal,status:"error",detail:"No unique enabled agency-wide channel is available."});continue;
    }
    if(mode==="publish"&&!canPublishToPortal(listing.data,portal)){
      results.push({portal,status:"error",detail:"Listing is not eligible for this feed. Review publication, price and supported property type."});continue;
    }
    // No direct partner API calls: credentials must be bound to an approved
    // agency and partner account before real-time delivery can be enabled.
    const status=mode==="publish"?"queued":"removed";
    const detail=mode==="publish"?"Queued locally for feed collection; external publication is unverified.":"Excluded locally from the feed; external removal is unverified.";
    const write=await db.from("portal_listings").upsert({channel_id:channel.id,listing_id:listingId,status,last_error:null},{onConflict:"channel_id,listing_id"}).select("id").maybeSingle();
    if(write.error||!write.data){results.push({portal,status:"error",detail:"Feed update could not be confirmed."});continue;}
    const event=await db.from("portal_events").insert({channel_id:channel.id,listing_id:listingId,action:mode,ok:true,detail}).select("id").maybeSingle();
    if(event.error||!event.data){results.push({portal,status:"error",detail:"Feed state changed but activity acknowledgement failed. Review before retrying."});continue;}
    results.push({portal,status,detail});
  }
  return {results};
}

export async function buildFeedForToken(token:string,ext:string):Promise<{body:string;contentType:string}|null>{
  if(!validPortalToken(token))return null;
  const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");
  const found=await db.from("portal_channels").select("id,agency_id,branch_id,portal,enabled,branch_ref,network_ref,config,updated_at").eq("feed_token",token).maybeSingle();
  if(found.error)throw new Error("Unable to verify feed channel.");
  const channel=found.data;
  if(!channel||!channel.enabled||!PORTALS.includes(channel.portal))return null;
  const portal=channel.portal;
  const expected=PORTAL_META[portal].format;
  if(ext!==expected)return null;
  // Service-role reads must independently enforce agency and branch ownership.
  // Only positively queued/submitted records and current published listings.
  const rows=await collectPages((from,to)=>db.from("portal_listings")
    .select(`listing_id,status,listings!inner(${LISTING_FEED_COLUMNS})`)
    .eq("channel_id",channel.id).in("status",["queued","sent","live"])
    .eq("listings.agency_id",channel.agency_id).eq("listings.status","published").order("id").range(from,to));
  const listings=rows.flatMap(row=>{
    const listing=row.listings;
    return listing&&portalScopeMatches(listing,channel)&&canPublishToPortal(listing,portal)?[{...listing,price:listing.price_qualifier==="poa"?null:listing.price}]:[];
  });
  const feed=buildFeed(portal,listings as FeedListing[],{id:channel.id,portal,branch_ref:channel.branch_ref,network_ref:channel.network_ref,config:{}} as FeedChannel,getServerSiteUrl());
  const confirmed=await db.from("portal_channels").update({last_feed_at:new Date().toISOString()})
    .eq("id",channel.id).eq("feed_token",token).eq("enabled",true).eq("updated_at",channel.updated_at).select("id").maybeSingle();
  if(confirmed.error||!confirmed.data)throw new Error("Feed configuration changed. Retry collection.");
  return feed;
}
