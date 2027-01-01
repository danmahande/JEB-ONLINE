/* The catalog's category axis — one source for the ?cat= URL parameter,
   the header category strip and the grid filter. The URL carries the
   lowercase short form (?cat=grains / ?cat=tools, no parameter = all);
   the app always speaks the product category enum.

   The tools rack was named HARDWARE until 2027-01 (one farm-supplies
   theme: "Tools" reads agricultural, "Hardware" read computer-store).
   Two legacy spellings still arrive from outside this file and are
   folded back onto the axis here so nothing ever blanks the rack:
   - "HARDWARE" from database rows written before the rename migration
     (every read boundary normalizes through normalizeCategory below);
   - ?cat=hardware from shared links saved before the rename
     (categoryFromParam maps it onto TOOLS). */

export type CatalogCategory = "ALL" | "GRAINS" | "TOOLS";

/** Fold a stored product category onto the current axis. Rows written
    before the 2027-01 rename still carry "HARDWARE"; the products feed,
    the PDP and the admin list all pass rows through here so the whole
    storefront speaks one category name regardless of migration timing. */
export function normalizeCategory(category: string): string {
  return category === "HARDWARE" ? "TOOLS" : category;
}

/** Read a ?cat= URL value into a category. Case-insensitive; missing,
    empty or unknown values mean "no filter" (ALL) — a typo in a shared
    link must never blank the rack. The pre-rename "hardware" spelling
    resolves to TOOLS so old links keep landing on the tools rack. */
export function categoryFromParam(
  value: string | null | undefined
): CatalogCategory {
  if (!value) return "ALL";
  const normalized = value.trim().toUpperCase();
  if (normalized === "GRAINS") return "GRAINS";
  if (normalized === "TOOLS" || normalized === "HARDWARE") return "TOOLS";
  return "ALL";
}

/** The URL short form for a category — "grains"/"tools", or null for ALL
    (no parameter means all products). */
export function categoryToParam(category: CatalogCategory): string | null {
  if (category === "GRAINS") return "grains";
  if (category === "TOOLS") return "tools";
  return null;
}
