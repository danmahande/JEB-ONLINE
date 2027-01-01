import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyCatalogFilters,
  buildPriceBuckets,
  filtersToParams,
  findBucket,
  hasActiveFilters,
  isBuyable,
  parseCatalogFilters,
  parsePriceParam,
  comparablePriceUsd,
  type CatalogFilters,
} from "./catalog-filters";
import type { Product } from "./types";
import type { CatalogCategory } from "./catalog-category";

/* Fixtures — small, shaped like the real feed: grain priced per bag with
   a weighable variant, hardware priced per piece. */

function grain(
  n: number,
  bagPrice: number,
  bagKg: number,
  stockBags: number,
  minStock = 10
): Product {
  return {
    id: `g${n}`,
    productId: `GRN-T-${n}`,
    productLabel: `Grain ${n}`,
    description: null,
    brand: "MERIDIAN FARM CO",
    variant: null,
    category: "GRAINS",
    merchantId: "MCH-1",
    merchantName: "Meridian",
    unit: "BAG",
    weight: `${bagKg}KG`,
    minStock,
    unitCost: bagPrice * 0.8,
    unitSellingPrice: bagPrice,
    currentStock: stockBags,
    currentStockKg: null,
    isActive: true,
    slug: `grain-${n}`,
    image: null,
    hsCode: null,
    originCountry: "UG",
    variants: [{ label: `${bagKg}KG BAG`, priceDelta: 0, weightKg: bagKg }],
  };
}

function hardware(
  n: number,
  price: number,
  stock: number,
  minStock = 10
): Product {
  return {
    id: `h${n}`,
    productId: `HWD-T-${n}`,
    productLabel: `Hardware ${n}`,
    description: null,
    brand: "FORGE & CO",
    variant: null,
    category: "HARDWARE",
    merchantId: "MCH-1",
    merchantName: "Meridian",
    unit: "PIECE",
    weight: "1KG",
    minStock,
    unitCost: price * 0.8,
    unitSellingPrice: price,
    currentStock: stock,
    currentStockKg: null,
    isActive: true,
    slug: `hardware-${n}`,
    image: null,
    hsCode: null,
    originCountry: "UG",
    variants: [{ label: "EACH", priceDelta: 0, weightKg: 1 }],
  };
}

const FEED = [
  grain(1, 10, 50, 100), // $0.20/kg
  grain(2, 30, 50, 100), // $0.60/kg
  grain(3, 50, 50, 0), // $1.00/kg, SOLD OUT
  hardware(1, 2, 100), // $2/piece
  hardware(2, 5, 100), // $5/piece
  hardware(3, 9, 0), // $9/piece, SOLD OUT
];

const params = (entries: Record<string, string>) => ({
  get: (key: string) => entries[key] ?? null,
});

test("parse: empty filters (no params at all)", () => {
  assert.deepEqual(parseCatalogFilters(params({})), {
    category: "ALL",
    price: null,
    inStockOnly: false,
    sort: "featured",
  });
});

test("parse: each filter alone", () => {
  assert.equal(parseCatalogFilters(params({ cat: "grains" })).category, "GRAINS");
  assert.equal(parseCatalogFilters(params({ cat: "hardware" })).category, "HARDWARE");
  // interim 2027-01 spelling still lands on the hardware rack
  assert.equal(parseCatalogFilters(params({ cat: "tools" })).category, "HARDWARE");
  assert.equal(parseCatalogFilters(params({ price: "0.2-1" })).price, "0.2-1");
  assert.equal(parseCatalogFilters(params({ stock: "1" })).inStockOnly, true);
  assert.equal(parseCatalogFilters(params({ sort: "price-asc" })).sort, "price-asc");
});

test("parse: combinations", () => {
  const filters = parseCatalogFilters(
    params({ cat: "grains", price: "0.2-0.6", stock: "1", sort: "name" })
  );
  assert.deepEqual(filters, {
    category: "GRAINS",
    price: "0.2-0.6",
    inStockOnly: true,
    sort: "name",
  });
});

test("parse: malformed values never blank the catalog", () => {
  assert.equal(parseCatalogFilters(params({ cat: "fertilizer" })).category, "ALL");
  assert.equal(parseCatalogFilters(params({ price: "under-ten" })).price, null);
  assert.equal(parseCatalogFilters(params({ price: "5-2" })).price, null);
  assert.equal(parseCatalogFilters(params({ price: "-5-2" })).price, null);
  assert.equal(parseCatalogFilters(params({ stock: "yes" })).inStockOnly, false);
  assert.equal(parseCatalogFilters(params({ sort: "random" })).sort, "featured");
});

