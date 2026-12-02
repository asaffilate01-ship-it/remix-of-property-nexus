import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowRight, RefreshCw, Sparkles, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BRIEFING_FOCUSES, BRIEFING_DEFINITIONS, type BriefingFocus } from "@/lib/specialist-briefing";
import { agencyActions } from "@/lib/agency-action-centre";
import { askCopilot, getCopilotSnapshot } from "@/lib/copilot.functions";

export function AgencyActionCentre({ userId }: { userId: string }) {
  const getSnapshot = useServerFn(getCopilotSnapshot);
  const ask = useServerFn(askCopilot);
  const [focus, setFocus] = useState<BriefingFocus>("overview");
  const query = useQuery({
    queryKey: ["agency-action-centre", userId],
    queryFn: async () => (await getSnapshot({})).snapshot,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const briefing = useMutation({
    mutationFn: async (selected: BriefingFocus) => ask({ data: { focus: selected, history: [] } }),
  });
  const snapshot = query.data;
  const definition = BRIEFING_DEFINITIONS[focus];
  const actions = snapshot ? agencyActions(snapshot).filter(action => focus === "overview" || definition.routes.includes(action.route)) : [];
  return (
    <Card className="overflow-hidden border-border/70 bg-card shadow-card">
      <CardContent className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> Read-only agency intelligence
            </div>
            <h2 className="mt-2 text-xl font-semibold tracking-tight">Today's priorities</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">Review recorded repairs, certificates, rent and pipeline activity. Nothing is changed automatically.</p>
          </div>
          <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={query.isFetching || briefing.isPending} onClick={() => { briefing.reset(); void query.refetch(); }}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
          </Button>
        </div>
        {query.isError ? (
          <p role="alert" className="rounded-lg border p-4 text-sm">Unable to verify agency priorities. Check your agency access and retry.</p>
        ) : !snapshot ? (
          <p role="status" className="text-sm text-muted-foreground">Verifying the latest agency records…</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Agency: {snapshot.agency_name} · Snapshot {new Date(snapshot.generated_at).toLocaleString("en-GB")}</p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Specialist focus">
              {BRIEFING_FOCUSES.map(value => <Button key={value} type="button" variant={value === focus ? "default" : "outline"} aria-pressed={value === focus} disabled={briefing.isPending} className="min-h-11 whitespace-normal text-xs sm:text-sm" onClick={() => { setFocus(value); briefing.reset(); }}>{BRIEFING_DEFINITIONS[value].label}</Button>)}
            </div>
            {actions.length === 0 ? (
              <p className="rounded-lg border p-4 text-sm">No priorities were detected for this focus in the available records. This does not certify that there are no outstanding obligations.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {actions.map(action => (
                  <Link key={action.title} to={action.route} className="group flex min-h-24 items-start justify-between gap-3 rounded-xl border p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <div className="min-w-0 space-y-1">
                      <Badge variant={action.priority === "high" ? "destructive" : "outline"}>{action.priority === "high" ? "Priority review" : "Review"}</Badge>
                      <h3 className="font-medium">{action.title}</h3>
                      <p className="text-xs text-muted-foreground">{action.detail}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xl font-semibold tabular-nums">{action.count}</div>
                      <ArrowRight aria-hidden="true" className="ml-auto mt-2 h-4 w-4 text-muted-foreground group-hover:text-primary" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-medium">Optional AI briefing</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Sends only the selected aggregate metrics and snapshot time to the configured AI provider on request. No client names, addresses or certificate text. May incur provider charges.</p>
                </div>
                <Button type="button" className="min-h-11 gap-2" variant="outline" disabled={briefing.isPending || query.isFetching} onClick={() => briefing.mutate(focus)}>
                  <Sparkles aria-hidden="true" className="h-4 w-4" /> {briefing.isPending ? "Preparing…" : "Generate specialist briefing"}
                </Button>
              </div>
              {briefing.isError && <p role="alert" className="text-sm text-muted-foreground">AI briefing unavailable. The verified action cards remain usable.</p>}
              {briefing.isSuccess && briefing.data.focus === focus && <div className="space-y-2 rounded-lg border p-4"><p className="text-xs text-muted-foreground">AI-generated suggestion · {definition.label} · {new Date(briefing.data.snapshot.generated_at).toLocaleString("en-GB")} · Review before acting.</p><p className="whitespace-pre-wrap break-words text-sm">{briefing.data.answer}</p></div>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
