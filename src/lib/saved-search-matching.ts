import { hasMarketplaceFeatures, literalMarketplaceTerm } from "./ai-property-search.ts";
import {isSearchArea,searchAreaContains} from "./search-area.ts";

type Criteria=Record<string,unknown>;
const accepted=new Set(["category","city","postcode","property_type","min_price","max_price","beds","baths","receptions","min_sqft","features","epc_min","tenure","furnished","bills_included","available_from","sort","q","radius","map_area"]);
const categories=new Set(["all","sale","rent","hmo","commercial"]);
const propertyTypes=new Set(["any","house","flat","bungalow","studio","room","commercial","land"]);
const validNumber=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const compact=(v:string)=>v.replace(/\s+/g,"").toUpperCase();
const isPostcode=(v:string)=>/^(?:GIR0AA|[A-Z]{1,2}\d[A-Z\d]?(?:\d[A-Z]{2})?)$/.test(compact(v));
export function canAlertForCriteria(value:unknown):boolean {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const c=value as Criteria;
  if(Object.keys(c).some(k=>!accepted.has(k)&&c[k]!==undefined&&c[k]!==null))return false;
  if(c.radius!==undefined&&c.radius!==null&&c.radius!==0)return false;
  if(c.map_area!==undefined&&c.map_area!==null&&!isSearchArea(c.map_area))return false;
  if(c.category!=null&&!categories.has(String(c.category)))return false;
  if(c.property_type!=null&&!propertyTypes.has(String(c.property_type)))return false;
  for(const k of ["min_price","max_price","beds","baths","receptions","min_sqft"])if(c[k]!=null&&!validNumber(c[k]))return false;
  if(typeof c.min_price==="number"&&typeof c.max_price==="number"&&c.min_price>c.max_price)return false;
  for(const k of ["city","postcode","q","epc_min","tenure","furnished","available_from","sort"])if(c[k]!=null&&(typeof c[k]!=="string"||String(c[k]).length>300))return false;
  if(c.postcode&&!isPostcode(String(c.postcode)))return false;
  if(c.features!=null&&(!Array.isArray(c.features)||c.features.length>20||c.features.some(v=>typeof v!=="string"||!v.trim()||v.length>80)))return false;
  if(c.epc_min!=null&&!["A","B","C","D","E"].includes(String(c.epc_min)))return false;
  if(c.bills_included!=null&&typeof c.bills_included!=="boolean")return false;
  if(c.available_from!=null&&(!/^\d{4}-\d{2}-\d{2}$/.test(String(c.available_from))||!Number.isFinite(Date.parse(String(c.available_from)))))return false;
  try{if(c.q)literalMarketplaceTerm(String(c.q));if(c.city)literalMarketplaceTerm(String(c.city));}catch{return false;}
  return true;
}
export function savedSearchMatches(l:Record<string,unknown>,c:Criteria):boolean {
  if(!canAlertForCriteria(c))return false;
  return matchValidatedSearch(l,c);
}
/** Compile once per search, so geometry validation is not repeated for every candidate. */
export function compileSavedSearchMatcher(c:Criteria){
  if(!canAlertForCriteria(c))return null;
  return (listing:Record<string,unknown>)=>matchValidatedSearch(listing,c);
}
function matchValidatedSearch(l:Record<string,unknown>,c:Criteria):boolean {
  if(c.category==="sale"&&l.purpose!=="sale")return false;
  if(c.category==="rent"&&(l.purpose!=="rent"||l.is_hmo!==false))return false;
  if(c.category==="hmo"&&l.is_hmo!==true)return false;
  const prop=Array.isArray(l.properties)?l.properties[0]:l.properties;
  const type=prop&&typeof prop==="object"?(prop as Record<string,unknown>).property_type:null;
  if(c.category==="commercial"&&type!=="commercial")return false;
  if(c.property_type&&c.property_type!=="any"&&type!==c.property_type)return false;
  if(c.city&&!String(l.city??"").toLowerCase().includes(literalMarketplaceTerm(String(c.city)).toLowerCase()))return false;
  if(c.postcode){
    const want=compact(String(c.postcode)),got=compact(String(l.postcode??""));
    if(!got||!isPostcode(got))return false;
    if(/\d[A-Z]{2}$/.test(want)){if(got!==want)return false;}
    else if((/\d[A-Z]{2}$/.test(got)?got.slice(0,-3):got)!==want)return false;
  }
  if(c.q){const term=literalMarketplaceTerm(String(c.q)).toLowerCase();if(![l.title,l.description,l.postcode,l.address].some(v=>String(v??"").toLowerCase().includes(term)))return false;}
  if(c.min_price!=null||c.max_price!=null){
    if(l.price_qualifier==="poa"||typeof l.price!=="number"||!Number.isFinite(l.price)||l.price<=0)return false;
    if(typeof c.min_price==="number"&&l.price<c.min_price)return false;
    if(typeof c.max_price==="number"&&l.price>c.max_price)return false;
  }
  for(const [k,col] of [["beds","bedrooms"],["baths","bathrooms"],["receptions","receptions"],["min_sqft","floor_area_sqft"]] as const){
    if(typeof c[k]==="number"&&Number(c[k])>0&&(!(typeof l[col]==="number")||Number(l[col])<Number(c[k])))return false;
  }
  if(c.features&&Array.isArray(c.features)&&!hasMarketplaceFeatures(l.features,c.features as string[]))return false;
  if(c.map_area!=null&&!searchAreaContains(c.map_area as import("./search-area.ts").SearchArea,l.latitude,l.longitude))return false;
  if(c.epc_min&&(!["A","B","C","D","E"].includes(String(l.epc_rating))||String(l.epc_rating)>String(c.epc_min)))return false;
  if(c.tenure&&l.tenure!==c.tenure)return false;
  if(c.furnished&&l.furnished!==c.furnished)return false;
  if(c.bills_included===true&&l.bills_included!==true)return false;
  if(c.available_from&&(!l.available_from||String(l.available_from)>String(c.available_from)))return false;
  return true;
}
