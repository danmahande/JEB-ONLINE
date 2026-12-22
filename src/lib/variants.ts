import type { CartLine, Product, ProductVariant } from "./types";

function isProductVariant(value: unknown): value is ProductVariant {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.label === "string" &&
    typeof candidate.priceDelta === "number" &&
    Number.isFinite(candidate.priceDelta) &&
    typeof candidate.weightKg === "number" &&
    Number.isFinite(candidate.weightKg)
  );
}

/** Tolerant reader — never throws, never returns non-variant shapes. */
export function parseProductVariants(
  raw: string | null | undefined
): ProductVariant[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isProductVariant);
  } catch {
    return [];
  }
}

export function defaultProductVariant(
  variants: ProductVariant[]
): ProductVariant | undefined {
  return variants.reduce<ProductVariant | undefined>((best, variant) => {
    if (!best || Math.abs(variant.priceDelta) < Math.abs(best.priceDelta)) {
      return variant;
    }
    return best;
  }, undefined);
}

export function productPricePerKg(
  unitPrice: number,
  variants: ProductVariant[],
  fallbackWeightKg = 0
): number | null {
  const variant = defaultProductVariant(variants);
  const weightKg = variant?.weightKg ?? fallbackWeightKg;
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  return (unitPrice + (variant?.priceDelta ?? 0)) / weightKg;
}

