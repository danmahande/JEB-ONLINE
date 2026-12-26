import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildQuickAddPayload,
  formatLocalAmount,
  localPerKgFromUsdUnitPrice,
  localPerUnitFromUsdUnitPrice,
  productFromQuickAddPayload,
  quickAddPreviewPrice,
  suggestProductCode,
  usdUnitPriceFromLocalPerKg,
} from "./admin-pricing";
import { grainStockLimit, productPricePerKg, storedWeightKg } from "./variants";

const UG = { currency: "UGX", rateToUsd: 3700 };
const TZ = { currency: "TZS", rateToUsd: 2620 };
const CD = { currency: "CDF", rateToUsd: 2850 };

describe("admin pricing — dollar price from a typed shilling price", () => {
  it("round-trips whole UGX prices through productPricePerKg and the rate", () => {
    for (const localPerKg of [2000, 2150, 18500, 100, 50, 1]) {
      const unitPrice = usdUnitPriceFromLocalPerKg({
        localPerKg,
        rateToUsd: UG.rateToUsd,
        packWeightKg: 1,
        priceDelta: 0,
      });
      assert.equal(
        Math.round(
          (productPricePerKg(unitPrice, [], 1) ?? Number.NaN) * UG.rateToUsd
        ),
        localPerKg,
        `UGX ${localPerKg} should round-trip exactly`
      );
      assert.equal(
        localPerKgFromUsdUnitPrice({
          unitPrice,
          rateToUsd: UG.rateToUsd,
          packWeightKg: 1,
        }),
        localPerKg
      );
    }
  });

  it("round-trips TZS and CDF prices", () => {
    for (const region of [TZ, CD]) {
      for (const localPerKg of [2000, 2150, 18500, 250]) {
        const unitPrice = usdUnitPriceFromLocalPerKg({
          localPerKg,
          rateToUsd: region.rateToUsd,
          packWeightKg: 1,
        });
        assert.equal(
          localPerKgFromUsdUnitPrice({
            unitPrice,
            rateToUsd: region.rateToUsd,
            packWeightKg: 1,
          }),
          localPerKg,
          `${region.currency} ${localPerKg} should round-trip exactly`
        );
      }
    }
  });

  it("keeps four decimals so very cheap prices survive the rate", () => {
    const unitPrice = usdUnitPriceFromLocalPerKg({
      localPerKg: 1,
      rateToUsd: UG.rateToUsd,
      packWeightKg: 1,
    });
    assert.equal(unitPrice, Math.round(unitPrice * 10000) / 10000);
    assert.equal(localPerKgFromUsdUnitPrice({ unitPrice, rateToUsd: UG.rateToUsd }), 1);
  });

  it("accounts for the default pack weight and price delta", () => {
    const unitPrice = usdUnitPriceFromLocalPerKg({
      localPerKg: 2000,
      rateToUsd: UG.rateToUsd,
      packWeightKg: 25,
      priceDelta: 0,
    });
    // A 25 kg pack must cost 25 × the per-kilo price.
    assert.equal(
      localPerKgFromUsdUnitPrice({
        unitPrice,
        rateToUsd: UG.rateToUsd,
        packWeightKg: 25,
      }),
      2000
    );
  });

  it("rejects impossible inputs instead of returning a bad price", () => {
    assert.throws(() =>
      usdUnitPriceFromLocalPerKg({
        localPerKg: -1,
        rateToUsd: 3700,
        packWeightKg: 1,
      })
    );
    assert.throws(() =>
      usdUnitPriceFromLocalPerKg({
        localPerKg: 2000,
        rateToUsd: 0,
        packWeightKg: 1,
      })
    );
  });

  it("formats local amounts in the owner's currency code", () => {
    assert.equal(formatLocalAmount(2000, UG), "UGX 2,000");
    assert.equal(formatLocalAmount(18500, UG), "UGX 18,500");
    assert.equal(localPerUnitFromUsdUnitPrice(10, UG.rateToUsd), 37000);
  });
});

