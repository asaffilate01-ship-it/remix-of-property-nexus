import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { collectPages } from "@/lib/portfolio-summary";
import { isInspectionCategory } from "@/lib/agency-diary";
import { canManageWorkOrders } from "@/lib/work-order-state";
import { roleCanAccessPath } from "@/lib/route-access";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClipboardList, Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_authenticated/inspections")({
  head: () => ({ meta: [{ title: "Inspections — Gabley" }] }),
  component: InspectionsRoute,
});

type WO = { id: string; title: string; status: string; scheduled_for: string | null; completed_at: string | null; properties: { address: string | null; city: string | null } | null };

function InspectionsRoute(){
  const {user,role}=Route.useRouteContext();
  return <InspectionsPage key={user.id+":"+role}/>;
}

function InspectionsPage() {
  const {user,role}=Route.useRouteContext();
  const [rows, setRows] = useState<WO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,setError]=useState(false);
  const [reload,setReload]=useState(0);

  useEffect(()=>{
    let active=true;
    setLoading(true);setError(false);
    void (async()=>{
      try{
        const auth=await supabase.auth.getUser();
        if(auth.error||auth.data.user?.id!==user.id)throw new Error("Session unavailable");
        const data=await collectPages((from,to)=>supabase.from("work_orders")
          .select("id,title,status,scheduled_for,completed_at,category,properties(address,city)")
          .ilike("category","%inspection%").order("scheduled_for",{ascending:true,nullsFirst:false}).order("id").range(from,to));
        if(active)setRows(data.filter(r=>isInspectionCategory(r.category)));
      }catch{if(active){setRows([]);setError(true);}}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[user.id,reload]);
  const upcoming=useMemo(()=>rows.filter(r=>["open","in_progress","on_hold"].includes(r.status)),[rows]);
  const completed=useMemo(()=>rows.filter(r=>r.status==="completed"),[rows]);
  const cancelled=useMemo(()=>rows.filter(r=>r.status==="cancelled"),[rows]);

  return (
    <div className="space-y-6">
      <PageHeader title="Inspections" description="Property inspections — managed as work orders with category 'inspection'." actions={
        <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={loading} onClick={()=>setReload(n=>n+1)}>Refresh</Button>{roleCanAccessPath(role,"/viewings")&&<Button asChild variant="outline" className="min-h-11"><Link to="/viewings">Agency diary</Link></Button>}{canManageWorkOrders(role)&&<Button asChild className="min-h-11"><Link to="/work-orders"><Plus className="mr-2 h-4 w-4" /> Open work orders</Link></Button>}</div>
      } />

      {loading ? <Card role="status"><CardContent className="p-6">Loading inspections…</CardContent></Card> : error ? <Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify inspections.</p><Button onClick={()=>setReload(n=>n+1)}>Try again</Button></CardContent></Card> :
       rows.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent"><CardContent className="p-12 text-center text-muted-foreground"><ClipboardList className="mx-auto h-10 w-10 mb-3 opacity-40" /><div>No inspections yet. Create a work order with category "inspection".</div></CardContent></Card>
      ) : (
        <div className="space-y-4">
          {upcoming.length > 0 && <div>
            <h2 className="text-sm font-bold mb-2 text-muted-foreground uppercase tracking-wider">Open inspections ({upcoming.length})</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {upcoming.map((w) => <InspCard key={w.id} w={w} />)}
            </div>
          </div>}
          {cancelled.length>0&&<div><h2 className="text-sm font-bold mb-2 text-muted-foreground uppercase tracking-wider">Cancelled ({cancelled.length})</h2><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{cancelled.map(w=><InspCard key={w.id} w={w}/>)}</div></div>}
          {completed.length > 0 && <div>
            <h2 className="text-sm font-bold mb-2 text-muted-foreground uppercase tracking-wider">Completed ({completed.length})</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {completed.map((w) => <InspCard key={w.id} w={w} />)}
            </div>
          </div>}
        </div>
      )}
    </div>
  );
}

function InspCard({ w }: { w: WO }) {
  return (
    <Card className="border-0 shadow-card">
      <CardContent className="p-4 space-y-2">
        <Link to="/work-orders/$id" params={{ id: w.id }} className="font-medium hover:underline break-words block">{w.title}</Link>
        <div className="text-xs text-muted-foreground break-words">{[w.properties?.address, w.properties?.city].filter(Boolean).join(", ")}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{w.scheduled_for ? new Date(w.scheduled_for).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time" : "Unscheduled"}</span>
          <Badge variant="outline" className="capitalize">{w.status.replace("_"," ")}</Badge>
        </div>
      </CardContent>
    </Card>
  );
}
