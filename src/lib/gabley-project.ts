/** Pinned hosted production identity from supabase/config.toml.
 * Changing projects is a deliberate code/configuration migration, not a runtime fallback.
 */
export const GABLEY_PROJECT_REF = "klroruhutndtvxsapvcb";
export const GABLEY_PROJECT_ORIGIN = `https://${GABLEY_PROJECT_REF}.supabase.co`;

export function isGableyProductionProject(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value.trim());
    return url.origin === GABLEY_PROJECT_ORIGIN &&
      !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  } catch {
    return false;
  }
}
