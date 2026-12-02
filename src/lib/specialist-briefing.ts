import type { AgencyActionSnapshot } from "./agency-action-centre.ts";

export const BRIEFING_FOCUSES = ["overview", "maintenance", "compliance", "finance", "lettings"] as const;
export type BriefingFocus = typeof BRIEFING_FOCUSES[number];
type Snapshot = AgencyActionSnapshot & {
  generated_at: string;
  open_work_orders: number;
  arrears_total: number;
  active_tenancies: number;
  published_listings: number;
};
type Metric = Exclude<keyof Snapshot, "generated_at">;
type Definition = { label: string; routes: readonly string[]; metrics: readonly Metric[]; instruction: string };
export const BRIEFING_DEFINITIONS: Record<BriefingFocus, Definition> = {
  overview: { label: "Overview", routes: [], metrics: ["urgent_work_orders", "overdue_compliance", "arrears_count", "upcoming_compliance", "open_leads", "viewings_next_7d", "draft_listings"], instruction: "Prioritise recorded portfolio exceptions and human review." },
  maintenance: { label: "Maintenance", routes: ["/work-orders"], metrics: ["open_work_orders", "urgent_work_orders"], instruction: "Suggest reviewing priority and contacting the responsible person. Do not diagnose hazards or dispatch contractors." },
  compliance: { label: "Compliance", routes: ["/compliance"], metrics: ["overdue_compliance", "upcoming_compliance"], instruction: "Review recorded certificate expiry and evidence. Do not determine legal compliance or certify safety." },
  finance: { label: "Rent & finance", routes: ["/arrears"], metrics: ["arrears_count", "arrears_total", "active_tenancies"], instruction: "Review outstanding charge allocations and evidence before contacting tenants. Do not instruct debt collection, transfers or payments." },
  lettings: { label: "Leads & lettings", routes: ["/leads", "/viewings", "/listings"], metrics: ["open_leads", "viewings_next_7d", "draft_listings", "published_listings"], instruction: "Suggest reviewing enquiries, appointments and listing facts. Do not rank people or publish listings." },
};

export function specialistEvidence(snapshot: Snapshot, focus: BriefingFocus) {
  const definition = BRIEFING_DEFINITIONS[focus];
  if (!definition) throw new Error("Unsupported briefing focus");
  const date = Date.parse(snapshot.generated_at);
  if (!Number.isFinite(date)) throw new Error("Invalid snapshot timestamp");
  const metrics: Partial<Record<Metric, number>> = {};
  for (const key of definition.metrics) {
    const value = snapshot[key];
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(key === "arrears_total" ? Math.round(value * 100) : value)) throw new Error("Invalid briefing metric");
    metrics[key] = value;
  }
  // Only explicitly allowed numeric aggregates; no agency/client names, property
  // identifiers, certificate text, addresses, arbitrary notes or chat history.
  return { generated_at: new Date(date).toISOString(), focus, metrics };
}
