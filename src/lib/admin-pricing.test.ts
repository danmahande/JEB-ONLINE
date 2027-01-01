import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildQuickAddPayload,
  formatLocalAmount,
  localPerKgFromUsdUnitPrice,
  localUnitCostFromUsd,
  localPerUnitFromUsdUnitPrice,
  marginSummary,
  packPriceLocalFromPriceDelta,
  priceDeltaUsdFromPackPrice,
  productFromQuickAddPayload,
  quickAddPreviewPrice,
  rateChangeCheck,
  ratePatchDecision,
  suggestProductCode,
  unitCostUsdForSubmit,
  usdUnitCostFromLocal,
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
        unitCost: "1600",
        variants: [
          { label: "50KG BAG", packPriceLocal: 100000, weightKg: 50 },
          { label: "25KG BAG", packPriceLocal: 50000, weightKg: 25 },
        ],
      },
      UG
    );
    assert.equal(payload.openingStock, 20);
    // The first pack is the default: its price is the main price times its
    // weight, so the typed per-kg price survives exactly.
    assert.equal(payload.variants[0].label, "50KG BAG");
    assert.equal(payload.variants[0].priceDelta, 0);
    assert.equal(payload.variants[0].weightKg, 50);
    // The second pack keeps its own typed shilling price as a dollar
    // difference from the main price.
    assert.equal(payload.variants[1].priceDelta, -13.5135);
    // Cost is stored per default pack: 1,600 UGX/kg × 50 kg.
    assert.equal(payload.unitCost, 21.6216);
    const product = productFromQuickAddPayload(payload);
    const perKgUsd = productPricePerKg(
      product.unitSellingPrice,
      product.variants,
      storedWeightKg(product.weight) ?? 0
    );
    assert.equal(Math.round((perKgUsd ?? Number.NaN) * UG.rateToUsd), 2000);
  });
});

describe("admin pricing — exchange rate guards", () => {
  it("labels the size of a rate change at the 10 and 50 percent boundaries", () => {
    // old rate 1000 makes every percentage exact; percent is compared after
    // one-decimal rounding because binary floats make 10.1 "10.100000...1".
    const cases: [number, number, number, "ok" | "warn" | "blocked"][] = [
      [1000, 1000, 0, "ok"],
      [1000, 1099, 9.9, "ok"],
      [1000, 1100, 10, "ok"],
      [1000, 1101, 10.1, "warn"],
      [1000, 1499, 49.9, "warn"],
      [1000, 1500, 50, "warn"],
      [1000, 1501, 50.1, "blocked"],
    ];
    for (const [oldRate, newRate, percent, level] of cases) {
      const check = rateChangeCheck(oldRate, newRate);
      assert.equal(check.level, level, `${oldRate}→${newRate} should be ${level}`);
      assert.equal(
        Math.round(check.percent * 10) / 10,
        percent,
        `${oldRate}→${newRate} should be ${percent} percent`
      );
    }
  });

  it("blocks a ten-times typo and keeps a sign on decreases", () => {
    const typo = rateChangeCheck(3700, 37000);
    assert.equal(typo.level, "blocked");
    assert.equal(Math.round(typo.percent), 900);
    const decrease = rateChangeCheck(3700, 2960);
    assert.equal(decrease.level, "warn");
    assert.equal(Math.round(decrease.percent * 10) / 10, -20);
    const bigDecrease = rateChangeCheck(1000, 400);
    assert.equal(bigDecrease.level, "blocked");
    assert.equal(Math.round(bigDecrease.percent), -60);
  });

  it("treats a missing old rate as nothing to compare with", () => {
    assert.deepEqual(rateChangeCheck(0, 3700), { percent: 0, level: "ok" });
    assert.deepEqual(rateChangeCheck(Number.NaN, 3700), { percent: 0, level: "ok" });
    assert.deepEqual(rateChangeCheck(-1, 3700), { percent: 0, level: "ok" });
  });

  it("server decision: blocked changes need an explicit confirmation", () => {
    assert.deepEqual(
      ratePatchDecision({ currentRate: 3700, nextRate: 3800 }),
      { allowed: true }
    );
    assert.deepEqual(
      ratePatchDecision({ currentRate: 3700, nextRate: 4200 }),
      { allowed: true }
    );
    assert.deepEqual(
      ratePatchDecision({ currentRate: 3700, nextRate: 37000 }),
      { allowed: false, changePercent: 900 }
    );
    assert.deepEqual(
      ratePatchDecision({ currentRate: 1000, nextRate: 400 }),
      { allowed: false, changePercent: -60 }
    );
    assert.deepEqual(
      ratePatchDecision({
        currentRate: 3700,
        nextRate: 37000,
        confirmLargeChange: true,
      }),
      { allowed: true }
    );
  });
});

