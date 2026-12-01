import { z } from "zod";

export const aiFilterSchema = z.object({
  category: z.enum(["sale", "rent", "hmo", "commercial"]).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  postcode: z.string().trim().regex(/^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?(?:\s?\d[A-Z]{2})?)$/i).max(12).optional(),
  property_type: z.enum(["house", "flat", "bungalow", "studio", "room", "commercial", "land"]).optional(),
  min_price: z.number().int().min(0).max(50_000_000).optional(),
  max_price: z.number().int().min(0).max(50_000_000).optional(),
  beds: z.number().int().min(0).max(20).optional(),
  baths: z.number().int().min(0).max(20).optional(),
  features: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  furnished: z.string().trim().min(1).max(30).optional(),
  bills_included: z.boolean().optional(),
  radius: z.number().min(0).max(40).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  summary: z.string().trim().max(200).optional(),
}).strict().refine(f => f.min_price === undefined || f.max_price === undefined || f.min_price <= f.max_price, "Minimum price exceeds maximum price");

export type AiSearchFilters = Omit<z.infer<typeof aiFilterSchema>, "summary">;
export type AiSearchResult = { filters: AiSearchFilters; summary: string; mode: "ai" | "keyword" };

export function keywordSearch(query: string): AiSearchResult {
  return { filters: { q: query.trim() }, summary: "AI filters unavailable — showing a keyword search instead.", mode: "keyword" };
}

export function parseAiSearchTool(calls: unknown, query: string): AiSearchResult {
  if (!Array.isArray(calls) || calls.length !== 1) return keywordSearch(query);
  const fn = calls[0]?.function;
  if (fn?.name !== "apply_filters" || typeof fn.arguments !== "string" || fn.arguments.length > 8000) return keywordSearch(query);
  try {
    const parsed = aiFilterSchema.safeParse(JSON.parse(fn.arguments));
    if (!parsed.success) return keywordSearch(query);
    const { summary: _ignored, ...filters } = parsed.data;
    if (!Object.keys(filters).length) return keywordSearch(query);
    // Use our own status message, not model-generated claims of results.
    return { filters, summary: "AI filters applied. Review the selected filters before relying on the results.", mode: "ai" };
  } catch {
    return keywordSearch(query);
  }
}

// PostgREST's raw OR grammar treats commas, parentheses and wildcards as operators.
// Keep words, Unicode numbers/letters and ordinary address punctuation only.
export function literalMarketplaceTerm(input: string): string {
  const value = input.normalize("NFKC").replace(/[^\p{L}\p{N}\p{M}\s'’\-]/gu, " ").replace(/\s+/g, " ").trim();
  if (!value || value.length > 300) throw new Error("Enter a valid search term.");
  return value;
}

export function hasMarketplaceFeatures(features: unknown, required: readonly string[]): boolean {
  const norm = (v: string) => v.normalize("NFKC").trim().toLocaleLowerCase("en-GB");
  const available = new Set(Array.isArray(features) ? features.filter((f): f is string => typeof f === "string").map(norm) : []);
  return required.every(feature => available.has(norm(feature)));
}
