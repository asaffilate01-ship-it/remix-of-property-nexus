import { currentLondonDate } from "./tenant-rent.ts";

const DAY = 86_400_000;
export type RecordedExpiryStatus = "valid" | "due_soon" | "expired" | "missing";

export function calendarDate(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

export function calendarDaysUntil(value: unknown, today = currentLondonDate()): number | null {
  const start = calendarDate(today);
  const end = calendarDate(value);
  if (start === null) throw new Error("Invalid reference date");
  return end === null ? null : (end - start) / DAY;
}

export function recordedExpiryStatus(value: unknown, today = currentLondonDate()): RecordedExpiryStatus {
  const days = calendarDaysUntil(value, today);
  if (days === null) return "missing";
  return days < 0 ? "expired" : days <= 30 ? "due_soon" : "valid";
}

export function validateRecordedDates(issued: string | null | undefined, expires: string | null | undefined) {
  const issue = issued ? calendarDate(issued) : null;
  const expiry = expires ? calendarDate(expires) : null;
  if ((issued && issue === null) || (expires && expiry === null)) throw new Error("Enter valid calendar dates.");
  if (issue !== null && expiry !== null && expiry < issue) throw new Error("Expiry cannot precede the issue date.");
}

export function addCalendarMonths(today: string, months: number): string {
  const date = calendarDate(today);
  if (date === null || !Number.isInteger(months) || months < 0 || months > 120) throw new Error("Invalid calendar range");
  const target = new Date(date);
  const day = target.getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);
  const endOfMonth = new Date(target);
  endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, endOfMonth.getUTCDate()));
  return target.toISOString().slice(0, 10);
}

export const RECORDED_EXPIRY_LABEL: Record<RecordedExpiryStatus, string> = {
  valid: "Expiry more than 30 days away",
  due_soon: "Due within 30 days",
  expired: "Past recorded expiry",
  missing: "Expiry missing / unverified",
};
