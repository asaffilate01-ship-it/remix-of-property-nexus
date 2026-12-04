export type PortalScope={agency_id:string|null;branch_id:string|null};
export function portalScopeMatches(listing:PortalScope,channel:PortalScope):boolean{
  return !!listing.agency_id&&listing.agency_id===channel.agency_id&&(channel.branch_id===null||channel.branch_id===listing.branch_id);
}
export function canManagePortalRole(primary:string|null|undefined,team:string|null|undefined,owner:boolean,adminAuthorized=false){
  return (primary==="agent"||primary==="admin"&&adminAuthorized)&&(owner||team==="manager");
}
export function canPublishToPortal(listing:{status:string;website_publish:boolean;price:number|null;price_qualifier:string|null;currency:string;purpose:string;listing_type:string;is_hmo?:boolean},portal:string):boolean {
  if(listing.status!=="published")return false;
  if(portal==="gabley_site")return listing.website_publish===true;
  // The external feed adapters currently represent ordinary sale/pcm letting.
  // Do not misrepresent a short-let, HMO room, unknown currency or hidden price.
  return listing.price_qualifier!=="poa"&&typeof listing.price==="number"&&Number.isFinite(listing.price)&&listing.price>0&&listing.currency==="GBP"&&!listing.is_hmo&&((listing.purpose==="sale"&&listing.listing_type==="sale")||(listing.purpose==="rent"&&listing.listing_type==="rent"));
}
export function validPortalToken(value:string){return /^[a-f0-9]{32,96}$/.test(value);}
export function safePortalRef(value:string|null|undefined):string|null{
  if(value==null||!value.trim())return null;
  const ref=value.trim();
  if(ref.length>120||/[\r\n\u0000-\u001f\^|]/.test(ref))throw new Error("Enter a valid portal reference.");
  return ref;
}
export function portalFeedStatus(status:string):string {
  switch(status){
    case "queued":return "Queued for feed";
    case "sent":return "Submitted — unverified";
    case "live":return "Previously marked live — unverified";
    case "removed":return "Excluded from feed";
    case "error":return "Needs review";
    default:return "Unknown status";
  }
}
