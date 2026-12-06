import { marketplacePageWindow,marketplacePageInfo } from "./marketplace-pagination.ts";

export type SavedReference={listing_id:string;created_at:string};
export function joinSavedProperties<T extends {id:string}>(references:readonly SavedReference[],published:readonly T[]){
  const byId=new Map(published.map(row=>[row.id,row]));
  return references.map(row=>({id:row.listing_id,savedAt:row.created_at,listing:byId.get(row.listing_id)??null}));
}
export function shortlistPageInfo(page:number,count:number){
  const {size}=marketplacePageWindow(page);
  return marketplacePageInfo({page,size,matches:count,limited:false,scanned:false});
}
type PriceBasis={price:number|null;currency:string|null;price_qualifier:string|null;purpose:string|null;listing_type:string|null;is_hmo:boolean|null;propertyType?:string|null};
export function comparableAskingPrice(a:PriceBasis,b:PriceBasis){
  // Only stable, whole-property GBP sale amounts. No inference about rental,
  // commercial, short-let, room, POA or changed pricing terms.
  return a.currency==="GBP"&&b.currency==="GBP"&&a.purpose==="sale"&&b.purpose==="sale"&&a.listing_type==="sale"&&b.listing_type==="sale"&&a.is_hmo===false&&b.is_hmo===false&&!!a.propertyType&&a.propertyType===b.propertyType&&["house","flat","bungalow","studio"].includes(a.propertyType)&&a.price_qualifier===b.price_qualifier&&a.price_qualifier!=="poa"&&typeof a.price==="number"&&typeof b.price==="number"&&Number.isFinite(a.price)&&Number.isFinite(b.price)&&a.price>0&&b.price>0;
}
export function askingPriceDifference(previous:PriceBasis,current:PriceBasis){
  if(!comparableAskingPrice(previous,current))return null;
  const from=Math.round(previous.price!*100),to=Math.round(current.price!*100);
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<=0||to<=0)return null;
  return {differenceMinor:to-from,percent:(to-from)/from*100};
}

/** A client account hint is a precondition, never the authorization source. */
export function assertSavedPropertyAccount(authenticatedUserId:string,expectedUserId:string){
 if(!authenticatedUserId||authenticatedUserId!==expectedUserId)throw new Error("Your account changed. Refresh and try again.");
}