test("round trip: filters -> params -> filters", () => {
  const filters: CatalogFilters = {
    category: "HARDWARE",
    price: "2-5",
    inStockOnly: true,
    sort: "price-desc",
  };
  const written = filtersToParams(filters);
  assert.deepEqual(written, {
    cat: "hardware",
    price: "2-5",
    stock: "1",
    sort: "price-desc",
  });
  assert.deepEqual(
    parseCatalogFilters(
      params(
        Object.fromEntries(
          Object.entries(written).filter(([, v]) => v !== null)
        )
      )
    ),
    filters
  );
});

test("round trip: defaults write nothing", () => {
  assert.deepEqual(filtersToParams({ category: "ALL", price: null, inStockOnly: false, sort: "featured" }), {
    cat: null,
    price: null,
    stock: null,
    sort: null,
  });
});

test("hasActiveFilters: category, price, stock each count; sort does not", () => {
  const base: CatalogFilters = { category: "ALL", price: null, inStockOnly: false, sort: "featured" };
  assert.equal(hasActiveFilters(base), false);
  assert.equal(hasActiveFilters({ ...base, category: "GRAINS" }), true);
  assert.equal(hasActiveFilters({ ...base, price: "0-1" }), true);
  assert.equal(hasActiveFilters({ ...base, inStockOnly: true }), true);
  assert.equal(hasActiveFilters({ ...base, sort: "name" }), false);
});

test("comparablePriceUsd: per kg for grain, per unit for hardware", () => {
  assert.equal(comparablePriceUsd(FEED[0]), 0.2);
  assert.equal(comparablePriceUsd(FEED[3]), 2);
});

test("comparablePriceUsd: grain with no weighable variant has no price", () => {
  const unweighable: Product = {
    ...grain(9, 10, 50, 10),
    variants: [],
    weight: null,
  };
  assert.equal(comparablePriceUsd(unweighable), null);
  assert.equal(isBuyable(unweighable), false);
});

test("apply: category alone keeps racks apart and orders grain first", () => {
  const out = applyCatalogFilters(FEED, { ...NO_F(), category: "GRAINS" });
  assert.deepEqual(
    out.map((p) => p.productId),
    ["GRN-T-1", "GRN-T-2", "GRN-T-3"]
  );
  const hw = applyCatalogFilters(FEED, { ...NO_F(), category: "HARDWARE" });
  assert.deepEqual(
    hw.map((p) => p.productId),
    ["HWD-T-1", "HWD-T-2", "HWD-T-3"]
  );
});

test("apply: price alone filters on the comparable price", () => {
  const out = applyCatalogFilters(FEED, { ...NO_F(), price: "0.5-5" });
  // $0.60 and $1.00/kg grains, $2 and $5 hardware (the $9 piece is above
  // the top); grains stay before hardware in every order
  assert.deepEqual(
    out.map((p) => p.productId),
    ["GRN-T-2", "GRN-T-3", "HWD-T-1", "HWD-T-2"]
  );
});

test("apply: open-top price bucket", () => {
  const out = applyCatalogFilters(FEED, { ...NO_F(), price: "5-" });
  assert.deepEqual(
    out.map((p) => p.productId),
    ["HWD-T-2", "HWD-T-3"]
  );
});

test("apply: in stock alone drops sold-out tiles", () => {
  const out = applyCatalogFilters(FEED, { ...NO_F(), inStockOnly: true });
  assert.deepEqual(
    out.map((p) => p.productId),
    ["GRN-T-1", "GRN-T-2", "HWD-T-1", "HWD-T-2"]
  );
});

test("apply: sort alone (price low to high, grain and hardware compared per rack)", () => {
  const out = applyCatalogFilters(FEED, { ...NO_F(), sort: "price-asc" });
  assert.deepEqual(
    out.map((p) => p.productId),
    ["GRN-T-1", "GRN-T-2", "GRN-T-3", "HWD-T-1", "HWD-T-2", "HWD-T-3"]
  );
});

test("apply: combination — grain rack, in stock, priced under $0.30/kg, name order", () => {
  const out = applyCatalogFilters(FEED, {
    category: "GRAINS",
    price: "0-0.3",
    inStockOnly: true,
    sort: "name",
  });
  assert.deepEqual(out.map((p) => p.productId), ["GRN-T-1"]);
});

