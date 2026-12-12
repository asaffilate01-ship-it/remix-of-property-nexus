const FALLBACK_SITE_URL = "https://gabley.co.uk";

export function normalizeSiteUrl(value: string | undefined): string {
  const candidate = value?.trim() || FALLBACK_SITE_URL;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) return FALLBACK_SITE_URL;
    url.hash = "";
    url.search = "";
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString().replace(/\/$/, "");
  } catch {
    return FALLBACK_SITE_URL;
  }
}

export const SITE_URL = normalizeSiteUrl(import.meta.env?.VITE_SITE_URL);

export function siteUrl(path = "/"): string {
  const base = new URL(`${SITE_URL}/`);
  if (path.includes("\\") || [...path].some(c => c.charCodeAt(0) <= 31 || c.charCodeAt(0) === 127)) return new URL("/", base).toString();
  const localPath = `/${path.replace(/^\/+/, "")}`;
  const destination = new URL(localPath, base);
  return destination.origin === base.origin ? destination.toString() : new URL("/", base).toString();
}
