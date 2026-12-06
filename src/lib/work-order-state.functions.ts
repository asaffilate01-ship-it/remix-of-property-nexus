import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isAppRole } from "@/lib/roles";
import { canManageWorkOrders, isWorkOrderAssigneeRole, WORK_ORDER_PRIORITIES, WORK_ORDER_STATUSES, workOrderStatePatch } from "@/lib/work-order-state";

const stateInput = z.object({
  id: z.string().uuid(),
  version: z.string().min(1).max(64),
  status: z.enum(WORK_ORDER_STATUSES).optional(),
  priority: z.enum(WORK_ORDER_PRIORITIES).optional(),
}).strict().refine(value => value.status !== undefined || value.priority !== undefined, "Select a change.");

export const updateWorkOrderState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => stateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [profile, roles] = await Promise.all([
      supabase.from("profiles").select("primary_role").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    if (profile.error || roles.error) throw new Error("Unable to verify your work order permissions.");
    const role = profile.data?.primary_role === "admin" || roles.data?.some(item => item.role === "admin") ? "admin" : profile.data?.primary_role;
    if (!isAppRole(role) || (!canManageWorkOrders(role) && !isWorkOrderAssigneeRole(role))) throw new Error("Work order is read-only.");
    if (role === "admin") {
      const { data: security, error } = await supabase.rpc("current_platform_admin_security_status").maybeSingle();
      if (error || !security?.is_authorized) throw new Error("Verify your administrator session first.");
    }
    const { data: current, error: readError } = await supabase.from("work_orders")
      .select("id,agency_id,contact_id,status,priority,completed_at,updated_at")
      .eq("id", data.id).maybeSingle();
    if (readError || !current) throw new Error("Work order unavailable.");
    if (current.updated_at !== data.version) throw new Error("Work order changed. Refresh and try again.");
    if (canManageWorkOrders(role)) {
      const { data: member, error } = await supabase.rpc("is_agency_member", { _agency: current.agency_id, _user: userId });
      if (error || member !== true) throw new Error("Agency membership could not be verified.");
    } else {
      const { data: contacts, error } = await supabase.rpc("current_user_contact_ids");
      if (error || !current.contact_id || !contacts?.includes(current.contact_id)) throw new Error("This work order is not assigned to you.");
    }
    const patch = workOrderStatePatch(role, current, data, new Date().toISOString());
    if (Object.keys(patch).length === 0) return { changed: false };
    let write = supabase.from("work_orders").update(patch).eq("id", data.id)
      .eq("agency_id", current.agency_id).eq("updated_at", data.version);
    if (isWorkOrderAssigneeRole(role) && current.contact_id) write = write.eq("contact_id", current.contact_id);
    const { data: updated, error } = await write.select("id").maybeSingle();
    if (error || !updated) throw new Error("Work order changed or permission was removed. Refresh and try again.");
    return { changed: true };
  });
