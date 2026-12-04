import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { isAppRole } from "@/lib/roles";
import { isWorkOrderAssigneeRole } from "@/lib/work-order-state";
import { canCoordinateMaintenance, canReassignMaintenance, maintenanceContactEligibility, MAINTENANCE_CONTACT_TYPES } from "@/lib/maintenance-coordination";
import { maintenancePlanningPatch } from "@/lib/maintenance-review";
import { currentLondonDate } from "@/lib/tenant-rent";

async function access(supabase: SupabaseClient<Database>, userId: string, id: string) {
  const [profile, roles, workOrder] = await Promise.all([
    supabase.from("profiles").select("primary_role").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("work_orders").select("id,agency_id,contact_id,tenancy_id,status,updated_at,scheduled_for,estimated_cost,actual_cost").eq("id", id).maybeSingle(),
  ]);
  if (profile.error || roles.error || workOrder.error || !workOrder.data) throw new Error("Work order unavailable.");
  const role = profile.data?.primary_role === "admin" || roles.data?.some(r => r.role === "admin") ? "admin" : profile.data?.primary_role;
  if (!isAppRole(role)) throw new Error("Work order access unavailable.");
  if (role === "admin") {
    const { data, error } = await supabase.rpc("current_platform_admin_security_status").maybeSingle();
    if (error || !data?.is_authorized) throw new Error("Verify your administrator session.");
  }
  const order = workOrder.data;
  if (canCoordinateMaintenance(role)) {
    const { data, error } = await supabase.rpc("is_agency_member", { _agency: order.agency_id, _user: userId });
    if (error || data !== true) throw new Error("Agency membership unavailable.");
    return { order, canAssign: true };
  }
  if (isWorkOrderAssigneeRole(role)) {
    const { data, error } = await supabase.rpc("current_user_contact_ids");
    if (error || !order.contact_id || !data?.includes(order.contact_id)) throw new Error("This work order is not assigned to you.");
    return { order, canAssign: false };
  }
  if (role === "tenant" && order.tenancy_id) {
    const { data, error } = await supabase.from("tenancies").select("id").eq("id", order.tenancy_id)
      .eq("agency_id", order.agency_id).eq("tenant_user_id", userId).maybeSingle();
    if (!error && data) return { order, canAssign: false };
  }
  throw new Error("Work order access unavailable.");
}

const orderInput = z.object({ id: z.string().uuid() }).strict();

export const getMaintenanceCoordination = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => orderInput.parse(input))
  .handler(async ({ data, context }) => {
    const { order, canAssign } = await access(context.supabase, context.userId, data.id);
    const timeline = await context.supabase.from("work_order_updates")
      .select("id,note,created_at,status_change,author_id").eq("work_order_id", order.id)
      .order("created_at", { ascending: false }).order("id").limit(100);
    if (timeline.error) throw new Error("Unable to verify work order history.");
    const contacts = canAssign && canReassignMaintenance(order.status)
      ? await context.supabase.from("contacts").select("id,full_name,company_name,contact_type,is_active,insurance_expires_at")
        .eq("agency_id", order.agency_id).eq("is_active", true)
        .in("contact_type", [...MAINTENANCE_CONTACT_TYPES]).order("full_name").order("id").limit(200)
      : null;
    if (contacts?.error) throw new Error("Unable to verify agency contacts.");
    return {
      version: order.updated_at,
      currentContactId: order.contact_id,
      canAssign: canAssign && canReassignMaintenance(order.status),
      contacts: (contacts?.data ?? []).map(contact => ({
        ...contact, eligibility: maintenanceContactEligibility(contact, currentLondonDate()),
      })),
      updates: (timeline.data ?? []).map(({ author_id, ...update }) => ({ ...update, mine: author_id === context.userId })),
      historyLimited: (timeline.data?.length ?? 0) === 100,
      contactsLimited: (contacts?.data?.length ?? 0) === 200,
    };
  });

export const assignMaintenanceContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => orderInput.extend({
    version: z.string().min(1).max(64),
    contactId: z.string().uuid().nullable(),
    acknowledgeInsurance: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { order, canAssign } = await access(context.supabase, context.userId, data.id);
    if (!canAssign || !canReassignMaintenance(order.status)) throw new Error("Assignment is not permitted.");
    if (order.updated_at !== data.version) throw new Error("Work order changed. Refresh before assigning.");
    if (order.contact_id === data.contactId) return { changed: false };
    if (data.contactId) {
      const { data: contact, error } = await context.supabase.from("contacts")
        .select("id,is_active,contact_type,insurance_expires_at").eq("id", data.contactId)
        .eq("agency_id", order.agency_id).maybeSingle();
      if (error || !contact) throw new Error("Contact unavailable in this agency.");
      const eligibility = maintenanceContactEligibility(contact, currentLondonDate());
      if (eligibility === "unavailable" || eligibility === "insurance_expired") throw new Error("Contact is inactive, unsuitable or has expired recorded insurance.");
      if (eligibility === "insurance_unknown" && !data.acknowledgeInsurance) throw new Error("Confirm that insurance will be checked before instructing work.");
    }
    const { data: updated, error } = await context.supabase.from("work_orders")
      .update({ contact_id: data.contactId }).eq("id", order.id).eq("agency_id", order.agency_id)
      .eq("updated_at", data.version).select("id").maybeSingle();
    if (error || !updated) throw new Error("Work order changed or could not be assigned. Refresh and retry.");
    return { changed: true };
  });

export const postMaintenanceNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => orderInput.extend({
    noteId: z.string().uuid(),
    note: z.string().trim().min(1).max(2000),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { order } = await access(context.supabase, context.userId, data.id);
    const { data: existing, error: readError } = await context.supabase.from("work_order_updates")
      .select("id,work_order_id,author_id,note").eq("id", data.noteId).maybeSingle();
    if (readError) throw new Error("Unable to verify note.");
    if (existing) {
      if (existing.work_order_id !== order.id || existing.author_id !== context.userId || existing.note !== data.note) throw new Error("Note could not be saved.");
      return { ok: true };
    }
    const { data: saved, error } = await context.supabase.from("work_order_updates")
      .insert({ id: data.noteId, work_order_id: order.id, author_id: context.userId, note: data.note, status_change: null })
      .select("id").single();
    if (error || !saved) throw new Error("Unable to confirm note was saved. Retry.");
    return { ok: true };
  });

export const updateMaintenancePlanning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input:unknown)=>orderInput.extend({
    version:z.string().min(1).max(64),
    scheduled_for:z.string().max(40).nullable().optional(),
    estimated_cost:z.number().nullable().optional(),
    actual_cost:z.number().nullable().optional(),
  }).strict().refine(value=>value.scheduled_for!==undefined||value.estimated_cost!==undefined||value.actual_cost!==undefined,"Select a planning change.").parse(input))
  .handler(async({data,context})=>{
    const {order,canAssign}=await access(context.supabase,context.userId,data.id);
    if(!canAssign)throw new Error("Only authorised maintenance managers can edit planning and cost information.");
    if(order.updated_at!==data.version)throw new Error("Work order changed. Refresh before saving.");
    const patch=maintenancePlanningPatch(order,data);
    if(!Object.keys(patch).length)return {changed:false};
    const updated=await context.supabase.from("work_orders").update(patch)
      .eq("id",order.id).eq("agency_id",order.agency_id).eq("updated_at",data.version)
      .select("id").maybeSingle();
    if(updated.error||!updated.data)throw new Error("Work order changed or could not be saved.");
    return {changed:true};
  });
