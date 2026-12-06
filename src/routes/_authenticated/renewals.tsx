import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { currentLondonDate } from "@/lib/tenant-rent";
import { addCalendarMonths, calendarDaysUntil } from "@/lib/expiry-dates";
import { collectPages } from "@/lib/portfolio-summary";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCcw, CalendarDays } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_authenticated/renewals")({
  head: () => ({ meta: [{ title: "Renewals — Gabley" }] }),
  component: RenewalsRoute,
});

type Row = { id: string; end_date: string | null; rent_amount: number; status: string; properties: { address: string | null; city: string | null } | null; tenant_name: string; rent_frequency: string };

function RenewalsRoute() {
  const { user } = Route.useRouteContext();
  return <RenewalsPage key={user.id} />;
}

function RenewalsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    void (async () => {
      try {
        const cutoff = addCalendarMonths(currentLondonDate(),4);
        const data = await collectPages((from,to) => supabase.from("tenancies")
          .select("id,end_date,rent_amount,rent_frequency,status,tenant_name,properties(address,city)")
          .in("status",["active","notice"]).not("end_date","is",null).lte("end_date",cutoff)
          .order("end_date").order("id").range(from,to));
        if (active) setRows(data as Row[]);
      } catch {
        if (active) { setRows([]); setError(true); }
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [reload]);

  const today = currentLondonDate();

  return (
    <div className="space-y-6">
      <PageHeader title="Renewals" description="Review active tenancies with recorded end dates within four months or already passed. Verify the actual tenancy position before taking action." actions={<Button variant="outline" disabled={loading} className="min-h-11" onClick={() => setReload(n => n + 1)}>Refresh</Button>} />

      {loading ? <Card role="status" aria-label="Loading tenancy dates" className="motion-safe:animate-pulse"><CardContent className="h-32" /></Card> : error ? <Card role="alert"><CardContent className="p-6 space-y-3"><p>Unable to verify tenancy dates.</p><Button onClick={() => setReload(n => n + 1)}>Try again</Button></CardContent></Card> :
       rows.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent"><CardContent className="p-12 text-center text-muted-foreground"><RefreshCcw className="mx-auto h-10 w-10 mb-3 opacity-40" /><div>No recorded end dates require review within this period.</div></CardContent></Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {rows.map((r) => {
            const days = calendarDaysUntil(r.end_date,today);
            const tone = days === null || days <= 30 ? "bg-red-50 text-red-700 border-red-200" : days < 90 ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-blue-50 text-blue-700 border-blue-200";
            return (
              <Card key={r.id} className="border-0 shadow-card">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold break-words">{r.tenant_name || "Tenant"}</div>
                      <div className="text-xs text-muted-foreground break-words">{[r.properties?.address, r.properties?.city].filter(Boolean).join(", ")}</div>
                    </div>
                    <Badge className={`${tone} border`} variant="outline">{days === null ? "Verify date" : days < 0 ? `${-days}d passed` : days === 0 ? "Today" : `${days}d`}</Badge>
                  </div>
                  <div className="text-xs flex items-center gap-1.5 text-muted-foreground"><CalendarDays className="h-3 w-3" />Recorded end: {r.end_date ? new Date(r.end_date + "T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC"}) : "—"}</div>
                  <div className="text-sm">£{Number(r.rent_amount).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2})} / {r.rent_frequency === "weekly" ? "week" : r.rent_frequency === "monthly" ? "month" : "period"}</div>
                  <Button asChild size="sm" variant="outline" className="w-full min-h-11"><Link to="/tenancies/$id" params={{ id: r.id }}>Open tenancy</Link></Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
