import { useEffect,useRef,useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Camera,FileCheck,RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listLinkedVisitEvidence,previewLinkedVisitEvidence } from "@/lib/visits.functions";
import { toast } from "sonner";

const stamp=(value:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time":"Not recorded";

export function LinkedVisitEvidence({workOrderId,linkId,userId}:{workOrderId:string;linkId:string;userId:string}){
  const read=useServerFn(listLinkedVisitEvidence),open=useServerFn(previewLinkedVisitEvidence);
  const query=useQuery({queryKey:["linked-visit-evidence",userId,workOrderId,linkId],queryFn:()=>read({data:{work_order_id:workOrderId,link_id:linkId}}),retry:false,staleTime:0,gcTime:0});
  const [stage,setStage]=useState<"all"|"before"|"progress"|"after">("all");
  const [preview,setPreview]=useState<{url:string;kind:"photo"|"video";label:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current++;},[]);
  useEffect(()=>{if(!preview)return;const timeout=window.setTimeout(()=>setPreview(null),110_000);return()=>window.clearTimeout(timeout);},[preview]);
  const close=()=>{sequence.current++;setPreview(null);setBusy(false);};
  async function load(item:{media_id:string}|{signature:true},label:string){
    if(busy||query.isFetching||query.isError)return;
    const current=++sequence.current;setBusy(true);setPreview(null);
    try{
      const result=await open({data:{work_order_id:workOrderId,link_id:linkId,...item}});
      if(current!==sequence.current)return;
      setPreview({url:result.url,kind:result.kind,label});
    }catch{if(current===sequence.current)toast.error("Unable to verify or open this private file.");}
    finally{if(current===sequence.current)setBusy(false);}
  }
  if(query.isPending)return <p className="py-2 text-sm text-muted-foreground" role="status">Checking recorded visit evidence…</p>;
  if(query.isError||!query.data)return <div className="space-y-2 border-t pt-3" role="alert"><p className="text-sm text-muted-foreground">Visit evidence could not be verified.</p><Button className="min-h-11" variant="outline" onClick={()=>{close();void query.refetch();}}>Retry</Button></div>;
  const data=query.data;
  const items=data.media.filter(item=>stage==="all"||item.stage===stage);
  return <section className="min-w-0 space-y-3 border-t pt-3" aria-label="Recorded visit evidence">
    <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="flex items-center gap-2 text-sm font-semibold"><FileCheck aria-hidden="true" className="h-4 w-4 text-primary"/>Evidence review</h5><Button variant="outline" size="sm" className="min-h-11 gap-1" disabled={query.isFetching||busy} onClick={()=>{close();void query.refetch();}}><RefreshCw className="h-4 w-4" aria-hidden="true"/>Refresh</Button></div>
    <div className="grid grid-cols-3 gap-2">{(["before","progress","after"] as const).map(value=><div key={value} className="min-w-0 rounded-lg border bg-muted/20 p-2"><p className="break-words text-xs capitalize text-muted-foreground">{value}</p><p className="text-lg font-semibold tabular-nums">{data.counts[value]}</p></div>)}</div>
    <p className="text-xs text-muted-foreground">Reviewable records in this result. Counts do not prove completion or authenticate the evidence.</p>
    {data.notes&&<div className="rounded-md border p-3"><p className="text-xs font-medium">Recorded checkout notes</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{data.notes}</p></div>}
    {data.flags.length>0&&<div className="space-y-1 rounded-md border p-3"><p className="text-xs font-semibold">Review prompts</p><ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{data.flags.map(flag=><li key={flag}>{flag}</li>)}</ul></div>}
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Filter visit evidence">{(["all","before","progress","after"] as const).map(value=><Button type="button" key={value} size="sm" variant={stage===value?"default":"outline"} aria-pressed={stage===value} className="min-h-11 capitalize" disabled={busy} onClick={()=>{close();setStage(value);}}>{value}</Button>)}</div>
    {items.length===0?<p className="text-sm text-muted-foreground">No reviewable files in this selection.</p>:<div className="space-y-2">{items.map(item=><div key={item.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border p-2"><div className="min-w-0 flex-1 space-y-1"><p className="flex flex-wrap items-center gap-1 text-sm font-medium capitalize"><Camera className="h-4 w-4 shrink-0" aria-hidden="true"/>{item.stage} {item.kind}</p><p className="break-words text-xs text-muted-foreground">Recorded {stamp(item.recordedAt)} · {(item.size/1024/1024).toFixed(2)} MB</p><p className="text-xs text-muted-foreground">Reported capture {stamp(item.capturedAt)}{item.reportedExifGps?" · EXIF location reported":""}</p></div><Button type="button" variant="outline" size="sm" className="min-h-11" disabled={busy||query.isFetching} onClick={()=>void load({media_id:item.id},item.stage+" "+item.kind)}>Preview</Button></div>)}</div>}
    {data.signature&&<Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy||query.isFetching} onClick={()=>void load({signature:true},"Recorded visit signature")}>Preview recorded signature</Button>}
    {busy&&<p role="status" className="text-sm text-muted-foreground">Opening private evidence…</p>}
    {preview&&<div className="space-y-2 rounded-md border p-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium capitalize">{preview.label}</p><Button type="button" variant="ghost" className="min-h-11" onClick={close}>Close preview</Button></div>{preview.kind==="photo"?<img alt={preview.label} referrerPolicy="no-referrer" src={preview.url} className="max-h-80 w-full rounded object-contain" onError={()=>{close();toast.error("Preview expired or cannot be displayed.");}}/>:<video src={preview.url} controls playsInline preload="metadata" className="max-h-80 w-full rounded" onError={()=>{close();toast.error("Video unavailable or unsupported.");}}/>}<p className="text-xs text-muted-foreground">Temporary private access; preview closes automatically. Do not share the link.</p></div>}
    <Badge variant="outline" className="whitespace-normal">Read-only review — no job, payment or legal approval</Badge>
  </section>;
}
