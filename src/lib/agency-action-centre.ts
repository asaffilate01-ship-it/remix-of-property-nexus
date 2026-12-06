export type AgencyActionSnapshot = {
  urgent_work_orders: number;
  overdue_compliance: number;
  arrears_count: number;
  upcoming_compliance: number;
  open_leads: number;
  viewings_next_7d: number;
  draft_listings: number;
};

export type AgencyAction = {
  title: string;
  count: number;
  detail: string;
  route: "/work-orders" | "/compliance" | "/arrears" | "/leads" | "/viewings" | "/listings";
  priority: "high" | "review" | "routine";
};

/** Ordered by operational urgency, not an AI diagnosis or legal determination. */
export function agencyActions(snapshot: AgencyActionSnapshot): AgencyAction[] {
  const definitions: Array<[keyof AgencyActionSnapshot, Omit<AgencyAction, "count">]> = [
    ["urgent_work_orders", { title: "High-priority repairs", detail: "Review recorded priority and contact the responsible person.", route: "/work-orders", priority: "high" }],
    ["overdue_compliance", { title: "Past recorded expiry", detail: "Verify the certificate and whether it has been renewed.", route: "/compliance", priority: "high" }],
    ["arrears_count", { title: "Overdue rent charges", detail: "Review outstanding allocations before contacting tenants.", route: "/arrears", priority: "review" }],
    ["upcoming_compliance", { title: "Upcoming certificate checks", detail: "Review records due within 30 days.", route: "/compliance", priority: "review" }],
    ["open_leads", { title: "Active enquiries", detail: "Review enquiries that have not yet closed.", route: "/leads", priority: "routine" }],
    ["viewings_next_7d", { title: "Upcoming viewings", detail: "Check appointments in the next seven days.", route: "/viewings", priority: "routine" }],
    ["draft_listings", { title: "Draft listings", detail: "Check facts and publication readiness.", route: "/listings", priority: "routine" }],
  ];
  return definitions.flatMap(([key, action]) => {
    const count = snapshot[key];
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid agency metric");
    return count > 0 ? [{ ...action, count }] : [];
  });
}