describe("admin pricing — cost in the home currency", () => {
  it("round-trips costs for UGX, TZS and CDF", () => {
    for (const region of [UG, TZ, CD]) {
      for (const localCost of [800, 1650, 12500]) {
        const usd = usdUnitCostFromLocal({
          localCost,
          rateToUsd: region.rateToUsd,
          packWeightKg: 1,
        });
        assert.equal(
          localUnitCostFromUsd({
            unitCost: usd,
            rateToUsd: region.rateToUsd,
            packWeightKg: 1,
          }),
          localCost,
          `${region.currency} ${localCost} should round-trip exactly`
        );
      }
    }
  });

  it("scales the stored cost with the default pack weight", () => {
    // 2,000 UGX per kg on a 25 kg pack is a 50,000 UGX pack.
    const usd = usdUnitCostFromLocal({
      localCost: 2000,
      rateToUsd: UG.rateToUsd,
      packWeightKg: 25,
    });
    assert.equal(usd, 13.5135);
    assert.equal(
      localUnitCostFromUsd({ unitCost: usd, rateToUsd: UG.rateToUsd, packWeightKg: 25 }),
      2000
    );
  });

  it("keeps the exact stored dollar cost when the field was not edited", () => {
    const stored = 14.1;
    assert.equal(
      unitCostUsdForSubmit({
        storedUsd: stored,
        edited: false,
        localCost: "2087",
        rateToUsd: UG.rateToUsd,
        packWeightKg: 25,
      }),
      stored
    );
    // An edited cost converts; an emptied one becomes zero.
    assert.equal(
      unitCostUsdForSubmit({
        storedUsd: stored,
        edited: true,
        localCost: "2087",
        rateToUsd: UG.rateToUsd,
        packWeightKg: 25,
      }),
      14.1014
    );
    assert.equal(
      unitCostUsdForSubmit({
        storedUsd: stored,
        edited: true,
        localCost: "",
        rateToUsd: UG.rateToUsd,
        packWeightKg: 25,
      }),
      0
    );
  });

  it("summarises profit and stays quiet without a cost", () => {
    assert.deepEqual(marginSummary(2000, 1650), { profit: 350, percent: 17.5 });
    assert.deepEqual(marginSummary(2000, 2120), { profit: -120, percent: -6 });
    assert.equal(marginSummary(2000, 0), null);
    assert.equal(marginSummary(2000, Number.NaN), null);
    assert.equal(marginSummary(0, 500), null);
  });
});

describe("admin pricing — pack prices instead of dollar differences", () => {
  it("round-trips positive and negative deltas through the pack price", () => {
    // Seeded maize: main price $18.40 for the 25 kg pack.
    const mainUnitPriceUsd = 18.4;
    // 50 kg pack at 131,720 UGX is $35.60 — a +$17.20 difference.
    const fiftyKg = priceDeltaUsdFromPackPrice({
      packPriceLocal: 131720,
      mainUnitPriceUsd,
      rateToUsd: UG.rateToUsd,
    });
    assert.equal(fiftyKg, 17.2);
    assert.equal(
      packPriceLocalFromPriceDelta({
        priceDelta: fiftyKg,
        mainUnitPriceUsd,
        rateToUsd: UG.rateToUsd,
      }),
      131720
    );
    // 5 kg pack at 18,130 UGX is $4.90 — a -$13.50 difference.
    const fiveKg = priceDeltaUsdFromPackPrice({
      packPriceLocal: 18130,
      mainUnitPriceUsd,
      rateToUsd: UG.rateToUsd,
    });
    assert.equal(fiveKg, -13.5);
    assert.equal(
      packPriceLocalFromPriceDelta({
        priceDelta: fiveKg,
        mainUnitPriceUsd,
        rateToUsd: UG.rateToUsd,
      }),
      18130
    );
  });

  it("gives the default pack the main price and a pack priced like the main pack delta zero", () => {
    const mainUnitPriceUsd = 18.4;
    // The default pack's price is the main price itself.
    assert.equal(
      packPriceLocalFromPriceDelta({
        priceDelta: 0,
        mainUnitPriceUsd,
        rateToUsd: UG.rateToUsd,
      }),
      68080
    );
    // A pack priced exactly like the main price stores delta zero.
    assert.equal(
      priceDeltaUsdFromPackPrice({
        packPriceLocal: 68080,
        mainUnitPriceUsd,
        rateToUsd: UG.rateToUsd,
      }),
      0
    );
  });
});
