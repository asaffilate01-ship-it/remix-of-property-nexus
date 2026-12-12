import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Inbox, Mail, Phone, Search, GripVertical, Clock, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { normalizeContactNumber } from "@/lib/contact-links";

const stages = ["new","contacted","qualified","viewing_booked","offer","closed_won","closed_lost"] as const;
type Stage = typeof stages[number];
type Lead = { id: string; name: string; email: string | null; phone: string | null; message: string | null; status: Stage; created_at: string; listing_id: string | null; source: string | null };
const LABEL: Record<Stage, string> = { new: "New", contacted: "Contacted", qualified: "Qualified", viewing_booked: "Viewing", offer: "Offer", closed_won: "Won", closed_lost: "Lost" };
const PAGE_SIZE = 100;
function hoursWaiting(lead: Lead) { return Math.max(0, (Date.now() - new Date(lead.created_at).getTime()) / 36e5); }
export const Route = createFileRoute("/_authenticated/leads")({
  head: () => ({ meta: [{ title: "Leads — Gabley" }] }),
  component: LeadsRoute,
});
function LeadsRoute() {
  const { user, role } = Route.useRouteContext();
  return <LeadsPage key={user.id + ":" + role} account={user.id + ":" + role}/>;
}
function LeadsPage({ account }: { account: string }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [source, setSource] = useState("all");
  const [stage, setStage] = useState("all");
  const [page, setPage] = useState(0);
  const [drag, setDrag] = useState<string | null>(null);
  const locks = useRef(new Set<string>());
  const [pending, setPending] = useState<string[]>([]);
  const query = useQuery({
    queryKey: ["leads", account, source, stage, page],
    queryFn: async () => {
      let request = supabase.from("leads").select("id,name,email,phone,message,status,created_at,listing_id,source", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false });
      if (source !== "all") request = request.eq("source", source);
      if (stage !== "all" && stages.some(s => s === stage)) request = request.eq("status", stage as Stage);
      const { data, count, error } = await request.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error || count === null) throw new Error("Unable to load the authorised lead page.");
      return { rows: (data ?? []) as Lead[], count };
    }, retry: false,
  });
  const rows = query.isError ? [] : query.data?.rows ?? [];
  const move = async (lead: Lead, status: Stage) => {
    if (status === lead.status || locks.current.has(lead.id)) return;
    locks.current.add(lead.id); setPending([...locks.current]);
    try {
      const { data, error } = await supabase.from("leads").update({ status }).eq("id", lead.id).eq("status", lead.status).select("id,status").maybeSingle();
      if (error || data?.id !== lead.id || data.status !== status) throw new Error("Update not confirmed");
      toast.success("Lead status saved");
    } catch { toast.error("Lead status could not be confirmed. Refresh and retry."); }
    finally {
      await qc.invalidateQueries({ queryKey: ["leads", account] });
      await qc.invalidateQueries({ queryKey: ["lead", account, lead.id] });
      locks.current.delete(lead.id); setPending([...locks.current]);
    }
  };
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter(row => !term || [row.name, row.email, row.phone, row.message, row.source].some(value => value?.toLowerCase().includes(term)));
  }, [rows, q]);
  const overdue = rows.filter(row => row.status === "new" && hoursWaiting(row) > 24).length;
  const count = query.data?.count ?? 0;
  const visibleStages = stages.filter(s => stage === "all" || stage === s);
  return <div className="space-y-5 p-4 sm:p-6">
    <PageHeader title="Leads" description="Review and progress enquiries from your authorised CRM records."/>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true"/><Input aria-label="Search this page of leads" value={q} onChange={event => setQ(event.target.value)} placeholder="Search this page…" className="min-h-11 pl-9"/></div>
      <select aria-label="Filter lead source" className="min-h-11 rounded-md border bg-background px-3 text-sm" value={source} onChange={event => { setSource(event.target.value); setPage(0); }}>
        <option value="all">All sources</option><option value="callback">Callback requests</option><option value="website_contact">Website / partnerships</option><option value="valuation">Valuation enquiries</option>
      </select>
      <select aria-label="Filter stage" className="min-h-11 rounded-md border bg-background px-3 text-sm" value={stage} onChange={event => { setStage(event.target.value); setPage(0); }}>
        <option value="all">All stages</option>{stages.map(s => <option key={s} value={s}>{LABEL[s]}</option>)}
      </select>
      <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCcw className="mr-2 h-4 w-4" aria-hidden="true"/>Refresh</Button>
    </div>
    {query.isError ? <Card role="alert"><CardContent className="space-y-3 p-5"><p>Could not load your leads. No records are being shown.</p><Button onClick={() => void query.refetch()}>Retry</Button></CardContent></Card>
    : query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading authorised leads…</p>
    : <>
      <div className="flex flex-wrap items-center gap-2"><Badge variant="outline"><Clock className="mr-1 h-3 w-3"/>{count} matching records</Badge><Badge variant="outline">{filtered.length} shown on this page</Badge>{overdue > 0 && <Badge variant="destructive">{overdue} overdue on this page</Badge>}</div>
      {filtered.length === 0 ? <Card><CardContent className="space-y-2 p-8 text-center"><Inbox className="mx-auto h-9 w-9 text-muted-foreground"/><p className="font-medium">No matching leads on this page</p><p className="text-sm text-muted-foreground">Try another filter or page.</p></CardContent></Card>
      : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {visibleStages.map(s => <section key={s} className="min-w-0 space-y-3 rounded-lg bg-muted/30 p-3"
          onDragOver={event => event.preventDefault()} onDrop={() => { const lead = rows.find(r => r.id === drag); setDrag(null); if (lead) void move(lead, s); }}>
          <h2 className="flex items-center justify-between text-sm font-semibold">{LABEL[s]}<span className="text-xs text-muted-foreground">{filtered.filter(r => r.status === s).length}</span></h2>
          {filtered.filter(r => r.status === s).map(lead => {
            const phone = normalizeContactNumber(lead.phone);
            const saving = pending.includes(lead.id);
            return <Card key={lead.id} draggable={!saving} onDragStart={() => setDrag(lead.id)} onDragEnd={() => setDrag(null)}>
              <CardContent className="space-y-3 p-3">
                <div className="flex items-start gap-2"><GripVertical className="mt-1 hidden h-4 w-4 shrink-0 text-muted-foreground md:block" aria-hidden="true"/><div className="min-w-0 flex-1">
                  <Link to="/leads/$id" params={{ id: lead.id }} className="block break-words font-medium hover:underline">{lead.name}</Link>
                  <p className="text-xs text-muted-foreground">{new Date(lead.created_at).toLocaleDateString("en-GB", { timeZone: "Europe/London" })} · {lead.source?.replace(/_/g, " ") ?? "Unspecified source"}</p>
                </div></div>
                {lead.message && <p className="line-clamp-3 break-words text-xs text-muted-foreground">{lead.message}</p>}
                <div className="flex items-center gap-2">{lead.email && <Button asChild variant="outline" size="icon" className="min-h-11 min-w-11"><a href={"mailto:" + lead.email} aria-label="Email lead"><Mail className="h-4 w-4"/></a></Button>}{phone && <Button asChild variant="outline" size="icon" className="min-h-11 min-w-11"><a href={"tel:" + phone} aria-label="Call lead"><Phone className="h-4 w-4"/></a></Button>}{lead.status === "new" && <span className="text-xs text-muted-foreground">{Math.round(hoursWaiting(lead))}h waiting</span>}</div>
                <label className="block text-xs font-medium">Move to stage<select aria-label={"Move lead " + lead.name + " to stage"} value={lead.status} disabled={saving} onChange={event => { const value = event.target.value; if (stages.some(s => s === value)) void move(lead, value as Stage); }} className="mt-1 block min-h-11 w-full rounded-md border bg-background px-2 text-sm">{stages.map(option => <option key={option} value={option}>{LABEL[option]}</option>)}</select></label>
              </CardContent>
            </Card>;
          })}
          {!filtered.some(r => r.status === s) && <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">No leads in this stage on this page</p>}
        </section>)}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage(p => p - 1)}>Previous</Button><span className="text-sm text-muted-foreground">Page {page + 1} of {Math.max(1, Math.ceil(count / PAGE_SIZE))}</span><Button variant="outline" disabled={(page + 1) * PAGE_SIZE >= count || query.isFetching} onClick={() => setPage(p => p + 1)}>Next</Button></div>
    </>}
  </div>;
}
