import { z } from "zod";
// A review-only reference compatible with Craftvaro's existing source fields.
// No contact details, description, address, approval or dispatch authority.
export const craftvaroReferenceSchema = z.object({
  source_product: z.literal("gabley"),
  source_reference: z.string().uuid(),
  property_reference: z.string().uuid(),
  tenancy_reference: z.string().uuid().optional(),
}).strict();
export function prepareCraftvaroReference(order: {
  id: string;
  property_id: string | null;
  tenancy_id: string | null;
  status: string;
  priority: string;
}) {
  if (order.status === "completed" || order.status === "cancelled") throw new Error("Closed work order");
  if (order.priority === "emergency") throw new Error("Emergency work requires direct safety handling");
  return craftvaroReferenceSchema.parse({
    source_product: "gabley",
    source_reference: order.id,
    property_reference: order.property_id,
    ...(order.tenancy_id ? { tenancy_reference: order.tenancy_id } : {}),
  });
}
