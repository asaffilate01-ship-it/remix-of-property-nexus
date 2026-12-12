import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reviewCraftvaroReference } from "@/lib/craftvaro-reference.functions";
import { toast } from "sonner";

export function CraftvaroReferenceReview({ id, version, busy }: { id: string; version: string; busy: boolean }) {
  const review = useServerFn(reviewCraftvaroReference);
  const [pending, setPending] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [error, setError] = useState(false);
  async function prepare() {
    setPending(true); setError(false); setReference(null);
    try {
      const result = await review({ data: { id, version } });
      setReference(JSON.stringify(result.reference, null, 2));
    } catch { setError(true); }
    finally { setPending(false); }
  }
  return <Card><CardContent className="space-y-3 p-4">
    <div><h2 className="font-semibold">Craftvaro integration review</h2>
      <p className="text-sm text-muted-foreground">Prepare a verified reference for this repair. This preview does not send data, request quotes, book a contractor or approve dispatch.</p></div>
    <Button type="button" variant="outline" className="min-h-11" disabled={busy || pending} onClick={() => void prepare()}>{pending ? "Checking access…" : "Prepare reference"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">Reference unavailable. Check the work order, permissions and property association, then refresh.</p>}
    {reference && !busy && <div className="space-y-2">
      <pre aria-label="Reviewed reference" className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{reference}</pre>
      <p className="text-xs text-muted-foreground">Internal identifiers only. Share only with an authorised integration operator.</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(reference); toast.success("Reference copied — nothing sent"); }
        catch { toast.error("Clipboard unavailable; select the reference manually."); }
      }}>Copy reference</Button><Button variant="ghost" className="min-h-11" type="button" onClick={() => setReference(null)}>Discard</Button></div>
    </div>}
  </CardContent></Card>;
}
