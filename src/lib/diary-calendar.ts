import { viewingDuration, viewingIsActive } from "./agency-diary.ts";

const london = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** A UK appointment editor must not depend on the agent's device timezone. */
export function londonViewingInput(value: string): string {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "";
  const fields = london.formatToParts(instant);
  const part = (type: string) => fields.find(field => field.type === type)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day") + "T" + part("hour") + ":" + part("minute");
}

/** Modern UK clocks use GMT/BST. Reject skipped or repeated wall times. */
export function parseLondonViewing(value: string): string {
  if (!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Enter a valid UK appointment time.");
  const nominal = Date.parse(value + ":00Z");
  if (!Number.isFinite(nominal)) throw new Error("Enter a valid UK appointment time.");
  const candidates = [nominal, nominal - 3600000].filter(ms => londonViewingInput(new Date(ms).toISOString()) === value);
  if (candidates.length !== 1) throw new Error("This UK appointment time is invalid or ambiguous during a clock change. Choose another time.");
  return new Date(candidates[0]).toISOString();
}

function utcCalendarTime(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error("Appointment needs review.");
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) throw new Error("Appointment needs review.");
  return instant.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

type CalendarViewing = { id: string; scheduled_at: string; duration_minutes: number; status: string; updated_at: string };

/** One manually imported snapshot; no guest, address, notes, attendees or invitations. */
export function viewingCalendarFile(row: CalendarViewing): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id) || !viewingIsActive(row.status)) {
    throw new Error("Only active viewings can be exported.");
  }
  const start = utcCalendarTime(row.scheduled_at);
  const end = utcCalendarTime(new Date(Date.parse(row.scheduled_at) + viewingDuration(row.duration_minutes) * 60000).toISOString());
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gabley//Agency Diary//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", "UID:" + row.id.toLowerCase() + "@gabley.invalid", "DTSTAMP:" + utcCalendarTime(row.updated_at),
    "DTSTART:" + start, "DTEND:" + end, "SUMMARY:Gabley property viewing",
    "STATUS:" + (row.status === "confirmed" ? "CONFIRMED" : "TENTATIVE"), "CLASS:PRIVATE",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
