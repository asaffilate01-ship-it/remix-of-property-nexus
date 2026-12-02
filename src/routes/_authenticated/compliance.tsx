import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useRef } from "react";
import { collectPages } from "@/lib/portfolio-summary";
import { currentLondonDate } from "@/lib/tenant-rent";
import { recordedExpiryStatus, RECORDED_EXPIRY_LABEL, validateRecordedDates } from "@/lib/expiry-dates";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Trash2, ShieldCheck, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_authenticated/compliance")({
  head: () => ({ meta: [{ title: "Compliance — Gabley" }] }),
  component: ComplianceRoute,
});

type Rule = {
  type: string;
  label: string;
  scope: string;
  renewal_months: number | null;
  description: string | null;
  authority: string | null;
};
type Property = { id: string; address: string | null; city: string | null };
type Record = {
  id: string;
  type: string;
  issued_on: string | null;
  expires_on: string | null;
  status: string;
  reference: string | null;
  notes: string | null;
  property_id: string | null;
  document_url: string | null;
};

const empty = {
  type: "",
  issued_on: "",
  expires_on: "",
  reference: "",
  notes: "",
  property_id: "",
};

function ComplianceRoute() {
  const { user, role } = Route.useRouteContext();
  return <CompliancePage key={JSON.stringify([user.id, role])} canManage={["admin", "agent", "landlord"].includes(role)} />;
}

