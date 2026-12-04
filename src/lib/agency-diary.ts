import { currentLondonDate } from "./tenant-rent.ts";
import { calendarDate } from "./expiry-dates.ts";

export const VIEWING_STATUSES=["pending","confirmed","completed","cancelled","no_show"] as const;
export const VIEWING_FEEDBACK=["positive","neutral","negative","offer"] as const;
export type ViewingStatus=typeof VIEWING_STATUSES[number];
export type ViewingFeedback=typeof VIEWING_FEEDBACK[number];
export const MAX_VIEWING_MINUTES=240;
export function diaryDateAdd(day:string,days:number){
  const value=calendarDate(day);
  if(value===null||!Number.isSafeInteger(days))throw new Error("Invalid diary date.");
  return new Date(value+days*86400000).toISOString().slice(0,10);
}
export function diaryDays(start:string,length:number){
  if(!Number.isInteger(length)||length<1||length>31)throw new Error("Invalid diary period.");
  return Array.from({length},(_,i)=>diaryDateAdd(start,i));
}
export function diaryBounds(start:string,length:number){
  const days=diaryDays(start,length);
  return {days,from:diaryDateAdd(start,-1)+"T00:00:00.000Z",to:diaryDateAdd(start,length+1)+"T00:00:00.000Z"};
}
export function diaryDay(timestamp:string){
  const instant=new Date(timestamp);
  if(!Number.isFinite(instant.getTime()))throw new Error("Invalid appointment timestamp.");
  return currentLondonDate(instant);
}
export function viewingDuration(minutes:number){
  if(!Number.isInteger(minutes)||minutes<5||minutes>MAX_VIEWING_MINUTES)throw new Error("Choose a duration between 5 and 240 minutes.");
  return minutes;
}
export function viewingIsActive(status:string){return status==="pending"||status==="confirmed";}
export function permittedViewingStatuses(status:ViewingStatus):readonly ViewingStatus[]{
  switch(status){
    case "pending":return ["pending","confirmed","completed","cancelled","no_show"];
    case "confirmed":return ["confirmed","pending","completed","cancelled","no_show"];
    default:return [status];
  }
}
export function validateViewingOutcome(status:ViewingStatus,next:ViewingStatus,scheduled:string,now:number,feedback:ViewingFeedback|null){
  if(!permittedViewingStatuses(status).includes(next))throw new Error("This viewing has a final outcome.");
  const when=Date.parse(scheduled);
  if(!Number.isFinite(when)||!Number.isFinite(now))throw new Error("Invalid appointment timestamp.");
  if((next==="completed"||next==="no_show")&&when>now)throw new Error("Record this outcome after the appointment starts.");
  if(feedback!==null&&next!=="completed")throw new Error("Record feedback only for a completed viewing.");
}
type Booking={id:string;scheduled_at:string;duration_minutes:number;status:string;agent_user_id:string|null;listing_id:string|null;property_id:string|null};
export function viewingConflict(proposed:Booking,existing:readonly Booking[]){
  const start=Date.parse(proposed.scheduled_at),end=start+viewingDuration(proposed.duration_minutes)*60000;
  if(!Number.isFinite(start))throw new Error("Invalid appointment timestamp.");
  return existing.some(row=>{
    if(row.id===proposed.id||!viewingIsActive(row.status))return false;
    const shared=(proposed.agent_user_id!==null&&row.agent_user_id===proposed.agent_user_id)||(proposed.property_id!==null&&row.property_id===proposed.property_id)||(proposed.listing_id!==null&&row.listing_id===proposed.listing_id);
    if(!shared)return false;
    const otherStart=Date.parse(row.scheduled_at);
    if(!Number.isFinite(otherStart)||!Number.isInteger(row.duration_minutes)||row.duration_minutes<1)throw new Error("Existing appointment needs review.");
    const otherEnd=otherStart+row.duration_minutes*60000;
    return start<otherEnd&&otherStart<end;
  });
}
export function isInspectionCategory(value:string|null){return /\binspection\b/i.test(value??"");}
