/**
 * Admin pricing helpers — the bridge between what the owner types (shillings
 * per kilogram, or per piece) and what the catalog stores (US dollars per
 * sellable unit).
 *
 * The storefront computes a grain tile's price as
 * `productPricePerKg(unitSellingPrice, variants) * region.rateToUsd` (see
 * src/lib/variants.ts and src/lib/format.ts). These helpers invert that exact
 * expression, so a price the owner types as "2,000 UGX per kg" round-trips to
 * exactly 2,000 after the storefront's own rounding — not "about 2,000".
 *
 * Pure and dependency-free on purpose: the same functions run in the admin
 * screens, the quick-add preview and the exchange-rate confirmation, and are
 * unit-tested without a database or a browser.
 */

import type { Product, ProductVariant, RegionConfig } from "./types";
import { defaultProductVariant, productPricePerKg, storedWeightKg } from "./variants";

/** The API accepts any finite number; four decimals is the storage precision
 *  these helpers use so a 4-decimal dollar price can reproduce whole
 *  shillings at East African rates (0.0001 USD × 3,700 ≈ 0.37 UGX). */
export const USD_PRICE_DECIMALS = 4;

export const HARDWARE_UNITS = [
  "PIECE",
  "CARTON",
  "SHEET",
  "BAG",
  "ROLL",
  "BUNDLE",
  "SET",
] as const;

export type HardwareUnit = (typeof HARDWARE_UNITS)[number];

/** The owner's home-market region, as far as these helpers are concerned. */
export type PricingRegion = Pick<RegionConfig, "currency" | "rateToUsd">;

/** How a local-currency amount is rounded for display. Mirrors fmt() in
 *  src/lib/format.ts: UGX/TZS/CDF (rate ≥ 1000) are whole units; smaller
 *  rates keep one decimal. Keeping the two in step is what makes the
 *  round-trip exact. */
export function roundLocalAmount(value: number, rateToUsd: number): number {
  if (!Number.isFinite(value)) return 0;
  return rateToUsd >= 1000
    ? Math.round(value)
    : Math.round(value * 10) / 10;
}

/** Round a dollar amount to the stored four-decimal precision. */
function toUsdPrecision(value: number): number {
  const factor = 10 ** USD_PRICE_DECIMALS;
  return Math.round(value * factor) / factor;
}

/**
 * The stored dollar unit price that makes the storefront show exactly
 * `localPerKg` for a pack of `packWeightKg` kilograms with `priceDelta`
 * dollars added to the base price.
 *
 * productPricePerKg = (unitPrice + priceDelta) / packWeightKg
 * so unitPrice = localPerKg × packWeightKg / rate − priceDelta.
 */
export function usdUnitPriceFromLocalPerKg({
  localPerKg,
  rateToUsd,
  packWeightKg,
  priceDelta = 0,
}: {
  localPerKg: number;
  rateToUsd: number;
  packWeightKg: number;
  priceDelta?: number;
}): number {
  if (!Number.isFinite(localPerKg) || localPerKg < 0) {
    throw new RangeError("localPerKg must be a non-negative number");
  }
  if (!Number.isFinite(rateToUsd) || rateToUsd <= 0) {
    throw new RangeError("rateToUsd must be a positive number");
  }
  if (!Number.isFinite(packWeightKg) || packWeightKg <= 0) {
    throw new RangeError("packWeightKg must be a positive number");
  }
  const perPackUsd = (localPerKg * packWeightKg) / rateToUsd - priceDelta;
  return toUsdPrecision(perPackUsd);
}

/**
 * The inverse of usdUnitPriceFromLocalPerKg: the local-currency price per
 * kilogram the storefront will show for a stored dollar unit price.
 * Uses the same rounding as fmt(), so the result is the number a buyer sees.
 */
export function localPerKgFromUsdUnitPrice({
  unitPrice,
  rateToUsd,
  packWeightKg = 1,
  priceDelta = 0,
}: {
  unitPrice: number;
  rateToUsd: number;
  packWeightKg?: number;
  priceDelta?: number;
}): number {
  if (!Number.isFinite(unitPrice) || !Number.isFinite(rateToUsd) || rateToUsd <= 0) {
    return 0;
  }
  if (!Number.isFinite(packWeightKg) || packWeightKg <= 0) return 0;
  const perKgUsd = (unitPrice + priceDelta) / packWeightKg;
  return roundLocalAmount(perKgUsd * rateToUsd, rateToUsd);
}