function CompliancePage({ canManage }: { canManage: boolean }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [records, setRecords] = useState<Record[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("all");
  const lock = useRef(false);
  const version = useRef(0);

  const load = async () => {
    const request = ++version.current;
    setLoading(true);
    setError(false);
    try {
      const [r,c,p] = await Promise.all([
        collectPages((from,to) => supabase.from("compliance_rules").select("*").order("label").order("type").range(from,to)),
        collectPages((from,to) => supabase.from("compliance_records").select("*").order("expires_on",{ascending:true,nullsFirst:false}).order("id").range(from,to)),
        collectPages((from,to) => supabase.from("properties").select("id,address,city").order("id").range(from,to)),
      ]);
      if (request !== version.current) return;
      setRules(r);
      setRecords(c);
      setProperties(p);
    } catch {
      if (request !== version.current) return;
      setRules([]); setRecords([]); setProperties([]); setError(true);
    } finally { if (request === version.current) setLoading(false); }
  };
  useEffect(() => { void load(); return () => { version.current++; }; }, []);

  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const ruleByType = useMemo(() => new Map(rules.map((r) => [r.type, r])), [rules]);

  const today = currentLondonDate();
  const stats = {
    total: records.length,
    expired: records.filter(record => recordedExpiryStatus(record.expires_on,today) === "expired").length,
    soon: records.filter(record => recordedExpiryStatus(record.expires_on,today) === "due_soon").length,
    missing: records.filter(record => recordedExpiryStatus(record.expires_on,today) === "missing").length,
  };
  const filtered = records.filter(record => filter === "all" || recordedExpiryStatus(record.expires_on,today) === filter);

  const save = async () => {
    if (!canManage || lock.current || loading || error) return;
    if (!rules.some(rule => rule.type === form.type && rule.scope === "property") || !properties.some(p => p.id === form.property_id)) return toast.error("Select a property certificate type and property.");
    lock.current = true; setSaving(true);
    try {
      validateRecordedDates(form.issued_on,form.expires_on);
      const payload = {
        type: form.type as never, property_id: form.property_id,
        issued_on: form.issued_on || null, expires_on: form.expires_on || null,
        status: recordedExpiryStatus(form.expires_on), reference: form.reference.trim() || null, notes: form.notes.trim() || null,
      };
      const { data, error: writeError } = await supabase.from("compliance_records").insert(payload).select("id").maybeSingle();
      if (writeError || !data) throw new Error("Certificate could not be saved.");
      toast.success("Record added"); setOpen(false); setForm(empty); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Unable to save certificate."); }
    finally { lock.current = false; setSaving(false); }
  };

  const remove = async (record: Record) => {
    if (!canManage || lock.current || !confirm("Delete this recorded certificate?")) return;
    lock.current = true; setSaving(true);
    try {
      const { data, error: writeError } = await supabase.from("compliance_records").delete().eq("id", record.id).select("id").maybeSingle();
      if (writeError || !data) throw new Error("Certificate could not be deleted.");
      toast.success("Record deleted"); await load();
    } catch { toast.error("Unable to delete the record."); }
    finally { lock.current = false; setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance"
        description="Review recorded certificate dates and supporting evidence. Date status is not a legal compliance determination."
        actions={
          <><Button variant="outline" className="min-h-11" disabled={loading || saving} onClick={() => void load()}>Refresh</Button>{canManage && <Button disabled={loading || error || saving} className="min-h-11"
            onClick={() => {
              setForm(empty);
              setOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> Add certificate
          </Button>}</>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total records", value: stats.total, color: "text-foreground" },
          { label: "Past recorded expiry", value: stats.expired, color: "text-red-600" },
          { label: "Due within 30 days", value: stats.soon, color: "text-amber-600" },
          { label: "Expiry missing", value: stats.missing, color: "text-muted-foreground" },
        ].map((s) => (
          <Card key={s.label} className="border-0 shadow-card">
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{s.label}</div>
              <div className={`text-2xl font-bold ${s.color}`}>{loading || error ? "—" : s.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div role="group" aria-label="Filter recorded expiry status" className="flex flex-wrap gap-2">{[["all","All"],["expired","Past expiry"],["due_soon","Due within 30 days"],["missing","Missing expiry"],["valid","Later"]].map(([value,label]) => <Button key={value} type="button" size="sm" className="min-h-11" variant={filter === value ? "default" : "outline"} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</Button>)}</div>
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} className="motion-safe:animate-pulse">
              <CardContent className="p-4 h-16" />
            </Card>
          ))}
        </div>
      ) : error ? <Card role="alert"><CardContent className="p-6 space-y-3"><p>Unable to verify certificate records.</p><Button onClick={() => void load()}>Try again</Button></CardContent></Card> : filtered.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent">
          <CardContent className="p-12 text-center text-muted-foreground">
            <ShieldCheck className="mx-auto h-10 w-10 mb-3 opacity-40" />
            <div>{records.length ? "No records match this filter." : "No certificate records are available."}</div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 shadow-card">
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full min-w-[660px] text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left p-3">Type</th>
                  <th className="text-left p-3">Property</th>
                  <th className="text-left p-3">Issued</th>
                  <th className="text-left p-3">Expires</th>
                  <th className="text-left p-3">Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const prop = r.property_id ? propById.get(r.property_id) : null;
                  const rule = ruleByType.get(r.type);
                  const expiry = recordedExpiryStatus(r.expires_on,today);
                  const isExpired = expiry === "expired";
                  const isSoon = expiry === "due_soon";
                  return (
                    <tr key={r.id} className="border-b hover:bg-muted/30">
                      <td className="p-3">
                        <div className="font-medium">{rule?.label ?? r.type}</div>
                        {r.reference && (
                          <div className="text-xs text-muted-foreground">{r.reference}</div>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {prop ? [prop.address, prop.city].filter(Boolean).join(", ") : "—"}
                      </td>
                      <td className="p-3 text-xs">
                        {r.issued_on ? new Date(r.issued_on + "T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC"}) : "—"}
                      </td>
                      <td className="p-3 text-xs">
                        {r.expires_on ? new Date(r.expires_on + "T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC"}) : "—"}
                      </td>
                      <td className="p-3">
                        {isExpired ? (
                          <Badge
                            className="bg-red-50 text-red-700 border-red-200 border"
                            variant="outline"
                          >
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            Past expiry
                          </Badge>
                        ) : isSoon ? (
                          <Badge
                            className="bg-amber-50 text-amber-700 border-amber-200 border"
                            variant="outline"
                          >
                            Due soon
                          </Badge>
                        ) : (
                          <Badge
                            className="bg-muted text-muted-foreground border"
                            variant="outline"
                          >
                            {RECORDED_EXPIRY_LABEL[expiry]}
                          </Badge>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {canManage && <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive h-11 w-11"
                          aria-label="Delete certificate record"
                          disabled={saving}
                          onClick={() => void remove(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Dialog open={open && canManage} onOpenChange={value => { if (!saving) setOpen(value); }}>
        <DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add certificate</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Type *</Label>
              <Select value={form.type} onValueChange={(val) => setForm({ ...form, type: val })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {rules.filter(r => r.scope === "property").map((r) => (
                    <SelectItem key={r.type} value={r.type}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Recorded expiry status</Label><p className="text-sm text-muted-foreground">{RECORDED_EXPIRY_LABEL[recordedExpiryStatus(form.expires_on,today)]}</p></div>
            <div className="sm:col-span-2">
              <Label>Property *</Label>
              <Select
                value={form.property_id}
                onValueChange={(val) => setForm({ ...form, property_id: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {properties.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {[p.address, p.city].filter(Boolean).join(", ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Issued on</Label>
              <Input
                type="date"
                value={form.issued_on}
                onChange={(e) => setForm({ ...form, issued_on: e.target.value })}
              />
            </div>
            <div>
              <Label>Expires on</Label>
              <Input
                type="date"
                value={form.expires_on}
                onChange={(e) => setForm({ ...form, expires_on: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Reference</Label>
              <Input
                value={form.reference}
                onChange={(e) => setForm({ ...form, reference: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Notes</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
