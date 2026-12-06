import { calendarDate } from "./expiry-dates.ts";

export const MAINTENANCE_REVIEW_FILTERS = ["all","active","attention","unassigned","past_appointment","ageing","scheduled","unscheduled"] as const;
export type MaintenanceReviewFilter = typeof MAINTENANCE_REVIEW_FILTERS[number];
export type ReviewJob = {
  id:string; status:string; priority:string; created_at:string; scheduled_for:string|null; contact_id:string|null;
};
const HOUR=3600000;
// Operational review thresholds, not contractual deadlines or safety determinations.
export const REVIEW_AGE_HOURS = {emergency:4,high:24,medium:72,low:168} as const;
export function maintenanceReview(job:ReviewJob, now:number) {
  if(!Number.isFinite(now))throw new Error("Invalid review time");
  const active=["open","in_progress","on_hold"].includes(job.status);
  const created=Date.parse(job.created_at);
  const schedule=job.scheduled_for===null?null:Date.parse(job.scheduled_for);
  const age=Number.isFinite(created)&&created<=now?(now-created)/HOUR:null;
  const validSchedule=schedule===null||Number.isFinite(schedule);
  const threshold=REVIEW_AGE_HOURS[job.priority as keyof typeof REVIEW_AGE_HOURS];
  const priorityKnown=Object.prototype.hasOwnProperty.call(REVIEW_AGE_HOURS,job.priority);
  const urgent=active&&["emergency","high"].includes(job.priority);
  const unassigned=active&&!job.contact_id;
  const pastAppointment=active&&schedule!==null&&validSchedule&&schedule<now;
  const scheduled=active&&schedule!==null&&validSchedule&&schedule>=now;
  const unscheduled=active&&schedule===null;
  const ageing=active&&age!==null&&priorityKnown&&age>=threshold;
  const invalid=active&&(age===null||!validSchedule||!priorityKnown);
  const attention=urgent||pastAppointment||ageing||invalid;
  return {active,ageHours:age,urgent,unassigned,pastAppointment,scheduled,unscheduled,ageing,invalid,attention};
}
export function matchesMaintenanceReview(job:ReviewJob, filter:MaintenanceReviewFilter, now:number){
  const r=maintenanceReview(job,now);
  switch(filter){
    case "all":return true;
    case "active":return r.active;
    case "attention":return r.attention;
    case "unassigned":return r.unassigned;
    case "past_appointment":return r.pastAppointment;
    case "ageing":return r.ageing;
    case "scheduled":return r.scheduled;
    case "unscheduled":return r.unscheduled;
  }
}
export function maintenanceReviewSummary(jobs:readonly ReviewJob[],now:number) {
  const reviews=jobs.map(job=>maintenanceReview(job,now));
  return {active:reviews.filter(r=>r.active).length,attention:reviews.filter(r=>r.attention).length,unassigned:reviews.filter(r=>r.unassigned).length,pastAppointment:reviews.filter(r=>r.pastAppointment).length,ageing:reviews.filter(r=>r.ageing).length,scheduled:reviews.filter(r=>r.scheduled).length};
}
export function compareMaintenanceJobs(a:ReviewJob,b:ReviewJob,now:number){
  const x=maintenanceReview(a,now),y=maintenanceReview(b,now);
  const rank=(r:ReturnType<typeof maintenanceReview>,job:ReviewJob)=>!r.active?5:job.priority==="emergency"?0:r.attention?1:r.unassigned?2:r.scheduled?3:4;
  return rank(x,a)-rank(y,b)||(y.ageHours??-1)-(x.ageHours??-1)||a.id.localeCompare(b.id);
}

export function parseMaintenanceCost(value:string):number|null {
  const raw=value.trim();
  if(!raw)return null;
  if(!/^\d+(?:\.\d{1,2})?$/.test(raw))throw new Error("Enter a non-negative amount with up to two decimal places.");
  const n=Number(raw);
  if(!Number.isFinite(n)||n>99_999_999.99)throw new Error("Maintenance cost is outside the permitted range.");
  return n;
}
export function validateMaintenanceCost(value:number|null) {
  if(value===null)return;
  if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>99_999_999.99||Math.abs(value*100-Math.round(value*100))>0.00001)throw new Error("Enter a valid maintenance cost.");
}
export function validateMaintenanceSchedule(value:string|null) {
  if(value===null)return;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||calendarDate(value.slice(0,10))===null||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw new Error("Enter a valid appointment timestamp.");
}
export function maintenancePlanningPatch(current:{status:string;scheduled_for:string|null;estimated_cost:number|null;actual_cost:number|null},requested:{scheduled_for?:string|null;estimated_cost?:number|null;actual_cost?:number|null}){
  const active=["open","in_progress","on_hold"].includes(current.status);
  const patch:{scheduled_for?:string|null;estimated_cost?:number|null;actual_cost?:number|null}={};
  if(requested.scheduled_for!==undefined){
    validateMaintenanceSchedule(requested.scheduled_for);
    const before=current.scheduled_for===null?null:new Date(current.scheduled_for).getTime();
    const after=requested.scheduled_for===null?null:Date.parse(requested.scheduled_for);
    if(before!==after){
      if(!active)throw new Error("Only open work can be rescheduled.");
      patch.scheduled_for=requested.scheduled_for;
    }
  }
  if(requested.estimated_cost!==undefined){
    validateMaintenanceCost(requested.estimated_cost);
    if(requested.estimated_cost!==current.estimated_cost){
      if(!active)throw new Error("Only open work can have its estimate changed.");
      patch.estimated_cost=requested.estimated_cost;
    }
  }
  if(requested.actual_cost!==undefined){
    validateMaintenanceCost(requested.actual_cost);
    if(requested.actual_cost!==current.actual_cost){
      if(current.status!=="completed")throw new Error("Record actual costs after the work is completed.");
      patch.actual_cost=requested.actual_cost;
    }
  }
  return patch;
}

/** Local appointment editor displays the actual device timezone. */
export function appointmentInputValue(value:string|null):string {
  if(!value)return "";
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return "";
  const two=(n:number)=>String(n).padStart(2,"0");
  return `${date.getFullYear()}-${two(date.getMonth()+1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
export function parseLocalAppointment(value:string):string|null {
  if(!value)return null;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw new Error("Enter a valid appointment.");
  const d=new Date(value);
  if(!Number.isFinite(d.getTime())||appointmentInputValue(d.toISOString())!==value)throw new Error("This local appointment time is invalid. Check the date and clock change.");
  // Reject ambiguous local times during a backward clock change, rather than
  // silently picking one of two possible instants.
  for(let offset=15;offset<=180;offset+=15){
    if(appointmentInputValue(new Date(d.getTime()+offset*60000).toISOString())===value||appointmentInputValue(new Date(d.getTime()-offset*60000).toISOString())===value)throw new Error("This time is ambiguous during a clock change. Select an unambiguous appointment.");
  }
  return d.toISOString();
}
export function maintenanceReviewLabels(r:ReturnType<typeof maintenanceReview>) {
  return [
    ...(r.urgent?["High-priority review"]:[]),
    ...(r.unassigned?["Unassigned"]:[]),
    ...(r.pastAppointment?["Recorded appointment passed"]:[]),
    ...(r.ageing?["Age threshold reached"]:[]),
    ...(r.invalid?["Check recorded data"]:[]),
  ];
}
