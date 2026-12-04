import { useCallback, useEffect, useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { saveComplianceRecord, deleteComplianceRecord } from "@/lib/compliance.functions";
import { recordedExpiryStatus, RECORDED_EXPIRY_LABEL, validateRecordedDates } from "@/lib/expiry-dates";
import { collectPages } from "@/lib/portfolio-summary";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

type Rec = {
  id: string;
  type: string;
  issued_on: string | null;
  expires_on: string | null;
  status: "valid" | "due_soon" | "expired" | "missing";
  reference: string | null;
};

const TYPES = [
  "gas_safety",
  "eicr",
  "epc",
  "pat",
  "fire_risk_assessment",
  "hmo_licence",
  "legionella",
] as const;

const STATUS_TONE: Record<Rec["status"], string> = {
  valid: "bg-success text-success-foreground",
  due_soon: "bg-warning text-warning-foreground",
  expired: "bg-destructive text-destructive-foreground",
  missing: "bg-muted text-muted-foreground",
};

export function PropertyCompliancePanel({ propertyId }: { propertyId: string }) {
  const [rows, setRows] = useState<Rec[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState(false);
  const [saving,setSaving] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);
  const saveRecord = useServerFn(saveComplianceRecord);
  const deleteRecord = useServerFn(deleteComplianceRecord);
  const [editing, setEditing] = useState<{
    id?: string;
    type: string;
    issued_on: string;
    expires_on: string;
    reference: string;
  } | null>(null);

  const load = useCallback(async () => {
    const request = ++version.current;
    setLoading(true); setError(false);
    try {
      const data = await collectPages((from,to) => supabase.from("compliance_records").select("id,type,issued_on,expires_on,status,reference").eq("property_id",propertyId).order("expires_on",{ascending:true,nullsFirst:false}).order("id").range(from,to));
      if (request === version.current) setRows(data);
    } catch {
      if (request === version.current) { setRows([]); setError(true); }
    } finally { if (request === version.current) setLoading(false); }
  }, [propertyId]);
  useEffect(() => { setEditing(null); void load(); return () => { version.current++; }; }, [load]);

  const save = async () => {
    if (!editing || lock.current || loading || error) return;
    lock.current = true; setSaving(true);
    try {
      validateRecordedDates(editing.issued_on,editing.expires_on);
      await saveRecord({data:{id:editing.id,type:editing.type,scope_kind:"property",scope_id:propertyId,issued_on:editing.issued_on || null,expires_on:editing.expires_on || null,reference:editing.reference.trim() || null}});
      toast.success("Certificate saved"); setEditing(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Unable to save certificate."); }
    finally { lock.current = false; setSaving(false); }
  };
  const del = async (id: string) => {
    if (lock.current || !confirm("Delete this record?")) return;
    lock.current = true; setSaving(true);
    try { await deleteRecord({data:{id}}); toast.success("Certificate deleted"); await load(); }
    catch { toast.error("Unable to delete certificate."); }
    finally { lock.current = false; setSaving(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <div className="text-sm text-muted-foreground">{loading || error ? "—" : rows.length} records</div>
        <Button
          size="sm" disabled={loading || error || saving} className="min-h-11"
          onClick={() =>
            setEditing({ type: "gas_safety", issued_on: "", expires_on: "", reference: "" })
          }
        >
          <Plus className="h-3 w-3 mr-1" /> Add record
        </Button>
      </div>
      {loading && <p role="status" className="text-sm text-muted-foreground">Loading certificates…</p>}
      {error && <div role="alert" className="space-y-2"><p className="text-sm">Unable to verify certificate records.</p><Button onClick={() => void load()}>Try again</Button></div>}
      {!loading && !error && rows.length === 0 && (
        <div className="text-sm text-muted-foreground text-center py-6 border border-dashed rounded-md">
          No compliance records for this property yet
        </div>
      )}
      {!loading && !error && rows.map((r) => (
        <Card key={r.id}>
          <CardContent className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-sm capitalize">{r.type.replace(/_/g, " ")}</div>
                <div className="text-xs text-muted-foreground">
                  {r.issued_on && `Issued ${r.issued_on} • `}
                  {r.expires_on ? `Expires ${r.expires_on}` : "No expiry set"}
                  {r.reference && ` • Ref ${r.reference}`}
                </div>
              </div>
            </div>
            <div className="flex gap-1 items-center">
              <Badge className={recordedExpiryStatus(r.expires_on) === "valid" ? STATUS_TONE.missing : STATUS_TONE[recordedExpiryStatus(r.expires_on)]}>{RECORDED_EXPIRY_LABEL[recordedExpiryStatus(r.expires_on)]}</Badge>
              <Button
                size="icon"
                variant="ghost"
                disabled={saving}
                aria-label="Edit certificate"
                onClick={() =>
                  setEditing({
                    id: r.id,
                    type: r.type,
                    issued_on: r.issued_on ?? "",
                    expires_on: r.expires_on ?? "",
                    reference: r.reference ?? "",
                  })
                }
              >
                <span className="text-xs">Edit</span>
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-destructive"
                disabled={saving}
                aria-label="Delete certificate"
                onClick={() => del(r.id)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      <Dialog open={!!editing} onOpenChange={(o) => !o && !saving && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit record" : "Add compliance record"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Label>Type</Label>
                <Select
                  value={editing.type}
                  onValueChange={(v) => setEditing({ ...editing, type: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPES.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Issued on</Label>
                <Input
                  type="date"
                  value={editing.issued_on}
                  onChange={(e) => setEditing({ ...editing, issued_on: e.target.value })}
                />
              </div>
              <div>
                <Label>Expires on</Label>
                <Input
                  type="date"
                  value={editing.expires_on}
                  onChange={(e) => setEditing({ ...editing, expires_on: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Reference</Label>
                <Input
                  value={editing.reference}
                  onChange={(e) => setEditing({ ...editing, reference: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={save} disabled={saving || loading || error}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
