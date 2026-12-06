import { createFileRoute, Link } from "@tanstack/react-router";
import { useState,useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Card,CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from "@/components/ui/select";
import { Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import { CalendarDays,ChevronLeft,ChevronRight,RefreshCw,Plus,Wrench,ClipboardList,MapPin,Download } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { listDiaryAgencies,fetchAgencyDiary,bookAgencyViewing,updateAgencyViewing } from "@/lib/agency-diary.functions";
import { currentLondonDate } from "@/lib/tenant-rent";
import { diaryDateAdd,diaryDay,permittedViewingStatuses,VIEWING_FEEDBACK,isInspectionCategory,type ViewingStatus,type ViewingFeedback } from "@/lib/agency-diary";
import { londonViewingInput, parseLondonViewing, viewingCalendarFile } from "@/lib/diary-calendar";
import { toast } from "sonner";

export const Route=createFileRoute("/_authenticated/viewings")({
  head:()=>({meta:[{title:"Agency diary — Gabley"}]}),
  component:DiaryRoute,
});
type Diary=Awaited<ReturnType<typeof fetchAgencyDiary>>;
type Viewing=Diary["viewings"][number];
type Work=Diary["work"][number];
type Entry={kind:"viewing";row:Viewing;when:string}|{kind:"inspection"|"maintenance";row:Work;when:string};
const dateLabel=(day:string)=>new Date(day+"T12:00:00Z").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
const timeLabel=(when:string)=>new Date(when).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/London"});
const statusLabel=(status:string)=>status.replaceAll("_"," ");
function downloadViewing(row:Viewing){
  try{
    const file=viewingCalendarFile(row);
    const url=URL.createObjectURL(new Blob([file],{type:"text/calendar;charset=utf-8"}));
    const link=document.createElement("a");
    link.href=url;link.download="gabley-viewing.ics";
    document.body.appendChild(link);
    try{link.click();}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch{toast.error("Calendar export unavailable. Check the appointment details.");}
}
function DiaryRoute(){
  const {user,role}=Route.useRouteContext();
  return <DiaryPage key={user.id+":"+role} userId={user.id}/>;
}
function DiaryPage({userId}:{userId:string}){
  const list=useServerFn(listDiaryAgencies),load=useServerFn(fetchAgencyDiary);
  const qc=useQueryClient();
  const [choice,setChoice]=useState("");
  const [start,setStart]=useState(()=>currentLondonDate());
  const [length,setLength]=useState<1|7>(1);
  const [kind,setKind]=useState("all"),[includeCancelled,setIncludeCancelled]=useState(false),[assigned,setAssigned]=useState("all");
  const [booking,setBooking]=useState(false),[selected,setSelected]=useState<Viewing|null>(null);
  const workspaces=useQuery({queryKey:["diary-agencies",userId],queryFn:()=>list({}),retry:false,staleTime:30_000});
  const agencies=workspaces.isError?[]:workspaces.data?.agencies??[];
  const agencyId=agencies.some(a=>a.id===choice)?choice:agencies.length===1?agencies[0].id:"";
  const query=useQuery({queryKey:["agency-diary",userId,agencyId,start,length],queryFn:()=>load({data:{agencyId,start,length}}),enabled:!!agencyId&&!!start,retry:false,staleTime:15_000});
  const data=query.isError?undefined:query.data;
  const refresh=()=>qc.invalidateQueries({queryKey:["agency-diary",userId,agencyId]});
  const entries:Entry[]=data?[...data.viewings.map(row=>({kind:"viewing" as const,row,when:row.scheduled_at})),...data.work.flatMap(row=>row.scheduled_for?[{kind:isInspectionCategory(row.category)?"inspection" as const:"maintenance" as const,row,when:row.scheduled_for}]:[])]:[];
  const visible=entries.filter(e=>(kind==="all"||kind===e.kind)&&(includeCancelled||e.row.status!=="cancelled")&&(assigned==="all"||(e.kind==="viewing"&&e.row.agent_user_id===userId))).sort((a,b)=>Date.parse(a.when)-Date.parse(b.when)||a.row.id.localeCompare(b.row.id));
  const pending=data?.viewings.filter(v=>v.status==="pending").length??0;
  const feedbackDue=data?.viewings.filter(v=>v.status==="completed"&&!v.feedback).length??0;
  const changeScope=()=>{setSelected(null);setBooking(false);};
  return <div className="space-y-5">
    <PageHeader title="Agency diary" description="Viewings, maintenance appointments and inspections in one place." actions={<div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11 gap-2" disabled={query.isFetching||workspaces.isFetching} onClick={()=>{void workspaces.refetch();if(agencyId)void refresh();}}><RefreshCw aria-hidden="true" className="h-4 w-4"/>Refresh</Button><Button className="min-h-11 gap-2" disabled={!agencyId||!data||query.isFetching||!data.listingOptions.length} onClick={()=>setBooking(true)}><Plus aria-hidden="true" className="h-4 w-4"/>Book viewing</Button></div>}/>
    <Card><CardContent className="space-y-4 p-4 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="diary-agency">Agency</Label><Select value={agencyId} onValueChange={v=>{changeScope();setChoice(v);}} disabled={!agencies.length}><SelectTrigger id="diary-agency" className="min-h-11"><SelectValue placeholder="Select an authorised agency"/></SelectTrigger><SelectContent>{agencies.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label htmlFor="diary-date">Start date (UK)</Label><Input id="diary-date" type="date" min="2000-01-01" max="2099-12-31" className="min-h-11" value={start} onChange={e=>{if(/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)){changeScope();setStart(e.target.value);}}}/></div>
      </div>
      <div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="icon" className="h-11 w-11" aria-label="Previous period" onClick={()=>{changeScope();setStart(diaryDateAdd(start,-length));}}><ChevronLeft/></Button><Button variant="outline" className="min-h-11" onClick={()=>{changeScope();setStart(currentLondonDate());}}>Today</Button><Button variant="outline" size="icon" className="h-11 w-11" aria-label="Next period" onClick={()=>{changeScope();setStart(diaryDateAdd(start,length));}}><ChevronRight/></Button><div role="group" aria-label="Diary period" className="flex gap-1">{([1,7] as const).map(v=><Button key={v} variant={length===v?"default":"outline"} aria-pressed={length===v} className="min-h-11" onClick={()=>{changeScope();setLength(v);}}>{v===1?"Day":"7 days"}</Button>)}</div></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label>Appointment type</Label><Select value={kind} onValueChange={setKind}><SelectTrigger aria-label="Appointment type" className="min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All appointments</SelectItem><SelectItem value="viewing">Viewings</SelectItem><SelectItem value="maintenance">Maintenance</SelectItem><SelectItem value="inspection">Inspections</SelectItem></SelectContent></Select></div><div><Label>Assignment</Label><Select value={assigned} onValueChange={setAssigned}><SelectTrigger aria-label="Assignment filter" className="min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All agency appointments</SelectItem><SelectItem value="mine">My assigned viewings</SelectItem></SelectContent></Select></div></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeCancelled} onChange={e=>setIncludeCancelled(e.target.checked)}/>Show cancelled appointments</label>
      <p className="text-xs text-muted-foreground">Recorded UK appointment times. Unscheduled work and records without verified agency attribution are excluded. Download an individual active viewing as a private calendar snapshot. No applicant details, address or notes are included. Imported files do not sync or update when the diary changes; no invitations are sent.</p>
    </CardContent></Card>
    {workspaces.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify diary permissions.</p><Button onClick={()=>void workspaces.refetch()}>Try again</Button></CardContent></Card>:workspaces.isPending?<p role="status">Verifying agency access…</p>:!agencyId?<Card><CardContent className="p-6 text-sm text-muted-foreground">{agencies.length?"Choose an agency.":"No authorised agency is available."}</CardContent></Card>:query.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify appointments.</p><Button onClick={()=>void query.refetch()}>Try again</Button></CardContent></Card>:!data?<p role="status" className="rounded-lg border p-6">Loading diary…</p>:<>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[{label:"Visible appointments",value:visible.length},{label:"Viewings awaiting confirmation",value:pending},{label:"Completed viewings without feedback",value:feedbackDue}].map(t=><Card key={t.label} className="border-0 shadow-card"><CardContent className="space-y-1 p-4"><p className="text-xs text-muted-foreground">{t.label}</p><p className="text-2xl font-semibold tabular-nums">{t.value}</p></CardContent></Card>)}</div>
      <p className="text-xs text-muted-foreground">Checked {new Date(data.checkedAt).toLocaleString("en-GB",{timeZone:"Europe/London"})} UK time. Confirmation and feedback counts cover the selected period, regardless of filters.</p>
      {!data.listingOptions.length&&<p className="text-sm text-muted-foreground">Publish an eligible agency listing before booking a new viewing. <Link to="/listings" className="underline">Open listings</Link>.</p>}
      <div className={length===7?"grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4":"space-y-3"}>
        {data.days.map(day=>{const dayEntries=visible.filter(e=>diaryDay(e.when)===day);return <section key={day} aria-label={dateLabel(day)} className="min-w-0 rounded-xl border bg-muted/20 p-3 sm:p-4"><h2 className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold">{dateLabel(day)}<Badge variant="outline">{dayEntries.length}</Badge></h2>{dayEntries.length===0?<p className="text-sm text-muted-foreground py-3">No matching appointments.</p>:<div className="space-y-2">{dayEntries.map(e=><Card key={e.kind+":"+e.row.id}><CardContent className="space-y-2 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><span className="text-sm font-semibold tabular-nums">{timeLabel(e.when)}{e.kind==="viewing"?" · "+e.row.duration_minutes+"m":""}</span><Badge variant="outline" className="capitalize">{statusLabel(e.row.status)}</Badge></div>{e.kind==="viewing"?<><h3 className="break-words font-medium">{e.row.applicant_name}</h3><p className="break-words text-xs text-muted-foreground">{e.row.listing?.title??"Listing unavailable"}</p>{e.row.listing?.address&&<p className="flex gap-1 text-xs text-muted-foreground"><MapPin aria-hidden="true" className="h-3 w-3 shrink-0"/>{[e.row.listing.address,e.row.listing.city].filter(Boolean).join(", ")}</p>}<p className="text-xs text-muted-foreground">{e.row.agent_user_id===userId?"Assigned to you":e.row.agent_name||"Agent not recorded"} · {e.row.feedback?"Feedback: "+e.row.feedback:e.row.status==="completed"?"Feedback not recorded":"Viewing"}</p><Button size="sm" variant="outline" className="min-h-11 w-full" disabled={query.isFetching} onClick={()=>setSelected(e.row)}>{e.row.canEdit?"Review viewing":"View outcome"}</Button>{e.row.canEdit&&(e.row.status==="pending"||e.row.status==="confirmed")&&<Button type="button" variant="outline" size="sm" className="min-h-11 w-full gap-2" disabled={query.isFetching} onClick={()=>downloadViewing(e.row)}><Download className="h-4 w-4" aria-hidden="true"/>Download calendar file</Button>}</>:<><h3 className="flex gap-2 break-words font-medium">{e.kind==="inspection"?<ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true"/>:<Wrench className="h-4 w-4 shrink-0" aria-hidden="true"/>}{e.row.title}</h3><p className="break-words text-xs text-muted-foreground">{e.row.location||"Property details unavailable"}</p><Button asChild size="sm" variant="outline" className="min-h-11 w-full"><Link to="/work-orders/$id" params={{id:e.row.id}}>Open work order</Link></Button></>}</CardContent></Card>)}</div>}</section>;})}
      </div>
    </>}
    {booking&&data&&agencyId&&<BookingDialog key={agencyId} agencyId={agencyId} options={data.listingOptions} onClose={()=>setBooking(false)} onSaved={async()=>{setBooking(false);await refresh();}}/>}
    {selected&&agencyId&&<OutcomeDialog key={selected.id+":"+selected.updated_at} agencyId={agencyId} viewing={selected} onClose={()=>setSelected(null)} onSaved={async()=>{setSelected(null);await refresh();}}/>}
  </div>;
}
function BookingDialog({agencyId,options,onClose,onSaved}:{agencyId:string;options:Diary["listingOptions"];onClose:()=>void;onSaved:()=>Promise<void>}){
  const book=useServerFn(bookAgencyViewing);
  const [listing,setListing]=useState(""),[name,setName]=useState(""),[email,setEmail]=useState(""),[phone,setPhone]=useState(""),[when,setWhen]=useState(""),[duration,setDuration]=useState("30"),[notes,setNotes]=useState(""),[busy,setBusy]=useState(false);
  const lock=useRef(false),attempt=useRef<{key:string;id:string}|null>(null);
  const submit=async()=>{
    if(lock.current||!listing||!name.trim())return;
    lock.current=true;setBusy(true);
    try{
      const scheduledAt=parseLondonViewing(when);
      if(!scheduledAt||!/^\d+$/.test(duration))throw new Error("Enter an appointment and a whole-minute duration.");
      const payload={agencyId,listingId:listing,applicantName:name.trim(),applicantEmail:email.trim()||null,applicantPhone:phone.trim()||null,scheduledAt,duration:Number(duration),notes:notes.trim()||null};
      const key=JSON.stringify(payload);
      if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
      await book({data:{...payload,requestId:attempt.current.id}});
      toast.success("Viewing recorded as pending. No confirmation has been sent.");
      await onSaved();
    }catch(e){toast.error(e instanceof Error?e.message:"Unable to confirm booking. Retry the same request.");}
    finally{lock.current=false;setBusy(false);}
  };
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Book a viewing</DialogTitle><DialogDescription>Assign to yourself. This saves an unconfirmed appointment; it does not contact the applicant.</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2">
    <div className="space-y-1 sm:col-span-2"><Label>Published listing</Label><Select value={listing} onValueChange={setListing} disabled={busy}><SelectTrigger aria-label="Published listing"><SelectValue placeholder="Select listing"/></SelectTrigger><SelectContent>{options.map(l=><SelectItem key={l.id} value={l.id}>{l.title||l.address||l.id}</SelectItem>)}</SelectContent></Select></div>
    <div className="sm:col-span-2"><Label htmlFor="view-name">Applicant name</Label><Input id="view-name" maxLength={200} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></div>
    <div><Label htmlFor="view-email">Email (optional)</Label><Input id="view-email" type="email" maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></div>
    <div><Label htmlFor="view-phone">Phone (optional)</Label><Input id="view-phone" type="tel" maxLength={60} value={phone} disabled={busy} onChange={e=>setPhone(e.target.value)}/></div>
    <div><Label htmlFor="view-when">Appointment (UK time)</Label><Input id="view-when" type="datetime-local" value={when} disabled={busy} onChange={e=>setWhen(e.target.value)}/></div>
    <div><Label htmlFor="view-duration">Duration (minutes)</Label><Input id="view-duration" type="number" min={5} max={240} step={5} value={duration} disabled={busy} onChange={e=>setDuration(e.target.value)}/></div>
    <div className="sm:col-span-2"><Label htmlFor="booking-notes">Appointment notes</Label><Textarea id="booking-notes" maxLength={4000} value={notes} disabled={busy} onChange={e=>setNotes(e.target.value)}/></div>
    <p className="text-xs text-muted-foreground sm:col-span-2">Appointments are entered in Europe/London time, regardless of device location. Existing viewing overlaps are checked; simultaneous bookings may still require review.</p>
  </div><DialogFooter><Button className="min-h-11" disabled={busy||!listing||!name.trim()||!when} onClick={()=>void submit()}>{busy?"Saving…":"Save pending viewing"}</Button></DialogFooter></DialogContent></Dialog>;
}
function OutcomeDialog({agencyId,viewing,onClose,onSaved}:{agencyId:string;viewing:Viewing;onClose:()=>void;onSaved:()=>Promise<void>}){
  const update=useServerFn(updateAgencyViewing);
  const [status,setStatus]=useState<ViewingStatus>(viewing.status),[feedback,setFeedback]=useState<ViewingFeedback|null>(viewing.feedback),[notes,setNotes]=useState(viewing.notes??""),[when,setWhen]=useState(londonViewingInput(viewing.scheduled_at)),[duration,setDuration]=useState(String(viewing.duration_minutes)),[busy,setBusy]=useState(false);
  const active=viewing.status==="pending"||viewing.status==="confirmed";
  const reschedule=when!==londonViewingInput(viewing.scheduled_at)||duration!==String(viewing.duration_minutes);
  const changed=reschedule||status!==viewing.status||feedback!==viewing.feedback||notes.trim()!==(viewing.notes??"").trim();
  const lock=useRef(false);
  const save=async()=>{
    if(lock.current||!viewing.canEdit||!changed)return;lock.current=true;setBusy(true);
    try{const scheduledAt=reschedule?(when===londonViewingInput(viewing.scheduled_at)?new Date(viewing.scheduled_at).toISOString():parseLondonViewing(when)):undefined;if(reschedule&&(!scheduledAt||!/^\d+$/.test(duration)))throw new Error("Enter a valid appointment and duration.");await update({data:{agencyId,id:viewing.id,version:viewing.updated_at,status:reschedule?"pending":status,feedback:!reschedule&&status==="completed"?feedback:null,notes:notes.trim()||null,...(reschedule?{scheduledAt:scheduledAt!,duration:Number(duration)}:{})}});toast.success(reschedule?"Viewing rescheduled; confirmation is pending.":"Viewing outcome saved");await onSaved();}
    catch(e){toast.error(e instanceof Error?e.message:"Unable to save outcome.");}
    finally{lock.current=false;setBusy(false);}
  };
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Review viewing</DialogTitle><DialogDescription>{viewing.applicant_name} · {dateLabel(diaryDay(viewing.scheduled_at))} {timeLabel(viewing.scheduled_at)} UK time</DialogDescription></DialogHeader><div className="space-y-3">{!viewing.canEdit&&<p className="text-xs text-muted-foreground">Read-only: edits require assignment, booking ownership or agency management permissions.</p>}{active&&viewing.canEdit&&<div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="edit-when">Appointment (UK time)</Label><Input id="edit-when" type="datetime-local" value={when} disabled={busy} onChange={e=>setWhen(e.target.value)}/></div><div><Label htmlFor="edit-duration">Duration (min)</Label><Input id="edit-duration" type="number" min={5} max={240} value={duration} disabled={busy} onChange={e=>setDuration(e.target.value)}/></div>{reschedule&&<p className="sm:col-span-2 text-xs text-muted-foreground">Rescheduling resets confirmation to pending and does not contact participants.</p>}</div>}<div><Label>Status</Label><Select value={reschedule?"pending":status} disabled={busy||!viewing.canEdit||reschedule} onValueChange={v=>{setStatus(v as ViewingStatus);if(v!=="completed")setFeedback(null);}}><SelectTrigger aria-label="Viewing status" className="min-h-11"><SelectValue/></SelectTrigger><SelectContent>{permittedViewingStatuses(viewing.status).map(s=><SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}</SelectContent></Select></div>{!reschedule&&status==="completed"&&<div><Label>Recorded applicant feedback</Label><Select value={feedback??"none"} disabled={busy||!viewing.canEdit} onValueChange={v=>setFeedback(v==="none"?null:v as ViewingFeedback)}><SelectTrigger aria-label="Viewing feedback" className="min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">Not recorded</SelectItem>{VIEWING_FEEDBACK.map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground mt-2">Feedback category only. Choosing offer does not create an offer or notify the vendor.</p></div>}<div><Label htmlFor="outcome-notes">Recorded appointment notes</Label><Textarea id="outcome-notes" maxLength={4000} rows={3} value={notes} disabled={busy||!viewing.canEdit} onChange={e=>setNotes(e.target.value)}/><p className="text-xs text-muted-foreground">Do not include confidential information intended only for a separate private record.</p></div><p className="text-xs text-muted-foreground">Final outcomes are retained, not deleted. Completed and no-show outcomes can only be recorded after the appointment begins.</p></div><DialogFooter><Button className="min-h-11" disabled={busy||!viewing.canEdit||!changed} onClick={()=>void save()}>{busy?"Saving…":"Save outcome"}</Button></DialogFooter></DialogContent></Dialog>;
}
