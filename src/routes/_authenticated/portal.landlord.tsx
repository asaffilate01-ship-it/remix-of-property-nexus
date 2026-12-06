import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {useAuth} from "@/lib/use-auth";
import {ownerReview,type OwnerReviewJob} from "@/lib/owner-review";
import {RECORDED_EXPIRY_LABEL} from "@/lib/expiry-dates";
import {maintenanceReview,maintenanceReviewLabels} from "@/lib/maintenance-review";
import {PortfolioServices} from "@/components/PortfolioServices";
import { supabase } from "@/integrations/supabase/client";
import { collectPages, summarizeRent, type RentItem } from "@/lib/portfolio-summary";
import { currentLondonMonth } from "@/lib/owner-statement";
import { currentLondonDate } from "@/lib/tenant-rent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { Building2, Users, PoundSterling, ShieldAlert, RefreshCw, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/_authenticated/portal/landlord")({
  head: () => ({ meta: [{ title: "Landlord portfolio — Gabley" }] }),
  component: LandlordPortal,
});

type OwnedProperty = { id: string; title: string; address: string | null };
type OwnedTenancy = {
  id: string; property_id: string; tenant_name: string; rent_amount: number;
  rent_frequency: string; status: string; properties: { title: string } | null;
};
type ComplianceRow = { id: string; property_id:string|null; type: string; expires_on: string | null; status: string };
type Portfolio = {
  properties: OwnedProperty[];
  tenancies: OwnedTenancy[];
  compliance: ComplianceRow[];
  workOrders:OwnerReviewJob[]|null;
  checkedAt:string;
  expected: number;
  applied: number;
  overdue: number;
  overdueCount: number;
};
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** Query by 75 IDs to avoid oversized PostgREST URLs; paginate every batch. */
async function collectByIds<T>(
  ids: string[],
  load: (ids: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const all: T[] = [];
  for (let i = 0; i < unique.length; i += 75) {
    const batch = unique.slice(i, i + 75);
    all.push(...await collectPages((from, to) => load(batch, from, to)));
  }
  return all;
}

function LandlordPortal(){
  const {user:routeUser}=Route.useRouteContext();
  const auth=useAuth();
  if(auth.loading)return <p role="status" className="rounded-xl border p-6">Verifying your account…</p>;
  if(!auth.user||auth.user.id!==routeUser.id)return <div role="alert" className="rounded-xl border p-6"><p>Account changed. Sign in again to view your portfolio.</p><Button asChild className="mt-3 min-h-11"><Link to="/auth">Sign in</Link></Button></div>;
  return <OwnedLandlordPortal key={routeUser.id} userId={routeUser.id}/>;
}
function OwnedLandlordPortal({userId}:{userId:string}) {
  const [selection,setSelection]=useState("");
  const [reviewLimit,setReviewLimit]=useState(12);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const month = currentLondonMonth();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPortfolio(null);
    void (async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || auth.user?.id!==userId) throw new Error("Your sign-in could not be verified.");
        const properties = await collectPages(async (from, to) => {
          const response = await supabase.from("properties")
            .select("id,title,address")
            .eq("owner_id", auth.user.id)
            .order("id")
            .range(from, to);
          return { data: response.data as OwnedProperty[] | null, error: response.error };
        });
        const propertyIds = properties.map((property) => property.id);
        const [tenancies, compliance, workOrders] = await Promise.all([
          collectByIds<OwnedTenancy>(propertyIds, async (ids, from, to) => {
            const response = await supabase.from("tenancies")
              .select("id,property_id,tenant_name,rent_amount,rent_frequency,status,properties(title)")
              .in("property_id", ids)
              .order("id")
              .range(from, to);
            return { data: response.data as unknown as OwnedTenancy[] | null, error: response.error };
          }),
          collectByIds<ComplianceRow>(propertyIds, async (ids, from, to) => {
            const response = await supabase.from("compliance_records")
              .select("id,property_id,type,expires_on,status")
              .in("property_id", ids)
              .order("id")
              .range(from, to);
            return { data: response.data as ComplianceRow[] | null, error: response.error };
          }),
          collectByIds<OwnerReviewJob>(propertyIds,async(ids,from,to)=>{
            const response=await supabase.from("work_orders").select("id,property_id,title,status,priority,created_at,scheduled_for,contact_id").in("property_id",ids).in("status",["open","in_progress","on_hold"]).order("id").range(from,to);
            return {data:response.data,error:response.error};
          }).catch(()=>null),
        ]);
        const rents = await collectByIds<RentItem>(tenancies.map((tenancy) => tenancy.id), async (ids, from, to) => {
          const response = await supabase.from("rent_schedule")
            .select("id,amount,paid_amount,due_date,status")
            .in("tenancy_id", ids)
            .order("id")
            .range(from, to);
          return { data: response.data as RentItem[] | null, error: response.error };
        });
        const summary = summarizeRent(rents, currentLondonMonth(), currentLondonDate());
        if (!active) return;
        const verified=await supabase.auth.getUser();
        if(verified.error||verified.data.user?.id!==userId)throw new Error("Account changed. Refresh and sign in again.");
        if(!active)return;
        setSelection(previous=>properties.some(p=>p.id===previous)?previous:"");
        setPortfolio({
          properties, tenancies, compliance, workOrders,checkedAt:new Date().toISOString(),
          expected: summary.expected, applied: summary.received,
          overdue: summary.overdue, overdueCount: summary.overdueCount,
        });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load your portfolio.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reload,userId]);

  if (loading) return <div role="status" aria-live="polite" className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">Loading your owned properties, tenancies and rent charges…</div>;
  if (error || !portfolio) return (
    <div role="alert" className="space-y-3 rounded-xl border bg-card p-8">
      <h1 className="text-lg font-semibold">Your landlord portfolio is unavailable</h1>
      <p className="text-sm text-muted-foreground">{error ?? "The latest figures could not be verified."} No balances are shown until the data is available.</p>
      <Button onClick={() => setReload((value) => value + 1)}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" /> Try again</Button>
    </div>
  );

  const now=Date.parse(portfolio.checkedAt);
  const review=ownerReview(portfolio.properties,portfolio.compliance,portfolio.workOrders,currentLondonDate(new Date(now)),now,selection||undefined);
  const names=new Map(portfolio.properties.map(p=>[p.id,p.title||p.address||"Property"]));
  const activeTenancies = portfolio.tenancies.filter((item) => item.status === "active").length;

  return (
    <div className="space-y-6">
      <PageHeader title="Landlord portfolio" description="Your owned properties, active tenancies and compliance alerts."
        actions={<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={()=>setReload(v=>v+1)}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true"/>Refresh</Button><Button asChild variant="outline" className="min-h-11"><Link to="/statements">Review charges <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></Link></Button></div>}
      />
      <div className="rounded-xl border bg-muted/50 p-4 text-sm text-muted-foreground">
        <strong className="text-foreground">Rent figures are charge allocations, not bank receipts.</strong>
        Applied means recorded against charges due in {month}; overdue covers outstanding charges from all dates.
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm text-muted-foreground"><Building2 className="h-4 w-4" aria-hidden="true" />Properties</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-semibold">{portfolio.properties.length}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm text-muted-foreground"><Users className="h-4 w-4" aria-hidden="true" />Active tenancies</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-semibold">{activeTenancies}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm text-muted-foreground"><PoundSterling className="h-4 w-4" aria-hidden="true" />Charged in {month}</CardTitle></CardHeader>
          <CardContent><p className="text-xl font-semibold tabular">{money.format(portfolio.expected)}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm text-muted-foreground"><PoundSterling className="h-4 w-4" aria-hidden="true" />Applied to {month} charges</CardTitle></CardHeader>
          <CardContent><p className="text-xl font-semibold tabular">{money.format(portfolio.applied)}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldAlert className="h-4 w-4" aria-hidden="true" />Overdue across charges</CardTitle></CardHeader>
          <CardContent><p className="text-xl font-semibold tabular">{money.format(portfolio.overdue)}</p><p className="text-xs text-muted-foreground">{portfolio.overdueCount} rent lines</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Tenancies</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {portfolio.tenancies.length === 0 && <p className="text-sm text-muted-foreground">No tenancies linked to these properties.</p>}
          {portfolio.tenancies.slice(0, 30).map((tenancy) => (
            <div key={tenancy.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{tenancy.properties?.title ?? "Property"}</p>
                <p className="text-xs text-muted-foreground">{tenancy.tenant_name} · {money.format(tenancy.rent_amount)} <span className="capitalize">{tenancy.rent_frequency}</span></p>
              </div>
              <Badge variant="outline" className="capitalize">{tenancy.status.replaceAll("_", " ")}</Badge>
            </div>
          ))}
          {portfolio.tenancies.length > 30 && <p className="text-xs text-muted-foreground">Showing 30 of {portfolio.tenancies.length} tenancies. Open the Tenancies workspace for the full list.</p>}
        </CardContent>
      </Card>

      <section aria-label="Owned-property review" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">Property care review</h2><p className="mt-1 text-xs text-muted-foreground">Recorded evidence and repair priorities, checked {new Date(portfolio.checkedAt).toLocaleString("en-GB",{timeZone:"Europe/London"})} UK time. Not a legal compliance or safety determination.</p></div><label className="w-full max-w-sm space-y-1 text-sm"><span>Review property</span><select className="min-h-11 w-full rounded-md border bg-background px-3" value={selection} onChange={e=>{setSelection(e.target.value);setReviewLimit(12);}}><option value="">All owned properties</option>{portfolio.properties.map(p=><option key={p.id} value={p.id}>{p.title||p.address||"Property"}</option>)}</select></label></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{[{label:"Past recorded expiry",value:review.counts.expired},{label:"Due within 30 days",value:review.counts.due_soon},{label:"Expiry unverified",value:review.counts.missing},{label:"Active repairs",value:review.activeJobs?.length??null},{label:"Repairs for review",value:review.attentionJobs}].map(item=><div key={item.label} className="min-w-0 rounded-lg border p-3"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{item.value===null?"Unavailable":item.value}</p></div>)}</div>
        <p className="text-xs text-muted-foreground">{review.propertiesWithoutRecords} of {review.properties} selected properties have no accessible certificate records. Absence of a record is not proof of an absent certificate.</p>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Certificate review</h3><Button asChild variant="outline" size="sm" className="min-h-11"><Link to="/compliance">Certificates</Link></Button></div>
            {!review.certificates.length?<p className="rounded-lg border p-3 text-sm text-muted-foreground">No recorded dates require review in this selection. Check evidence completeness separately.</p>:review.certificates.slice(0,reviewLimit).map(c=><div key={c.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3"><div className="min-w-0"><p className="break-words text-sm font-medium capitalize">{c.type.replaceAll("_"," ")}</p><p className="break-words text-xs text-muted-foreground">{names.get(c.property_id??"")??"Property"} · {c.expires_on??"Date not recorded"}</p></div><Badge variant={c.review==="expired"?"destructive":"outline"} className="whitespace-normal">{RECORDED_EXPIRY_LABEL[c.review]}</Badge></div>)}
            {review.certificates.length>reviewLimit&&<p className="text-xs text-muted-foreground">Showing {reviewLimit} of {review.certificates.length} records.</p>}
          </div>
          <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Active repairs</h3><Button asChild variant="outline" size="sm" className="min-h-11"><Link to="/work-orders">Work orders</Link></Button></div>
            {review.activeJobs===null?<p role="alert" className="rounded-lg border p-3 text-sm">Repair records could not be verified. Refresh the portfolio to retry.</p>:review.activeJobs.length===0?<p className="rounded-lg border p-3 text-sm text-muted-foreground">No accessible active repair records in this selection.</p>:review.activeJobs.slice(0,reviewLimit).map(j=><div key={j.id} className="space-y-2 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><Link to="/work-orders/$id" params={{id:j.id}} className="min-w-0 break-words text-sm font-medium text-primary hover:underline">{j.title}</Link><Badge variant="outline" className="capitalize">{j.status.replaceAll("_"," ")}</Badge></div><p className="text-xs text-muted-foreground">{names.get(j.property_id??"")??"Property"}</p><div className="flex flex-wrap gap-1">{maintenanceReviewLabels(maintenanceReview(j,now)).map(label=><Badge key={label} variant="outline" className="whitespace-normal">{label}</Badge>)}</div></div>)}
            {(review.activeJobs?.length??0)>reviewLimit&&<p className="text-xs text-muted-foreground">Showing {reviewLimit} of {review.activeJobs?.length} active repairs.</p>}
          </div>
        </div>
        {(review.certificates.length>reviewLimit||(review.activeJobs?.length??0)>reviewLimit)&&<Button type="button" variant="outline" className="min-h-11 w-full" onClick={()=>setReviewLimit(v=>v+12)}>Show more review records</Button>}
        <p className="text-xs text-muted-foreground">A priority flag does not diagnose a hazard, certify a repair, or authorise a contractor or payment.</p>
      </section>
      <PortfolioServices/>
    </div>
  );
}
