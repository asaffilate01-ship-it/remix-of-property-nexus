import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isAppRole } from "@/lib/roles";
import { canManageWorkOrders } from "@/lib/work-order-state";
import { prepareCraftvaroReference } from "./craftvaro-reference";

export const reviewCraftvaroReference = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), version: z.string().min(1).max(64) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [profile, roles] = await Promise.all([
      supabase.from("profiles").select("primary_role").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    if (profile.error || roles.error) throw new Error("Unable to verify permission.");
    const role = profile.data?.primary_role === "admin" || roles.data?.some(item => item.role === "admin") ? "admin" : profile.data?.primary_role;
    if (!isAppRole(role) || !canManageWorkOrders(role)) throw new Error("Work order manager access required.");
    if (role === "admin") {
      const { data: security, error } = await supabase.rpc("current_platform_admin_security_status").maybeSingle();
      if (error || !security?.is_authorized) throw new Error("Verify your administrator session.");
    }
    const { data: order, error } = await supabase.from("work_orders")
      .select("id,agency_id,property_id,tenancy_id,status,priority,updated_at").eq("id", data.id).maybeSingle();
    if (error || !order || !order.agency_id || order.updated_at !== data.version) throw new Error("Work order unavailable or changed. Refresh and retry.");
    const { data: member, error: membershipError } = await supabase.rpc("is_agency_member", { _agency: order.agency_id, _user: userId });
    if (membershipError || member !== true) throw new Error("Agency membership could not be verified.");
    const reference = prepareCraftvaroReference(order);
    const property = await supabase.from("properties").select("id").eq("id", reference.property_reference).eq("agency_id", order.agency_id).maybeSingle();
    if (property.error || !property.data) throw new Error("Property association unavailable.");
    if (reference.tenancy_reference) {
      const tenancy = await supabase.from("tenancies").select("id").eq("id", reference.tenancy_reference)
        .eq("agency_id", order.agency_id).eq("property_id", reference.property_reference).maybeSingle();
      if (tenancy.error || !tenancy.data) throw new Error("Tenancy association unavailable.");
    }
    return { reference, mode: "review_only" as const };
  });
