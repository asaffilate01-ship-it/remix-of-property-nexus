/** Curated Gabley property-sector enquiries. The catalogue is not a live
 * provider connection, eligibility assessment, insurance quote or offer. */
export const PROPERTY_SERVICES=[
 {id:"taxnuvia",name:"TaxNuvia",category:"Finance",detail:"Prepare questions about property bookkeeping, tax records and adviser support."},
 {id:"gabley-retrofit",name:"Gabley Retrofit",category:"Energy & improvements",detail:"Explore an energy-improvement brief, delivery evidence and contractor planning."},
 {id:"craftvaro",name:"Craftvaro",category:"Repairs & trades",detail:"Prepare a trade or maintenance scope for discussion with a provider."},
 {id:"dokuvera",name:"Dokuvera",category:"Documents",detail:"Explore controlled document revisions and evidence packs."},
 {id:"domureva",name:"DOMUREVA",category:"Regeneration",detail:"Discuss vacant-property restoration and potential funding requirements; eligibility is not assessed here."},
 {id:"insure360",name:"Insure360",category:"Insurance",detail:"Prepare questions for an insurance provider; no quote or cover is issued here."},
 {id:"omniqora",name:"Omniqora",category:"Communications",detail:"Explore coordinated enquiries and follow-up workflows."},
 {id:"quantivara",name:"Quantivara",category:"Cost planning",detail:"Prepare a quantity surveying or works-cost enquiry; no estimate is certified here."},
 {id:"ai-construction",name:"AI Construction",category:"Construction",detail:"Discuss construction planning, delivery and evidence; no project is created."},
 {id:"premisora",name:"Premisora",category:"Planning",detail:"Explore planning feasibility; no planning decision is made here."},
 {id:"immoviq",name:"Immoviq",category:"Property intelligence",detail:"Discuss evidence-based property research and analysis."},
 {id:"yourfirstflip",name:"YourFirstFlip",category:"Investment",detail:"Prepare a feasibility enquiry; no offer, return or purchase is promised."},
 {id:"leadlens",name:"LeadLens",category:"Agency growth",detail:"Discuss consented enquiry handoffs; no lead is transferred."},
 {id:"zoryn-pay",name:"Zoryn Pay",category:"Payments",detail:"Explore authorised payment integration requirements; no payment is initiated."},
] as const;
export type PropertyServiceId=typeof PROPERTY_SERVICES[number]["id"];
export function propertyServices(input:{country:string;dismissed?:readonly string[];owned?:readonly string[];limit?:number}){
 if(input.country!=="GB")return [];
 const blocked=new Set([...input.dismissed??[],...input.owned??[]]);
 const limit=input.limit??3;
 if(!Number.isInteger(limit)||limit<1||limit>PROPERTY_SERVICES.length)throw Error("Invalid catalogue limit");
 return PROPERTY_SERVICES.filter(s=>!blocked.has(s.id)).slice(0,limit);
}
export function propertyServiceBrief(id:PropertyServiceId,notes:string){
 const service=PROPERTY_SERVICES.find(s=>s.id===id);
 if(!service||notes.length>1200)throw Error("Invalid enquiry draft.");
 return ["Gabley — draft service enquiry","Service: "+service.name,"Market: United Kingdom","Topic: "+service.category,notes.trim(),"Please confirm service availability, suitability, pricing and terms. No commitment or customer data transfer is authorised."].filter(Boolean).join("\n\n");
}
