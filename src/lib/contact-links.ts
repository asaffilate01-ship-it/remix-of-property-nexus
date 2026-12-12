/** UK local numbers are interpreted only in Gabley's UK marketplace.
 * International numbers must carry an explicit + or 00 country prefix.
 * These are direct contact links, not provider-backed call masking.
 */
export function normalizeContactNumber(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^((?:\+|00)44)\s*\(0\)/, "$1");
  if (!/^[+0-9\s().-]+$/.test(trimmed)) return null;
  let number = trimmed.replace(/[\s().-]/g, "");
  if (number.startsWith("00")) number = "+" + number.slice(2);
  else if (/^0[1-9]\d{8,9}$/.test(number)) number = "+44" + number.slice(1);
  if (!/^\+[1-9]\d{7,14}$/.test(number)) return null;
  if (number.startsWith("+440")) return null;
  return number;
}

export function whatsappContactUrl(number?: string | null, message = ""): string | null {
  const normalized = normalizeContactNumber(number);
  if (!normalized) return null;
  return "https://wa.me/" + normalized.slice(1) + (message ? "?text=" + encodeURIComponent(message) : "");
}

export const CALLBACK_TIMES = ["morning", "afternoon", "evening"] as const;
export type CallbackTime = (typeof CALLBACK_TIMES)[number];
export function callbackMessage(time: CallbackTime, message: string): string {
  return ["Callback requested", "Preferred time (UK): " + time, message.trim()].filter(Boolean).join("\n");
}