export function storedWeightKg(weight: string | null | undefined): number | null {
  const parsed = Number.parseFloat(weight ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Strict-aware reader — tells the caller whether the stored string was usable. */
export function readStoredVariants(raw: string | null | undefined): {
  variants: ProductVariant[];
  malformed: boolean;
} {
  if (!raw) return { variants: [], malformed: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { variants: [], malformed: true };
    const variants = parsed.filter(isProductVariant);
    // Entries that existed but did not survive validation are damage too —
    // reporting them as "fine, no variants" is how a bad row gets overwritten.
    return { variants, malformed: parsed.length !== variants.length };
  } catch {
    return { variants: [], malformed: true };
  }
}

export function grainStockLimit(product: Product): number {
  const variant = defaultProductVariant(product.variants);
  const fallbackWeightKg = storedWeightKg(product.weight) ?? 0;
  return product.currentStockKg ?? product.currentStock * (variant?.weightKg ?? fallbackWeightKg);
}

export function buildGrainCartLine(product: Product, qtyInKg: number): CartLine | null {
  const unitPriceUsd = productPricePerKg(
    product.unitSellingPrice,
    product.variants,
    storedWeightKg(product.weight) ?? 0
  );
  const maxStock = grainStockLimit(product);
  if (unitPriceUsd === null || maxStock <= 0) return null;
  // Zero (or negative) kilograms mean "no line" — the tile's clear path and
  // the minus button at the step floor call onChange(0) expecting the line to
  // be REMOVED. Normalizing 0 up to the 1 kg minimum here would resurrect a
  // 1 kg line the customer just cleared (and kept the qty-0 removal branch
  // in product-grid.tsx dead). Fractional positives still normalize normally.
  if (!Number.isFinite(qtyInKg) || qtyInKg <= 0) return null;
  const qty = normalizeCartQuantity(qtyInKg, maxStock, 1);
  if (qty <= 0) return null;
  return {
    productId: product.productId,
    slug: product.slug,
    productLabel: product.productLabel,
    brand: product.brand,
    variantLabel: "KG",
    unitPriceUsd,
    weightKg: 1,
    qty,
    image: product.image,
    maxStock,
  };
}

export function buildGrainCartLineFromPacks(
  product: Product,
  packCount: number,
  selectedVariant?: ProductVariant
): CartLine | null {
  const variant = selectedVariant ?? defaultProductVariant(product.variants);
  const fallbackWeightKg = storedWeightKg(product.weight) ?? 0;
  const packWeightKg = variant?.weightKg ?? fallbackWeightKg;
  if (!Number.isFinite(packCount) || packCount <= 0) return null;
  const kilograms = Math.floor(packCount) * packWeightKg;
  return buildGrainCartLine(product, kilograms);
}

export function normalizeCartQuantity(
  value: number,
  maxStock: number,
  minimum = 0
): number {
  const finiteMax = Number.isFinite(maxStock) ? Math.floor(maxStock) : 0;
  if (!Number.isFinite(value)) return minimum;
  const floored = Math.floor(value);
  if (floored <= 0) return minimum;
  return Math.max(minimum, Math.min(floored, finiteMax));
}

/**
 * Whether the storefront's reconcile effect (src/app/page.tsx) should run
 * reconcileCartLines against the current catalog load. Every false is a WAIT,
 * not a failure — the caller must not mark the load as reconciled, so a
 * later good load still gets its turn:
 *
 *  - loading            — the fetch is still in flight
 *  - error              — the load failed; retry() produces a new load
 *  - productCount === 0 — an empty-success catalog (e.g. a transient
 *                         failure) must never read as "every product is
 *                         gone", which would wipe the saved cart
 *  - !hasHydrated       — the persisted cart has not been read from storage
 *                         yet; reconciling now would judge stale lines
 *  - alreadyReconciled  — this load has already been reconciled once
 *
 * Extracted from the page component so the decision is unit-testable
 * without rendering React.
 */
export interface ShouldReconcileCartInput {
  loading: boolean;
  error: string | null;
  productCount: number;
  hasHydrated: boolean;
  alreadyReconciled: boolean;
}

export function shouldReconcileCart({
  loading,
  error,
  productCount,
  hasHydrated,
  alreadyReconciled,
}: ShouldReconcileCartInput): boolean {
  return (
    !loading &&
    error === null &&
    productCount > 0 &&
    hasHydrated &&
    !alreadyReconciled
  );
}

export function reconcileCartLines(
  lines: CartLine[],
  products: Product[]
): { lines: CartLine[]; changed: boolean } {
  // An empty catalog must never read as "every product is gone" — that
  // wipes the saved cart on a transient empty-success feed. Agree with the
  // page guard in src/app/page.tsx (shouldReconcileCart keeps such a load
  // from being marked reconciled, so a later non-empty load still
  // reconciles). Returning the lines unchanged makes the function safe
  // from any other call site too.
  if (products.length === 0) {
    return { lines, changed: false };
  }

  const liveById = new Map(products.map((product) => [product.productId, product]));
  const reconciled: CartLine[] = [];
  const seenGrains = new Set<string>();

  for (const line of lines) {
    const product = liveById.get(line.productId);
    if (!product || product.isActive === false) continue;

    if (product.category === "GRAINS") {
      if (seenGrains.has(product.productId)) continue;
      seenGrains.add(product.productId);
      const grainLines = lines.filter((candidate) =>
        candidate.productId === product.productId
      );
      const oldKgQty = grainLines.reduce((sum, candidate) => {
        if (candidate.variantLabel === "KG") return sum + candidate.qty;
        return sum + candidate.qty * candidate.weightKg;
      }, 0);
      const grainLine = buildGrainCartLine(product, oldKgQty);
      if (grainLine) reconciled.push(grainLine);
      continue;
    }

    const variant = product.variants.find((candidate) => candidate.label === line.variantLabel);
    const stockLimit = product.currentStock;
    if (stockLimit <= 0) continue;
    const qty = normalizeCartQuantity(line.qty, stockLimit, 1);
    const unitPriceUsd = variant
      ? product.unitSellingPrice + variant.priceDelta
      : line.variantLabel === (product.variant ?? product.unit)
        ? product.unitSellingPrice
        : line.unitPriceUsd;
    const weightKg = variant?.weightKg ?? line.weightKg;
    reconciled.push({
      ...line,
      slug: product.slug,
      productLabel: product.productLabel,
      brand: product.brand,
      unitPriceUsd,
      weightKg,
      qty,
      image: product.image,
      maxStock: stockLimit,
    });
  }

  const changed = JSON.stringify(reconciled) !== JSON.stringify(lines);
  return { lines: reconciled, changed };
}
