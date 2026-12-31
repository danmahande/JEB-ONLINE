import type { Product } from "./types";
import type { CatalogCategory } from "./catalog-category";
import { categoryFromParam, categoryToParam } from "./catalog-category";
import {
  SORT_OPTIONS,
  sortProducts,
  type CatalogSortKey,
} from "./catalog-sort";
import {
  defaultProductVariant,
  grainStockLimit,
  productPricePerKg,
  storedWeightKg,
} from "./variants";

/* The catalog's filter axis — one source for the ?cat=&price=&stock=&sort=
   URL parameters, the filter panel, the active chips and the grid.

   Everything here is PURE: no DOM, no store, no fetch — the whole module
   is unit-testable without React (catalog-filters.test.ts).

   URL shape (written with replaceState by the storefront page):
     ?cat=grains|hardware        (absent = all)
     &price=<min>-<max|max->     (USD per kg for grain, per unit for
                                  hardware; absent = any price)
     &stock=1                    (in stock only)
     &sort=featured|price-asc|price-desc|name (absent = featured) */

export interface CatalogFilters {
  category: CatalogCategory;
  /** bucket id "<min>-<max>" (max empty = open top), or null for any price */
  price: string | null;
  /** hide sold-out and unpriceable products */
  inStockOnly: boolean;
  sort: CatalogSortKey;
}

export const NO_FILTERS: CatalogFilters = {
  category: "ALL",
  price: null,
  inStockOnly: false,
  sort: "featured",
};

/** A price range option for the panel. min/max are USD; max null = open. */
export interface PriceBucket {
  /** "<min>-<max>" (max empty for the open top) — the URL value */
  id: string;
  /** USD lower bound (inclusive) */
  min: number;
  /** USD upper bound (inclusive), or null for the open top */
  max: number | null;
}

/** One product's comparable price in USD — the same number the tile
 *  prints (per kilogram for grain, the default variant's unit price for
 *  hardware), or null when it has none. Shared by the buckets, the
 *  filter and the tests so all three can never drift apart. */
export function comparablePriceUsd(product: Product): number | null {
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

/** The stock limit the tiles enforce (kilograms for grain, units for
 *  hardware) — the filter's "in stock" must agree with the tile's
 *  sold-out state, never invent its own. */
export function catalogStockLimit(product: Product): number {
  return grainStockLimit(product);
}

/** True when the product is buyable at all (stock above zero and a
 *  price to show) — the tile's own `out` condition. */
export function isBuyable(product: Product): boolean {
  return (
    catalogStockLimit(product) > 0 && comparablePriceUsd(product) !== null
  );
}

/* ── URL parsing / writing ────────────────────────────────────────── */

function parseSortKey(value: string | null): CatalogSortKey {
  const found = SORT_OPTIONS.find((o) => o.key === value);
  return found ? found.key : "featured";
}

/** Parse a ?price= bucket id. Returns null for anything that is not a
 *  well-formed "<min>-<max|>" pair of non-negative numbers — a typo in
 *  a shared link must never blank the rack. */
export function parsePriceParam(
  value: string | null | undefined
): { min: number; max: number | null } | null {
  if (!value) return null;
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)?$/.exec(value.trim());
  if (!match) return null;
  const min = Number.parseFloat(match[1]);
  const max = match[2] === undefined ? null : Number.parseFloat(match[2]);
  if (!Number.isFinite(min) || min < 0) return null;
  if (max !== null && (!Number.isFinite(max) || max < min)) return null;
  return { min, max };
}

/** Read the four filter parameters. Unknown or malformed values fall
 *  back to their defaults, never to an empty catalog. */
export function parseCatalogFilters(params: {
  get: (key: string) => string | null;
}): CatalogFilters {
  return {
    category: categoryFromParam(params.get("cat")),
    price: parsePriceParam(params.get("price")) ? params.get("price")!.trim() : null,
    inStockOnly: params.get("stock") === "1",
    sort: parseSortKey(params.get("sort")),
  };
}

/** The URL parameters a filter state carries (null = absent). Pure —
 *  the page does the actual replaceState. */
