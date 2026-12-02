import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { collectPages } from "./portfolio-summary";
import { recordedExpiryStatus, validateRecordedDates, type RecordedExpiryStatus } from "./expiry-dates";

export type ComplianceStatus = RecordedExpiryStatus;
export function computeStatus(expires_on: string | null | undefined): ComplianceStatus {
  return recordedExpiryStatus(expires_on);
}

async function requireComplianceManager(supabase: SupabaseClient<Database>, userId: string) {
  const [profile, roles] = await Promise.all([
    supabase.from("profiles").select("primary_role").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error || roles.error) throw new Error("Unable to verify certificate permissions.");
  const role = profile.data?.primary_role === "admin" || roles.data?.some(row => row.role === "admin") ? "admin" : profile.data?.primary_role;
  if (!role || !["admin","agent","landlord"].includes(role)) throw new Error("Certificate records are read-only for this account.");
  if (role === "admin") {
    const { data,error } = await supabase.rpc("current_platform_admin_security_status").maybeSingle();
    if (error || !data?.is_authorized) throw new Error("Verify your administrator session first.");
  }
}

export const fetchComplianceData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [rules,records,properties,agencies,tenancies] = await Promise.all([
      collectPages((from,to) => supabase.from("compliance_rules").select("*").order("scope").order("label").order("type").range(from,to)),
      collectPages((from,to) => supabase.from("compliance_records").select("*").order("expires_on",{ascending:true,nullsFirst:false}).order("id").range(from,to)),
      collectPages((from,to) => supabase.from("properties").select("id,title,address,city").order("id").range(from,to)),
      collectPages((from,to) => supabase.from("agencies").select("id,name").order("id").range(from,to)),
      collectPages((from,to) => supabase.from("tenancies").select("id,tenant_name,property_id,room_id").order("id").range(from,to)),
    ]);
    return {rules,records,properties,agencies,tenancies};
  });

const recordInput = z.object({
  id: z.string().uuid().optional(),
  type: z.string().trim().min(1).max(80),
  scope_kind: z.enum(["property","agency","tenancy"]),
  scope_id: z.string().uuid(),
  issued_on: z.string().max(10).nullish(),
  expires_on: z.string().max(10).nullish(),
  reference: z.string().max(500).nullish(),
  document_url: z.string().max(2048).nullish(),
  notes: z.string().max(4000).nullish(),
}).strict();

export const saveComplianceRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => recordInput.parse(d))
  .handler(async ({ data, context }) => {
    const {supabase,userId} = context;
    await requireComplianceManager(supabase,userId);
    validateRecordedDates(data.issued_on,data.expires_on);
    const rule = await supabase.from("compliance_rules").select("scope").eq("type",data.type as never).maybeSingle();
    if (rule.error || rule.data?.scope !== data.scope_kind) throw new Error("Certificate type does not match the selected scope.");
    const scope = data.scope_kind === "property"
      ? await supabase.from("properties").select("id").eq("id",data.scope_id).maybeSingle()
      : data.scope_kind === "agency"
        ? await supabase.from("agencies").select("id").eq("id",data.scope_id).maybeSingle()
        : await supabase.from("tenancies").select("id").eq("id",data.scope_id).maybeSingle();
    if (scope.error || !scope.data) throw new Error("Selected record is unavailable.");
    const row = {
      type: data.type as never,
      issued_on: data.issued_on || null, expires_on: data.expires_on || null,
      reference: data.reference || null, document_url: data.document_url || null,
      notes: data.notes || null, status: computeStatus(data.expires_on),
      property_id: data.scope_kind === "property" ? data.scope_id : null,
      agency_id: data.scope_kind === "agency" ? data.scope_id : null,
      tenancy_id: data.scope_kind === "tenancy" ? data.scope_id : null,
    };
    if (data.id) {
      const current = await supabase.from("compliance_records").select("property_id,agency_id,tenancy_id,updated_at").eq("id",data.id).maybeSingle();
      const scopeColumn = data.scope_kind === "property" ? "property_id" : data.scope_kind === "agency" ? "agency_id" : "tenancy_id";
      if (current.error || !current.data || current.data[scopeColumn] !== data.scope_id) throw new Error("Certificate is unavailable in the selected scope.");
      // Do not move records or erase existing agency linkage on an edit.
      const {property_id: _property, agency_id: _agency, tenancy_id: _tenancy, ...patch} = row;
      if (data.document_url === undefined) delete (patch as Partial<typeof patch>).document_url;
      if (data.notes === undefined) delete (patch as Partial<typeof patch>).notes;
      const result = await supabase.from("compliance_records").update(patch).eq("id",data.id).eq("updated_at",current.data.updated_at).select("id").maybeSingle();
      if (result.error || !result.data) throw new Error("Certificate changed or could not be saved.");
    } else {
      const result = await supabase.from("compliance_records").insert(row).select("id").maybeSingle();
      if (result.error || !result.data) throw new Error("Certificate could not be saved.");
    }
    return {ok:true};
  });

export const deleteComplianceRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({id:z.string().uuid()}))
  .handler(async ({data,context}) => {
    await requireComplianceManager(context.supabase,context.userId);
    const result = await context.supabase.from("compliance_records").delete().eq("id",data.id).select("id").maybeSingle();
    if (result.error || !result.data) throw new Error("Certificate could not be deleted.");
    return {ok:true};
  });
