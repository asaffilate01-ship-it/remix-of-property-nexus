const EDITABLE_PUBLICATION = new Set(["draft", "published"]);
const PUBLIC_STATUSES = new Set(["published", "under_offer", "let_agreed"]);
const KNOWN_STATUSES = new Set(["draft", "published", "under_offer", "let_agreed", "sold", "withdrawn"]);
export function canToggleListingPublication(status: string) {
  return EDITABLE_PUBLICATION.has(status);
}
export function listingStatusAfterEdit(current: string | undefined, publish: boolean) {
  if (current !== undefined && !KNOWN_STATUSES.has(current)) throw new Error("Unknown listing status");
  return current !== undefined && !canToggleListingPublication(current) ? current : publish ? "published" : "draft";
}
export function isPublicMarketplaceListing(status: string, marketplacePublish: boolean) {
  return marketplacePublish && PUBLIC_STATUSES.has(status);
}
export function listingPrice(raw: string, inherited: number | null, qualifier: string | null): number | null {
  if (qualifier === "poa") return null;
  const value = raw.trim();
  if (value && !/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error("Enter a valid price with up to two decimal places.");
  const price = value ? Number(value) : inherited;
  if (price === null) return null;
  if (!Number.isFinite(price) || price <= 0 || price > 100_000_000 || Math.abs(price * 100 - Math.round(price * 100)) > 0.00001) throw new Error("Enter a positive price with up to two decimal places.");
  return price;
}
export function listingPublicationError(input: { status: string; title: string; price: number | null; qualifier: string | null; marketplace: boolean; website: boolean }) {
  if (input.status !== "published") return null;
  if (!input.title.trim()) return "A listing title is required.";
  if (!input.marketplace && !input.website) return "Choose a publication channel before publishing.";
  if (input.qualifier === "poa") {
    if (input.price !== null) return "Clear the recorded price before publishing as POA.";
  } else {
    if (input.price === null) return "Enter a price or explicitly choose POA.";
    try { listingPrice("", input.price, input.qualifier); }
    catch { return "Enter a valid positive price before publishing."; }
  }
  return null;
}
