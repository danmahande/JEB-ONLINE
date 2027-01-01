/* The catalog's category axis — one source for the ?cat= URL parameter,
   the header category strip and the grid filter. The URL carries the
   lowercase short form (?cat=grains / ?cat=hardware, no parameter = all);
   the app always speaks the product category enum.

   The DATA axis is HARDWARE and stays HARDWARE — enum value, database
   rows, ?cat=hardware parameter, API filters. Since 2027-01 the
   storefront DISPLAYS that rack as "Tools" (owner directive); the
   label lives only in the UI components (CATEGORY_TABS and the section
   heading in product-grid.tsx, the header's mobile menu, the footer's
   category links, the PDP sticker) so no enum, URL, filter or stored
   row changes with it. Two legacy spellings still arrive from outside
   this file and are folded back onto the axis here so nothing ever
   blanks the rack:
   - "TOOLS" from database rows written during the 2027-01 rename
     window (every read boundary normalizes through normalizeCategory
     below);
   - ?cat=tools from links saved in that window (categoryFromParam maps
     it onto HARDWARE). */

export type CatalogCategory = "ALL" | "GRAINS" | "HARDWARE";

/** Fold a stored product category onto the current axis. Rows written
 *  during the 2027-01 "TOOLS" window still carry that value; the
 *  products feed, the PDP and the admin list all pass rows through here
 *  so the whole storefront speaks one category name regardless of
 *  migration timing. */
export function normalizeCategory(category: string): string {
  return category === "TOOLS" ? "HARDWARE" : category;
}

/** Read a ?cat= URL value into a category. Case-insensitive; missing,
 *  empty or unknown values mean "no filter" (ALL) — a typo in a shared
 *  link must never blank the rack. The short-lived "tools" spelling
 *  resolves to HARDWARE so links saved in that window keep landing on
 *  the same rack. */
export function categoryFromParam(
  value: string | null | undefined
): CatalogCategory {
  if (!value) return "ALL";
  const normalized = value.trim().toUpperCase();
  if (normalized === "GRAINS") return "GRAINS";
  if (normalized === "HARDWARE" || normalized === "TOOLS") return "HARDWARE";
  return "ALL";
}

/** The URL short form for a category — "grains"/"hardware", or null for
 *  ALL (no parameter means all products). */
export function categoryToParam(category: CatalogCategory): string | null {
  if (category === "GRAINS") return "grains";
  if (category === "HARDWARE") return "hardware";
  return null;
}