/** Price per tool unit (piece, carton, …) in the region's currency. */
export function localPerUnitFromUsdUnitPrice(
  unitPrice: number,
  rateToUsd: number
): number {
  if (!Number.isFinite(unitPrice) || !Number.isFinite(rateToUsd) || rateToUsd <= 0) {
    return 0;
  }
  return roundLocalAmount(unitPrice * rateToUsd, rateToUsd);
}

/** "UGX 2,000" — the owner-facing price format. The storefront's symbol for
 *  UGX is "USh", but the admin speaks in currency codes so a rate or price is
 *  never ambiguous. */
export function formatLocalAmount(amount: number, region: PricingRegion): string {
  const rounded = roundLocalAmount(amount, region.rateToUsd);
  const digits = region.rateToUsd >= 1000 ? 0 : 1;
  return `${region.currency} ${rounded.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

// ---------------------------------------------------------------------
// Exchange-rate guards — a typo in the rate rewrites every shilling price,
// so the size of a change gets its own vocabulary.
// ---------------------------------------------------------------------

export type RateChangeLevel = "ok" | "warn" | "blocked";

/** How different a new rate is from the current one.
 *
 *  - "ok"      — at most 10 percent apart: save with the normal preview.
 *  - "warn"    — above 10 and up to 50 percent: show the amber warning and
 *                ask the owner to confirm the number.
 *  - "blocked" — above 50 percent: the server refuses to save unless the
 *                owner has explicitly confirmed.
 *
 *  A non-positive or non-finite OLD rate gives "ok" — a seeded or broken
 *  rate has nothing to compare with, and any first real value is an
 *  improvement. A bad NEW rate is rejected by the caller's own validation
 *  before this matters. */
export function rateChangeCheck(
  oldRate: number,
  newRate: number
): { percent: number; level: RateChangeLevel } {
  if (!Number.isFinite(oldRate) || oldRate <= 0 || !Number.isFinite(newRate)) {
    return { percent: 0, level: "ok" };
  }
  const percent = ((newRate - oldRate) / oldRate) * 100;
  const magnitude = Math.abs(percent);
  if (magnitude <= 10) return { percent, level: "ok" };
  if (magnitude <= 50) return { percent, level: "warn" };
  return { percent, level: "blocked" };
}

/** The server's decision for a rate PATCH — extracted as a pure function so
 *  the rule ("blocked changes need an explicit confirmation") is testable
 *  without a database. changePercent is the signed change, one decimal. */
export function ratePatchDecision({
  currentRate,
  nextRate,
  confirmLargeChange = false,
}: {
  currentRate: number;
  nextRate: number;
  confirmLargeChange?: boolean;
}): { allowed: true } | { allowed: false; changePercent: number } {
  const check = rateChangeCheck(currentRate, nextRate);
  if (check.level === "blocked" && !confirmLargeChange) {
    return {
      allowed: false,
      changePercent: Math.round(check.percent * 10) / 10,
    };
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------
// Cost — the owner's cost is per kg (grain) or per unit (hardware), but the
// catalog stores it in US dollars for the product's default pack, exactly
// like the selling price.
// ---------------------------------------------------------------------

/** The stored dollar cost for a default pack, from the local cost per kg.
 *  Cost has no pack difference of its own: it belongs to the default pack. */
export function usdUnitCostFromLocal({
  localCost,
  rateToUsd,
  packWeightKg,
}: {
  localCost: number;
  rateToUsd: number;
  packWeightKg: number;
}): number {
  if (!Number.isFinite(localCost) || localCost < 0) {
    throw new RangeError("localCost must be a non-negative number");
  }
  if (!Number.isFinite(rateToUsd) || rateToUsd <= 0) {
    throw new RangeError("rateToUsd must be a positive number");
  }
  if (!Number.isFinite(packWeightKg) || packWeightKg <= 0) {
    throw new RangeError("packWeightKg must be a positive number");
  }
  return toUsdPrecision((localCost * packWeightKg) / rateToUsd);
}

/** The local cost per kg (grain) or per unit (hardware) the owner sees for a
 *  stored dollar cost. Same rounding as every other local amount. */
export function localUnitCostFromUsd({
  unitCost,
  rateToUsd,
  packWeightKg,
}: {
  unitCost: number;
  rateToUsd: number;
  packWeightKg: number;
}): number {
  if (
    !Number.isFinite(unitCost) ||
    !Number.isFinite(rateToUsd) ||
    rateToUsd <= 0 ||
    !Number.isFinite(packWeightKg) ||
    packWeightKg <= 0
  ) {
    return 0;
  }
  return roundLocalAmount((unitCost / packWeightKg) * rateToUsd, rateToUsd);
}

/** The dollar cost to submit. An UNEDITED cost keeps the exact stored value:
 *  converting a stored dollar cost to shillings and back can drift by a
 *  rounding step, so the form only converts when the owner actually typed. */
export function unitCostUsdForSubmit({
  storedUsd,
  edited,
  localCost,
  rateToUsd,
  packWeightKg,
}: {
  storedUsd: number;
  edited: boolean;
  localCost: string;
  rateToUsd: number;
  packWeightKg: number;
}): number {
  if (!edited) return Number.isFinite(storedUsd) ? storedUsd : 0;
  const parsed = Number(localCost.replace(/,/g, "").trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return usdUnitCostFromLocal({
    localCost: parsed,
    rateToUsd,
    packWeightKg,
  });
}

/** Profit from a local price and a local cost, both per kg or per unit.
 *  Returns null when either side is missing, so the caller shows nothing
 *  rather than a made-up number. Percent is the profit's share of the
 *  selling price, one decimal. */
export function marginSummary(
  price: number,
  cost: number
): { profit: number; percent: number } | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(cost) || cost <= 0) return null;
  const profit = price - cost;
  const percent = Math.round((profit / price) * 1000) / 10;
  return { profit, percent };
}

/** The number without its currency code, for "2,000 to 2,150 UGX per kg". */
export function formatLocalNumber(amount: number, rateToUsd: number): string {
  const rounded = roundLocalAmount(amount, rateToUsd);
  const digits = rateToUsd >= 1000 ? 0 : 1;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** The unit a product's price is quoted in: kilograms for grain, the sellable
 *  unit for hardware. */
export function priceUnitLabel(product: Pick<Product, "category" | "unit">): string {
  return product.category === "GRAINS" ? "kg" : product.unit.toLowerCase();
}

/** The pack weight the storefront uses for this product's per-kg price. */
export function productPackWeightKg(
  product: Pick<Product, "variants" | "weight">
): number {
  const variant = defaultProductVariant(product.variants);
  return variant?.weightKg ?? storedWeightKg(product.weight) ?? 0;
}

/** The stored dollar price that makes the storefront show `local` for this
 *  product. Grain uses its default pack weight and price delta; a tool is
 *  priced per unit. Returns null for a grain row with no usable weight. */
export function usdUnitPriceForLocalProductPrice({
  product,
  local,
  rateToUsd,
}: {
  product: Pick<Product, "category" | "unitSellingPrice" | "variants" | "weight">;
  local: number;
  rateToUsd: number;
}): number | null {
  if (product.category === "GRAINS") {
    const variant = defaultProductVariant(product.variants);
    const packWeightKg = productPackWeightKg(product);
    if (!packWeightKg) return null;
    return usdUnitPriceFromLocalPerKg({
      localPerKg: local,
      rateToUsd,
      packWeightKg,
      priceDelta: variant?.priceDelta ?? 0,
    });
  }
  return usdUnitPriceFromLocalPerKg({
    localPerKg: local,
    rateToUsd,
    packWeightKg: 1,
    priceDelta: 0,
  });
}

// ---------------------------------------------------------------------
// Pack prices — the owner types what a pack COSTS THE BUYER in shillings;
//  the catalog stores a dollar DIFFERENCE from the main price. These two
//  functions are the only place that translation happens.
// ---------------------------------------------------------------------

/** The dollar priceDelta for a pack priced at `packPriceLocal` when the
 *  product's main (default pack) price is `mainUnitPriceUsd` dollars.
 *  A cheaper smaller pack gives a negative delta; the owner never sees one. */
export function priceDeltaUsdFromPackPrice({
  packPriceLocal,
  mainUnitPriceUsd,
  rateToUsd,
}: {
  packPriceLocal: number;
  mainUnitPriceUsd: number;
  rateToUsd: number;
}): number {
  if (!Number.isFinite(packPriceLocal) || packPriceLocal < 0) {
    throw new RangeError("packPriceLocal must be a non-negative number");
  }
  if (!Number.isFinite(mainUnitPriceUsd)) {
    throw new RangeError("mainUnitPriceUsd must be a number");
  }
  if (!Number.isFinite(rateToUsd) || rateToUsd <= 0) {
    throw new RangeError("rateToUsd must be a positive number");
  }
  const packPriceUsd = packPriceLocal / rateToUsd;
  return toUsdPrecision(packPriceUsd - mainUnitPriceUsd);
}

/** The shilling price of a pack from its stored dollar difference: the
 *  number the owner should see next to that pack. Zero inputs read as zero
 *  rather than throwing, because this also runs while a form is half typed. */
export function packPriceLocalFromPriceDelta({
  priceDelta,
  mainUnitPriceUsd,
  rateToUsd,
}: {
  priceDelta: number;
  mainUnitPriceUsd: number;
  rateToUsd: number;
}): number {
  if (
    !Number.isFinite(priceDelta) ||
    !Number.isFinite(mainUnitPriceUsd) ||
    !Number.isFinite(rateToUsd) ||
    rateToUsd <= 0
  ) {
    return 0;
  }
  return roundLocalAmount((mainUnitPriceUsd + priceDelta) * rateToUsd, rateToUsd);
}

/** The shilling (or other local) price the storefront shows for a product,
 *  using the storefront's own default-variant and weight rules. Returns null
 *  for a grain row with no usable pack weight (the storefront cannot price it
 *  either). */
export function productLocalPrice(
  product: Pick<
    Product,
    "category" | "unitSellingPrice" | "variants" | "weight"
  >,
  region: PricingRegion
): number | null {
  if (product.category === "GRAINS") {
    const variant = defaultProductVariant(product.variants);
    const weightKg = variant?.weightKg ?? storedWeightKg(product.weight) ?? 0;
    if (!weightKg) return null;
    return localPerKgFromUsdUnitPrice({
      unitPrice: product.unitSellingPrice,
      rateToUsd: region.rateToUsd,
      packWeightKg: weightKg,
      priceDelta: variant?.priceDelta ?? 0,
    });
  }
  return localPerUnitFromUsdUnitPrice(
    product.unitSellingPrice,
    region.rateToUsd
  );
}

function slugPart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const CODE_PREFIX: Record<"GRAINS" | "HARDWARE", string> = {
  GRAINS: "GRN",
  // "HWD" is the rack's stable stock-code prefix (it survived the short
  // 2027-01 "TOOLS" window untouched): stock codes are stable
  // identifiers (existing HWD-… codes on orders and shelves must keep
  // their series), not category labels.
  HARDWARE: "HWD",
};

// No 0/O or 1/I — a code the owner may read over the phone should not depend
// on telling those apart.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A short, stable suffix. It is derived from the name and the codes already
 *  in the catalog rather than Math.random(), so the server and the browser
 *  render the same code during hydration; the collision loop below still
 *  guarantees uniqueness. */
function stableSuffix(seed: string): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let suffix = "";
  for (let index = 0; index < 3; index += 1) {
    suffix += CODE_ALPHABET[(hash >>> (index * 5)) % CODE_ALPHABET.length];
  }
  return suffix;
}

/**
 * A short, readable product code such as GRN-WHITE-MAIZE-4F2, built with the
 * same slug rules the create API uses for the catalog URL, and guaranteed not
 * to collide with `existingCodes` (case-insensitive). Falls back to a counter
 * if the generated suffixes are exhausted, so the function never returns a
 * duplicate.
 */
export function suggestProductCode(
  category: "GRAINS" | "HARDWARE",
  name: string,
  existingCodes: string[] = []
): string {
  const existing = new Set(existingCodes.map((code) => code.trim().toUpperCase()));
  const prefix = CODE_PREFIX[category];
  const namePart = (slugPart(name).toUpperCase() || "PRODUCT").slice(0, 24);
  const stem = `${prefix}-${namePart}-`;
  const seed = `${category}|${name}|${existingCodes.join(",")}`;

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = `${stem}${stableSuffix(`${seed}|${attempt}`)}`.slice(0, 40);
    if (!existing.has(candidate)) return candidate;
  }

  let counter = 1;
  while (existing.has(`${stem}${counter}`.slice(0, 40))) counter += 1;
  return `${stem}${counter}`.slice(0, 40);
}

export type QuickAddPackDraft = {
  label: string;
  /** The pack's own price in the home currency. Only used for packs after
   *  the first: the first pack is the default, whose price is simply the
   *  main price times its weight (delta 0). */
  packPriceLocal: number;
  weightKg: number;
};

export type QuickAddDraft = {
  name: string;
  category: "GRAINS" | "HARDWARE";
  /** Local currency per kg (grain) or per unit (hardware). */
  price: string;
  /** Kilograms (grain) or units (hardware). */
  stock: string;
  image?: string;
  description?: string;
  unit?: string;
  code?: string;
  /** Codes already in the catalog, so a generated code never collides. */
  existingCodes?: string[];
  brand?: string;
  hsCode?: string;
  originCountry?: string;
  /** What the product costs the owner, in local currency per kg/unit. */
  unitCost?: string;
  /** Warn level, in kg (grain) or units (hardware). */
  minStock?: string;
  /** Advanced pack sizes, each with its own price in the home currency.
   *  When present they become the sellable variants and stock is converted
   *  to whole packs of the default (first) size. */
  variants?: QuickAddPackDraft[];
  /** False saves the product hidden (a draft). */
  isActive?: boolean;
};

export type QuickAddPayload = {
  productId: string;
  productLabel: string;
  description: string | null;
  brand: string | null;
  variant: string | null;
  category: "GRAINS" | "HARDWARE";
  unit: string;
  weight: string | null;
  minStock: number;
  unitCost: number;
  unitSellingPrice: number;
  image: string | null;
  hsCode: string | null;
  originCountry: string;
  variants: ProductVariant[];
  openingStock: number;
  isActive: boolean;
};

function localNumber(value: string | undefined, fallback = 0): number {
  const cleaned = (value ?? "").replace(/,/g, "").trim();
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function wholeNumber(value: number, minimum = 0): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.max(minimum, Math.round(value));
}

/**
 * The exact JSON body the existing create endpoint expects, built from the
 * short "Add product" form.
 *
 * Grain sold by the kilogram is stored as a single 1 kg variant
 * ({ label: "1KG", priceDelta: 0, weightKg: 1 }) and openingStock in
 * kilograms. The create route then sets currentStockKg = openingStock × 1,
 * so the storefront's grainStockLimit() is exactly the kilograms typed, and
 * productPricePerKg() is exactly the price typed (via the 4-decimal dollar
 * price). Hardware is stored per sellable unit with no variants.
 */
export function buildQuickAddPayload(
  draft: QuickAddDraft,
  region: PricingRegion
): QuickAddPayload {
  const name = draft.name.trim() || "New product";
  const category = draft.category;
  const price = Math.max(0, localNumber(draft.price));
  const stock = Math.max(0, localNumber(draft.stock));
  const minStockDefault = category === "GRAINS" ? 100 : 5;
  const minStock = wholeNumber(
    localNumber(draft.minStock, minStockDefault),
    0
  );
  const originCountry = (draft.originCountry?.trim() || "UG").toUpperCase();
  const isActive = draft.isActive ?? true;

  if (category === "GRAINS") {
    const packDrafts = (draft.variants ?? []).filter((pack) => pack.label.trim());
    // The first pack is the default: its price IS the main price times its
    // weight (delta 0), which is what makes the typed per-kg price exact.
    const defaultWeight =
      packDrafts.length > 0 && packDrafts[0].weightKg > 0
        ? packDrafts[0].weightKg
        : 1;
    const variants: ProductVariant[] =
      packDrafts.length > 0
        ? packDrafts.map((pack, index) => ({
            label: pack.label.trim(),
            weightKg: pack.weightKg,
            priceDelta:
              index === 0
                ? 0
                : priceDeltaUsdFromPackPrice({
                    packPriceLocal: Math.max(0, pack.packPriceLocal),
                    mainUnitPriceUsd: usdUnitPriceFromLocalPerKg({
                      localPerKg: price,
                      rateToUsd: region.rateToUsd,
                      packWeightKg: defaultWeight,
                    }),
                    rateToUsd: region.rateToUsd,
                  }),
          }))
        : [{ label: "1KG", priceDelta: 0, weightKg: 1 }];
    const packWeightKg = defaultWeight;
    const unitSellingPrice = usdUnitPriceFromLocalPerKg({
      localPerKg: price,
      rateToUsd: region.rateToUsd,
      packWeightKg,
    });
    const unitCost = usdUnitCostFromLocal({
      localCost: Math.max(0, localNumber(draft.unitCost)),
      rateToUsd: region.rateToUsd,
      packWeightKg,
    });

    return {
      productId:
        draft.code?.trim() ||
        suggestProductCode(category, name, draft.existingCodes ?? []),
      productLabel: name,
      description: draft.description?.trim() || null,
      brand: draft.brand?.trim() || null,
      variant: "1KG",
      category,
      unit: "KG",
      weight: `${packWeightKg}KG`,
      minStock,
      unitCost,
      unitSellingPrice,
      image: draft.image?.trim() || null,
      hsCode: draft.hsCode?.trim() || null,
      originCountry,
      variants,
      openingStock: wholeNumber(stock / packWeightKg),
      isActive,
    };
  }

  const unit = (draft.unit?.trim() || "PIECE").toUpperCase();
  return {
    productId:
      draft.code?.trim() ||
      suggestProductCode(category, name, draft.existingCodes ?? []),
    productLabel: name,
    description: draft.description?.trim() || null,
    brand: draft.brand?.trim() || null,
    variant: unit,
    category,
    unit,
    weight: null,
    minStock,
    unitCost: usdUnitCostFromLocal({
      localCost: Math.max(0, localNumber(draft.unitCost)),
      rateToUsd: region.rateToUsd,
      packWeightKg: 1,
    }),
    unitSellingPrice: usdUnitPriceFromLocalPerKg({
      localPerKg: price,
      rateToUsd: region.rateToUsd,
      packWeightKg: 1,
      priceDelta: 0,
    }),
    image: draft.image?.trim() || null,
    hsCode: draft.hsCode?.trim() || null,
    originCountry,
    variants: [],
    openingStock: wholeNumber(stock),
    isActive,
  };
}

/** Build a storefront-shaped Product from a quick-add payload, the way the
 *  create route would store it. Used by tests and the live preview. */
export function productFromQuickAddPayload(
  payload: QuickAddPayload
): Product {
  const baseWeight =
    defaultProductVariant(payload.variants)?.weightKg ??
    storedWeightKg(payload.weight) ??
    0;
  return {
    id: "preview",
    productId: payload.productId,
    productLabel: payload.productLabel,
    description: payload.description,
    brand: payload.brand,
    variant: payload.variant,
    category: payload.category,
    merchantId: "MCH-MRD-001",
    merchantName: "Jeb Online",
    unit: payload.unit,
    weight: payload.weight,
    unitCost: payload.unitCost,
    unitSellingPrice: payload.unitSellingPrice,
    currentStock: payload.openingStock,
    currentStockKg:
      payload.category === "GRAINS"
        ? payload.openingStock * baseWeight
        : null,
    isActive: payload.isActive,
    slug: "",
    image: payload.image,
    hsCode: payload.hsCode,
    originCountry: payload.originCountry,
    variants: payload.variants,
  };
}

/** Convenience for previews and tests: the local price and the unit it is
 *  quoted in, exactly as the storefront tile would show them. */
export function quickAddPreviewPrice(
  payload: QuickAddPayload,
  region: PricingRegion
): { amount: number; unit: string } | null {
  const product = productFromQuickAddPayload(payload);
  const amount = productLocalPrice(product, region);
  return amount === null ? null : { amount, unit: priceUnitLabel(product) };
}

/** Re-exported for callers that need the storefront's own per-kg value. */
export { productPricePerKg };
