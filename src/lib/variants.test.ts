import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGrainCartLine,
  buildGrainCartLineFromPacks,
  defaultProductVariant,
  normalizeCartQuantity,
  parseProductVariants,
  productPricePerKg,
  readStoredVariants,
  reconcileCartLines,
  shouldReconcileCart,
  storedWeightKg,
} from "./variants";
import { quoteCart } from "./format";
import type { CartLine, Product, RegionConfig } from "./types";

// Regression context: every reader of Product.variants used to call
// JSON.parse(p.variants || "[]") inline. /api/products did it inside an
// unguarded .map(), so ONE malformed row turned the entire catalog feed into a
// 500 for every buyer — while the PDP twelve files away already wrapped the
// same value in try/catch. These tests pin the shared contract.
describe("parseProductVariants (read path — must never throw)", () => {
  it("returns [] for empty, null and undefined input", () => {
    assert.deepEqual(parseProductVariants(""), []);
    assert.deepEqual(parseProductVariants(null), []);
    assert.deepEqual(parseProductVariants(undefined), []);
  });

  it("returns [] instead of throwing on malformed JSON", () => {
    assert.deepEqual(parseProductVariants("{not json"), []);
    assert.deepEqual(parseProductVariants(""), []);
    assert.deepEqual(parseProductVariants("undefined"), []);
  });

  it("returns [] when the JSON is valid but not an array", () => {
    assert.deepEqual(parseProductVariants('{"label":"25KG BAG"}'), []);
    assert.deepEqual(parseProductVariants('"25KG BAG"'), []);
    assert.deepEqual(parseProductVariants("3"), []);
    assert.deepEqual(parseProductVariants("null"), []);
  });

  it("keeps well-formed variants verbatim", () => {
    const raw = JSON.stringify([
      { label: "5KG BAG", priceDelta: -13.5, weightKg: 5 },
      { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
    ]);
    assert.deepEqual(parseProductVariants(raw), [
      { label: "5KG BAG", priceDelta: -13.5, weightKg: 5 },
      { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
    ]);
  });

  it("drops only the damaged entries, keeping the usable ones", () => {
    const raw = JSON.stringify([
      { label: "5KG BAG", priceDelta: -13.5, weightKg: 5 },
      { label: "BROKEN" },
      null,
      "nope",
      { label: "50KG BAG", priceDelta: 17.2, weightKg: 50 },
    ]);
    assert.deepEqual(parseProductVariants(raw), [
      { label: "5KG BAG", priceDelta: -13.5, weightKg: 5 },
      { label: "50KG BAG", priceDelta: 17.2, weightKg: 50 },
    ]);
  });

  it("rejects non-finite numbers rather than passing NaN into pricing", () => {
    const raw = JSON.stringify([
      { label: "BAD", priceDelta: Number.NaN, weightKg: 5 },
      { label: "ALSO BAD", priceDelta: 0, weightKg: null },
    ]);
    assert.deepEqual(parseProductVariants(raw), []);
  });
});

describe("readStoredVariants (admin write path — must report damage)", () => {
  it("treats absent and empty storage as clean", () => {
    assert.deepEqual(readStoredVariants(""), { variants: [], malformed: false });
    assert.deepEqual(readStoredVariants(null), {
      variants: [],
      malformed: false,
    });
    assert.deepEqual(readStoredVariants("[]"), {
      variants: [],
      malformed: false,
    });
  });

  it("flags unparseable, non-array and partly-invalid storage as malformed", () => {
    assert.equal(readStoredVariants("{not json").malformed, true);
    assert.equal(readStoredVariants('{"a":1}').malformed, true);
    assert.equal(
      readStoredVariants(JSON.stringify([{ label: "ok", priceDelta: 0, weightKg: 1 }, 7]))
        .malformed,
      true
    );
  });

  it("returns the usable variants alongside the flag", () => {
    const result = readStoredVariants(
      JSON.stringify([
        { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
        null,
      ])
    );
    assert.deepEqual(result.variants, [
      { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
    ]);
    assert.equal(result.malformed, true);
  });
});

describe("grain pricing helpers", () => {
  const variants = [
    { label: "5KG BAG", priceDelta: -13.5, weightKg: 5 },
    { label: "25KG BAG", priceDelta: 0, weightKg: 25 },
    { label: "50KG BAG", priceDelta: 17.2, weightKg: 50 },
  ];

  it("uses the default variant and derives a per-kilogram price", () => {
    assert.equal(defaultProductVariant(variants)?.label, "25KG BAG");
    assert.equal(productPricePerKg(18.4, variants), 18.4 / 25);
  });

  it("uses the stored package weight when variants are absent", () => {
    assert.equal(storedWeightKg("25KG"), 25);
    assert.equal(productPricePerKg(18.4, [], storedWeightKg("25KG") ?? 0), 18.4 / 25);
  });

  it("returns null when no positive weight is available", () => {
    assert.equal(storedWeightKg("unknown"), null);
    assert.equal(productPricePerKg(18.4, []), null);
  });
});

describe("grain cart lines and reconciliation", () => {
  const maize: Product = {
    id: "maize-row",
    productId: "maize",
    productLabel: "Maize",
    description: null,
    brand: "Jeb",
    variant: null,
    category: "GRAINS",
    merchantId: "jeb",
    merchantName: "Jeb Online",
    unit: "kg",
    weight: "25KG",
    unitCost: 10,
    unitSellingPrice: 18.4,
    currentStock: 10,
    currentStockKg: 500,
    isActive: true,
    slug: "maize",
    image: null,
    hsCode: null,
    originCountry: "UG",
    variants: [{ label: "25KG BAG", priceDelta: 0, weightKg: 25 }],
  };

  it("converts grain packs into one KG line and merges by quantity", () => {
    const packLine = buildGrainCartLineFromPacks(maize, 2, maize.variants[0]);
    assert.ok(packLine);
    assert.equal(packLine.variantLabel, "KG");
    assert.equal(packLine.weightKg, 1);
    assert.equal(packLine.qty, 50);

    const merged = buildGrainCartLine(maize, 60);
    assert.ok(merged);
    assert.equal(merged.qty, 60);
  });

  it("normalizes quantity for stock, decimals, negatives and invalid values", () => {
    assert.equal(normalizeCartQuantity(501, 500, 1), 500);
    assert.equal(normalizeCartQuantity(12.9, 500, 1), 12);
    assert.equal(normalizeCartQuantity(-4, 500, 0), 0);
    assert.equal(normalizeCartQuantity(Number.NaN, 500, 0), 0);
  });

  it("builds no grain line for zero or negative kilograms (tile clear path)", () => {
    // The tile's cleared box and the minus button at the step floor call
    // onChange(0) meaning "remove the line". Normalizing 0 up to the 1 kg
    // minimum here used to resurrect a 1 kg line the customer just cleared
    // and kept the qty-0 removal branch in product-grid.tsx dead.
    assert.equal(buildGrainCartLine(maize, 0), null);
    assert.equal(buildGrainCartLine(maize, -5), null);
    assert.equal(buildGrainCartLine(maize, Number.NaN), null);
  });

  it("reconciles stale grain and unavailable hardware lines", () => {
    const hardware: Product = {
      ...maize,
      productId: "cement",
      productLabel: "Cement",
      category: "HARDWARE",
      weight: "50KG",
      unitSellingPrice: 12,
      currentStock: 0,
      variants: [{ label: "50KG BAG", priceDelta: 0, weightKg: 50 }],
    };

    const stale: CartLine[] = [
      {
        productId: "maize",
        slug: "maize",
        productLabel: "Maize",
        brand: "Jeb",
        variantLabel: "25KG BAG",
        unitPriceUsd: 18,
        weightKg: 25,
        qty: 2,
        image: null,
        maxStock: 10,
      },
    ];

    const result = reconcileCartLines(stale, [maize, hardware]);
    assert.equal(result.changed, true);
    assert.equal(result.lines.length, 1);
    assert.equal(result.lines[0].variantLabel, "KG");
    assert.equal(result.lines[0].unitPriceUsd, 18.4 / 25);
    assert.equal(result.lines[0].maxStock, 500);
    assert.equal(result.lines[0].qty, 50);

    const unavailable = reconcileCartLines(
      [
        {
          productId: "cement",
          slug: "cement",
          productLabel: "Cement",
          brand: "Jeb",
          variantLabel: "50KG BAG",
          unitPriceUsd: 12,
          weightKg: 50,
          qty: 1,
          image: null,
          maxStock: 1,
        },
      ],
      [hardware]
    );
    assert.equal(unavailable.changed, true);
    assert.deepEqual(unavailable.lines, []);
  });

  it("keeps cart bar and quote weight totals consistent", () => {
    const maizeLine = buildGrainCartLine(maize, 60);
    assert.ok(maizeLine);
    const region: RegionConfig = {
      region: "UG",
      countryName: "Uganda",
      currency: "USD",
      symbol: "$",
      rateToUsd: 1,
      dutyRate: 0,
      vatRate: 0,
      shippingBase: 0,
      shippingPerKg: 0,
      etaDays: "1 day",
      etaDaysMin: 1,
      etaDaysMax: 1,
      isEac: true,
    };
    const quote = quoteCart([maizeLine], region);
    const tileKilograms = 60;
    assert.equal(quote.totalWeightKg, tileKilograms);
  });

  it("returns saved lines unchanged when the catalog arrives empty", () => {
    // A transient empty-success feed must never read as "every product is
    // gone" — that would wipe the saved cart. Pinned by the page guard too
    // (shouldReconcileCart), but the function must be safe from any caller.
    const saved = [
      {
        productId: "maize",
        slug: "maize",
        productLabel: "Maize",
        brand: "Jeb",
        variantLabel: "KG",
        unitPriceUsd: 18.4 / 25,
        weightKg: 1,
        qty: 60,
        image: null,
        maxStock: 500,
      },
    ];
    const result = reconcileCartLines(saved, []);
    assert.equal(result.changed, false);
    assert.deepEqual(result.lines, saved);
  });

  it("still removes lines whose product is missing from a non-empty catalog", () => {
    // The empty-catalog guard is a guard, not a blanket pardon: once the
    // catalog is non-empty, a line whose product is genuinely gone drops.
    const maizeLine = buildGrainCartLine(maize, 60);
    assert.ok(maizeLine);
    const ghostLine = {
      ...maizeLine,
      productId: "discontinued",
      variantLabel: "25KG BAG",
      weightKg: 25,
      qty: 2,
    };
    const result = reconcileCartLines([ghostLine, maizeLine], [maize]);
    assert.equal(result.changed, true);
    assert.equal(result.lines.length, 1);
    assert.equal(result.lines[0].productId, "maize");
  });
});

describe("shouldReconcileCart (page reconcile-effect gate)", () => {
  const ready = {
    loading: false,
    error: null as string | null,
    productCount: 14,
    hasHydrated: true,
    alreadyReconciled: false,
  };

  it("returns true when nothing blocks the reconcile", () => {
    assert.equal(shouldReconcileCart(ready), true);
  });

  it("returns false while the catalog is still loading", () => {
    assert.equal(shouldReconcileCart({ ...ready, loading: true }), false);
  });

  it("returns false when the load failed", () => {
    assert.equal(
      shouldReconcileCart({ ...ready, error: "stock feed responded 500" }),
      false
    );
  });

  it("returns false when the catalog arrived empty without an error", () => {
    // The transient empty-success case — an empty list is a WAIT, never a
    // signal that every product is gone.
    assert.equal(shouldReconcileCart({ ...ready, productCount: 0 }), false);
  });

  it("returns false before the saved cart has been read from storage", () => {
    assert.equal(shouldReconcileCart({ ...ready, hasHydrated: false }), false);
  });

  it("returns false once this load has already been reconciled", () => {
    assert.equal(shouldReconcileCart({ ...ready, alreadyReconciled: true }), false);
  });

  it("returns false when any combination of blockers applies", () => {
    assert.equal(
      shouldReconcileCart({ ...ready, loading: true, productCount: 0 }),
      false
    );
    assert.equal(
      shouldReconcileCart({ ...ready, hasHydrated: false, alreadyReconciled: true }),
      false
    );
  });
});
