import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { updateWorkOrderState } from "@/lib/work-order-state.functions";
import { MaintenancePlanning } from "@/components/maintenance/MaintenancePlanning";
import { maintenanceReview, maintenanceReviewLabels } from "@/lib/maintenance-review";
import { MaintenanceCoordination } from "@/components/maintenance/MaintenanceCoordination";
import { CraftvaroReferenceReview } from "@/components/maintenance/CraftvaroReferenceReview";
import { ContractorVisitLinks } from "@/components/maintenance/ContractorVisitLinks";
import { allowedWorkOrderStatuses, canManageWorkOrders, WORK_ORDER_PRIORITIES, type WorkOrderStatus, type WorkOrderPriority } from "@/lib/work-order-state";
import { roleCanAccessPath } from "@/lib/route-access";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Wrench, Home, Calendar, Banknote, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/work-orders/$id")({
  ssr: false,
  head: () => ({ meta: [{ title: "Work order — Gabley" }] }),
  component: WorkOrderDetail,
  errorComponent: ({ reset }) => (
    <div className="p-6 space-y-3">
      <p className="text-sm text-destructive">Unable to load work order. Please retry.</p>
      <Button size="sm" onClick={reset}>Retry</Button>
    </div>
  ),
  notFoundComponent: () => <div className="p-6">Work order not found.</div>,
});

function WorkOrderDetail() {
  const { id } = Route.useParams();
  const { role, user } = Route.useRouteContext();
  const qc = useQueryClient();
  const updateState = useServerFn(updateWorkOrderState);
  const queryKey = ["work-order", user.id, id] as const;

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || auth.user?.id !== user.id) throw new Error("Session unavailable");
      const { data, error } = await supabase
        .from("work_orders")
        .select("*, properties(id, title, address, city), contacts(id, full_name, email, phone)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const update = useMutation({
    mutationFn: async (patch: { status?: WorkOrderStatus; priority?: WorkOrderPriority }) => {
      if (!data || isFetching) throw new Error("Work order unavailable");
      return updateState({ data: { id, version: data.updated_at, ...patch } });
    },
    onSuccess: async (result) => {
      if (result.changed) toast.success("Work order updated");
      await qc.invalidateQueries({ queryKey });
      await Promise.all([qc.invalidateQueries({ queryKey: ["work-orders"] }), qc.invalidateQueries({ queryKey: ["agency-diary", user.id] }), qc.invalidateQueries({ queryKey: ["maintenance-expenditure", user.id] }), qc.invalidateQueries({ queryKey: ["portfolio-report", user.id] })]);
    },
    onError: async () => {
      toast.error("Unable to update this work order. Refreshing the latest details.");
      await qc.invalidateQueries({ queryKey });
    },
  });

  if (isLoading) return <div role="status" className="text-sm text-muted-foreground">Loading work order…</div>;
  if (isError) return <div role="alert" className="space-y-3"><BackLink /><p>Unable to verify work order details.</p><Button onClick={() => void refetch()}>Retry</Button></div>;
  if (!data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p className="text-sm text-muted-foreground">Work order not found.</p>
      </div>
    );
  }

  const review = maintenanceReview(data, Date.now());
  const labels = maintenanceReviewLabels(review);
  const statuses = allowedWorkOrderStatuses(role, data.status);
  const busy = update.isPending || isFetching;
  const property = (data as { properties?: { id: string; title: string; address: string | null; city: string | null } | null }).properties;
  const contact = (data as { contacts?: { id: string; full_name: string; email: string | null; phone: string | null } | null }).contacts;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <BackLink />
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight flex items-start gap-2 break-words">
            <Wrench className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" /> <span className="min-w-0 break-words">{data.title}</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Created {data.created_at ? format(new Date(data.created_at), "d MMM yyyy") : ""}
            {data.category && <> · <span className="capitalize">{data.category}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select disabled={busy || !canManageWorkOrders(role)} value={data.priority} onValueChange={(v) => update.mutate({ priority: v as WorkOrderPriority })}>
            <SelectTrigger aria-label="Work order priority" className="w-32 min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {WORK_ORDER_PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select disabled={busy || statuses.length === 1} value={data.status} onValueChange={(v) => update.mutate({ status: v as WorkOrderStatus })}>
            <SelectTrigger aria-label="Work order status" className="w-40 min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {statuses.map((s) => <SelectItem key={s} value={s} className="capitalize">{s.replace(/_/g, " ")}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {labels.length>0&&<Card><CardContent className="space-y-2 p-4"><h2 className="font-semibold">Operational review</h2><div className="flex flex-wrap gap-2">{labels.map(label=><Badge key={label} variant={review.urgent&&label==="High-priority review"?"destructive":"outline"}>{label}</Badge>)}</div><p className="text-xs text-muted-foreground">Recorded data only. Review prompts are not agreed or statutory deadlines, and a past appointment does not confirm a missed visit.</p></CardContent></Card>}
      {data.description && (
        <Card>
          <CardContent className="p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2">Description</p>
            <p className="text-sm whitespace-pre-wrap break-words">{data.description}</p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {property && (
          <Card>
            <CardContent className="p-5 space-y-2">
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Property</p>
              <div className="flex items-start gap-2">
                <Home className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">{property.title}</p>
                  <p className="text-xs text-muted-foreground break-words">{property.address}{property.city ? `, ${property.city}` : ""}</p>
                </div>
              </div>
              {roleCanAccessPath(role, "/properties") && <Link to="/properties" search={{record:property.id}} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                <ExternalLink className="h-3 w-3" /> Open property
              </Link>}
            </CardContent>
          </Card>
        )}
        {contact && (
          <Card>
            <CardContent className="p-5 space-y-2">
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Contact</p>
              <p className="text-sm font-medium">{contact.full_name}</p>
              {contact.email && <a href={`mailto:${contact.email}`} className="block text-xs text-muted-foreground hover:text-primary">{contact.email}</a>}
              {contact.phone && <a href={`tel:${contact.phone}`} className="block text-xs text-muted-foreground hover:text-primary">{contact.phone}</a>}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        {data.scheduled_for && (
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" /> Scheduled {new Date(data.scheduled_for).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time"}
          </span>
        )}
        {data.completed_at && <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> Completed {new Date(data.completed_at).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time"}</span>}
        {data.estimated_cost != null && (
          <span className="inline-flex items-center gap-1.5">
            <Banknote className="h-3.5 w-3.5" /> Est. £{Number(data.estimated_cost).toLocaleString()}
          </span>
        )}
        <Badge variant="secondary" className="capitalize">{data.priority}</Badge>
        <Badge variant="outline" className="capitalize">{data.status.replace(/_/g, " ")}</Badge>
      </div>
      {canManageWorkOrders(role)&&<MaintenancePlanning key={user.id+":"+id+":"+data.updated_at} order={data} userId={user.id} canManage={true} busy={busy}/>}
      <MaintenanceCoordination key={user.id + ":" + id} id={id} userId={user.id} version={data.updated_at} />
      {canManageWorkOrders(role) && data.property_id && data.status !== "completed" && data.status !== "cancelled" && data.priority !== "emergency" && <CraftvaroReferenceReview key={user.id+":"+id+":"+data.updated_at} id={id} version={data.updated_at} busy={busy} />}
      {canManageWorkOrders(role)&&<ContractorVisitLinks key={user.id+":"+id} id={id} userId={user.id} version={data.updated_at}/>}

    </div>
  );
}

function BackLink() {
  return (
    <Link to="/work-orders" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-3.5 w-3.5" /> Back to work orders
    </Link>
  );
}
