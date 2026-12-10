import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { CONTACT_TOPICS, CONTACT_TOPIC_LABELS, PARTNER_PATHWAYS, isContactTopic } from "@/lib/contact-topics";
import { PublicHeader } from "@/components/PublicHeader";
import { PublicFooter } from "@/components/PublicFooter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Mail, Phone, MapPin, MessageSquare, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { submitContactEnquiry } from "@/lib/public.functions";
import { siteUrl } from "@/lib/site-url";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Gabley" },
      { name: "description", content: "Talk to our team about a free trial, a migration from your current CRM, or a tailored demo for your agency or portfolio." },
      { property: "og:title", content: "Contact Gabley" },
      { property: "og:url", content: siteUrl("/contact") },
    ],
    links: [{ rel: "canonical", href: siteUrl("/contact") }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", topic: "demo", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    if (!form.name.trim() || !form.email.trim() || form.message.trim().length < 10 || !isContactTopic(form.topic)) return toast.error("Enter your name, email and a message of at least 10 characters.");
    sending.current = true;
    setBusy(true);
    try {
      await submitContactEnquiry({ data: {
        name: form.name,
        email: form.email,
        phone: form.phone || undefined,
        company: form.company || undefined,
        topic: form.topic,
        message: form.message,
        website: form.website,
      } });
      toast.success("Your enquiry has been recorded. Our team can review your request.");
      setForm({ name: "", email: "", phone: "", company: "", topic: "demo", message: "", website: "" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not send message");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="flex-1">
        <section className="border-b">
          <div className="container mx-auto px-4 py-16 md:py-20 max-w-3xl">
            <div className="text-xs font-semibold tracking-widest text-accent uppercase mb-3">Contact</div>
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">Talk to us.</h1>
            <p className="text-lg text-muted-foreground">Book a demo, ask about migrations, or discuss a professional partnership.</p>
          </div>
        </section>

        <section id="partnerships" className="border-b bg-muted/20">
          <div className="container mx-auto space-y-5 px-4 py-10 sm:py-14">
            <div className="max-w-2xl"><h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Partner with Gabley</h2><p className="mt-2 text-sm text-muted-foreground">Register interest in a professional partnership. These are onboarding discussions, not active integrations or referral agreements.</p></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{PARTNER_PATHWAYS.map(pathway => <Card key={pathway.topic}><CardContent className="flex h-full flex-col gap-3 p-5"><h3 className="font-semibold">{pathway.title}</h3><p className="flex-1 text-sm text-muted-foreground">{pathway.description}</p><Button asChild variant="outline" className="min-h-11"><a href="#contact-form" onClick={() => setForm(old => ({ ...old, topic: pathway.topic }))}>Discuss partnership</a></Button></CardContent></Card>)}</div>
          </div>
        </section>
        <section className="border-b">
          <div className="container mx-auto px-4 py-16 grid lg:grid-cols-[1fr_1.4fr] gap-10">
            <aside className="space-y-5">
              <Card><CardContent className="p-6 flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-accent/10 grid place-items-center shrink-0"><Mail className="h-5 w-5 text-accent" /></div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Email</div>
                  <a className="font-semibold hover:text-accent" href="mailto:hello@gabley.co.uk">hello@gabley.co.uk</a>
                  <div className="text-sm text-muted-foreground mt-1">Sales, support and general queries.</div>
                </div>
              </CardContent></Card>
              <Card><CardContent className="p-6 flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-accent/10 grid place-items-center shrink-0"><Phone className="h-5 w-5 text-accent" /></div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Phone</div>
                  <a className="font-semibold hover:text-accent" href="tel:+442045771234">+44 20 4577 1234</a>
                  <div className="text-sm text-muted-foreground mt-1">Mon–Fri, 9am to 6pm GMT.</div>
                </div>
              </CardContent></Card>
              <Card><CardContent className="p-6 flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-accent/10 grid place-items-center shrink-0"><MapPin className="h-5 w-5 text-accent" /></div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Office</div>
                  <div className="font-semibold">London · Manchester</div>
                  <div className="text-sm text-muted-foreground mt-1">Visits by appointment.</div>
                </div>
              </CardContent></Card>
            </aside>

            <Card>
              <CardContent className="p-7">
                <form id="contact-form" className="grid scroll-mt-24 sm:grid-cols-2 gap-4" onSubmit={submit}>
                  <div className="absolute -left-[10000px]" aria-hidden="true">
                    <Label htmlFor="contact-website">Website</Label>
                    <Input id="contact-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                  </div>
                  <div className="sm:col-span-2"><Label>Your name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                  <div><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                  <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                  <div><Label>Company</Label><Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
                  <div><Label>I'd like</Label>
                    <Select value={form.topic} disabled={busy} onValueChange={(v) => { if (isContactTopic(v)) setForm({ ...form, topic: v }); }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CONTACT_TOPICS.map(topic => <SelectItem key={topic} value={topic}>{CONTACT_TOPIC_LABELS[topic]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2"><Label>Message *</Label><Textarea rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Tell us a bit about your agency or portfolio." /></div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                    <Button type="submit" size="lg" disabled={busy}>
                      {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                      {busy ? "Sending…" : "Send message"}
                    </Button>
                    <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" /> Please do not include client documents, financial details or housing applicant records.</span>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        </section>

        <section>
          <div className="container mx-auto px-4 py-14 text-center text-sm text-muted-foreground">
            Looking for something else? See <Link to="/pricing" className="text-accent font-medium hover:underline">pricing</Link>, our <Link to="/about" className="text-accent font-medium hover:underline">story</Link>, or browse the <Link to="/marketplace" className="text-accent font-medium hover:underline">marketplace</Link>.
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
