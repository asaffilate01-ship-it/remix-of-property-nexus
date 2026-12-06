import type { AiSearchFilters } from "./ai-property-search.ts";
export const HOME_SEARCH_CATEGORIES=["sale","rent","hmo","commercial"] as const;
export type HomeSearchCategory=typeof HOME_SEARCH_CATEGORIES[number];
const UK_POSTCODE=/^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?(?:\s?\d[A-Z]{2})?)$/i;
export function homeSearchFilters(input:{category:HomeSearchCategory;location:string;radius:number}):AiSearchFilters{
  if(!HOME_SEARCH_CATEGORIES.includes(input.category))throw new Error("Choose a property category.");
  const location=input.location.trim().replace(/\s+/g," ");
  if(location.length>80||location&&!/^[\p{L}\p{N}\p{M}\s'’\-]+$/u.test(location))throw new Error("Enter a UK town or postcode.");
  if(![0,1,3,5,10,15,25,40].includes(input.radius))throw new Error("Choose a supported search radius.");
  if(!location&&input.radius>0)throw new Error("Enter a location before choosing a radius.");
  return {category:input.category,...(location?(UK_POSTCODE.test(location)?{postcode:location.toUpperCase()}:{city:location}):{}),...(input.radius>0?{radius:input.radius}:{})};
}
export function describeHomeFilters(filters:AiSearchFilters):string[]{
  const labels:string[]=[];
  if(filters.category)labels.push(({sale:"For sale",rent:"To rent",hmo:"HMO rooms",commercial:"Commercial"})[filters.category]);
  if(filters.postcode)labels.push("Postcode: "+filters.postcode);
  if(filters.city)labels.push("Town: "+filters.city);
  if(filters.radius!==undefined)labels.push("Radius: "+filters.radius+" miles");
  if(filters.property_type)labels.push("Type: "+filters.property_type);
  if(filters.min_price!==undefined)labels.push("Min £"+filters.min_price.toLocaleString("en-GB"));
  if(filters.max_price!==undefined)labels.push("Max £"+filters.max_price.toLocaleString("en-GB"));
  if(filters.beds!==undefined)labels.push(filters.beds+"+ bedrooms");
  if(filters.baths!==undefined)labels.push(filters.baths+"+ bathrooms");
  if(filters.features?.length)labels.push(...filters.features.map(feature=>"Feature: "+feature));
  if(filters.furnished)labels.push("Furnishing: "+filters.furnished);
  if(filters.bills_included!==undefined)labels.push(filters.bills_included?"Bills included":"Bills not required");
  if(filters.q)labels.push("Keyword: "+filters.q);
  return labels;
}
