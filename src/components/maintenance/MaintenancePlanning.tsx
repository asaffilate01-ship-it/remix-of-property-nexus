import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Banknote } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateMaintenancePlanning } from "@/lib/maintenance-coordination.functions";
import { parseMaintenanceCost } from "@/lib/maintenance-review";
import { londonViewingInput, parseLondonViewing } from "@/lib/diary-calendar";
import { MaintenanceQuoteWorksheet } from "@/components/maintenance/MaintenanceQuoteWorksheet";
import { toast } from "sonner";

type Order={id:string;status:string;updated_at:string;scheduled_for:string|null;estimated_cost:number|null;actual_cost:number|null};
const money=(v:number|null)=>v===null?"Not recorded":new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(v);
export function MaintenancePlanning({order,userId,canManage,busy:parentBusy}:{order:Order;userId:string;canManage:boolean;busy:boolean}){
  const qc=useQueryClient(),update=useServerFn(updateMaintenancePlanning);
  const active=["open","in_progress","on_hold"].includes(order.status);
  const actualEditable=order.status==="completed";
  const editable=canManage&&(active||actualEditable);
  const originalAppointment=order.scheduled_for?londonViewingInput(order.scheduled_for):"";
  const originalEstimate=order.estimated_cost?.toString()??"";
  const originalActual=order.actual_cost?.toString()??"";
  const [editing,setEditing]=useState(false);
  const [schedule,setSchedule]=useState(originalAppointment);
  const [estimate,setEstimate]=useState(originalEstimate);
  const [actual,setActual]=useState(originalActual);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const changed=active?(schedule!==originalAppointment||estimate!==originalEstimate):actualEditable&&actual!==originalActual;
  const save=async()=>{
    if(lock.current||parentBusy||!editable||!changed)return;
    lock.current=true;setBusy(true);
    try{
      const patch:{
        scheduled_for?:string|null;estimated_cost?:number|null;actual_cost?:number|null;
      }={};
      if(active&&schedule!==originalAppointment)patch.scheduled_for=schedule?parseLondonViewing(schedule):null;
      if(active&&estimate!==originalEstimate)patch.estimated_cost=parseMaintenanceCost(estimate);
      if(actualEditable&&actual!==originalActual)patch.actual_cost=parseMaintenanceCost(actual);
      const result=await update({data:{id:order.id,version:order.updated_at,...patch}});
      toast.success(result.changed?"Planning details saved":"No change needed");
      setEditing(false);
      await Promise.all([
        qc.invalidateQueries({queryKey:["work-order",userId,order.id]}),
        qc.invalidateQueries({queryKey:["maintenance-coordination",userId,order.id]}),
        qc.invalidateQueries({queryKey:["portfolio-report",userId]}),
        qc.invalidateQueries({queryKey:["maintenance-expenditure",userId]}),
        qc.invalidateQueries({queryKey:["agency-diary",userId]}),
        qc.invalidateQueries({queryKey:["work-orders"]}),
      ]);
    }catch(e){
      toast.error(e instanceof Error?e.message:"Unable to save planning details.");
    }finally{lock.current=false;setBusy(false);}
  };
  const scheduled=order.scheduled_for?new Date(order.scheduled_for):null;
  return <Card className="border-border/70"><CardContent className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><CalendarClock className="h-5 w-5 text-primary" aria-hidden="true"/><div><h2 className="font-semibold">Appointment & costs</h2><p className="text-xs text-muted-foreground">Recorded planning and expenditure, not payment approval.</p></div></div>{editable&&!editing&&<Button variant="outline" className="min-h-11" disabled={parentBusy} onClick={()=>setEditing(true)}>Edit {active?"planning":"recorded cost"}</Button>}</div>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Recorded appointment</p><p className="break-words text-sm font-medium">{scheduled&&Number.isFinite(scheduled.getTime())?scheduled.toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time":order.scheduled_for?"Check recorded date":"Not scheduled"}</p></div>
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Estimated cost</p><p className="text-lg font-semibold tabular-nums">{money(order.estimated_cost)}</p></div>
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Recorded actual cost</p><p className="text-lg font-semibold tabular-nums">{money(order.actual_cost)}</p></div>
    </div>
    {active&&editable&&<MaintenanceQuoteWorksheet disabled={busy||parentBusy} onSelect={total=>{setEstimate(total.toFixed(2));setEditing(true);}}/>}
    {editing&&editable&&<div className="space-y-3 border-t pt-4">
      {active&&<><div className="space-y-1"><Label htmlFor="planning-schedule">Appointment (UK time)</Label><Input id="planning-schedule" type="datetime-local" value={schedule} disabled={busy||parentBusy} onChange={e=>setSchedule(e.target.value)}/><p className="text-xs text-muted-foreground">Appointments are entered in Europe/London time, regardless of device location. Clear to remove the appointment. Saving does not notify a contractor.</p></div><div className="space-y-1"><Label htmlFor="planning-estimate">Estimated cost (£)</Label><Input id="planning-estimate" inputMode="decimal" value={estimate} placeholder="Not recorded" maxLength={12} disabled={busy||parentBusy} onChange={e=>setEstimate(e.target.value)}/></div></>}
      {actualEditable&&<div className="space-y-1"><Label htmlFor="planning-actual">Actual completed work cost (£)</Label><Input id="planning-actual" inputMode="decimal" value={actual} placeholder="Not recorded" maxLength={12} disabled={busy||parentBusy} onChange={e=>setActual(e.target.value)}/><p className="text-xs text-muted-foreground">Enter the evidenced amount. This does not record a bank payment or approve an invoice.</p></div>}
      <div className="flex flex-wrap gap-2"><Button className="min-h-11 gap-2" disabled={busy||parentBusy||!changed} onClick={()=>void save()}><Banknote aria-hidden="true" className="h-4 w-4"/>{busy?"Saving…":"Save changes"}</Button><Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>{setSchedule(originalAppointment);setEstimate(originalEstimate);setActual(originalActual);setEditing(false);}}>Cancel</Button></div>
    </div>}
  </CardContent></Card>;
}
