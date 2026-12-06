import { z } from "zod";

export const listingDraftSchema = z.object({
  headline: z.string().trim().min(1).max(200),
  short: z.string().trim().min(1).max(800),
  long: z.string().trim().min(1).max(6000),
  bullets: z.array(z.string().trim().min(1).max(240)).max(10),
  caption: z.string().trim().min(1).max(400),
}).strict();

export type ListingDraft = z.infer<typeof listingDraftSchema>;

export function parseListingDraft(raw: unknown): ListingDraft {
  if (typeof raw !== "string" || raw.length > 20_000) throw new Error("AI returned invalid listing copy.");
  try {
    return listingDraftSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("AI returned invalid listing copy. Try again.");
  }
}

export function listingRoomCount(count: number | null): number | "Not recorded" {
  return typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : "Not recorded";
}

export function canReviewListingDraft(
  selected: string,
  draft: { listingId: string; version: string } | null,
  edited: string,
): boolean {
  return !!draft && selected === draft.listingId && !!draft.version &&
    edited.trim().length > 0 && edited.trim().length <= 6000;
}
