import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { collectPages } from "./portfolio-summary";
import { canAlertForCriteria } from "./saved-search-matching";
import {createSearchArea,isSearchArea} from "./search-area";

const criteriaSchema = z.record(z.string(), z.unknown());

export const listSavedSearches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const items=await collectPages((from,to)=>context.supabase.from("saved_searches").select("*").eq("user_id",context.userId).order("created_at",{ascending:false}).order("id").range(from,to));
    return {items};
  });

export const saveSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({
      name: z.string().max(120).optional().nullable(),
      criteria: criteriaSchema.default({}),
      polygon: z.unknown().optional().nullable(),
      alert_email: z.boolean().optional(),
      alert_push: z.boolean().optional(),
      frequency: z.enum(["instant", "daily", "weekly"]).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if(data.alert_push)throw new Error("Push alerts are not configured.");
    if(data.polygon!=null)throw new Error("Legacy map boundaries must be redrawn in the marketplace.");
    if(data.criteria.map_area!=null){if(!isSearchArea(data.criteria.map_area))throw new Error("Invalid map area.");data.criteria.map_area=createSearchArea(data.criteria.map_area);}
    if(data.alert_email&&(data.polygon||!canAlertForCriteria(data.criteria)))throw new Error("Email alerts are not available for these search criteria.");
    const { data: ins, error } = await context.supabase
      .from("saved_searches")
      .insert({
        user_id: context.userId,
        name: data.name ?? null,
        criteria: (data.criteria ?? {}) as never,
        polygon: (data.polygon ?? null) as never,
        alert_email: data.alert_email ?? false,
        alert_push: data.alert_push ?? false,
        frequency: data.frequency ?? "daily",
      })
      .select("id")
      .single();
    if (error||!ins) throw new Error("Unable to verify the saved search.");
    return { id: ins.id };
  });

export const updateSavedSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      alert_email: z.boolean().optional(),
      alert_push: z.boolean().optional(),
      frequency: z.enum(["instant", "daily", "weekly"]).optional(),
      name: z.string().max(120).optional().nullable(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if(data.alert_push)throw new Error("Push alerts are not configured.");
    if(data.alert_email===true){const saved=await context.supabase.from("saved_searches").select("criteria,polygon").eq("id",data.id).eq("user_id",context.userId).maybeSingle();if(saved.error||!saved.data||saved.data.polygon||!canAlertForCriteria(saved.data.criteria))throw new Error("Email alerts are unavailable for these search criteria.");}
    const patch: {
      alert_email?: boolean;
      alert_push?: boolean;
      frequency?: "instant" | "daily" | "weekly";
      name?: string | null;
    } = {};
    if (data.alert_email !== undefined) patch.alert_email = data.alert_email;
    if (data.alert_push !== undefined) patch.alert_push = data.alert_push;
    if (data.frequency !== undefined) patch.frequency = data.frequency;
    if (data.name !== undefined) patch.name = data.name;
    const { data:updated,error } = await context.supabase.from("saved_searches").update(patch).eq("id",data.id).eq("user_id",context.userId).select("id").maybeSingle();
    if(error||!updated)throw new Error("Saved search unavailable or could not be updated.");
    return { ok: true };
  });

export const deleteSavedSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const {data:deleted,error}=await context.supabase.from("saved_searches").delete().eq("id",data.id).eq("user_id",context.userId).select("id").maybeSingle();
    if(error||!deleted)throw new Error("Saved search unavailable or could not be deleted.");
    return { ok: true };
  });