export function filtersToParams(
  filters: CatalogFilters
): {
  cat: string | null;
  price: string | null;
  stock: "1" | null;
  sort: string | null;
} {
  return {
    cat: categoryToParam(filters.category),
    price: filters.price,
    stock: filters.inStockOnly ? "1" : null,
    sort: filters.sort === "featured" ? null : filters.sort,
  };
}

/** True when anything is filtered beyond the defaults (drives the
 *  chip row and the pill's count badge). */
export function hasActiveFilters(filters: CatalogFilters): boolean {
  return (
    filters.category !== "ALL" ||
    filters.price !== null ||
    filters.inStockOnly
  );
}

/* ── Price buckets ────────────────────────────────────────────────── */

/** Round a price edge to a "nice" number (1 / 2 / 2.5 / 5 × 10^k) so the
 *  ranges read like a human wrote them. Never returns zero or a
 *  negative number. */
function niceNumber(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  const scaled = value / base;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return nice * base;
}

/** Four price ranges covering the products shown in ONE category
 *  (per kg for grain, per unit for hardware — the numbers the tiles
 *  print). Edges sit on the quartiles, rounded to nice numbers and
 *  de-duplicated upward, so the list never shows an empty or negative
 *  range. Degenerate inputs collapse honestly:
 *  - no priced products -> [] (the panel shows its hint instead)
 *  - one distinct price -> a single bucket covering it
 *  - all prices equal -> a single bucket */
export function buildPriceBuckets(
  products: Product[],
  category: CatalogCategory
): PriceBucket[] {
  const prices = products
    .filter((p) => category === "ALL" || p.category === category)
    .map(comparablePriceUsd)
    .filter((price): price is number => price !== null)
    .sort((a, b) => a - b);
  if (prices.length === 0) return [];

  const min = prices[0];
  const max = prices[prices.length - 1];
  if (min === max) {
    return [{ id: bucketId(min, null), min, max: null }];
  }

  // quartile edges (index-based; any list length works)
  const at = (fraction: number) =>
    prices[Math.min(prices.length - 1, Math.floor(fraction * (prices.length - 1)))];
  const rawEdges = [min, at(0.25), at(0.5), at(0.75), max];

  // round to nice numbers, then repair any collapsed/inverted edge by
  // stepping up to the next distinct raw price
  const edges: number[] = [niceNumber(min)];
  for (let i = 1; i < rawEdges.length; i++) {
    const candidate = niceNumber(rawEdges[i]);
    if (candidate > edges[edges.length - 1]) {
      edges.push(candidate);
    }
  }
  if (edges.length < 2) {
    // rounding collapsed everything (a very tight price span) — split
    // the span in two instead of lying with one range
    const middle = niceNumber((min + max) / 2);
    if (middle > edges[0]) edges.push(middle);
    else return [{ id: bucketId(min, null), min, max: null }];
  }

  return edges.slice(0, 4).map((edgeMin, index) => {
    const isLast = index === edges.slice(0, 4).length - 1;
    const edgeMax = isLast ? null : edges[index + 1];
    return { id: bucketId(edgeMin, edgeMax), min: edgeMin, max: edgeMax };
  });
}

function bucketId(min: number, max: number | null): string {
  return `${min}-${max ?? ""}`;
}

/** The bucket a parsed ?price= value refers to, from the CURRENT list —
 *  null when the link predates the catalog (stale bucket id). */
export function findBucket(
  buckets: PriceBucket[],
  id: string | null
): PriceBucket | null {
  if (!id) return null;
  return buckets.find((b) => b.id === id) ?? null;
}

/* ── Applying ─────────────────────────────────────────────────────── */

/** Filter (category + search-free price/stock) then sort — the one
 *  pipeline the grid renders. Pure: never mutates the input. */
export function applyCatalogFilters(
  products: Product[],
  filters: CatalogFilters
): Product[] {
  const price = parsePriceParam(filters.price);
  const filtered = products.filter((p) => {
    if (filters.category !== "ALL" && p.category !== filters.category) {
      return false;
    }
    if (price) {
      const value = comparablePriceUsd(p);
      if (value === null) return false;
      if (value < price.min) return false;
      if (price.max !== null && value > price.max) return false;
    }
    if (filters.inStockOnly && !isBuyable(p)) return false;
    return true;
  });
  return sortProducts(filtered, filters.sort);
}
