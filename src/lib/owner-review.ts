import {recordedExpiryStatus,calendarDate} from "./expiry-dates.ts";
import {maintenanceReview,compareMaintenanceJobs,type ReviewJob} from "./maintenance-review.ts";
export type OwnerReviewProperty={id:string;title:string;address:string|null};
export type OwnerReviewCertificate={id:string;property_id:string|null;type:string;expires_on:string|null;status:string};
export type OwnerReviewJob=ReviewJob&{property_id:string|null;title:string};
export function ownerReview(properties:readonly OwnerReviewProperty[],certificates:readonly OwnerReviewCertificate[],jobs:readonly OwnerReviewJob[]|null,today:string,now:number,propertyId?:string){
 if(calendarDate(today)===null||!Number.isFinite(now))throw Error("Invalid review date");
 const ids=new Set(properties.map(p=>p.id));if(ids.size!==properties.length||propertyId&&!ids.has(propertyId))throw Error("Invalid portfolio selection");
 const belongs=(id:string|null)=>id!==null&&ids.has(id)&&(!propertyId||id===propertyId);
 const selected=properties.filter(p=>belongs(p.id));
 const certs=certificates.filter(c=>belongs(c.property_id)).map(c=>({...c,review:recordedExpiryStatus(c.expires_on,today)}));
 const active=jobs===null?null:jobs.filter(j=>belongs(j.property_id)&&maintenanceReview(j,now).active).sort((a,b)=>compareMaintenanceJobs(a,b,now));
 const risk={expired:0,due_soon:0,missing:0,valid:0};for(const c of certs)risk[c.review]++;
 const due=certs.filter(c=>c.review!=="valid").sort((a,b)=>{const rank={expired:0,missing:1,due_soon:2,valid:3};return rank[a.review]-rank[b.review]||(a.expires_on??"").localeCompare(b.expires_on??"")||a.id.localeCompare(b.id);});
 const documented=new Set(certs.map(c=>c.property_id));
 return {properties:selected.length,certificates:due,counts:risk,propertiesWithoutRecords:selected.filter(p=>!documented.has(p.id)).length,activeJobs:active,attentionJobs:active===null?null:active.filter(j=>maintenanceReview(j,now).attention).length};
}
