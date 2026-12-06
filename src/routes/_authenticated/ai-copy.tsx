import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkles, Loader2, Save, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { generateListingCopy, listMyListings, saveReviewedListingCopy } from "@/lib/ai-copy.functions";
import { canReviewListingDraft, type ListingDraft } from "@/lib/listing-draft";

export const Route = createFileRoute("/_authenticated/ai-copy")({
  head: () => ({ meta: [{ title: "AI listing copy — Gabley" }] }),
  component: AiCopyPage,
});

type Listing = { id: string; title: string | null; address: string | null };
type Draft = ListingDraft & { listingId: string; version: string };
const TONES = [
  { v: "professional", l: "Professional" },
  { v: "warm", l: "Warm and inviting" },
  { v: "luxury", l: "Premium / luxury" },
  { v: "concise", l: "Concise" },
] as const;

function AiCopyPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [selected, setSelected] = useState("");
  const [tone, setTone] = useState<(typeof TONES)[number]["v"]>("professional");
  const [features, setFeatures] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Draft | null>(null);
  const [edited, setEdited] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const generate = useServerFn(generateListingCopy);
  const loadListings = useServerFn(listMyListings);
  const save = useServerFn(saveReviewedListingCopy);
  const busy = loading || saving;

  useEffect(() => {
    let active = true;
    setListLoading(true);
    setListError(false);
    void loadListings().then(({ listings: rows }) => {
      if (active) setListings(rows);
    }).catch(() => {
      if (active) { setListings([]); setListError(true); }
    }).finally(() => { if (active) setListLoading(false); });
    return () => { active = false; };
  }, [loadListings, reload]);

  const listing = useMemo(() => listings.find((l) => l.id === selected) ?? null, [listings, selected]);
  const changeListing = (id: string) => {
    setSelected(id);
    setFeatures("");
    setResult(null);
    setEdited("");
    setReviewed(false);
  };

  const handleGenerate = async () => {
    if (!listing || busy) return;
    setLoading(true);
    setReviewed(false);
    setResult(null);
    setEdited("");
    try {
      const out = await generate({ data: { features: features || undefined, tone, listing_id: listing.id } });
      if (out.listingId !== listing.id) throw new Error("Draft does not match the selected listing.");
      setResult(out);
      setEdited(out.long);
      toast.success("Draft generated. Review facts before saving.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to generate copy.");
    } finally {
      setLoading(false);
    }
  };

  const saveBack = async () => {
    if (!result || busy || !reviewed || !canReviewListingDraft(selected, result, edited)) return;
    setSaving(true);
    try {
      await save({ data: { listingId: result.listingId, version: result.version, description: edited, reviewed: true } });
      setResult(null);
      setEdited("");
      setReviewed(false);
      toast.success("Reviewed description saved to listing.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save listing copy.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="AI listing studio" description="Create property descriptions, social captions and highlights. Nothing is published by generation alone." />
      <Card className="border-0 shadow-card">
        <CardContent className="p-5 space-y-4">
          {listError && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm"><AlertCircle className="h-4 w-4" /> Unable to load your agency listings. <Button variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>Retry</Button></div>}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="ai-listing" className="text-sm font-medium">Property listing</label>
              <Select value={selected} onValueChange={changeListing} disabled={busy || listLoading || listError || listings.length === 0}>
                <SelectTrigger id="ai-listing"><SelectValue placeholder={listLoading ? "Loading listings…" : "Choose a listing…"} /></SelectTrigger>
                <SelectContent>{listings.map((l) => <SelectItem key={l.id} value={l.id}>{l.title || l.address || l.id.slice(0, 8)}</SelectItem>)}</SelectContent>
              </Select>
              {!listLoading && !listError && listings.length === 0 && <p className="text-xs text-muted-foreground">No accessible agency listings.</p>}
              {listings.length === 100 && <p className="text-xs text-muted-foreground">Showing the latest 100 agency listings.</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ai-tone" className="text-sm font-medium">Writing tone</label>
              <Select value={tone} disabled={busy} onValueChange={(v) => setTone(v as typeof tone)}>
                <SelectTrigger id="ai-tone"><SelectValue /></SelectTrigger>
                <SelectContent>{TONES.map((s) => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ai-features" className="text-sm font-medium">Additional verified features (optional)</label>
            <Textarea id="ai-features" rows={3} maxLength={2000} value={features} disabled={busy} onChange={(e) => setFeatures(e.target.value)} placeholder="For example, a south-facing garden or EV charger, if verified." />
            <p className="text-xs text-muted-foreground">{features.length}/2000 characters. Only include property details you can substantiate.</p>
          </div>
          <div className="flex justify-end">
            <Button onClick={handleGenerate} disabled={!listing || busy || listError || listLoading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              {loading ? "Generating…" : "Generate draft"}
            </Button>
          </div>
        </CardContent>
      </Card>
      {result && result.listingId === selected && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card className="border-0 shadow-card">
            <CardContent className="p-5 space-y-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">AI-generated suggestions · not saved</p>
              <div><div className="font-bold mb-1">Headline</div><div className="text-muted-foreground">{result.headline}</div></div>
              <div><div className="font-bold mb-1">Short summary</div><div className="text-muted-foreground">{result.short}</div></div>
              <div><div className="font-bold mb-1">Highlights</div><ul className="list-disc pl-5 text-muted-foreground space-y-1">{result.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul></div>
              <div><div className="font-bold mb-1">Social caption</div><div className="text-muted-foreground">{result.caption}</div></div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-card">
            <CardContent className="p-5 space-y-3">
              <label htmlFor="ai-description" className="text-sm font-bold">Review and edit description</label>
              <Textarea id="ai-description" rows={14} maxLength={6000} value={edited} disabled={busy} onChange={(e) => { setEdited(e.target.value); setReviewed(false); }} />
              <p className="text-xs text-muted-foreground">{edited.length}/6000 characters. Saving updates the listing description only, including any existing publication of that listing.</p>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={reviewed} disabled={busy} onCheckedChange={(v) => setReviewed(v === true)} />
                <span>I have checked the description against the property's verified facts and approve this update.</span>
              </label>
              <div className="flex justify-end">
                <Button onClick={saveBack} disabled={busy || !reviewed || !canReviewListingDraft(selected, result, edited)}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{saving ? "Saving…" : "Save reviewed description"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
