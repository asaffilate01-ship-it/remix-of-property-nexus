import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { updateWorkOrderState } from "@/lib/work-order-state.functions";
import { allowedWorkOrderStatuses, canManageWorkOrders, WORK_ORDER_STATUSES } from "@/lib/work-order-state";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Wrench, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { MAINTENANCE_REVIEW_FILTERS, REVIEW_AGE_HOURS, maintenanceReview, maintenanceReviewSummary, matchesMaintenanceReview, compareMaintenanceJobs, maintenanceReviewLabels, parseLocalAppointment, parseMaintenanceCost, type MaintenanceReviewFilter } from "@/lib/maintenance-review";
import { collectPages } from "@/lib/portfolio-summary";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_authenticated/work-orders")({
  head: () => ({ meta: [{ title: "Work orders — Gabley" }] }),
  component: WorkOrdersPage,
});

type Property = { id: string; agency_id: string | null; address: string | null; city: string | null };
type WorkOrderStatus = Database["public"]["Tables"]["work_orders"]["Row"]["status"];
type WorkOrder = {
  id: string; title: string; description: string | null; status: WorkOrderStatus; priority: string;
  contact_id: string | null; created_at: string;
  category: string | null; property_id: string | null; scheduled_for: string | null;
  estimated_cost: number | null; actual_cost: number | null; completed_at: string | null; updated_at: string;
};

const empty = { title: "", description: "", status: "open" as WorkOrderStatus, priority: "medium" as Database["public"]["Enums"]["work_order_priority"], category: "", property_id: "", scheduled_for: "", estimated_cost: "" };

function WorkOrdersPage() {
  const { user, role } = Route.useRouteContext();
  return <WorkOrdersWorkspace key={user.id + ":" + role} />;
}

