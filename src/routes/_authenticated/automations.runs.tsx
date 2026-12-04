import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, RefreshCw, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { needsManualReview, type StepOutcome } from "@/lib/automation-execution";

export const Route=createFileRoute("/_authenticated/automations/runs")({
  head:()=>({meta:[{title:"Automation runs — Gabley"}]}),
  component:RunsRoute,
});
type Run={id:string;status:string;started_at:string;completed_at:string|null;entity_type:string;entity_id:string;track_templates:{name:string}|null;track_run_steps:{status:StepOutcome;executed_at:string|null}[]};
const stamp=(value:string)=>new Date(value).toLocaleString("en-GB",{timeZone:"Europe/London"});
function RunsRoute(){
  const {user,role}=Route.useRouteContext();
  return <RunsPage key={JSON.stringify([user.id,role])}/>;
}
function RunsPage(){
  const [rows,setRows]=useState<Run[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [reload,setReload]=useState(0);
  const [filter,setFilter]=useState("all");
  const [checkedAt,setCheckedAt]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError(false);
    void (async()=>{
      try{
        const result=await supabase.from("track_runs").select("id,status,started_at,completed_at,entity_type,entity_id,track_templates(name),track_run_steps(status,executed_at)").order("started_at",{ascending:false}).order("id").limit(100);
        if(result.error||!result.data)throw new Error("Run history unavailable");
        if(active){setRows(result.data as Run[]);setCheckedAt(Date.now());}
      }catch{if(active){setRows([]);setError(true);}}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[reload]);
  const statusOf=(r:Run)=>r.status==="running"&&(r.track_run_steps.some(s=>needsManualReview(s,checkedAt))||r.track_run_steps.some(s=>s.status==="failed"))?"review":r.status;
  const filtered=rows.filter(r=>filter==="all"||statusOf(r)===filter);
  return <div className="space-y-6">
    <PageHeader title="Automation runs" description="Review the latest 100 visible executions and recorded step outcomes." actions={<div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={loading} onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh</Button><Button asChild variant="outline" className="min-h-11"><Link to="/automations">Templates</Link></Button></div>}/>
    <p className="text-sm text-muted-foreground">A claimed step without an acknowledgement is not retried automatically. Review the destination or delivery record before attempting any manual recovery.</p>
    <div role="group" aria-label="Filter run status" className="flex flex-wrap gap-2">{[["all","All"],["running","Running"],["review","Needs review"],["failed","Failed"],["completed","Completed"],["cancelled","Cancelled"]].map(([value,label])=><Button key={value} size="sm" variant={filter===value?"default":"outline"} aria-pressed={filter===value} className="min-h-11" onClick={()=>setFilter(value)}>{label}</Button>)}</div>
    {loading?<Card role="status"><CardContent className="p-6 text-sm">Loading automation history…</CardContent></Card>:error?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify the execution history.</p><Button onClick={()=>setReload(n=>n+1)}>Try again</Button></CardContent></Card>:filtered.length===0?<Card className="border-dashed"><CardContent className="p-8 text-center text-muted-foreground"><Clock aria-hidden="true" className="mx-auto mb-3 h-10 w-10 opacity-40"/><p>{rows.length?"No runs match this filter.":"No automation executions were found."}</p></CardContent></Card>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(r=>{
      const status=statusOf(r);
      const done=r.track_run_steps.filter(s=>s.status==="done").length;
      const failed=r.track_run_steps.filter(s=>s.status==="failed").length;
      const skipped=r.track_run_steps.filter(s=>s.status==="skipped").length;
      const pending=r.track_run_steps.filter(s=>s.status==="pending").length;
      return <Card key={r.id} className="border-0 shadow-card"><CardContent className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="min-w-0 flex-1 break-words font-semibold">{r.track_templates?.name??"Template unavailable"}</h2><Badge variant={status==="review"||status==="failed"?"destructive":"outline"}>{status==="review"?"Needs review":status}</Badge></div>
        <p className="text-xs text-muted-foreground">{r.entity_type} · {r.entity_id.slice(0,8)}</p>
        <div className="text-xs text-muted-foreground">Started {stamp(r.started_at)} UK time{r.completed_at&&<p>Finished {stamp(r.completed_at)}</p>}</div>
        <div className="grid grid-cols-2 gap-2 text-sm"><span>{done} acknowledged</span><span>{failed} failed</span><span>{pending} pending</span><span>{skipped} skipped</span></div>
        {status==="review"&&<p role="status" className="flex items-start gap-2 rounded-lg border p-3 text-sm"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0"/>Check the step outcome before retrying or changing the workflow.</p>}
      </CardContent></Card>;
    })}</div>}
  </div>;
}
