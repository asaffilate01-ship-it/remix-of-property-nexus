import { useEffect, useState, useCallback } from "react";

export type RecentRoute = { to: string; label: string; at: number };
const EVENT = "gabley:recent-routes:change";
const EXCLUDE = new Set(["/auth", "/dashboard", "/", "/marketplace"]);
const MAX = 6;
// Session memory only; never persist private record URLs on shared devices.
let owner: string | null = null;
let routes: RecentRoute[] = [];
function read(userId: string | null): RecentRoute[] {
  return userId && owner === userId ? routes : [];
}
function publish(userId: string | null, items: RecentRoute[]) {
  owner = userId;
  routes = items;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}
export function clearRecentRoutes() {
  publish(null, []);
  try { if (typeof window !== "undefined") window.localStorage.removeItem("gabley:recent-routes"); } catch { /* unavailable storage */ }
}
export function trackRoute(to: string, label: string, userId: string | null) {
  if (!userId || !to || EXCLUDE.has(to)) return;
  const items = read(userId).filter(i => i.to !== to);
  publish(userId, [{ to, label, at: Date.now() }, ...items].slice(0, MAX));
}
export function useRecentRoutes(userId: string | null) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    try { window.localStorage.removeItem("gabley:recent-routes"); } catch { /* unavailable storage */ }
    const onChange = () => setVersion(value => value + 1);
    window.addEventListener(EVENT, onChange);
    onChange();
    return () => window.removeEventListener(EVENT, onChange);
  }, [userId]);
  void version;
  const clear = useCallback(() => publish(userId, []), [userId]);
  return { items: read(userId), clear };
}
