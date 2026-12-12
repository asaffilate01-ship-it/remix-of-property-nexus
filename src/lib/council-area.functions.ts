import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizeUKPostcode, parseCouncilArea, type CouncilResult } from "./council-area";
export const lookupCouncilArea = createServerFn({ method: "POST" })
  .validator(z.object({ postcode: z.string().max(16).refine(value => normalizeUKPostcode(value) !== null) }))
  .handler(async ({ data }): Promise<CouncilResult> => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("public_council_lookup", 20, 600, undefined, true);
    const postcode = normalizeUKPostcode(data.postcode);
    if (!postcode) return { state: "not_found" };
    try {
      const response = await fetch("https://api.postcodes.io/postcodes/" + encodeURIComponent(postcode), {
        signal: AbortSignal.timeout(5000), redirect: "error", headers: { accept: "application/json" },
      });
      if (response.status === 404) return { state: "not_found" };
      if (!response.ok) return { state: "unavailable" };
      const raw = await response.text();
      if (raw.length > 32768) return { state: "unavailable" };
      const area = parseCouncilArea(JSON.parse(raw), postcode);
      return area ? { state: "found", area, checkedAt: new Date().toISOString() } : { state: "unavailable" };
    } catch { return { state: "unavailable" }; }
  });
