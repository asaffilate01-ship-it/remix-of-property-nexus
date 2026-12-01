// Server-only context builder + model call for the Gabley AI Copilot.
import { currentLondonDate, rentChargeOutstandingMinor } from "./tenant-rent";
import { collectPages } from "./portfolio-summary";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type CopilotMessage = { role: "user" | "assistant"; content: string };

export type CopilotContext = {
  agency_name: string | null;
  generated_at: string;
  urgent_work_orders: number;
  overdue_compliance: number;
  upcoming_compliance: number;
  properties: number;
  active_tenancies: number;
  published_listings: number;
  draft_listings: number;
  open_leads: number;
  open_work_orders: number;
  arrears_count: number;
  arrears_total: number;
  compliance_expiring_30d: Array<{ type: string; property: string | null; expires_on: string }>;
  viewings_next_7d: number;
};

const money = (n: number) => `£${(n ?? 0).toLocaleString("en-GB")}`;

export async function buildCopilotContext(supabase: SupabaseClient<Database>, userId: string): Promise<CopilotContext> {
  // No service-role access. Require the actual agency operator and a single
  // unambiguous workspace rather than treating public listings as agency stock.
  const [profile, owned, memberships] = await Promise.all([
    supabase.from("profiles").select("primary_role").eq("id", userId).maybeSingle(),
    supabase.from("agencies").select("id").eq("owner_id", userId).limit(2),
    supabase.from("agency_members").select("agency_id").eq("user_id", userId).limit(2),
  ]);
  if (profile.error || owned.error || memberships.error || profile.data?.primary_role !== "agent") {
    throw new Error("Agency operator access required.");
  }
  const ids = [...new Set([...(owned.data ?? []).map(row => row.id), ...(memberships.data ?? []).map(row => row.agency_id)])];
  if (ids.length !== 1) throw new Error("A single authorised agency is required.");
  const agencyId = ids[0];
  const agency = await supabase.from("agencies").select("name").eq("id", agencyId).single();
  if (agency.error || !agency.data) throw new Error("Agency unavailable.");

  const now = new Date();
  const in30 = currentLondonDate(new Date(now.getTime() + 30 * 86400000));
  const in7 = new Date(now.getTime() + 7 * 86400000).toISOString();
  const today = currentLondonDate(now);
  const checked = (result: { count: number | null; error: unknown }) => {
    if (result.error || result.count == null) throw new Error("Unable to verify portfolio metrics.");
    return result.count;
  };
  const base = { count: "exact" as const, head: true };
  const [
    properties, activeTenancies, published, drafts, leads, workOrders, urgent,
    viewings, overdueCompliance, upcomingCompliance, rentRows,
  ] = await Promise.all([
    supabase.from("properties").select("id", base).eq("agency_id", agencyId),
    supabase.from("tenancies").select("id", base).eq("agency_id", agencyId).eq("status", "active"),
    supabase.from("listings").select("id", base).eq("agency_id", agencyId).eq("status", "published"),
    supabase.from("listings").select("id", base).eq("agency_id", agencyId).eq("status", "draft"),
    supabase.from("leads").select("id", base).eq("agency_id", agencyId).in("status", ["new", "contacted", "qualified", "viewing_booked", "offer"]),
    supabase.from("work_orders").select("id", base).eq("agency_id", agencyId).in("status", ["open", "in_progress", "on_hold"]),
    supabase.from("work_orders").select("id", base).eq("agency_id", agencyId).in("status", ["open", "in_progress", "on_hold"]).in("priority", ["high", "emergency"]),
    supabase.from("viewings").select("id", base).eq("agency_id", agencyId).gte("scheduled_at", now.toISOString()).lt("scheduled_at", in7).in("status", ["pending", "confirmed"]),
    supabase.from("compliance_records").select("id", base).eq("agency_id", agencyId).lt("expires_on", today),
    supabase.from("compliance_records").select("id", base).eq("agency_id", agencyId).gte("expires_on", today).lte("expires_on", in30),
    collectPages((from, to) => supabase.from("rent_schedule").select("id,amount,paid_amount,status,tenancies!inner(agency_id)").eq("tenancies.agency_id", agencyId).lt("due_date", today).order("id").range(from, to)),
  ]);
  let arrearsMinor = 0;
  let arrearsCount = 0;
  for (const row of rentRows) {
    const outstanding = rentChargeOutstandingMinor(row);
    if (outstanding > 0) { arrearsMinor += outstanding; arrearsCount++; }
  }
  if (!Number.isSafeInteger(arrearsMinor)) throw new Error("Invalid rent total.");
  const upcoming = await supabase.from("compliance_records").select("type,expires_on")
    .eq("agency_id", agencyId).gte("expires_on", today).lte("expires_on", in30)
    .order("expires_on").order("id").limit(15);
  if (upcoming.error || !upcoming.data) throw new Error("Unable to verify compliance evidence.");
  return {
    agency_name: agency.data.name,
    generated_at: now.toISOString(),
    properties: checked(properties),
    active_tenancies: checked(activeTenancies),
    published_listings: checked(published),
    draft_listings: checked(drafts),
    open_leads: checked(leads),
    open_work_orders: checked(workOrders),
    urgent_work_orders: checked(urgent),
    overdue_compliance: checked(overdueCompliance),
    upcoming_compliance: checked(upcomingCompliance),
    arrears_count: arrearsCount,
    arrears_total: arrearsMinor / 100,
    compliance_expiring_30d: upcoming.data.map(row => ({ type: row.type, property: null, expires_on: row.expires_on! })),
    viewings_next_7d: checked(viewings),
  };
}

export function contextToPrompt(ctx: CopilotContext): string {
  return [
    `Snapshot generated: ${ctx.generated_at}`,
    `Properties managed: ${ctx.properties}`,
    `Active tenancies: ${ctx.active_tenancies}`,
    `Published listings: ${ctx.published_listings} (drafts: ${ctx.draft_listings})`,
    `Open leads: ${ctx.open_leads}`,
    `Open work orders: ${ctx.open_work_orders}; high/emergency priority: ${ctx.urgent_work_orders}`,
    `Compliance records past recorded expiry: ${ctx.overdue_compliance}; due within 30 days: ${ctx.upcoming_compliance}`,
    `Viewings in next 7 days: ${ctx.viewings_next_7d}`,
    `Rent arrears: ${ctx.arrears_count} charges, ${money(ctx.arrears_total)} outstanding`,
    ctx.compliance_expiring_30d.length
      ? `Compliance expiring within 30 days (up to 15 records):\n${ctx.compliance_expiring_30d
          .map((c) => `  - ${c.type} expires ${c.expires_on}`)
          .join("\n")}`
      : "Compliance expiring within 30 days: none",
  ].join("\n");
}

export async function callCopilotModel(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
): Promise<string> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new Error("LOVABLE_API_KEY is not configured.");
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "google/gemini-3-flash-preview", messages, temperature: 0.3 }),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("AI rate limit reached. Try again shortly.");
    if (res.status === 402) throw new Error("AI credits exhausted. Top up in Settings → Workspace → Usage.");
    console.error("[copilot] provider request failed", res.status);
    throw new Error(`AI request failed (${res.status}).`);
  }
  const json = await res.json();
  const answer = json?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("AI response unavailable.");
  return answer.slice(0, 8000);
}
