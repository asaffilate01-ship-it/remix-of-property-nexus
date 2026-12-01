import type { AppRole } from "./roles";

export const MAINTENANCE_CONTACT_TYPES = [
  "plumber", "electrician", "gas_engineer", "builder", "cleaner", "handyman",
  "locksmith", "roofer", "painter", "gardener", "inventory_clerk", "epc_assessor", "utilities", "other",
] as const;

export function canCoordinateMaintenance(role: AppRole): boolean {
  return role === "admin" || role === "agent" || role === "landlord";
}

export function maintenanceContactEligibility(
  contact: { is_active: boolean; contact_type: string; insurance_expires_at: string | null },
  today: string,
): "eligible" | "insurance_unknown" | "insurance_expired" | "unavailable" {
  if (!contact.is_active || !MAINTENANCE_CONTACT_TYPES.some(type => type === contact.contact_type)) return "unavailable";
  if (!contact.insurance_expires_at) return "insurance_unknown";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(contact.insurance_expires_at)) return "insurance_unknown";
  return contact.insurance_expires_at < today ? "insurance_expired" : "eligible";
}

export function canReassignMaintenance(status: string): boolean {
  return ["open", "in_progress", "on_hold"].includes(status);
}
