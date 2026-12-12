import { useState } from "react";
import { ExternalLink, Search, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { INTEGRATION_REGISTER, filterIntegrationRegister } from "@/lib/integration-register";

export function IntegrationReadiness() {
  const [query, setQuery] = useState("");
  const items = filterIntegrationRegister(query);
  return <Card><CardContent className="space-y-3 p-4 sm:p-6">
    <details>
      <summary className="min-h-11 cursor-pointer font-semibold">Integration readiness & connection requirements</summary>
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">Implementation inventory, not a live connection monitor. Agency settings and secret presence do not prove provider acceptance. No provider is activated from this register.</p>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1 text-sm sm:max-w-sm">
          <span className="font-medium">Find an integration</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden="true"/>
            <Input value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} placeholder="Provider, capability or requirement" className="min-h-11 pl-9"/>
          </span>
        </label>
        {query && <Button type="button" variant="outline" className="min-h-11 gap-1" onClick={()=>setQuery("")}><X className="h-4 w-4" aria-hidden="true"/>Clear</Button>}
      </div>
      <p role="status" className="mb-3 text-xs text-muted-foreground">{items.length} of {INTEGRATION_REGISTER.length} integration entries. Live connections are not verified here.</p>
      {items.length === 0 && <p className="rounded-lg border p-4 text-sm">No matching integration. Try another provider or capability.</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(item => <article key={item.title} className="min-w-0 space-y-2 rounded-lg border bg-card p-4">
        <h3 className="font-semibold">{item.title}</h3><p className="text-xs font-medium text-muted-foreground">{item.status}</p>
        <p className="text-sm leading-relaxed">{item.requirements}</p>
        {"link" in item && <a href={item.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm underline">Official source <ExternalLink className="h-3 w-3" aria-hidden="true"/></a>}
      </article>)}</div>
    </details>
  </CardContent></Card>;
}
