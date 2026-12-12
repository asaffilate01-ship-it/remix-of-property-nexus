import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Building2, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { lookupCouncilArea } from "@/lib/council-area.functions";
import { normalizeUKPostcode, propertyCheckLinks, type CouncilResult } from "@/lib/council-area";

export function PropertyAreaChecks({ postcode }: { postcode?: string | null }) {
  const code = normalizeUKPostcode(postcode ?? "");
  return <AreaChecks key={code ?? "unknown"} postcode={code}/>;
}
function AreaChecks({ postcode }: { postcode: string | null }) {
  const lookup = useServerFn(lookupCouncilArea);
  const [result, setResult] = useState<CouncilResult | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const check = async () => {
    if (!postcode || lock.current) return;
    lock.current = true; setBusy(true); setResult(null);
    try { setResult(await lookup({ data: { postcode } })); }
    catch { setResult({ state: "unavailable" }); }
    finally { lock.current = false; setBusy(false); }
  };
  const area = result?.state === "found" ? result.area : null;
  return <Card><CardContent className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="flex items-center gap-2 font-semibold"><Building2 className="h-5 w-5 text-primary" aria-hidden="true"/> Local authority & property checks</h2>
      <p className="mt-1 text-sm text-muted-foreground">Check the council area and use official sources before committing to a property.</p></div>
      {postcode && <Button variant="outline" className="min-h-11" onClick={() => void check()} disabled={busy}>{busy ? "Checking…" : result ? "Check again" : "Find council"}</Button>}
    </div>
    {!postcode && <p className="text-sm text-muted-foreground">A full published UK postcode is needed for automatic council lookup.</p>}
    {area && result?.state === "found" && <div className="rounded-lg border bg-muted/40 p-3 text-sm" role="status">
      <p className="font-medium">{area.district} · {area.country}</p>
      <p className="mt-1 text-muted-foreground">{[area.postcode, area.county, area.districtCode].filter(Boolean).join(" · ")}</p>
      <p className="mt-1 text-xs text-muted-foreground">Source: Postcodes.io administrative district · checked {new Date(result.checkedAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}. Services may be split across authorities.</p>
    </div>}
    {result && result.state !== "found" && <p role="status" className="text-sm text-muted-foreground">{result.state === "not_found" ? "No current postcode record was found." : "The council lookup is unavailable."} Use the official directory below.</p>}
    <div className="grid gap-2 sm:grid-cols-2">{propertyCheckLinks(area?.country).map(link => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span><span className="block font-medium">{link.label}</span><span className="block text-xs text-muted-foreground">{link.scope}</span></span><ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true"/>
    </a>)}</div>
    <p className="text-xs text-muted-foreground">These are information sources, not a verified title, licence, planning consent, flood survey or council partnership. Verify the exact property and applicable authority independently.</p>
  </CardContent></Card>;
}
