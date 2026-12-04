import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listAutomationWorkspace, createAutomationDraft, setAutomationActive } from "@/lib/automation-editor.functions";
import { AUTOMATION_TRIGGER_OPTIONS } from "@/lib/automation-execution";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Workflow, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";

export const Route=createFileRoute("/_authenticated/automations/")({
  head:()=>({meta:[{title:"Automations — Gabley"}]}),
  component:AutomationIndexRoute,
});
type Template={id:string;agency_id:string;name:string;description:string|null;trigger_event:string;entity_type:string;is_active:boolean;updated_at:string;created_at:string};
function AutomationIndexRoute(){
  const {user,role}=Route.useRouteContext();
  return <AutomationsIndex key={user.id+":"+role}/>;
}
function AutomationsIndex(){
  const list=useServerFn(listAutomationWorkspace),create=useServerFn(createAutomationDraft),toggle=useServerFn(setAutomationActive);
  const navigate=useNavigate();
  const [rows,setRows]=useState<Template[]>([]);
  const [owned,setOwned]=useState<{id:string;name:string}[]>([]);
  const [loading,setLoading]=useState(true),[error,setError]=useState(false),[busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0),[open,setOpen]=useState(false);
  const [name,setName]=useState(""),[agency,setAgency]=useState(""),[trigger,setTrigger]=useState("7");
  useEffect(()=>{
    let active=true;setLoading(true);setError(false);
    void list({}).then(result=>{
      if(!active)return;
      setRows(result.templates);setOwned(result.owned);
      if(result.owned.length===1)setAgency(result.owned[0].id);
    }).catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[reload]);
  const save=async()=>{
    if(busy||!name.trim()||!agency)return;
    setBusy(true);
    try{
      const result=await create({data:{name,agencyId:agency,triggerIndex:Number(trigger)}});
      setOpen(false);toast.success("Draft workflow created");await navigate({to:"/automations/$id",params:{id:result.id}});
    }catch(e){toast.error(e instanceof Error?e.message:"Unable to create workflow.");}
    finally{setBusy(false);}
  };
  const pause=async(t:Template)=>{
    if(busy)return;setBusy(true);
    try{await toggle({data:{id:t.id,active:false,version:t.updated_at}});toast.success("Workflow paused");setReload(n=>n+1);}
    catch(e){toast.error(e instanceof Error?e.message:"Unable to pause workflow.");}
    finally{setBusy(false);}
  };
  return <div className="space-y-6">
    <PageHeader title="Automations" description="Build reviewed workflows for agency records and monitor execution history." actions={<div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={loading||busy} className="min-h-11" onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh</Button>
      <Button asChild variant="outline" className="min-h-11"><Link to="/automations/runs">View runs</Link></Button>
      <Button className="min-h-11" disabled={loading||error||busy||!owned.length} onClick={()=>{setName("");setOpen(true);}}><Plus aria-hidden="true" className="mr-2 h-4 w-4"/>New template</Button>
    </div>}/>
    <Card><CardContent className="p-4 text-sm text-muted-foreground">New templates are paused by default. Save and review supported steps before activating. Previously executed templates retain their recorded history.</CardContent></Card>
    {loading?<Card role="status"><CardContent className="p-6">Loading workflows…</CardContent></Card>:error?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify your workflows.</p><Button onClick={()=>setReload(n=>n+1)}>Try again</Button></CardContent></Card>:!rows.length?<Card className="border-dashed"><CardContent className="p-8 text-center text-muted-foreground"><Workflow aria-hidden="true" className="mx-auto mb-3 h-10 w-10 opacity-40"/><p>No workflows are available in your agencies.</p></CardContent></Card>:<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map(t=><Card key={t.id} className="border-0 shadow-card"><CardContent className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2"><Link to="/automations/$id" params={{id:t.id}} className="min-w-0 flex-1 break-words font-semibold hover:underline">{t.name}</Link><Badge variant={t.is_active?"default":"secondary"}>{t.is_active?"Active":"Paused"}</Badge></div>
      {t.description&&<p className="text-xs text-muted-foreground break-words">{t.description}</p>}
      <div className="flex flex-wrap gap-2"><Badge variant="outline">{t.trigger_event.replaceAll("_"," ")}</Badge><Badge variant="outline">{t.entity_type}</Badge></div>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline" className="min-h-11 flex-1"><Link to="/automations/$id" params={{id:t.id}}>Review workflow</Link></Button>{t.is_active&&<Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>void pause(t)}>Pause</Button>}</div>
    </CardContent></Card>)}</div>}
    <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}><DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>New workflow draft</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div><Label htmlFor="workflow-name">Workflow name</Label><Input id="workflow-name" maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></div>
        <div><Label>Agency</Label><Select value={agency} onValueChange={setAgency}><SelectTrigger aria-label="Agency"><SelectValue placeholder="Choose agency"/></SelectTrigger><SelectContent>{owned.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Trigger</Label><Select value={trigger} onValueChange={setTrigger}><SelectTrigger aria-label="Trigger"><SelectValue/></SelectTrigger><SelectContent>{AUTOMATION_TRIGGER_OPTIONS.map((t,i)=><SelectItem key={i} value={String(i)}>{t.label}</SelectItem>)}</SelectContent></Select></div>
        <p className="text-xs text-muted-foreground">Creation does not activate the workflow or send anything.</p>
      </div><DialogFooter><Button disabled={busy||!name.trim()||!agency} onClick={()=>void save()}>{busy?"Creating…":"Create paused draft"}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
