import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getAutomationEditor, writeAutomationStep, setAutomationActive, enrollReviewedAutomation } from "@/lib/automation-editor.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { SUPPORTED_ACTIONS } from "@/lib/automation-execution";

export const Route=createFileRoute("/_authenticated/automations/$id")({
  head:()=>({meta:[{title:"Automation steps — Gabley"}]}),
  component:EditorRoute,
});
function EditorRoute(){
  const {id}=Route.useParams();
  const {user}=Route.useRouteContext();
  return <AutomationDetail key={user.id+":"+id} id={id}/>;
}
type Step={id:string;step_order:number;delay_amount:number;delay_unit:string;action_type:string;action_config:unknown;updated_at:string};
type Template={id:string;name:string;description:string|null;trigger_event:string;entity_type:string;is_active:boolean;updated_at:string};
type Draft={delay:string;unit:string;action:string;title:string;body:string;recipient:string;subject:string;priority:string;severity:string};
function text(value:unknown){return typeof value==="string"?value:"";}
function draftFor(step:Step):Draft{
  const c=step.action_config && typeof step.action_config==="object" && !Array.isArray(step.action_config)?step.action_config as Record<string,unknown>:{};
  return {delay:String(step.delay_amount),unit:step.delay_unit,action:step.action_type,title:text(c.title??c.message),body:text(c.body??c.text??c.description),recipient:text(c.to_email),subject:text(c.subject),priority:text(c.priority)||"medium",severity:text(c.severity)||"info"};
}
function AutomationDetail({id}:{id:string}){
  const read=useServerFn(getAutomationEditor),write=useServerFn(writeAutomationStep),toggle=useServerFn(setAutomationActive),enroll=useServerFn(enrollReviewedAutomation);
  const [tpl,setTpl]=useState<Template|null>(null);
  const [steps,setSteps]=useState<Step[]>([]);
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [editable,setEditable]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  const [entityId,setEntityId]=useState("");
  useEffect(()=>{
    let active=true;
    setLoading(true);setError(false);
    void read({data:{id}}).then(result=>{
      if(!active)return;
      setTpl(result.template);setSteps(result.steps);
      setDrafts(Object.fromEntries(result.steps.map(s=>[s.id,draftFor(s)])));
      setEditable(result.editable);
    }).catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[id,reload]);
  const change=(sid:string,field:keyof Draft,value:string)=>setDrafts(prev=>({...prev,[sid]:{...prev[sid],[field]:value}}));
  const mutate=async(fn:()=>Promise<unknown>,message:string)=>{
    if(busy)return;
    setBusy(true);
    try{await fn();toast.success(message);setReload(n=>n+1);}
    catch(e){toast.error(e instanceof Error?e.message:"Unable to save changes.");}
    finally{setBusy(false);}
  };
  const save=(step:Step)=>{
    const d=drafts[step.id];
    if(!d||!/^\d+$/.test(d.delay))return toast.error("Enter a whole number for the delay.");
    const config=d.action==="create_alert"?{title:d.title,body:d.body,severity:d.severity}:d.action==="create_task"?{title:d.title,description:d.body,priority:d.priority}:d.action==="send_email"?{to_email:d.recipient,subject:d.subject,body:d.body}:{};
    void mutate(()=>write({data:{templateId:id,operation:"update",stepId:step.id,version:step.updated_at,delayAmount:Number(d.delay),delayUnit:d.unit,actionType:d.action,config}}),"Step saved");
  };
  if(loading)return <Card role="status"><CardContent className="p-6">Loading workflow…</CardContent></Card>;
  if(error||!tpl)return <Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify this workflow.</p><Button onClick={()=>setReload(n=>n+1)}>Try again</Button></CardContent></Card>;
  const available=SUPPORTED_ACTIONS.filter(a=>a!=="create_task"||["tenancy","listing"].includes(tpl.entity_type)).filter(a=>a!=="send_email"||tpl.entity_type!=="listing");
  const canEdit=editable&&!busy;
  const unsaved=steps.some(step=>JSON.stringify(drafts[step.id])!==JSON.stringify(draftFor(step)));
  return <div className="space-y-6">
    <PageHeader title={tpl.name} description={tpl.description??"Configure a reviewed workflow before activating it."} actions={<Button asChild variant="outline"><Link to="/automations"><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true"/>Back</Link></Button>}/>
    <div className="flex flex-wrap gap-2 items-center"><Badge variant={tpl.is_active?"default":"secondary"}>{tpl.is_active?"Active":"Paused"}</Badge><Badge variant="outline">{tpl.trigger_event.replaceAll("_"," ")}</Badge><Badge variant="outline">{tpl.entity_type}</Badge><Button size="sm" variant="outline" disabled={busy||(!tpl.is_active&&unsaved)} onClick={()=>void mutate(()=>toggle({data:{id,active:!tpl.is_active,version:tpl.updated_at}}),tpl.is_active?"Workflow paused":"Workflow activated")}>{tpl.is_active?"Pause workflow":"Activate saved workflow"}</Button></div>
    <Card><CardContent className="space-y-2 p-4 text-sm text-muted-foreground"><p>{editable?"Edit and save each step before activation.":"Steps are read-only while active or after any execution has been recorded. Create a new template for a revised workflow."}</p><p>Email steps only accept an address matching the enrolled record. Delivery remains subject to the email queue. Webhooks, SMS, tag changes and assignments are unavailable in this worker. Pausing does not undo an action already in progress.</p></CardContent></Card>
    {steps.map(step=>{
      const d=drafts[step.id];if(!d)return null;
      return <Card key={step.id}><CardContent className="space-y-4 p-4 sm:p-6">
        <div className="flex justify-between items-center gap-3"><h2 className="font-semibold">Step {step.step_order}</h2><Badge variant="outline">{step.action_type.replaceAll("_"," ")}</Badge></div>
        <fieldset disabled={!canEdit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label htmlFor={step.id+"-delay"}>Delay</Label><Input id={step.id+"-delay"} type="number" min={0} max={10000} step={1} value={d.delay} onChange={e=>change(step.id,"delay",e.target.value)}/></div>
          <div><Label>Unit</Label><Select disabled={!canEdit} value={d.unit} onValueChange={v=>change(step.id,"unit",v)}><SelectTrigger aria-label="Delay unit"><SelectValue/></SelectTrigger><SelectContent>{["minutes","hours","days"].map(u=><SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Action</Label><Select disabled={!canEdit} value={d.action} onValueChange={v=>change(step.id,"action",v)}><SelectTrigger aria-label="Action"><SelectValue/></SelectTrigger><SelectContent>{!available.some(a=>a===d.action)&&<SelectItem value={d.action} disabled>{d.action} (unavailable)</SelectItem>}{available.map(a=><SelectItem key={a} value={a}>{a.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select></div>
        </div>
        {["create_task","create_alert"].includes(d.action)&&<div><Label htmlFor={step.id+"-title"}>Title</Label><Input id={step.id+"-title"} maxLength={200} value={d.title} onChange={e=>change(step.id,"title",e.target.value)}/></div>}
        {d.action==="send_email"&&<><div><Label htmlFor={step.id+"-recipient"}>Recorded recipient email</Label><Input id={step.id+"-recipient"} type="email" maxLength={320} value={d.recipient} onChange={e=>change(step.id,"recipient",e.target.value)}/></div><div><Label htmlFor={step.id+"-subject"}>Subject</Label><Input id={step.id+"-subject"} maxLength={200} value={d.subject} onChange={e=>change(step.id,"subject",e.target.value)}/></div></>}
        {["create_task","create_alert","send_email"].includes(d.action)&&<div><Label htmlFor={step.id+"-body"}>Message / description</Label><Textarea id={step.id+"-body"} maxLength={d.action==="send_email"?10000:d.action==="create_task"?4000:2000} value={d.body} onChange={e=>change(step.id,"body",e.target.value)}/></div>}
        {d.action==="create_task"&&<Select disabled={!canEdit} value={d.priority} onValueChange={v=>change(step.id,"priority",v)}><SelectTrigger aria-label="Task priority"><SelectValue/></SelectTrigger><SelectContent>{["low","medium","high","emergency"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>}
        {d.action==="create_alert"&&<Select disabled={!canEdit} value={d.severity} onValueChange={v=>change(step.id,"severity",v)}><SelectTrigger aria-label="Alert severity"><SelectValue/></SelectTrigger><SelectContent>{["info","warning","critical"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>}
        </fieldset>
        {editable&&<div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>save(step)}><Save className="mr-2 h-4 w-4" aria-hidden="true"/>Save step</Button><Button disabled={busy||unsaved} variant="outline" onClick={()=>{if(confirm("Delete this unused draft step?"))void mutate(()=>write({data:{templateId:id,operation:"delete",stepId:step.id,version:step.updated_at}}),"Step removed");}}><Trash2 className="mr-2 h-4 w-4" aria-hidden="true"/>Remove</Button></div>}
      </CardContent></Card>;
    })}
    {unsaved&&<p role="status" className="text-sm text-muted-foreground">Save the current step before activating. Refreshing discards unsaved edits.</p>}
    {tpl.is_active&&tpl.trigger_event==="manual"&&<Card><CardContent className="space-y-3 p-4 sm:p-6"><h2 className="font-semibold">Enrol a record manually</h2><p className="text-sm text-muted-foreground">Enter the ID of an existing {tpl.entity_type} in this agency. Starting a workflow can queue messages or create records; review its steps first.</p><Label htmlFor="enrol-record">Record ID</Label><Input id="enrol-record" value={entityId} onChange={e=>setEntityId(e.target.value)} placeholder="Record UUID" maxLength={36}/><Button disabled={busy||!entityId.trim()} onClick={()=>{if(confirm("Start this reviewed workflow for the selected record?"))void mutate(async()=>{await enroll({data:{templateId:id,entityId:entityId.trim()}});setEntityId("");},"Workflow enrolled");}}>Start reviewed workflow</Button><Button asChild variant="outline"><Link to="/automations/runs">View executions</Link></Button></CardContent></Card>}
    {editable&&<Button variant="outline" disabled={busy||steps.length>=50||unsaved} className="w-full min-h-11" onClick={()=>void mutate(()=>write({data:{templateId:id,operation:"add"}}),"Draft wait step added")}><Plus aria-hidden="true" className="mr-2 h-4 w-4"/>Add step</Button>}
  </div>;
}
