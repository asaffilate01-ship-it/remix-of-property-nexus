import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Banknote, ArrowRight, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { fetchArrearsReport, listReportAgencies } from "@/lib/reporting.functions";
import { calendarDaysUntil } from "@/lib/expiry-dates";

export const Route=createFileRoute("/_authenticated/arrears")({
  validateSearch:(search:Record<string,unknown>):{agencyId?:string}=>typeof search.agencyId==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search.agencyId)?{agencyId:search.agencyId}:{},
  head:()=>({meta:[{title:"Arrears — Gabley"}]}),
  component:ArrearsRoute,
});
const money=(minor:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(minor/100);

function ArrearsRoute(){
  const {user,role}=Route.useRouteContext();
  const {agencyId}=Route.useSearch();
  return <ArrearsPage key={JSON.stringify([user.id,role,agencyId])} userId={user.id} landlord={role==="landlord"} initialAgency={agencyId??""}/>;
}
function ArrearsPage({userId,landlord,initialAgency}:{userId:string;landlord:boolean;initialAgency:string}){
  const list=useServerFn(listReportAgencies);
  const fetchReport=useServerFn(fetchArrearsReport);
  const [choice,setChoice]=useState(initialAgency);
  const workspaces=useQuery({queryKey:["report-agencies",userId],queryFn:()=>list({}),enabled:!landlord,retry:false,staleTime:30_000});
  const agencies=landlord||workspaces.isError?[]:workspaces.data?.agencies??[];
  const agencyId=agencies.some(a=>a.id===choice)?choice:agencies.length===1&&!choice?agencies[0].id:"";
  const ready=landlord||!!agencyId;
  const report=useQuery({queryKey:["arrears-report",userId,landlord,agencyId],queryFn:()=>fetchReport({data:landlord?{}:{agencyId}}),enabled:ready,retry:false,staleTime:30_000});
  const data=ready&&!report.isError?report.data:undefined;
  return <div className="space-y-6">
    <PageHeader title="Arrears" description="Review unpaid balances on overdue rent charges. Part payments are deducted and waived charges excluded." actions={<Button variant="outline" className="min-h-11 gap-2" disabled={report.isFetching||(!landlord&&workspaces.isFetching)} onClick={()=>{if(!landlord)void workspaces.refetch();if(ready)void report.refetch();}}><RefreshCw className="h-4 w-4" aria-hidden="true"/> Refresh</Button>}/>
    {!landlord&&<Card><CardContent className="space-y-2 p-4"><Label htmlFor="arrears-agency">Agency</Label><Select value={agencyId} onValueChange={setChoice} disabled={!agencies.length}><SelectTrigger id="arrears-agency" className="min-h-11 w-full sm:max-w-sm"><SelectValue placeholder={workspaces.isPending?"Loading agencies…":"Select an authorised agency"}/></SelectTrigger><SelectContent>{agencies.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></CardContent></Card>}
    {!landlord&&workspaces.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify agency access.</p><Button onClick={()=>void workspaces.refetch()}>Try again</Button></CardContent></Card>:!landlord&&workspaces.isPending?<p role="status">Verifying agency access…</p>:!ready?<p className="rounded-xl border p-6 text-sm text-muted-foreground">{agencies.length?"Select an authorised agency.":"No authorised agency is available."}</p>:report.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify outstanding rent. No balances are shown.</p><Button onClick={()=>void report.refetch()}>Try again</Button></CardContent></Card>:!data?<p role="status" className="rounded-xl border p-6 text-sm">Loading verified rent balances…</p>:<>
      <p className="text-xs text-muted-foreground">{data.scope} · As at {data.today} (UK calendar date). Charges due today are not overdue. Verify allocations before contacting tenants.</p>
      <div className="grid gap-3 sm:grid-cols-3">{[
        {label:"Tenancies with overdue balances",value:data.rows.length.toLocaleString("en-GB")},
        {label:"Outstanding overdue charges",value:money(data.totalMinor)},
        {label:"Overdue charge count",value:data.chargeCount.toLocaleString("en-GB")},
      ].map(item=><Card key={item.label} className="border-0 shadow-card"><CardContent className="space-y-2 p-4"><div className="text-xs text-muted-foreground">{item.label}</div><div className="break-words text-2xl font-bold tabular-nums">{item.value}</div></CardContent></Card>)}</div>
      {!data.rows.length?<Card className="border-dashed"><CardContent className="p-8 text-center text-muted-foreground"><Banknote aria-hidden="true" className="mx-auto mb-3 h-10 w-10 opacity-40"/><p>No overdue balances were found in the available records.</p></CardContent></Card>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.rows.map(row=>{
        const days=calendarDaysUntil(row.oldestDue,data.today);
        return <Card key={row.tenancy_id} className="border-0 shadow-card"><CardContent className="space-y-4 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><h2 className="break-words font-semibold">{row.tenant}</h2><p className="break-words text-xs text-muted-foreground">{row.property}</p></div><Badge variant={days!==null&&days<-60?"destructive":"outline"}>{days===null?"Review date":`${-days}d overdue`}</Badge></div><div><p className="text-xs text-muted-foreground">Outstanding balance</p><p className="break-words text-xl font-semibold tabular-nums">{money(row.outstandingMinor)}</p><p className="text-xs text-muted-foreground">{row.periods} overdue charge{row.periods===1?"":"s"}</p></div><Button asChild variant="outline" className="min-h-11 w-full"><Link to="/tenancies/$id" params={{id:row.tenancy_id}}>Review tenancy <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></Link></Button></CardContent></Card>;
      })}</div>}
    </>}
  </div>;
}
