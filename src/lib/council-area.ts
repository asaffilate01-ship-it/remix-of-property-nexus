export type CouncilArea = { postcode: string; district: string; districtCode: string | null; county: string | null; country: string };
export type CouncilResult = { state: "found"; area: CouncilArea; checkedAt: string } | { state: "not_found" | "unavailable" };
export function normalizeUKPostcode(input: string): string | null {
  const compact = input.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^(?:GIR0AA|[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2})$/.test(compact)) return null;
  return compact.slice(0, -3) + " " + compact.slice(-3);
}
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function name(value: unknown): string | null {
  return typeof value === "string" && value.trim() && value.length <= 160 ? value.trim() : null;
}
export function parseCouncilArea(payload: unknown, requested: string): CouncilArea | null {
  const root = record(payload);
  const result = record(root?.result);
  if (root?.status !== 200 || !result) return null;
  const postcode = typeof result.postcode === "string" ? normalizeUKPostcode(result.postcode) : null;
  const district = name(result.admin_district);
  const country = name(result.country);
  if (!postcode || postcode !== normalizeUKPostcode(requested) || !district || !country) return null;
  if (!["England", "Wales", "Scotland", "Northern Ireland"].includes(country)) return null;
  const code = record(result.codes)?.admin_district;
  const districtCode = typeof code === "string" && /^[EWSN]\d{8}$/.test(code) ? code : null;
  const county = name(result.admin_county);
  return { postcode, district, country, districtCode, county: county && !county.startsWith("(pseudo)") ? county : null };
}
export function propertyCheckLinks(country?: string) {
  const links = [{ label: "Find your local council", href: "https://www.gov.uk/find-local-council", scope: "UK government directory" }];
  if (!country || ["England", "Wales", "Northern Ireland"].includes(country)) links.push({ label: "Find an energy certificate", href: "https://www.gov.uk/find-energy-certificate", scope: "England, Wales and Northern Ireland" });
  if (!country || country === "England") {
    links.push({ label: "Planning and housing data", href: "https://www.planning.data.gov.uk/", scope: "England; coverage varies" });
    links.push({ label: "Check long-term flood risk", href: "https://www.gov.uk/check-long-term-flood-risk", scope: "England; area-level information" });
  }
  return links;
}
