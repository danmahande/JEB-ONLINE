/* The catalog's category axis — one source for the ?cat= URL parameter,
   the header category strip and the grid filter. The URL carries the
   lowercase short form (?cat=grains / ?cat=hardware, no parameter = all);
   the app always speaks the product category enum. */

export type CatalogCategory = "ALL" | "GRAINS" | "HARDWARE";

/** Read a ?cat= URL value into a category. Case-insensitive; missing,
    empty or unknown values mean "no filter" (ALL) — a typo in a shared
    link must never blank the rack. */
export function categoryFromParam(
  value: string | null | undefined
): CatalogCategory {
  if (!value) return "ALL";
  const normalized = value.trim().toUpperCase();
  if (normalized === "GRAINS" || normalized === "HARDWARE") return normalized;
  return "ALL";
}

/** The URL short form for a category — "grains"/"hardware", or null for ALL
    (no parameter means all products). */
export function categoryToParam(category: CatalogCategory): string | null {
  if (category === "GRAINS") return "grains";
  if (category === "HARDWARE") return "hardware";
  return null;
}
