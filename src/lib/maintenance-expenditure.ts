import { currentLondonDate } from "./tenant-rent.ts";
import { validateMaintenanceCost } from "./maintenance-review.ts";

export type MaintenanceCostJob = {
  id: string;
  status: string;
  category: string | null;
  contact_id: string | null;
  completed_at: string | null;
  estimated_cost: number | null;
  actual_cost: number | null;
};
export type CostTotals = {
  jobs:number; actualRecorded:number; actualMissing:number; actualMinor:number;
  comparableJobs:number; comparableEstimateMinor:number; comparableActualMinor:number;
  varianceMinor:number; aboveEstimate:number;
};
function emptyTotals():CostTotals {
  return {jobs:0,actualRecorded:0,actualMissing:0,actualMinor:0,comparableJobs:0,comparableEstimateMinor:0,comparableActualMinor:0,varianceMinor:0,aboveEstimate:0};
}
function add(a:number,b:number):number {
  const result=a+b;
  if(!Number.isSafeInteger(result))throw new Error("Maintenance report total exceeds safe range.");
  return result;
}
function pence(value:number|null):number|null {
  validateMaintenanceCost(value);
  return value===null?null:Math.round(value*100);
}
function accumulate(t:CostTotals,estimate:number|null,actual:number|null) {
  t.jobs++;
  if(actual===null){t.actualMissing++;return;}
  t.actualRecorded++;
  t.actualMinor=add(t.actualMinor,actual);
  if(estimate===null)return;
  t.comparableJobs++;
  t.comparableEstimateMinor=add(t.comparableEstimateMinor,estimate);
  t.comparableActualMinor=add(t.comparableActualMinor,actual);
  t.varianceMinor=add(t.varianceMinor,actual-estimate);
  if(actual>estimate)t.aboveEstimate++;
}
export function maintenanceExpenditure(jobs:readonly MaintenanceCostJob[],month:string,asAt:string) {
  const now=Date.parse(asAt);
  if(!Number.isFinite(now)||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||month>currentLondonDate(new Date(now)).slice(0,7))throw new Error("Invalid maintenance reporting period.");
  const totals=emptyTotals(),categories=new Map<string,CostTotals>(),contacts=new Map<string|null,CostTotals>();
  const seen=new Set<string>();
  const pipeline={jobs:0,estimateRecorded:0,estimateMissing:0,estimateMinor:0};
  let completedWithoutDate=0, futureCompletion=0;
  for(const job of jobs){
    if(!job.id||seen.has(job.id))throw new Error("Invalid or duplicate maintenance job.");
    seen.add(job.id);
    if(["open","in_progress","on_hold"].includes(job.status)){
      const estimate=pence(job.estimated_cost);
      pipeline.jobs++;
      if(estimate===null)pipeline.estimateMissing++;
      else{pipeline.estimateRecorded++;pipeline.estimateMinor=add(pipeline.estimateMinor,estimate);}
      continue;
    }
    if(job.status!=="completed")continue;
    if(!job.completed_at){completedWithoutDate++;continue;}
    const date=Date.parse(job.completed_at);
    if(!Number.isFinite(date)){completedWithoutDate++;continue;}
    if(date>now){futureCompletion++;continue;}
    if(currentLondonDate(new Date(date)).slice(0,7)!==month)continue;
    const estimate=pence(job.estimated_cost),actual=pence(job.actual_cost);
    accumulate(totals,estimate,actual);
    const category=job.category?.trim()||"Uncategorised";
    const group=categories.get(category)??emptyTotals();
    accumulate(group,estimate,actual);categories.set(category,group);
    const contact=contacts.get(job.contact_id)??emptyTotals();
    accumulate(contact,estimate,actual);contacts.set(job.contact_id,contact);
  }
  return {month,totals,pipeline,completedWithoutDate,futureCompletion,
    categories:[...categories].map(([label,group])=>({label,...group})).sort((a,b)=>b.actualMinor-a.actualMinor||b.jobs-a.jobs||a.label.localeCompare(b.label)),
    contractors:[...contacts].map(([contactId,group])=>({contactId,...group})).sort((a,b)=>b.actualMinor-a.actualMinor||b.jobs-a.jobs||(a.contactId??"").localeCompare(b.contactId??"")),
  };
}
