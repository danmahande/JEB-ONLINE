import type { RegionConfig } from "./types";

export type CheckoutRegionResolution =
  | { status: "loading" }
  | { status: "ok"; region: RegionConfig }
  | { status: "unavailable" };

/* Pure resolution of the PINNED checkout country against the served list.
   `regions` is empty while the catalog fetch is in flight -> loading. The
   pinned country in the list -> ok. Anything else (an admin switched the
   corridor off mid-checkout) -> unavailable. Never falls back to another
   region: a checkout that cannot serve the country it opened with must
   stop and say so, not silently re-quote another corridor's currency,
   duty and freight. */
export function resolveCheckoutRegion(
  regions: RegionConfig[],
  pinnedRegion: string
): CheckoutRegionResolution {
  if (regions.length === 0) return { status: "loading" };
  const region = regions.find((r) => r.region === pinnedRegion);
  return region ? { status: "ok", region } : { status: "unavailable" };
}