describe("admin pricing — product codes", () => {
  it("builds a readable code with the API's slug rules", () => {
    const code = suggestProductCode("GRAINS", "White maize", []);
    assert.match(code, /^GRN-WHITE-MAIZE-[A-Z0-9]{3}$/);
    assert.equal(suggestProductCode("HARDWARE", "Claw hammer 16oz", []).startsWith("HWD-CLAW-HAMMER-16OZ-"), true);
    assert.equal(suggestProductCode("GRAINS", "Maïs blanc", []).startsWith("GRN-MAIS-BLANC-"), true);
  });

  it("never returns a code that already exists", () => {
    const existing: string[] = [];
    for (let index = 0; index < 300; index += 1) {
      const code = suggestProductCode("GRAINS", "White maize", existing);
      assert.equal(existing.includes(code), false, `duplicate code ${code}`);
      assert.equal(code.length <= 40, true);
      existing.push(code);
    }
    // A forced collision falls through to a counter suffix.
    const first = suggestProductCode("HARDWARE", "Nails", []);
    const second = suggestProductCode("HARDWARE", "Nails", [first]);
    assert.notEqual(first, second);
  });
});

describe("admin pricing — quick-add payload", () => {
  it("stores grain as a 1 kg variant with exact kilograms and price", () => {
    const payload = buildQuickAddPayload(
      {
        name: "White maize",
        category: "GRAINS",
        price: "2000",
        stock: "1250",
        image: "/products/white-maize.png",
        existingCodes: [],
      },
      UG
    );

    assert.equal(payload.category, "GRAINS");
    assert.equal(payload.unit, "KG");
    assert.equal(payload.weight, "1KG");
    assert.deepEqual(payload.variants, [
      { label: "1KG", priceDelta: 0, weightKg: 1 },
    ]);
    assert.equal(payload.openingStock, 1250);
    assert.equal(payload.originCountry, "UG");
    assert.equal(payload.minStock, 100);
    assert.equal(payload.unitCost, 0);
    assert.equal(payload.brand, null);
    assert.equal(payload.hsCode, null);
    assert.equal(payload.isActive, true);

    // The exact storefront path: create route sets currentStockKg to
    // openingStock × the default variant weight; grainStockLimit reads that.
    const product = productFromQuickAddPayload(payload);
    const perKgUsd = productPricePerKg(
      product.unitSellingPrice,
      product.variants,
      storedWeightKg(product.weight) ?? 0
    );
    assert.equal(Math.round((perKgUsd ?? Number.NaN) * UG.rateToUsd), 2000);
    assert.equal(grainStockLimit(product), 1250);
    assert.deepEqual(quickAddPreviewPrice(payload, UG), {
      amount: 2000,
      unit: "kg",
    });
  });

  it("stores hardware per unit with no variants", () => {
    const payload = buildQuickAddPayload(
      {
        name: "Claw hammer",
        category: "HARDWARE",
        price: "50000",
        stock: "12",
        unit: "piece",
      },
      UG
    );
    assert.equal(payload.unit, "PIECE");
    assert.equal(payload.weight, null);
    assert.deepEqual(payload.variants, []);
    assert.equal(payload.openingStock, 12);
    assert.equal(payload.minStock, 5);
    assert.equal(
      localPerUnitFromUsdUnitPrice(payload.unitSellingPrice, UG.rateToUsd),
      50000
    );
    assert.deepEqual(quickAddPreviewPrice(payload, UG), {
      amount: 50000,
      unit: "piece",
    });
  });

  it("saves a hidden draft when isActive is false", () => {
    const payload = buildQuickAddPayload(
      {
        name: "Draft maize",
        category: "GRAINS",
        price: "",
        stock: "",
        isActive: false,
      },
      UG
    );
    assert.equal(payload.isActive, false);
    assert.equal(payload.unitSellingPrice, 0);
    assert.equal(payload.openingStock, 0);
  });

  it("keeps a typed price per kilogram when advanced pack sizes are present", () => {
    const payload = buildQuickAddPayload(
      {
        name: "Maize",
        category: "GRAINS",
        price: "2000",
        stock: "1000",
        variants: [
          { label: "50KG BAG", priceDelta: 0, weightKg: 50 },
          { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
        ],
      },
      UG
    );
    assert.equal(payload.openingStock, 20);
    const product = productFromQuickAddPayload(payload);
    const perKgUsd = productPricePerKg(
      product.unitSellingPrice,
      product.variants,
      storedWeightKg(product.weight) ?? 0
    );
    assert.equal(Math.round((perKgUsd ?? Number.NaN) * UG.rateToUsd), 2000);
  });
});
