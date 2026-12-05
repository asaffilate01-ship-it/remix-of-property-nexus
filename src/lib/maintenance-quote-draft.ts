import { parseMaintenanceCost, validateMaintenanceCost } from "./maintenance-review.ts";
import { calendarDate } from "./expiry-dates.ts";

export const MAX_QUOTE_DRAFTS = 3;
export type QuoteDraft = {
  labour: string; materials: string; other: string; tax: string;
  validUntil: string; scopeReviewed: boolean;
};

export function emptyQuoteDraft(): QuoteDraft {
  return { labour:"", materials:"", other:"", tax:"", validUntil:"", scopeReviewed:false };
}

/** An explicit zero is different from an unknown cost. No inferred VAT or award. */
export function reviewQuoteDraft(draft: QuoteDraft, today: string) {
  if (calendarDate(today) === null) throw new Error("Invalid review date.");
  const parts = [draft.labour, draft.materials, draft.other, draft.tax].map(parseMaintenanceCost);
  if (draft.validUntil && calendarDate(draft.validUntil) === null) throw new Error("Enter a valid quotation expiry date.");
  const expired = Boolean(draft.validUntil && draft.validUntil < today);
  if (parts.some(part => part === null)) {
    return { totalMinor: null, expired, ready: false, expiryKnown: Boolean(draft.validUntil) };
  }
  const totalMinor = parts.reduce<number>((sum, part) => sum + Math.round((part ?? 0)*100), 0);
  if (!Number.isSafeInteger(totalMinor)) throw new Error("Quotation total outside permitted range.");
  validateMaintenanceCost(totalMinor/100);
  return { totalMinor, expired, ready: totalMinor > 0 && !expired && draft.scopeReviewed, expiryKnown: Boolean(draft.validUntil) };
}
