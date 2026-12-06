import { useRef,useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Link2,Copy,ShieldCheck,RefreshCw } from "lucide-react";
import { Card,CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { createShareToken,listWorkOrderVisitLinks,revokeShareToken } from "@/lib/visits.functions";
import { toast } from "sonner";
import { LinkedVisitEvidence } from "@/components/maintenance/LinkedVisitEvidence";

const time=(value:string|null)=>value?new Date(value).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time":"Not recorded";

export function ContractorVisitLinks({id,userId,version}:{id:string;userId:string;version:string}){
  const load=useServerFn(listWorkOrderVisitLinks),create=useServerFn(createShareToken),revoke=useServerFn(revokeShareToken);
  const qc=useQueryClient();
  const key=["contractor-visit-links",userId,id] as const;
  const query=useQuery({queryKey:[...key,version],queryFn:()=>load({data:{work_order_id:id}}),retry:false,refetchOnWindowFocus:true,staleTime:15_000});
  const [name,setName]=useState(""),[days,setDays]=useState("7"),[ack,setAck]=useState(false),[busy,setBusy]=useState(false);
  const [created,setCreated]=useState<{url:string;id:string;expires_at:string}|null>(null),[confirm,setConfirm]=useState<string|null>(null);
  const lock=useRef(false);
  const [reviewId,setReviewId]=useState<string|null>(null);
  async function issue(){
    if(lock.current||!query.data?.canCreate||query.isFetching||!name.trim()||!ack)return;
    lock.current=true;setBusy(true);setCreated(null);
    try{
      const link=await create({data:{work_order_id:id,contractor_name:name.trim(),expires_in_days:Number(days)}});
      setCreated(link);setName("");setAck(false);
      toast.success("Link created. Copy it now; it will not be displayed again.");
      await qc.invalidateQueries({queryKey:key});
    }catch{toast.error("Unable to confirm link creation. Refresh the list before issuing another.");await qc.invalidateQueries({queryKey:key});}
    finally{lock.current=false;setBusy(false);}
  }
  async function disable(linkId:string){
    if(lock.current||confirm!==linkId)return;
    lock.current=true;setBusy(true);
    try{await revoke({data:{work_order_id:id,link_id:linkId}});if(created?.id===linkId)setCreated(null);setConfirm(null);toast.success("Visit link revoked.");}
    catch{toast.error("Revocation not confirmed. Refresh and review the link.");}
    finally{await qc.invalidateQueries({queryKey:key});lock.current=false;setBusy(false);}
  }
  if(query.isPending)return <Card><CardContent className="p-4 text-sm text-muted-foreground" role="status">Checking contractor-link permissions…</CardContent></Card>;
  if(query.isError||!query.data)return <Card><CardContent className="space-y-2 p-4"><h2 className="font-semibold">Contractor visit links</h2><p className="text-sm text-muted-foreground">Only verified agency owners and managers can access this section. Permissions or records could not be verified.</p><Button variant="outline" className="min-h-11" onClick={()=>void query.refetch()}>Retry</Button></CardContent></Card>;
  return <Card className="border-border/70"><CardContent className="space-y-5 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 space-y-1"><h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true"/>Contractor visit links</h2><p className="text-sm text-muted-foreground">Single-visit access for a named contractor without a Gabley login. A link is a bearer credential: share privately only with the intended person.</p></div><Button variant="outline" className="min-h-11 gap-2" disabled={busy||query.isFetching} onClick={()=>void query.refetch()}><RefreshCw className="h-4 w-4" aria-hidden="true"/>Refresh</Button></div>
    {query.data.canCreate&&<div className="space-y-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2"><div className="min-w-0 space-y-1"><Label htmlFor="visit-contractor">Contractor name</Label><Input id="visit-contractor" className="min-h-11" maxLength={200} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></div><div className="space-y-1"><Label htmlFor="visit-expiry">Expires after (days)</Label><Input id="visit-expiry" type="number" min={1} max={14} step={1} className="min-h-11" value={days} disabled={busy} onChange={e=>setDays(e.target.value)}/></div></div>
      <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" checked={ack} disabled={busy} className="mt-1" onChange={e=>setAck(e.target.checked)}/><span>I have checked the property address and repair description may be shared with this contractor. No invitation will be sent automatically.</span></label>
      <Button type="button" className="min-h-11 gap-2" disabled={busy||query.isFetching||!ack||!name.trim()||!/^\d+$/.test(days)||Number(days)<1||Number(days)>14} onClick={()=>void issue()}><Link2 className="h-4 w-4" aria-hidden="true"/>Create private visit link</Button>
    </div>}
    {created&&<div className="min-w-0 space-y-2 rounded-xl border p-3"><Label htmlFor="new-contractor-link">New link — shown once</Label><Input id="new-contractor-link" readOnly value={created.url} className="min-h-11" onFocus={e=>e.target.select()}/><p className="text-xs text-muted-foreground">Expires {time(created.expires_at)}. The link is not stored in plaintext.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11 gap-2" onClick={async()=>{try{await navigator.clipboard.writeText(created.url);toast.success("Link copied.");}catch{toast.error("Select and copy the link manually.");}}}><Copy className="h-4 w-4" aria-hidden="true"/>Copy link</Button><Button variant="ghost" className="min-h-11" onClick={()=>setCreated(null)}>Hide link</Button></div></div>}
    <div className="space-y-3"><h3 className="text-sm font-semibold">Recorded links and visit activity</h3>{query.data.limited&&<p className="text-xs text-muted-foreground">Showing the latest 100 links / visits. Earlier activity may require review.</p>}
      {query.data.links.length===0?<p className="text-sm text-muted-foreground">No contractor links recorded.</p>:<div className="grid min-w-0 gap-3 lg:grid-cols-2">{query.data.links.map(link=><article key={link.id} className="min-w-0 space-y-2 rounded-lg border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><h4 className="break-words font-medium">{link.contractor_name||"Unnamed contractor"}</h4><Badge variant="outline" className="capitalize">{link.state==="legacy"?"Reissue required":link.state}</Badge></div><p className="text-xs text-muted-foreground">Created {time(link.created_at)} · Expires {time(link.expires_at)}</p>{link.visit?<div className="space-y-1 border-t pt-2 text-sm"><p className="font-medium capitalize">{link.visit.status.replaceAll("_"," ")}</p><p className="text-xs text-muted-foreground">Check-in {time(link.visit.checkIn)}</p>{link.visit.checkOut&&<p className="text-xs text-muted-foreground">Check-out {time(link.visit.checkOut)}{link.visit.duration!=null?" · "+link.visit.duration+" min":""}</p>}</div>:<p className="text-xs text-muted-foreground">{link.state==="legacy"?"Earlier visits are not linked to individual legacy credentials. Review the existing record separately.":"No linked visit recorded in this result."}</p>}
      {link.visit&&<><Button type="button" variant="outline" className="min-h-11 w-full" aria-expanded={reviewId===link.id} onClick={()=>setReviewId(current=>current===link.id?null:link.id)}>{reviewId===link.id?"Close evidence review":"Review visit evidence"}</Button>{reviewId===link.id&&<LinkedVisitEvidence key={userId+":"+id+":"+link.id} userId={userId} workOrderId={id} linkId={link.id}/>}</>}
      {!link.revoked_at&&(confirm===link.id?<div className="space-y-2"><p className="text-xs text-muted-foreground">Revoke future link access? Previously issued storage upload URLs may remain valid until expiry; visit recording will be refused.</p><div className="flex flex-wrap gap-2"><Button variant="destructive" className="min-h-11" disabled={busy||query.isFetching} onClick={()=>void disable(link.id)}>Confirm revoke</Button><Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</Button></div></div>:<Button variant="outline" className="min-h-11" disabled={busy||query.isFetching} onClick={()=>setConfirm(link.id)}>Revoke link</Button>)}</article>)}</div>}
    </div>
    <p className="text-xs text-muted-foreground">A recorded visit is not an approval, invoice, completed repair or evidence of identity. Review the work order separately. Old links need to be reissued.</p>
  </CardContent></Card>;
}
