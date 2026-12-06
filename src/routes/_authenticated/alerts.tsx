import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { collectPages } from "@/lib/portfolio-summary";
import { currentLondonDate, rentChargeOutstandingMinor } from "@/lib/tenant-rent";
import { calendarDaysUntil } from "@/lib/expiry-dates";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bell, ShieldCheck, Banknote, RefreshCcw, CalendarDays } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_authenticated/alerts")({
  head: () => ({ meta: [{ title: "Alerts — Gabley" }] }),
  component: AlertsRoute,
});

type Alert = { id: string; kind: string; title: string; subtitle: string; severity: "danger" | "warn" | "info"; href?: string };

function AlertsRoute() {
  const { user } = Route.useRouteContext();
  return <AlertsPage key={user.id} />;
}

function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const now = new Date();
        const today = currentLondonDate(now);
        const items: Alert[] = [];
        const [comp, tens, rent, view] = await Promise.all([
          collectPages((from, to) => supabase.from("compliance_records").select("id,type,expires_on,properties(address,city)").not("expires_on", "is", null).order("id").range(from, to)),
          collectPages((from, to) => supabase.from("tenancies").select("id,end_date,tenant_name,properties(address,city)").in("status", ["active","notice"]).not("end_date", "is", null).order("id").range(from, to)),
          collectPages((from, to) => supabase.from("rent_schedule").select("id,due_date,amount,paid_amount,status,tenancies(tenant_name,properties(address,city))").lt("due_date", today).neq("status", "waived").order("id").range(from, to)),
          collectPages((from, to) => supabase.from("viewings").select("id,scheduled_at,applicant_name,status").eq("status", "pending").gt("scheduled_at", now.toISOString()).order("id").range(from, to)),
        ]);
        const address = (p: {address?: string | null; city?: string | null} | null | undefined) => [p?.address,p?.city].filter(Boolean).join(", ");
        for (const c of comp) {
          const days = calendarDaysUntil(c.expires_on, today);
          const label = c.type.replaceAll("_", " ");
          if (days === null) items.push({id:`c-${c.id}`,kind:"compliance",title:`${label}: verify expiry date`,subtitle:address(c.properties),severity:"warn",href:"/compliance"});
          else if (days < 0) items.push({id:`c-${c.id}`,kind:"compliance",title:`${label}: past recorded expiry`,subtitle:address(c.properties),severity:"danger",href:"/compliance"});
          else if (days <= 30) items.push({id:`c-${c.id}`,kind:"compliance",title:`${label}: ${days === 0 ? "due today" : "expires in " + days + "d"}`,subtitle:address(c.properties),severity:"warn",href:"/compliance"});
        }
        for (const t of tens) {
          const days = calendarDaysUntil(t.end_date,today);
          if (days === null || days > 90) continue;
          items.push({id:`t-${t.id}`,kind:"renewal",title:`${t.tenant_name || "Tenancy"} · ${days < 0 ? "recorded end date passed" : days === 0 ? "recorded end date today" : "review in " + days + "d"}`,subtitle:address(t.properties),severity:days <= 30 ? "warn" : "info",href:`/tenancies/${t.id}`});
        }
        for (const r of rent) {
          const remaining = rentChargeOutstandingMinor(r);
          const days = calendarDaysUntil(r.due_date,today);
          if (days === null) throw new Error("Invalid charge date");
          if (remaining === 0 || days >= 0) continue;
          items.push({id:`r-${r.id}`,kind:"arrears",title:`£${(remaining / 100).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2})} outstanding · ${-days}d overdue`,subtitle:[r.tenancies?.tenant_name,address(r.tenancies?.properties)].filter(Boolean).join(" · "),severity:days < -30 ? "danger" : "warn",href:"/arrears"});
        }
        for (const v of view) {
          items.push({id:`v-${v.id}`,kind:"viewing",title:`${v.applicant_name || "Viewing"} awaiting confirmation`,subtitle:new Date(v.scheduled_at).toLocaleString("en-GB",{timeZone:"Europe/London"}),severity:"info",href:"/viewings"});
        }
        const order = {danger:0,warn:1,info:2} as const;
        items.sort((a,b) => order[a.severity]-order[b.severity] || a.id.localeCompare(b.id));
        if (active) setAlerts(items);
      } catch {
        if (active) { setAlerts([]); setError(true); }
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [reload]);

  const ICON = { compliance: ShieldCheck, arrears: Banknote, renewal: RefreshCcw, viewing: CalendarDays } as Record<string, typeof Bell>;
  const tone = (s: Alert["severity"]) => s === "danger" ? "bg-red-50 text-red-700 border-red-200" : s === "warn" ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-blue-50 text-blue-700 border-blue-200";

  return (
    <div className="space-y-6">
      <PageHeader title="Alerts & expiries" description="Review recorded compliance dates, outstanding rent charges, tenancy dates and viewings." actions={<Button variant="outline" className="min-h-11" disabled={loading} onClick={() => setReload(n => n + 1)}>Refresh</Button>} />

      {loading ? <Card role="status" aria-label="Loading alerts" className="motion-safe:animate-pulse"><CardContent className="h-40" /></Card> : error ? <Card role="alert"><CardContent className="p-6 space-y-3"><p>Unable to verify current alerts.</p><Button onClick={() => setReload(n => n + 1)}>Try again</Button></CardContent></Card> :
       alerts.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent"><CardContent className="p-12 text-center text-muted-foreground"><Bell className="mx-auto h-10 w-10 mb-3 opacity-40" /><div>No alerts were found in the available records. This does not confirm legal compliance.</div></CardContent></Card>
      ) : (
        <div className="space-y-2">
          {alerts.map((a) => {
            const Icon = ICON[a.kind] ?? Bell;
            const body = (
              <Card className="border-0 shadow-card hover:shadow-md transition-shadow">
                <CardContent className="p-4 flex flex-wrap sm:flex-nowrap items-center gap-3">
                  <div className={`h-9 w-9 shrink-0 rounded-md grid place-items-center ${tone(a.severity)} border`}><Icon className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium break-words">{a.title}</div>
                    <div className="text-xs text-muted-foreground break-words">{a.subtitle}</div>
                  </div>
                  <Badge variant="outline" className="capitalize">{a.kind}</Badge>
                </CardContent>
              </Card>
            );
            return a.href ? <Link key={a.id} to={a.href as never} className="block">{body}</Link> : <div key={a.id}>{body}</div>;
          })}
        </div>
      )}
    </div>
  );
}
