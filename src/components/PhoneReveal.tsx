import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Phone, MessageCircle, PhoneCall, Mail, Copy } from "lucide-react";
import { toast } from "sonner";
import { submitCallbackRequest } from "@/lib/public.functions";
import { CALLBACK_TIMES, normalizeContactNumber, whatsappContactUrl, type CallbackTime } from "@/lib/contact-links";

type Props = {
  phone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  agencyName?: string | null;
  context?: string;
  callbackTarget?: { kind: "listing"; listingId: string } | { kind: "agency"; slug: string };
};

export function PhoneReveal({ phone, email, whatsapp, agencyName, context, callbackTarget }: Props) {
  const [revealed, setRevealed] = useState(false);
  const [callbackOpen, setCallbackOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [form, setForm] = useState({ name: "", phone: "", time: "morning" as CallbackTime, message: context ?? "" });
  const requestCallback = useServerFn(submitCallbackRequest);
  const directPhone = normalizeContactNumber(phone);
  const wa = whatsappContactUrl(whatsapp ?? phone, context ?? "Hi, I'd like to enquire about a property listed on Gabley.");

  if (!directPhone && !email && !wa && !callbackTarget) return null;

  const copy = async () => {
    if (!directPhone) return;
    try {
      await navigator.clipboard.writeText(directPhone);
      toast.success("Number copied");
    } catch {
      toast.error("Could not copy the number. You can select it manually.");
    }
  };

  const submitCallback = async () => {
    if (!callbackTarget || sending.current) return;
    const number = normalizeContactNumber(form.phone);
    if (!form.name.trim() || !number) {
      toast.error("Enter your name and a valid telephone number.");
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const response = await requestCallback({ data: { target: callbackTarget, name: form.name.trim(), phone: number, time: form.time, message: form.message } });
      if (!response.ok) throw new Error("Callback request not saved.");
      toast.success("Callback request saved for the agent. A response time is not guaranteed.");
      setCallbackOpen(false);
      setForm({ name: "", phone: "", time: "morning", message: context ?? "" });
    } catch {
      toast.error("Could not save your callback request. Check your connection and try again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {directPhone && (
        <button type="button" onClick={() => setRevealed(true)} aria-expanded={revealed}
          className="w-full min-h-11 rounded-lg border bg-card hover:border-primary/40 hover:bg-primary/5 transition-colors p-3 flex items-center justify-between gap-3"
          aria-label={revealed ? "Agency phone number" : "Show agency phone number"}>
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0"><Phone className="h-4 w-4" aria-hidden="true" /></span>
            <span className="text-left min-w-0">
              <span className="block text-xs text-muted-foreground">Direct agency number</span>
              <span className="block font-mono font-semibold tracking-tight">{revealed ? directPhone : "•••• ••• •••"}</span>
            </span>
          </div>
          {!revealed && <span className="text-xs font-medium text-primary shrink-0">Show</span>}
        </button>
      )}

      {revealed && directPhone && (
        <div className="flex gap-2">
          <Button asChild className="flex-1 min-h-11">
            <a href={"tel:" + directPhone}><PhoneCall className="h-4 w-4 mr-2" /> Call now</a>
          </Button>
          <Button variant="outline" size="icon" className="min-h-11 min-w-11" onClick={copy} aria-label="Copy telephone number"><Copy className="h-4 w-4" /></Button>
        </div>
      )}

      {(wa || callbackTarget) && <div className={wa && callbackTarget ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
        {wa && <Button asChild variant="outline" className="min-h-11">
          <a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 mr-1.5 text-[#168543]" /> WhatsApp</a>
        </Button>}
        {callbackTarget && <Button variant="outline" className="min-h-11" onClick={() => setCallbackOpen(true)}>
          <Phone className="h-4 w-4 mr-1.5" /> Callback
        </Button>}
      </div>}

      {email && <Button asChild variant="ghost" className="w-full min-h-11 text-muted-foreground">
        <a href={"mailto:" + email}><Mail className="h-4 w-4 mr-1.5" /> Email instead</a>
      </Button>}

      {callbackTarget && <Dialog open={callbackOpen} onOpenChange={(open) => { if (!sending.current) setCallbackOpen(open); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request a callback{agencyName ? " from " + agencyName : ""}</DialogTitle></DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); void submitCallback(); }} className="space-y-3">
            <div><Label htmlFor="callback-name">Your name</Label><Input id="callback-name" autoComplete="name" required maxLength={199} disabled={busy} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
            <div><Label htmlFor="callback-phone">Phone number</Label><Input id="callback-phone" type="tel" autoComplete="tel" required maxLength={49} disabled={busy} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>
            <fieldset>
              <legend className="text-sm font-medium">Preferred time (UK)</legend>
              <div className="grid grid-cols-3 gap-2 mt-1.5">
                {CALLBACK_TIMES.map((time) => <button key={time} type="button" disabled={busy} aria-pressed={form.time === time} onClick={() => setForm({ ...form, time })}
                  className={"min-h-11 text-xs px-2 py-2 rounded-md border capitalize transition-colors " + (form.time === time ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}>{time}</button>)}
              </div>
            </fieldset>
            <div><Label htmlFor="callback-message">Message (optional)</Label><Textarea id="callback-message" rows={3} maxLength={4000} disabled={busy} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></div>
            <p className="text-xs text-muted-foreground">Your details are sent to the relevant agent to respond to your request. This is not consent to marketing.</p>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setCallbackOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Request callback"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
