import type { AppRole } from "./roles";

export const WORK_ORDER_STATUSES = ["open", "in_progress", "on_hold", "completed", "cancelled"] as const;
export const WORK_ORDER_PRIORITIES = ["low", "medium", "high", "emergency"] as const;
export type WorkOrderStatus = typeof WORK_ORDER_STATUSES[number];
export type WorkOrderPriority = typeof WORK_ORDER_PRIORITIES[number];

export function canManageWorkOrders(role: AppRole): boolean {
  return role === "admin" || role === "agent" || role === "landlord";
}

export function isWorkOrderAssigneeRole(role: AppRole): boolean {
  return role === "contractor" || role === "inventory_clerk" || role === "utility_provider";
}

export function allowedWorkOrderStatuses(role: AppRole, current: WorkOrderStatus): readonly WorkOrderStatus[] {
  if (canManageWorkOrders(role)) return WORK_ORDER_STATUSES;
  if (!isWorkOrderAssigneeRole(role) || current === "completed" || current === "cancelled") return [current];
  return [current, ...(["in_progress", "on_hold", "completed"] as const).filter(status => status !== current)];
}

export function workOrderStatePatch(
  role: AppRole,
  current: { status: WorkOrderStatus; priority: WorkOrderPriority; completed_at: string | null },
  requested: { status?: WorkOrderStatus; priority?: WorkOrderPriority },
  now: string,
): { status?: WorkOrderStatus; priority?: WorkOrderPriority; completed_at?: string | null } {
  const patch: { status?: WorkOrderStatus; priority?: WorkOrderPriority; completed_at?: string | null } = {};
  if (!canManageWorkOrders(role) && !isWorkOrderAssigneeRole(role)) throw new Error("Work order is read-only.");
  if (requested.priority !== undefined && requested.priority !== current.priority) {
    if (!canManageWorkOrders(role) || !WORK_ORDER_PRIORITIES.includes(requested.priority)) throw new Error("Priority change not permitted.");
    patch.priority = requested.priority;
  }
  if (requested.status !== undefined && requested.status !== current.status) {
    if (!allowedWorkOrderStatuses(role, current.status).includes(requested.status)) throw new Error("Status change not permitted.");
    patch.status = requested.status;
    patch.completed_at = requested.status === "completed" ? now : null;
  }
  return patch;
}
