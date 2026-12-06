import { useState,useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import { getListingSyndication,syndicateListing } from "@/lib/portals.functions";
import { PORTAL_META,type PortalId } from "@/lib/portals";
import { portalFeedStatus } from "@/lib/portal-integrity";
import { Globe } from "lucide-react";
import { toast } from "sonner";

export function ListingPortalFeeds({listingId,title,userId,status}:{listingId:string;title:string;userId:string;status:string}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const lock=useRef(false),qc=useQueryClient();
  const read=useServerFn(getListingSyndication),write=useServerFn(syndicateListing);
  const query=useQuery({queryKey:["listing-portal-feeds",userId,listingId],queryFn:()=>read({data:{listing_id:listingId}}),enabled:open,retry:false,staleTime:0});
  const data=query.isError||query.isFetching?undefined:query.data;
  const mutate=async(portal:PortalId,mode:"publish"|"remove")=>{
    if(lock.current||!data)return;
    lock.current=true;setBusy(true);
    try{
      const result=await write({data:{listing_id:listingId,portals:[portal],mode}});
      const outcome=result.results[0];
      if(!outcome||outcome.status==="error")toast.error(outcome?.detail??"Feed update could not be confirmed.");
      else toast.success(outcome.detail);
      await Promise.all([query.refetch(),qc.invalidateQueries({queryKey:["portal-events",userId,data.agencyId]})]);
    }catch{toast.error("Feed update could not be confirmed.");}
    finally{lock.current=false;setBusy(false);}
  };
  return <>
    <Button type="button" variant="outline" className="min-h-11 w-full gap-2" onClick={()=>setOpen(true)}><Globe aria-hidden="true" className="h-4 w-4"/>Manage portal feeds</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>Portal feeds</DialogTitle><DialogDescription>{title}. Queue or exclude this listing from an authorised agency feed. This does not confirm publication or removal by an external partner.</DialogDescription></DialogHeader>
      {query.isError?<div role="alert" className="space-y-3"><p>Unable to verify feed access. Agency owner or manager permissions are required.</p><Button variant="outline" onClick={()=>void query.refetch()}>Try again</Button></div>:!data?<p role="status">Checking current agency feed settings…</p>:data.channels.length===0?<p className="text-sm text-muted-foreground">No agency-wide channels configured. Configure a feed in Portals & providers.</p>:<div className="space-y-3">{data.channels.map(channel=>{
        const row=data.rows.find(r=>r.channel_id===channel.id);
        const included=!!row&&["queued","sent","live"].includes(row.status);
        return <div key={channel.id} className="space-y-2 rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium">{PORTAL_META[channel.portal].name}</h3><Badge variant="outline">{channel.enabled?"Enabled":"Off"}</Badge></div><p className="text-xs text-muted-foreground">{row?portalFeedStatus(row.status):"Not queued"}</p><div className="flex flex-wrap gap-2">{!included&&<Button size="sm" className="min-h-11" disabled={busy||!channel.enabled||status!=="published"} onClick={()=>void mutate(channel.portal,"publish")}>Queue for feed</Button>}{row&&row.status!=="removed"&&<Button variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={()=>void mutate(channel.portal,"remove")}>Exclude from feed</Button>}</div></div>;
      })}</div>}
      <Button asChild variant="outline" className="min-h-11"><Link to="/portals">Open agency feed settings</Link></Button>
    </DialogContent></Dialog>
  </>;
}
