import { ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { INTEGRATION_REGISTER } from "@/lib/integration-register";
export function IntegrationReadiness() {
  return <Card><CardContent className="p-4 sm:p-6">
    <details>
      <summary className="min-h-11 cursor-pointer font-semibold">Integration readiness & connection requirements</summary>
      <p className="mb-4 text-sm text-muted-foreground">Implementation inventory, not a live connection monitor. Agency settings and secret presence do not prove provider acceptance. No provider is activated from this register.</p>
      <div className="grid gap-3 md:grid-cols-2">{INTEGRATION_REGISTER.map(item => <div key={item.title} className="rounded-lg border p-3">
        <h3 className="font-medium">{item.title}</h3><p className="mt-1 text-xs font-medium text-muted-foreground">{item.status}</p>
        <p className="mt-2 text-sm">{item.requirements}</p>
        {"link" in item && <a href={item.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm underline">Official source <ExternalLink className="h-3 w-3" aria-hidden="true"/></a>}
      </div>)}</div>
    </details>
  </CardContent></Card>;
}