function WorkOrdersWorkspace() {
  const { role, user } = Route.useRouteContext();
  const canCreate = canManageWorkOrders(role);
  const updateState = useServerFn(updateWorkOrderState);
  const [rows, setRows] = useState<WorkOrder[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [updating, setUpdating] = useState(false);
  const writeLock = useRef(false);
  const loadVersion = useRef(0);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState<MaintenanceReviewFilter>("all");
  const [search, setSearch] = useState("");
  const [reviewTime, setReviewTime] = useState(0);

  const load = async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadError(false);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || auth.user?.id !== user.id) throw new Error("Session unavailable");
      const [w, p] = await Promise.all([
        collectPages((from, to) => supabase.from("work_orders").select("id,title,description,status,priority,category,property_id,contact_id,scheduled_for,estimated_cost,actual_cost,completed_at,updated_at,created_at").order("created_at", { ascending: false }).order("id").range(from, to)),
        collectPages((from, to) => supabase.from("properties").select("id, agency_id, address, city").order("id").range(from, to)),
      ]);
      if (version !== loadVersion.current) return;
      setRows(w as WorkOrder[]);
      setReviewTime(Date.now());
      setProperties(p as Property[]);
    } catch {
      if (version !== loadVersion.current) return;
      setRows([]);
      setProperties([]);
      setLoadError(true);
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  };
  useEffect(() => { void load(); return () => { loadVersion.current++; }; }, [user.id]);

  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const summary = useMemo(() => maintenanceReviewSummary(rows,reviewTime), [rows,reviewTime]);
  const filtered = useMemo(() => {
    const term=search.trim().toLocaleLowerCase("en-GB");
    return rows.filter(r=>{
      if(statusFilter!=="all"&&r.status!==statusFilter)return false;
      if(!matchesMaintenanceReview(r,reviewFilter,reviewTime))return false;
      const p=r.property_id?propById.get(r.property_id):null;
      return !term||[r.title,r.category,p?.address,p?.city].filter(Boolean).join(" ").toLocaleLowerCase("en-GB").includes(term);
    }).sort((a,b)=>compareMaintenanceJobs(a,b,reviewTime));
  },[rows,statusFilter,reviewFilter,reviewTime,search,propById]);

  const save = async () => {
    if (writeLock.current || loading || loadError || !canCreate) return;
    if (!form.title.trim() || form.title.trim().length > 200) return toast.error("Enter a title of 1–200 characters.");
    let cost:number|null;
    let schedule:string|null;
    try { cost=parseMaintenanceCost(form.estimated_cost); schedule=parseLocalAppointment(form.scheduled_for); }
    catch(e){return toast.error(e instanceof Error?e.message:"Check appointment and cost.");}
    if(form.description.length>4000||form.category.length>120)return toast.error("Check the description and category length.");
    writeLock.current = true;
    setSaving(true);
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || u.user?.id !== user.id) throw new Error("Session unavailable");
      const property = form.property_id ? propById.get(form.property_id) : null;
      if (form.property_id && !property?.agency_id) {
        toast.error("Choose a property linked to an agency.");
        return;
      }
      let agencyId = property?.agency_id ?? null;
      if (!agencyId) {
        const [owned, memberships] = await Promise.all([
          supabase.from("agencies").select("id").eq("owner_id", user.id).limit(2),
          supabase.from("agency_members").select("agency_id").eq("user_id", user.id).limit(2),
        ]);
        if (owned.error || memberships.error) throw new Error("Agency lookup failed");
        const ids = [...new Set([...(owned.data ?? []).map(row => row.id), ...(memberships.data ?? []).map(row => row.agency_id)])];
        if (ids.length !== 1) {
          toast.error("Choose a property to identify the correct agency.");
          return;
        }
        agencyId = ids[0];
      }
      const member=await supabase.rpc("is_agency_member",{_agency:agencyId,_user:user.id});
      if(member.error||member.data!==true)throw new Error("Agency membership unavailable");
      const payload: Database["public"]["Tables"]["work_orders"]["Insert"] = {
        agency_id: agencyId,
        title: form.title.trim(),
        description: form.description.trim() || null,
        status: form.status, priority: form.priority,
        category: form.category.trim() || null,
        property_id: form.property_id || null,
        scheduled_for: schedule,
        estimated_cost: cost,
        reported_by: user.id,
      };
      const { data: created, error } = await supabase.from("work_orders").insert(payload).select("id").maybeSingle();
      if (error || !created) throw new Error("Work order creation unavailable");
      toast.success("Work order created");
      setOpen(false); setForm(empty);
      await load();
    } catch {
      toast.error("Work order could not be created. Check your access and try again.");
    } finally {
      writeLock.current = false;
      setSaving(false);
    }
  };

  const setStatus = async (id: string, status: string) => {
    if (writeLock.current || loading || loadError) return;
    const current = rows.find(row => row.id === id);
    if (!current || current.status === status || !allowedWorkOrderStatuses(role, current.status).includes(status as WorkOrderStatus)) return;
    writeLock.current = true;
    setUpdating(true);
    try {
      await updateState({ data: { id, version: current.updated_at, status: status as WorkOrderStatus } });
      toast.success("Work order updated");
      await load();
    } catch {
      toast.error("Work order changed or could not be updated. Refreshing the list.");
      await load();
    } finally {
      writeLock.current = false;
      setUpdating(false);
    }
  };

  const statusColor = (s: string) =>
    s === "completed" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
    s === "in_progress" ? "bg-blue-50 text-blue-700 border-blue-200" :
    s === "cancelled" ? "bg-gray-50 text-gray-600 border-gray-200" :
    "bg-amber-50 text-amber-700 border-amber-200";

  const priColor = (p: string) =>
    p === "emergency" ? "bg-red-50 text-red-700 border-red-200" :
    p === "high" ? "bg-orange-50 text-orange-700 border-orange-200" :
    "bg-gray-50 text-gray-600 border-gray-200";

  return (
    <div className="space-y-6">
      <PageHeader title="Work orders" description="Repair and maintenance jobs across your portfolio." actions={
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={loading||saving||updating} className="min-h-11" onClick={()=>void load()}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh</Button>{canCreate ? <Button disabled={loading || loadError || saving || updating} className="min-h-11" onClick={() => { setForm(empty); setOpen(true); }}><Plus className="mr-2 h-4 w-4" /> New work order</Button> : role === "tenant" ? <Button asChild className="min-h-11"><Link to="/portal/tenant">Report a repair</Link></Button> : null}</div>
      } />

      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Open work",value:summary.active,filter:"active"},
          {label:"Needs review",value:summary.attention,filter:"attention"},
          {label:"Unassigned",value:summary.unassigned,filter:"unassigned"},
          {label:"Recorded appointment passed",value:summary.pastAppointment,filter:"past_appointment"},
        ].map(tile=><button key={tile.label} type="button" disabled={loading||loadError} onClick={()=>{setStatusFilter("all");setReviewFilter(tile.filter as MaintenanceReviewFilter);setSearch("");}} aria-pressed={reviewFilter===tile.filter&&statusFilter==="all"&&!search} className="rounded-xl border bg-card p-4 text-left shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><span className="text-xs text-muted-foreground">{tile.label}</span><span className="block text-2xl font-semibold tabular-nums">{loading||loadError?"—":tile.value}</span></button>)}
      </div>
      <p className="text-xs text-muted-foreground">Review prompts use recorded priority, assignment and appointment data. Age thresholds: emergency {REVIEW_AGE_HOURS.emergency}h, high {REVIEW_AGE_HOURS.high}h, medium {REVIEW_AGE_HOURS.medium}h, low {REVIEW_AGE_HOURS.low}h. They are not legal or agreed response deadlines. A past appointment is not proof of a missed visit.</p>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="work-order-search">Find work</Label><Input id="work-order-search" className="min-h-11" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Title, category or property"/></div><div><Label>Review queue</Label><Select value={reviewFilter} onValueChange={v=>setReviewFilter(v as MaintenanceReviewFilter)}><SelectTrigger aria-label="Review queue" className="min-h-11"><SelectValue/></SelectTrigger><SelectContent>{MAINTENANCE_REVIEW_FILTERS.map(v=><SelectItem key={v} value={v}>{v==="active"?"Open work":v==="past_appointment"?"Recorded appointment passed":v==="attention"?"Needs review":v==="ageing"?"Age threshold reached":v.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select></div></div>
      <div className="flex flex-wrap gap-2">
        {["all", ...WORK_ORDER_STATUSES].map((s) => (
          <Button key={s} variant={statusFilter === s ? "default" : "outline"} size="sm" className="min-h-11" disabled={loading || loadError} aria-pressed={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s.replace("_"," ")} {s !== "all" && !loading && !loadError && <span className="ml-1 opacity-60">({rows.filter(r => r.status === s).length})</span>}
          </Button>
        ))}
      </div>

      {loading ? (
        <div role="status" aria-label="Loading work orders" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{Array.from({ length: 6 }).map((_, i) => <Card key={i} className="motion-safe:animate-pulse"><CardContent className="p-5 h-32" /></Card>)}</div>
      ) : loadError ? (
        <Card role="alert"><CardContent className="p-6 space-y-3"><h2 className="font-semibold">Unable to verify work orders</h2><p className="text-sm text-muted-foreground">The list is unavailable rather than empty. Please retry.</p><Button onClick={() => void load()}>Try again</Button></CardContent></Card>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent"><CardContent className="p-12 text-center text-muted-foreground"><Wrench className="mx-auto h-10 w-10 mb-3 opacity-40" /><div>{rows.length === 0 ? "No work orders yet." : "No matching work orders."}</div></CardContent></Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((w) => {
            const review=maintenanceReview(w,reviewTime);
            const labels=maintenanceReviewLabels(review);
            const prop = w.property_id ? propById.get(w.property_id) : null;
            return (
              <Card key={w.id} className="border-0 shadow-card">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to="/work-orders/$id" params={{ id: w.id }} className="font-semibold hover:underline break-words flex items-center gap-1">{w.title} <ExternalLink className="h-3 w-3 opacity-60" /></Link>
                      {prop && <div className="text-xs text-muted-foreground break-words">{[prop.address, prop.city].filter(Boolean).join(", ")}</div>}
                    </div>
                    <Badge className={`${priColor(w.priority)} border`} variant="outline">{w.priority}</Badge>
                  </div>
                  {labels.length>0&&<div className="flex flex-wrap gap-1.5">{labels.map(label=><Badge key={label} variant={review.urgent&&label==="High-priority review"?"destructive":"outline"} className="whitespace-normal">{label}</Badge>)}</div>}
                  {w.description && <p className="text-xs text-muted-foreground line-clamp-2">{w.description}</p>}
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {w.category && <Badge variant="secondary" className="font-normal">{w.category}</Badge>}
                    {w.estimated_cost !== null ? <Badge variant="secondary" className="font-normal">Est. £{Number(w.estimated_cost).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2})}</Badge> : null}
                    {w.scheduled_for && <Badge variant="secondary" className="font-normal">{new Date(w.scheduled_for).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time"}</Badge>}
                  </div>
                  <div className="pt-1 border-t">
                    <Select disabled={updating || saving || allowedWorkOrderStatuses(role, w.status).length === 1} value={w.status} onValueChange={(val) => setStatus(w.id, val)}>
                      <SelectTrigger aria-label={`Status of ${w.title}`} className={`min-h-11 text-xs ${statusColor(w.status)}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{allowedWorkOrderStatuses(role, w.status).map((s) => <SelectItem key={s} value={s}>{s.replace("_"," ")}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={v=>{if(!saving)setOpen(v);}}>
        <DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>New work order</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label>Title *</Label><Input maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><Label>Category</Label><Input maxLength={120} placeholder="plumbing, electrical…" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div><Label>Priority</Label>
              <Select value={form.priority} onValueChange={(val) => setForm({ ...form, priority: val as Database["public"]["Enums"]["work_order_priority"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{["low","medium","high","emergency"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2"><Label>Property</Label>
              <Select value={form.property_id} onValueChange={(val) => setForm({ ...form, property_id: val })}>
                <SelectTrigger><SelectValue placeholder="(none)" /></SelectTrigger>
                <SelectContent>{properties.map((p) => <SelectItem key={p.id} value={p.id}>{[p.address, p.city].filter(Boolean).join(", ")}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Appointment (device local time)</Label><Input type="datetime-local" value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} /></div>
            <div><Label>Est. cost (£)</Label><Input type="number" min={0} step="0.01" placeholder="Not recorded" value={form.estimated_cost} onChange={(e) => setForm({ ...form, estimated_cost: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Description</Label><Textarea rows={3} maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={save} disabled={saving || updating || loading || loadError} className="min-h-11">{saving ? "Saving…" : "Create"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
