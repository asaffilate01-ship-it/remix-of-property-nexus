import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { fetchMaintenanceExpenditure } from "@/lib/reporting.functions";
import type { CostTotals } from "@/lib/maintenance-expenditure";
import { ArrowRight, RefreshCw, Wrench } from "lucide-react";

const money=(minor:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(minor/100);
type Group=CostTotals&{label:string};
function CostBreakdown({rows,title}:{rows:Group[];title:string}){
  const [expanded,setExpanded]=useState(false);
  const visible=expanded?rows:rows.slice(0,8);
  return <Card><CardContent className="space-y-3 p-4 sm:p-6">
    <h3 className="font-semibold">{title}</h3>
    {!rows.length?<p className="text-sm text-muted-foreground">No completed work in this reporting period.</p>:<>
      <div className="space-y-3 divide-y">{visible.map((row,index)=><div key={index+":"+row.label} className="space-y-2 pt-3 first:pt-0">
        <div className="flex flex-wrap justify-between gap-2"><h4 className="min-w-0 flex-1 break-words text-sm font-medium">{row.label}</h4><span className="text-sm font-semibold tabular-nums">{row.actualRecorded?money(row.actualMinor):"Not recorded"}</span></div>
        <div className="text-xs text-muted-foreground">{row.jobs} completed · {row.actualRecorded} with actual cost · {row.actualMissing} missing actual cost</div>
        {row.comparableJobs>0&&<div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><span>{row.comparableJobs} comparable</span><span>Variance: {money(row.varianceMinor)}</span><span>{row.aboveEstimate} above estimate</span></div>}
      </div>)}</div>
      {rows.length>8&&<Button size="sm" variant="outline" className="min-h-11" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Show fewer":"Show all "+rows.length}</Button>}
    </>}
  </CardContent></Card>;
}
export function MaintenanceExpenditureReport({userId,agencyId,month}:{userId:string;agencyId:string;month:string}){
  const load=useServerFn(fetchMaintenanceExpenditure);
  const query=useQuery({
    queryKey:["maintenance-expenditure",userId,agencyId,month],
    queryFn:()=>load({data:{agencyId,month}}),
    retry:false,staleTime:30_000,
  });
  const report=query.isError?undefined:query.data;
  return <section aria-label="Maintenance expenditure" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="flex items-center gap-2 text-lg font-semibold"><Wrench aria-hidden="true" className="h-5 w-5"/>Maintenance expenditure</h2><p className="text-xs text-muted-foreground">Completed-work cohort · {month}</p></div>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={query.isFetching} className="min-h-11" onClick={()=>void query.refetch()}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh</Button><Button asChild variant="outline" className="min-h-11"><Link to="/work-orders">Review jobs <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></Link></Button></div>
    </div>
    {query.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify maintenance figures. No costs are displayed.</p><Button onClick={()=>void query.refetch()}>Try again</Button></CardContent></Card>:!report?<p role="status" className="rounded-xl border p-6 text-sm">Loading recorded maintenance costs…</p>:<>
      <p className="text-xs text-muted-foreground">As at {new Date(report.generatedAt).toLocaleString("en-GB",{timeZone:"Europe/London"})} UK time. These are recorded costs, not paid invoices, bank movements or contractual budgets.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
        {label:"Recorded actual cost",value:report.totals.actualRecorded?money(report.totals.actualMinor):"Not recorded",detail:report.totals.actualRecorded+" of "+report.totals.jobs+" completed jobs"},
        {label:"Completed jobs missing cost",value:report.totals.actualMissing,detail:"Missing is not zero"},
        {label:"Comparable cost variance",value:report.totals.comparableJobs?money(report.totals.varianceMinor):"Not comparable",detail:report.totals.aboveEstimate+" above estimate · "+report.totals.comparableJobs+" comparable"},
        {label:"Open-work recorded estimates",value:report.pipeline.estimateRecorded?money(report.pipeline.estimateMinor):"Not recorded",detail:report.pipeline.estimateMissing+" of "+report.pipeline.jobs+" missing estimates"},
      ].map(tile=><Card key={tile.label} className="border-0 shadow-card"><CardContent className="space-y-2 p-4"><div className="text-xs text-muted-foreground">{tile.label}</div><div className="break-words text-xl font-semibold tabular-nums">{tile.value}</div><div className="text-xs text-muted-foreground">{tile.detail}</div></CardContent></Card>)}</div>
      {report.totals.comparableJobs>0&&<Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6"><div><p className="text-xs text-muted-foreground">Recorded estimates · matched jobs only</p><p className="text-xl font-semibold tabular-nums">{money(report.totals.comparableEstimateMinor)}</p></div><div><p className="text-xs text-muted-foreground">Recorded actuals · matched jobs only</p><p className="text-xl font-semibold tabular-nums">{money(report.totals.comparableActualMinor)}</p></div><p className="text-xs text-muted-foreground sm:col-span-2">Variance compares the currently recorded estimate and actual for the same completed jobs. Estimates can change; this is not an original-budget audit.</p></CardContent></Card>}
      {(report.completedWithoutDate>0||report.futureCompletion>0)&&<Card><CardContent role="status" className="space-y-1 p-4 text-sm"><p className="font-medium">Completion dates require review</p><p className="text-muted-foreground">{report.completedWithoutDate} completed jobs without a usable completion date and {report.futureCompletion} future-dated completions across this agency are excluded from monthly costs.</p></CardContent></Card>}
      <div className="grid gap-3 xl:grid-cols-2"><CostBreakdown title="By work category" rows={report.categories}/><CostBreakdown title="By recorded contractor/contact" rows={report.contractors}/></div>
      <p className="text-xs text-muted-foreground">Contractor totals use the contact currently recorded on each work order. Open estimates cover all active work, independently of the selected month.</p>
    </>}
  </section>;
}
