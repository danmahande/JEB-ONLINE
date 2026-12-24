import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveCheckoutRegion } from "./checkout-region";
import type { RegionConfig } from "./types";

function region(code: string, countryName: string): RegionConfig {
  return {
    region: code,
    countryName,
    currency: "X",
    symbol: "X",
    rateToUsd: 1,
    dutyRate: 0,
    vatRate: 0,
    shippingBase: 0,
    shippingPerKg: 0,
    etaDays: "1-2 DAYS",
  } as unknown as RegionConfig;
}

describe("resolveCheckoutRegion (checkout pins its country)", () => {
  it("returns loading while the served list is empty (catalog in flight)", () => {
    assert.deepEqual(resolveCheckoutRegion([], "KE"), { status: "loading" });
  });

  it("returns ok with the pinned region when the country is served", () => {
    const ug = region("UG", "Uganda");
    const ke = region("KE", "Kenya");
    const out = resolveCheckoutRegion([ug, ke], "KE");
    assert.deepEqual(out, { status: "ok", region: ke });
  });

  it("returns unavailable for a pinned country that is no longer served — never the first region", () => {
    const ug = region("UG", "Uganda");
    const tz = region("TZ", "Tanzania");
    const out = resolveCheckoutRegion([ug, tz], "KE");
    assert.deepEqual(out, { status: "unavailable" });
    // explicitly: no region object may leak out of an unavailable resolution
    assert.equal("region" in out, false);
  });
});
