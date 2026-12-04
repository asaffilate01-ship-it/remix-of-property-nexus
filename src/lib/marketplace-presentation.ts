export type PublicPrice = {price:number|null|undefined;currency?:string|null;price_qualifier?:string|null};
export function listingPriceDisplay(input:PublicPrice):{text:string;amount:number|null;currency:string|null;explicitPoa:boolean} {
  const explicitPoa=input.price_qualifier==="poa";
  if(explicitPoa)return {text:"POA",amount:null,currency:null,explicitPoa:true};
  const amount=input.price;
  const currency=(input.currency??"").trim().toUpperCase();
  if(typeof amount!=="number"||!Number.isFinite(amount)||amount<=0||!/^[A-Z]{3}$/.test(currency))return {text:"Price not recorded",amount:null,currency:null,explicitPoa:false};
  try {
    const text=new Intl.NumberFormat("en-GB",{style:"currency",currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
    return {text,amount,currency,explicitPoa:false};
  }catch{return {text:"Price not recorded",amount:null,currency:null,explicitPoa:false};}
}
export const MAX_COMPARE_LISTINGS=3;
export function toggleComparedListing(ids:readonly string[],id:string):string[]{
  if(ids.includes(id))return ids.filter(value=>value!==id);
  if(ids.length>=MAX_COMPARE_LISTINGS)return [...ids];
  return [...ids,id];
}
export function comparableListingPrices(rows:readonly (PublicPrice&{listing_type:string;purpose?:string|null})[]):boolean {
  if(rows.length<2)return false;
  const first=rows[0],price=listingPriceDisplay(first);
  // A short let, HMO room and a whole-property rental must not be ranked as
  // though their charges necessarily refer to the same period or unit.
  return price.amount!==null&&rows.every(row=>{
    const value=listingPriceDisplay(row);
    return value.amount!==null&&value.currency===price.currency&&row.listing_type===first.listing_type&&row.purpose===first.purpose;
  })&&first.listing_type==="sale"&&first.purpose==="sale";
}
