import {useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {ShieldAlert} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Textarea} from "@/components/ui/textarea";
import {submitTenantRepair} from "@/lib/tenant-repair.functions";
import {TENANT_REPAIR_CATEGORIES,TENANT_REPAIR_LABELS,TENANT_REPAIR_PRIORITIES,prepareTenantRepair,type TenantRepairCategory,type TenantRepairPriority} from "@/lib/tenant-repair";

export function TenantRepairRequest({tenancyId,enabled,onBusyChange,onSaved}:{tenancyId:string;enabled:boolean;onBusyChange:(busy:boolean)=>void;onSaved:()=>void}){
  const submit=useServerFn(submitTenantRepair);
  const [category,setCategory]=useState<TenantRepairCategory>("other"),[priority,setPriority]=useState<TenantRepairPriority>("medium");
  const [title,setTitle]=useState(""),[location,setLocation]=useState(""),[description,setDescription]=useState("");
  const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[receipt,setReceipt]=useState<string|null>(null);
  const attempt=useRef<{key:string;id:string}|null>(null),lock=useRef(false);
  const draft={category,priority,title,location,description};
  const canReview=!!title.trim()&&!!location.trim()&&!!description.trim();
  function edit(){setReview(false);setError("");setReceipt(null);}
  async function save(){
    if(lock.current||!enabled||!review)return;
    lock.current=true;setBusy(true);onBusyChange(true);setError("");
    try{
      const payload=prepareTenantRepair(draft),key=JSON.stringify([tenancyId,payload]);
      if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
      const result=await submit({data:{...draft,tenancy_id:tenancyId,request_id:attempt.current.id}});
      setReceipt(result.id);setReview(false);setTitle("");setLocation("");setDescription("");setPriority("medium");setCategory("other");attempt.current=null;
      onSaved();
    }catch(e){setError(e instanceof Error?e.message:"Submission could not be confirmed. Retry the same draft.");}
    finally{lock.current=false;setBusy(false);onBusyChange(false);}
  }
  return <div className="space-y-3">
    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 p-3 text-sm"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true"/><div><p className="font-medium">Immediate danger?</p><p className="mt-1 text-xs text-muted-foreground">Do not wait for an app response. Call 999 if there is immediate danger to life or a fire. For a suspected gas leak in Great Britain, leave the affected area and call 0800 111 999 from a safe place. Contact your landlord or agent for urgent repairs; this form does not dispatch emergency services.</p></div></div>
    {!enabled?<p className="text-sm text-muted-foreground">Repair reporting requires an active tenancy linked to an agency. Contact your landlord or agent if the details are incorrect.</p>:<>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="repair-category">Repair category</Label><select id="repair-category" className="min-h-11 w-full rounded-md border bg-background px-2 text-sm" disabled={busy||review} value={category} onChange={e=>{setCategory(e.target.value as TenantRepairCategory);edit();}}>{TENANT_REPAIR_CATEGORIES.map(c=><option key={c} value={c}>{TENANT_REPAIR_LABELS[c]}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="repair-location">Where is the problem?</Label><Input id="repair-location" className="min-h-11" maxLength={120} disabled={busy||review} value={location} placeholder="e.g. kitchen, upstairs bathroom" onChange={e=>{setLocation(e.target.value);edit();}}/></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="repair-title">Short title</Label><Input id="repair-title" className="min-h-11" maxLength={160} disabled={busy||review} value={title} placeholder="e.g. leaking kitchen tap" onChange={e=>{setTitle(e.target.value);edit();}}/></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="repair-detail">Describe what happened</Label><Textarea id="repair-detail" rows={4} maxLength={1800} disabled={busy||review} value={description} onChange={e=>{setDescription(e.target.value);edit();}} placeholder="When did you notice it? What is affected? Describe what you can safely observe."/><p className="text-xs text-muted-foreground">Do not include passwords, payment details or unrelated personal information.</p></div>
        <div className="space-y-1"><Label htmlFor="repair-priority">Your reported urgency</Label><select id="repair-priority" className="min-h-11 w-full rounded-md border bg-background px-2 text-sm" value={priority} disabled={busy||review} onChange={e=>{setPriority(e.target.value as TenantRepairPriority);edit();}}>{TENANT_REPAIR_PRIORITIES.map(p=><option key={p} value={p}>{p==="medium"?"Normal":p[0].toUpperCase()+p.slice(1)}</option>)}</select></div>
      </div>
      <p className="text-xs text-muted-foreground">Urgency is your report, not a professional diagnosis, agreed response time or safety certification.</p>
      {!review?<Button type="button" className="min-h-11 w-full sm:w-auto" disabled={!canReview||busy} onClick={()=>{try{prepareTenantRepair(draft);setError("");setReview(true);}catch(e){setError(e instanceof Error?e.message:"Check your repair details.");}}}>Review repair request</Button>:<div className="space-y-3 rounded-lg border bg-muted/20 p-3"><p className="font-semibold">Confirm your request</p><p className="break-words text-sm">{TENANT_REPAIR_LABELS[category]} · {location.trim()} · {priority}</p><p className="whitespace-pre-wrap break-words text-sm">{title.trim()}\n{description.trim()}</p><p className="text-xs text-muted-foreground">Submitting creates a work-order record for this tenancy. No visit, contractor instruction or emergency response is guaranteed.</p><div className="flex flex-wrap gap-2"><Button type="button" className="min-h-11" disabled={busy} onClick={()=>void save()}>{busy?"Confirming…":"Submit repair request"}</Button><Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={edit}>Edit draft</Button></div></div>}
      {error&&<p role="alert" className="text-sm text-destructive">{error} If the result is uncertain, check recent requests before editing or creating a new request.</p>}
      {receipt&&<p role="status" className="break-all text-sm">Repair request recorded. Reference: {receipt}</p>}
    </>}
  </div>;
}
