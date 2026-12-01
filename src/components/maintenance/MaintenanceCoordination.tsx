import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, MessageSquare, UserRound, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { assignMaintenanceContact, getMaintenanceCoordination, postMaintenanceNote } from "@/lib/maintenance-coordination.functions";
import { toast } from "sonner";

const UNASSIGNED = "__unassigned__";

export function MaintenanceCoordination({ id, userId, version }: { id: string; userId: string; version: string }) {
  const qc = useQueryClient();
  const read = useServerFn(getMaintenanceCoordination);
  const assign = useServerFn(assignMaintenanceContact);
  const post = useServerFn(postMaintenanceNote);
  const key = ["maintenance-coordination", userId, id] as const;
  const query = useQuery({
    queryKey: [...key, version],
    queryFn: () => read({ data: { id } }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [selection, setSelection] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [note, setNote] = useState("");
  const noteAttempt = useRef<{ id: string; text: string } | null>(null);
  const lock = useRef(false);
  const assignment = useMutation({
    mutationFn: (input: { contactId: string | null; version: string; acknowledgeInsurance: boolean }) =>
      assign({ data: { id, ...input } }),
    onSuccess: async (result) => {
      setSelection(null);
      setAcknowledged(false);
      if (result.changed) toast.success("Assignment updated.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["work-order", userId, id] }),
        qc.invalidateQueries({ queryKey: key }),
        qc.invalidateQueries({ queryKey: ["work-orders"] }),
      ]);
    },
    onError: async () => {
      toast.error("Assignment could not be confirmed. Check the latest record and try again.");
      await Promise.all([qc.invalidateQueries({ queryKey: ["work-order", userId, id] }), qc.invalidateQueries({ queryKey: key })]);
    },
    onSettled: () => { lock.current = false; },
  });
  const notes = useMutation({
    mutationFn: (input: { noteId: string; note: string }) => post({ data: { id, ...input } }),
    onSuccess: async () => {
      noteAttempt.current = null;
      setNote("");
      toast.success("Update added to the work order.");
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: () => toast.error("Unable to confirm the note. Your draft is retained; retry to check the same submission."),
    onSettled: () => { lock.current = false; },
  });

  const data = query.data;
  const busy = assignment.isPending || notes.isPending || query.isFetching;
  const selected = selection ?? data?.currentContactId ?? UNASSIGNED;
  const contact = data?.contacts.find(item => item.id === selected);
  const currentValue = data?.currentContactId ?? UNASSIGNED;
  const stale = !!data && data.version !== version;
  const canSave = !!data && data.canAssign && !stale && selected !== currentValue &&
    (selected === UNASSIGNED || (!!contact &&
      (contact.eligibility === "eligible" || (contact.eligibility === "insurance_unknown" && acknowledged))));

  function saveAssignment() {
    if (!data || busy || lock.current || !canSave) return;
    lock.current = true;
    assignment.mutate({
      contactId: selected === UNASSIGNED ? null : selected,
      version: data.version,
      acknowledgeInsurance: acknowledged,
    });
  }

  function submitNote() {
    const trimmed = note.trim();
    if (!trimmed || trimmed.length > 2000 || busy || lock.current || !data || stale) return;
    if (noteAttempt.current?.text !== trimmed) noteAttempt.current = { id: crypto.randomUUID(), text: trimmed };
    lock.current = true;
    notes.mutate({ noteId: noteAttempt.current.id, note: trimmed });
  }

  if (query.isPending) return <Card><CardContent className="p-5 text-sm text-muted-foreground" role="status">Loading repair coordination…</CardContent></Card>;
  if (query.isError || !data) return (
    <Card><CardContent className="p-5 space-y-3" role="alert">
      <h2 className="font-semibold">Repair coordination unavailable</h2>
      <p className="text-sm text-muted-foreground">Unable to verify the shared history or contact access.</p>
      <Button variant="outline" onClick={() => void query.refetch()}>Try again</Button>
    </CardContent></Card>
  );

  return (
    <div className="space-y-4">
      {stale && <Card><CardContent role="status" className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>This work order has changed. Refresh before making changes.</span>
        <Button variant="outline" onClick={() => { void qc.invalidateQueries({ queryKey: ["work-order", userId, id] }); void query.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
      </CardContent></Card>}
      {data.canAssign && (
        <Card className="border-border/70">
          <CardContent className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-3"><UserRound className="h-5 w-5 text-primary" aria-hidden="true" /><div><h2 className="font-semibold">Assign contractor</h2><p className="text-xs text-muted-foreground">Choose an active maintenance contact from this agency. Assignment does not send a work instruction or approve a quote.</p></div></div>
            <div className="space-y-2">
              <label htmlFor="maintenance-contact" className="text-sm font-medium">Responsible contact</label>
              <Select value={selected} disabled={busy || stale} onValueChange={v => { setSelection(v); setAcknowledged(false); }}>
                <SelectTrigger id="maintenance-contact" className="min-h-11 w-full"><SelectValue placeholder="Choose contractor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                  {data.currentContactId && !data.contacts.some(c => c.id === data.currentContactId) && <SelectItem value={data.currentContactId} disabled>Current contact — unavailable</SelectItem>}
                  {data.contacts.map(c => <SelectItem key={c.id} value={c.id} disabled={c.eligibility === "unavailable" || c.eligibility === "insurance_expired"}>{c.full_name}{c.company_name ? " · " + c.company_name : ""} — {c.contact_type.replace(/_/g, " ")}{c.eligibility === "insurance_expired" ? " (insurance expired)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              {data.contactsLimited && <p className="text-xs text-muted-foreground">Showing up to 200 active contacts.</p>}
              {data.contacts.length === 0 && <p className="text-sm text-muted-foreground">No active maintenance contacts are available in this agency.</p>}
              {contact?.insurance_expires_at && <p className="text-xs text-muted-foreground">Recorded insurance expiry: {contact.insurance_expires_at}. Verify the actual coverage and qualifications before instructing work.</p>}
              {contact?.eligibility === "insurance_unknown" && selected !== currentValue && <label className="flex items-start gap-2 text-sm"><Checkbox checked={acknowledged} disabled={busy} onCheckedChange={v => setAcknowledged(v === true)} /><span>Insurance is not verified. I will check the evidence before instructing work.</span></label>}
            </div>
            <Button className="min-h-11" onClick={saveAssignment} disabled={busy || !canSave}>{assignment.isPending ? "Saving…" : "Save assignment"}</Button>
          </CardContent>
        </Card>
      )}
      <Card className="border-border/70">
        <CardContent className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-3"><MessageSquare aria-hidden="true" className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Shared repair history</h2><p className="text-xs text-muted-foreground">Updates visible to authorised participants.</p></div></div>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void query.refetch()}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" /> Refresh</Button>
          </div>
          <div className="space-y-2">
            <label htmlFor="maintenance-note" className="text-sm font-medium">Add a shared update</label>
            <Textarea id="maintenance-note" rows={3} maxLength={2000} value={note} disabled={notes.isPending || stale} onChange={e => setNote(e.target.value)} placeholder="Record an appointment, progress or information relevant to this repair." />
            <p className="text-xs text-muted-foreground">Do not include private internal notes, payment details or unrelated personal information. {note.length}/2000 characters.</p>
            <Button className="min-h-11" disabled={busy || stale || !note.trim()} onClick={submitNote}>{notes.isPending ? "Posting…" : "Post update"}</Button>
          </div>
          {data.updates.length === 0 ? <p className="text-sm text-muted-foreground border-t pt-4">No shared updates yet.</p> : (
            <div className="border-t pt-4 space-y-3">
              {data.historyLimited && <p className="text-xs text-muted-foreground">Showing the latest 100 updates.</p>}
              {data.updates.map(update => <div key={update.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /><span>{new Date(update.created_at).toLocaleString("en-GB")}</span><span>· {update.mine ? "You" : "Participant"}</span>{update.status_change && <span>· {update.status_change.replace(/_/g, " ")}</span>}</div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{update.note}</p>
              </div>)}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
