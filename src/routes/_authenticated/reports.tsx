import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, Tag, Inbox, Wrench, ShieldCheck, Home, Banknote, Download, RefreshCw, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { listReportAgencies, fetchPortfolioReport, exportPortfolioReport, REPORT_EXPORTS } from "@/lib/reporting.functions";
import { MaintenanceExpenditureReport } from "@/components/maintenance/MaintenanceExpenditureReport";
import { ARREARS_BUCKETS } from "@/lib/reporting-integrity";
import { currentLondonMonth } from "@/lib/owner-statement";
import { toast } from "sonner";

export const Route=createFileRoute("/_authenticated/reports")({
  head:()=>({meta:[{title:"Reports — Gabley"}]}),
  component:ReportsRoute,
});
const money=(minor:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(minor/100);
const labels:Record<typeof REPORT_EXPORTS[number],string>={properties:"Properties",listings:"Listings",tenancies:"Tenancies",leads:"Enquiries",work_orders:"Work orders",rent_schedule:"Rent charges"};

function ReportsRoute(){
  const {user,role}=Route.useRouteContext();
  return <ReportsPage key={JSON.stringify([user.id,role])} userId={user.id}/>;
}
function ReportsPage({userId}:{userId:string}){
  const list=useServerFn(listReportAgencies);
  const fetchReport=useServerFn(fetchPortfolioReport);
  const exportReport=useServerFn(exportPortfolioReport);
  const active=useRef(false);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const [agencyChoice,setAgencyChoice]=useState("");
  const [month,setMonth]=useState(currentLondonMonth);
  const workspaces=useQuery({queryKey:["report-agencies",userId],queryFn:()=>list({}),retry:false,staleTime:30_000});
  const agencies=workspaces.isError?[]:workspaces.data?.agencies??[];
  const agencyId=agencies.some(a=>a.id===agencyChoice)?agencyChoice:agencies.length===1?agencies[0].id:"";
  const validMonth=/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)&&month<=currentLondonMonth();
  const report=useQuery({queryKey:["portfolio-report",userId,agencyId,month],queryFn:()=>fetchReport({data:{agencyId,month}}),enabled:!!agencyId&&validMonth&&!workspaces.isError,retry:false,staleTime:30_000});
  const data=report.isError?undefined:report.data;
  const exporter=useMutation({
    mutationFn:({table,selected}:{table:typeof REPORT_EXPORTS[number];selected:string})=>exportReport({data:{table,agencyId:selected}}),
    onSuccess:async result=>{
      const {data:auth,error}=await supabase.auth.getUser();
      if(!active.current||error||auth.user?.id!==userId)return;
      if(!result.count){toast.info("No records to export");return;}
      const blob=new Blob([result.csv],{type:"text/csv;charset=utf-8"});
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download=result.filename;document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      toast.success(`${result.count} records exported`);
    },
    onError:()=>toast.error("Export unavailable. Check your access and try again."),
  });
  const counts=data?.counts;
  const rent=data?.rent;
  const tiles=counts?[
    {label:"Managed properties",value:counts.properties,icon:Building2},
    {label:"Published listings",value:counts.listings,icon:Tag},
    {label:"Active tenancies",value:counts.tenancies,icon:Home},
    {label:"Open enquiries",value:counts.leads,icon:Inbox},
    {label:"Open work orders",value:counts.workOrders,icon:Wrench},
    {label:"Past recorded expiry",value:counts.pastExpiry,icon:ShieldCheck},
  ]:[];
  return <div className="space-y-6">
    <PageHeader title="Reports" description="Agency-level operational intelligence, rent charge allocations and maintenance expenditure." actions={<Button variant="outline" className="min-h-11 gap-2" disabled={workspaces.isFetching||report.isFetching||exporter.isPending} onClick={()=>{void workspaces.refetch();if(agencyId&&validMonth)void report.refetch();}}><RefreshCw className="h-4 w-4" aria-hidden="true"/> Refresh</Button>}/>
    <Card><CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
      <div className="min-w-0 space-y-2"><Label htmlFor="report-agency">Agency</Label><Select value={agencyId} onValueChange={setAgencyChoice} disabled={!agencies.length||exporter.isPending}><SelectTrigger id="report-agency" className="min-h-11"><SelectValue placeholder={workspaces.isPending?"Loading agencies…":"Select an authorised agency"}/></SelectTrigger><SelectContent>{agencies.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="report-month">Reporting month</Label><Input id="report-month" type="month" className="min-h-11" value={month} max={currentLondonMonth()} onChange={e=>setMonth(e.target.value)}/>{!validMonth&&<p role="alert" className="text-xs text-destructive">Choose a current or earlier month.</p>}</div>
      <p className="text-xs text-muted-foreground sm:col-span-2">Choose one agency. Records without verified agency attribution may be excluded. Monthly rent figures are allocations to charges due in the selected month, not bank receipts. Maintenance costs use the recorded completion month.</p>
    </CardContent></Card>
    {workspaces.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify reporting access.</p><Button onClick={()=>void workspaces.refetch()}>Try again</Button></CardContent></Card>:workspaces.isPending?<p role="status">Verifying agency access…</p>:!agencyId?<Card><CardContent className="p-6 text-sm text-muted-foreground">{agencies.length?"Select an agency to view verified reports.":"No authorised agency is available."}</CardContent></Card>:!validMonth?null:report.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify this report. No balances or counts are shown.</p><Button onClick={()=>void report.refetch()}>Try again</Button></CardContent></Card>:!data||!rent?<p role="status" className="rounded-xl border p-6 text-sm">Loading verified portfolio figures…</p>:<>
      <p className="text-xs text-muted-foreground">{data.agency.name} · As at {new Date(data.generatedAt).toLocaleString("en-GB",{timeZone:"Europe/London"})} UK time</p>
      <section aria-label="Rent charge allocations" className="space-y-3">
        <h2 className="text-lg font-semibold">Rent charge allocations</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
          {label:"Scheduled charges",value:money(rent.expectedMinor)},
          {label:"Allocated to charges",value:money(rent.allocatedMinor)},
          {label:"Unallocated charge balance",value:money(rent.outstandingMonthMinor)},
          {label:"Overdue balance · all months",value:money(rent.overdueMinor)},
        ].map(t=><Card key={t.label} className="border-0 shadow-card"><CardContent className="space-y-2 p-4"><div className="text-xs text-muted-foreground">{t.label}</div><div className="break-words text-xl font-bold tabular-nums sm:text-2xl">{t.value}</div></CardContent></Card>)}</div>
        <Card><CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Arrears ageing</h3><p className="text-xs text-muted-foreground">{rent.overdueCount} overdue charges · today excluded</p></div><Button asChild variant="outline" className="min-h-11"><Link to="/arrears" search={{agencyId}}>Review arrears <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></Link></Button></div>
          {ARREARS_BUCKETS.map(bucket=><div key={bucket} className="space-y-1.5"><div className="flex justify-between gap-2 text-sm"><span>{bucket}</span><span className="font-medium tabular-nums">{money(rent.ageing[bucket])}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{width:`${rent.overdueMinor?rent.ageing[bucket]/rent.overdueMinor*100:0}%`}}/></div></div>)}
        </CardContent></Card>
      </section>
      <MaintenanceExpenditureReport key={agencyId+":"+month} userId={userId} agencyId={agencyId} month={month}/>
      <section aria-label="Operational metrics" className="space-y-3"><h2 className="text-lg font-semibold">Operational overview</h2><div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{tiles.map(t=><Card key={t.label} className="border-0 shadow-card"><CardContent className="space-y-2 p-4"><t.icon className="h-5 w-5 text-muted-foreground" aria-hidden="true"/><div className="text-xs text-muted-foreground">{t.label}</div><div className="text-2xl font-bold tabular-nums">{t.value}</div></CardContent></Card>)}</div></section>
      <Card><CardContent className="space-y-3 p-4 sm:p-6"><h2 className="flex items-center gap-2 font-semibold"><Download className="h-4 w-4" aria-hidden="true"/> Operational CSV exports</h2><p className="text-sm text-muted-foreground">Exports contain approved operational columns for the selected agency across all dates (maximum 5,000 rows per export; larger exports are rejected rather than truncated). Tenant names, contact details, addresses, notes and documents are excluded. Keep downloaded files private.</p><div className="flex flex-wrap gap-2">{REPORT_EXPORTS.map(table=><Button key={table} variant="outline" className="min-h-11" disabled={exporter.isPending||report.isFetching} onClick={()=>exporter.mutate({table,selected:agencyId})}>{exporter.isPending&&exporter.variables?.table===table?"Exporting…":labels[table]}</Button>)}</div></CardContent></Card>
    </>}
  </div>;
}
