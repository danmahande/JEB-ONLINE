import type { Product } from "./types";
import {
  defaultProductVariant,
  productPricePerKg,
  storedWeightKg,
} from "./variants";

/* The catalog toolbar's sort. One rule towers over the rest: grains stay
   before hardware in EVERY order, because the two racks price differently
   (grain per kilogram, hardware per piece) — a cross-category price
   comparison would rank a $0.50/kg grain under a $1 nail and call it
   "low to high". Inside one category prices compare on the same unit,
   using the same helpers the grid tiles use. */

export type CatalogSortKey = "featured" | "price-asc" | "price-desc" | "name";

export const SORT_OPTIONS: { key: CatalogSortKey; label: string }[] = [
  { key: "featured", label: "Featured" },
  { key: "price-asc", label: "Price: low to high" },
  { key: "price-desc", label: "Price: high to low" },
  { key: "name", label: "Name: A to Z" },
];

/** GRAINS first — every key keeps the two racks in the same order the
    catalog feed itself uses (category asc). */
function categoryRank(product: Product): number {
  return product.category === "GRAINS" ? 0 : 1;
}

/** One product's comparable price in USD, or null when it has none
    (a grain with no weighable variant). Null prices sort last in both
    directions. Grain = price per kilogram; hardware = the default
    variant's unit price — the same numbers the tiles print. */
function priceOf(product: Product): number | null {
  if (product.category === "GRAINS") {
    return productPricePerKg(
      product.unitSellingPrice,
      product.variants,
      storedWeightKg(product.weight) ?? 0
    );
  }
  const variant = defaultProductVariant(product.variants);
  return product.unitSellingPrice + (variant?.priceDelta ?? 0);
}

function byName(a: Product, b: Product): number {
  return a.productLabel.localeCompare(b.productLabel);
}

/** Sort the catalog for the toolbar. Pure: never mutates the input.
    Array#sort is stable (ES2019), so equal keys keep feed order. */
export function sortProducts(
  products: Product[],
  key: CatalogSortKey
): Product[] {
  const copy = [...products];
  switch (key) {
    case "featured":
      // The feed's own order (name-sorted today), racks kept apart.
      return copy.sort((a, b) => categoryRank(a) - categoryRank(b));
    case "name":
      return copy.sort(
        (a, b) => categoryRank(a) - categoryRank(b) || byName(a, b)
      );
    case "price-asc":
    case "price-desc": {
      const direction = key === "price-asc" ? 1 : -1;
      return copy.sort((a, b) => {
        if (categoryRank(a) !== categoryRank(b)) {
          return categoryRank(a) - categoryRank(b);
        }
        const priceA = priceOf(a);
        const priceB = priceOf(b);
        if (priceA === null && priceB === null) return byName(a, b);
        if (priceA === null) return 1;
        if (priceB === null) return -1;
        if (priceA === priceB) return byName(a, b);
        return (priceA - priceB) * direction;
      });
    }
  }
}
