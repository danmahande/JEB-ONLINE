import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lineTotalUsd, quoteCart } from "./format";
import type { CartLine, RegionConfig } from "./types";

// Context: the checkout review step showed each line's UNIT price only, so a
// 50 kg grain line at $2/kg read as "$2.00" — the customer approved a total
// they never saw. lineTotalUsd is the one helper every surface (review step,
// cart surfaces) must use for a line's price.

describe("lineTotalUsd", () => {
  it("multiplies unit price by quantity and rounds to cents", () => {
    assert.equal(lineTotalUsd({ unitPriceUsd: 2, qty: 50 }), 100);
    assert.equal(lineTotalUsd({ unitPriceUsd: 1.85, qty: 3 }), 5.55);
    assert.equal(lineTotalUsd({ unitPriceUsd: 0.3333, qty: 3 }), 1); // 0.9999 → 1.00
  });

  it("keeps the same shape as quoteCart's subtotal, line by line", () => {
    // quoteCart is the pricing authority; its subtotal is the sum of the
    // same products. The two must never disagree on a line.
    const lines: CartLine[] = [
      {
        productId: "P1",
        slug: "rice",
        productLabel: "Rice",
        brand: null,
        variantLabel: "KG",
        unitPriceUsd: 2.15,
        weightKg: 1,
        qty: 60,
        image: null,
        maxStock: 500,
      },
      {
        productId: "P2",
        slug: "soap",
        productLabel: "Soap",
        brand: null,
        variantLabel: "90g bar",
        unitPriceUsd: 0.75,
        weightKg: 0.09,
        qty: 40,
        image: null,
        maxStock: 1000,
      },
    ];
    const region = {
      region: "UG",
      countryName: "Uganda",
      currency: "UGX",
      symbol: "USh",
      rateToUsd: 3700,
      dutyRate: 0,
      vatRate: 0,
      shippingBase: 0,
      shippingPerKg: 0,
      etaDays: "1-2 DAYS",
    } as unknown as RegionConfig;
    const quote = quoteCart(lines, region);
    assert.equal(
      lines.reduce((s, l) => s + lineTotalUsd(l), 0),
      quote.subtotal
    );
  });
});
