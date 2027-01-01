import assert from "node:assert/strict";
import { test } from "node:test";

import { sortProducts } from "./catalog-sort";
import type { Product } from "./types";

/* Minimal product fixture — only the fields the sort reads. */
function makeProduct(
  overrides: Partial<Pick<Product, "productLabel" | "category" | "unitSellingPrice" | "weight" | "variants">> &
    Pick<Product, "productLabel" | "category">
): Product {
  return {
    id: overrides.productLabel,
    productId: overrides.productLabel,
    productLabel: overrides.productLabel,
    description: null,
    brand: null,
    variant: null,
    category: overrides.category,
    merchantId: "m1",
    merchantName: "JEB",
    unit: overrides.category === "GRAINS" ? "KG" : "PIECE",
    weight: overrides.weight ?? null,
    unitCost: 1,
    unitSellingPrice: overrides.unitSellingPrice ?? 10,
    currentStock: 100,
    slug: overrides.productLabel.toLowerCase(),
    image: null,
    hsCode: null,
    originCountry: "UG",
    variants: overrides.variants ?? [],
  };
}

/* A 50 kg sack sold at $100 → $2/kg; the per-kg number is what sorts. */
const rice = makeProduct({
  productLabel: "White rice",
  category: "GRAINS",
  unitSellingPrice: 100,
  variants: [{ label: "50KG", priceDelta: 0, weightKg: 50 }],
});
const maize = makeProduct({
  productLabel: "Maize",
  category: "GRAINS",
  unitSellingPrice: 90,
  variants: [{ label: "90KG", priceDelta: 0, weightKg: 90 }],
});
const cement = makeProduct({
  productLabel: "Cement",
  category: "HARDWARE",
  unitSellingPrice: 8,
  variants: [{ label: "50KG BAG", priceDelta: 0, weightKg: 50 }],
});
const nails = makeProduct({
  productLabel: "Nails",
  category: "HARDWARE",
  unitSellingPrice: 2,
  variants: [{ label: "1KG PACK", priceDelta: 0, weightKg: 1 }],
});

const mixed = [cement, maize, rice, nails];

test("featured keeps grains before hardware, feed order within a rack", () => {
  const sorted = sortProducts(mixed, "featured");
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Maize", "White rice", "Cement", "Nails"]
  );
});

test("price-asc sorts grain per-kg and hardware per-piece inside their racks", () => {
  const sorted = sortProducts(mixed, "price-asc");
  // Maize $1/kg < rice $2/kg; nails $2 < cement $8 — but the racks never mix.
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Maize", "White rice", "Nails", "Cement"]
  );
});

test("price-desc mirrors price-asc inside each rack", () => {
  const sorted = sortProducts(mixed, "price-desc");
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["White rice", "Maize", "Cement", "Nails"]
  );
});

test("prices never compare across categories even when hardware is cheaper", () => {
  // Cheap hardware ($1) vs expensive grain ($5/kg): grains still come first.
  const cheapHardware = makeProduct({
    productLabel: "Washer",
    category: "HARDWARE",
    unitSellingPrice: 1,
  });
  const dearGrain = makeProduct({
    productLabel: "Sorghum",
    category: "GRAINS",
    unitSellingPrice: 500,
    variants: [{ label: "100KG", priceDelta: 0, weightKg: 100 }],
  });
  const sorted = sortProducts([cheapHardware, dearGrain], "price-asc");
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Sorghum", "Washer"]
  );
});

test("name sorts A to Z inside each rack", () => {
  const sorted = sortProducts([nails, rice, cement, maize], "name");
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Maize", "White rice", "Cement", "Nails"]
  );
});

test("price ties break by name", () => {
  const beanA = makeProduct({
    productLabel: "Beans A",
    category: "GRAINS",
    unitSellingPrice: 100,
    variants: [{ label: "50KG", priceDelta: 0, weightKg: 50 }],
  });
  const beanB = makeProduct({
    productLabel: "Beans B",
    category: "GRAINS",
    unitSellingPrice: 100,
    variants: [{ label: "50KG", priceDelta: 0, weightKg: 50 }],
  });
  const sorted = sortProducts([beanB, beanA], "price-asc");
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Beans A", "Beans B"]
  );
});

test("unpriced grain sorts last in both directions", () => {
  // No variants and no parseable weight → pricePerKg null.
  const unpriced = makeProduct({
    productLabel: "Mystery grain",
    category: "GRAINS",
    unitSellingPrice: 10,
    weight: null,
    variants: [],
  });
  const asc = sortProducts([unpriced, maize], "price-asc");
  assert.deepEqual(
    asc.map((p) => p.productLabel),
    ["Maize", "Mystery grain"]
  );
  const desc = sortProducts([unpriced, maize], "price-desc");
  assert.deepEqual(
    desc.map((p) => p.productLabel),
    ["Maize", "Mystery grain"]
  );
});

test("equal key and name keeps feed order (stability)", () => {
  const first = makeProduct({
    productLabel: "Same",
    category: "GRAINS",
    unitSellingPrice: 100,
    variants: [{ label: "50KG", priceDelta: 0, weightKg: 50 }],
  });
  const second = makeProduct({ ...first });
  second.id = "later";
  second.productId = "later";
  const sorted = sortProducts([first, second], "price-asc");
  assert.equal(sorted[0].productId, "Same");
  assert.equal(sorted[1].productId, "later");
});

test("sortProducts never mutates its input", () => {
  const input = [cement, maize, rice, nails];
  const snapshot = input.map((p) => p.productLabel);
  sortProducts(input, "price-desc");
  assert.deepEqual(
    input.map((p) => p.productLabel),
    snapshot
  );
});

test("hardware price uses the default variant's unit price", () => {
  // Default variant = smallest |priceDelta| → +1, not +5.
  const tool = makeProduct({
    productLabel: "Hoe",
    category: "HARDWARE",
    unitSellingPrice: 10,
    variants: [
      { label: "STEEL", priceDelta: 5, weightKg: 2 },
      { label: "WOOD", priceDelta: 1, weightKg: 1 },
    ],
  });
  const cheaper = makeProduct({
    productLabel: "Awl",
    category: "HARDWARE",
    unitSellingPrice: 10,
  });
  const sorted = sortProducts([tool, cheaper], "price-asc");
  // Awl $10 < Hoe $11.
  assert.deepEqual(
    sorted.map((p) => p.productLabel),
    ["Awl", "Hoe"]
  );
});