test("apply: out-of-stock handling — sold-out grain is excluded by stock, kept otherwise", () => {
  const withStock = applyCatalogFilters(FEED, { ...NO_F(), category: "GRAINS", inStockOnly: true });
  assert.equal(withStock.length, 2);
  const withoutStock = applyCatalogFilters(FEED, { ...NO_F(), category: "GRAINS" });
  assert.equal(withoutStock.length, 3);
});

test("buckets: grain — per-kg prices, nice edges, open top, sorted", () => {
  const buckets = buildPriceBuckets(FEED, "GRAINS");
  assert.ok(buckets.length >= 1 && buckets.length <= 4, "at most four ranges");
  const ids = buckets.map((b) => b.id);
  assert.deepEqual([...ids].sort(), ids, "ids already sorted");
  const last = buckets[buckets.length - 1];
  assert.equal(last.max, null, "top bucket is open");
  // every priced grain falls inside at least one bucket
  for (const price of [0.2, 0.6, 1]) {
    assert.ok(
      buckets.some((b) => price >= b.min && (b.max === null || price <= b.max)),
      `${price} covered`
    );
  }
});

test("buckets: hardware — per-unit prices", () => {
  const buckets = buildPriceBuckets(FEED, "HARDWARE");
  assert.ok(buckets.length >= 1);
  for (const price of [2, 5, 9]) {
    assert.ok(
      buckets.some((b) => price >= b.min && (b.max === null || price <= b.max)),
      `${price} covered`
    );
  }
  // edges are nice numbers (1 / 2 / 2.5 / 5 x 10^k)
  for (const bucket of buckets) {
    assert.ok(nice(bucket.min), `${bucket.min} is nice`);
  }
});

function nice(value: number): boolean {
  const mantissa = value / Math.pow(10, Math.floor(Math.log10(value)));
  return [1, 2, 2.5, 5, 10].some((n) => Math.abs(mantissa - n) < 1e-9);
}

test("buckets: single product collapses to one range", () => {
  const buckets = buildPriceBuckets([FEED[3]], "HARDWARE");
  assert.equal(buckets.length, 1);
  assert.equal(buckets[0].min, 2);
  assert.equal(buckets[0].max, null);
});

test("buckets: equal prices collapse to one range", () => {
  const equal = [hardware(1, 5, 10), hardware(2, 5, 20), hardware(3, 5, 30)];
  const buckets = buildPriceBuckets(equal, "HARDWARE");
  assert.equal(buckets.length, 1);
  assert.equal(buckets[0].min, 5);
});

test("buckets: no priced products -> empty list (the panel shows its hint)", () => {
  const unweighable: Product = {
    ...grain(9, 10, 50, 10),
    variants: [],
    weight: null,
  };
  assert.deepEqual(buildPriceBuckets([unweighable], "GRAINS"), []);
});

test("buckets: a wide spread yields four ranges with strictly rising edges", () => {
  const wide = [
    hardware(1, 1, 10),
    hardware(2, 4, 10),
    hardware(3, 12, 10),
    hardware(4, 30, 10),
    hardware(5, 80, 10),
    hardware(6, 200, 10),
    hardware(7, 500, 10),
  ];
  const buckets = buildPriceBuckets(wide, "HARDWARE");
  assert.equal(buckets.length, 4);
  for (let i = 1; i < buckets.length; i++) {
    assert.ok(buckets[i].min > buckets[i - 1].min, "strictly rising");
    if (buckets[i - 1].max !== null) {
      assert.equal(buckets[i].min, buckets[i - 1].max, "contiguous");
    }
  }
});

test("findBucket: matches by id, null for stale ids", () => {
  const buckets = buildPriceBuckets(FEED, "HARDWARE");
  const first = buckets[0];
  assert.equal(findBucket(buckets, first.id), first);
  assert.equal(findBucket(buckets, "999-1000"), null);
  assert.equal(findBucket(buckets, null), null);
});

test("parsePriceParam: forms", () => {
  assert.deepEqual(parsePriceParam("0.5-2"), { min: 0.5, max: 2 });
  assert.deepEqual(parsePriceParam("5-"), { min: 5, max: null });
  assert.equal(parsePriceParam(""), null);
  assert.equal(parsePriceParam(null), null);
  assert.equal(parsePriceParam("a-b"), null);
  assert.equal(parsePriceParam("2-1"), null);
});

function NO_F(): CatalogFilters {
  return { category: "ALL", price: null, inStockOnly: false, sort: "featured" };
}

/* catalog-category and catalog-sort are exercised by their own suites;
   this file pins the filter pipeline on top of them. */
void (0 as unknown as CatalogCategory);
