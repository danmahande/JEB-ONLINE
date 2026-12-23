/**
 * Display names for delivery regions.
 *
 * RegionConfig stores countryName in the ERP's upper case ("UGANDA",
 * "TANZANIA", "DRC"). The header and its region selector show it in title
 * case ("Uganda (UGX)"), keeping acronyms like "DRC" as written — extracted
 * here so the trigger, the menu items and the switch toast can never drift
 * apart (region-display.test.ts).
 *
 * Parameters are structural (any RegionConfig-like object satisfies them),
 * so callers can pass partial fixtures in tests without building a full
 * region row.
 */

/** "UGANDA" -> "Uganda", "DRC" -> "DRC", "SOUTH SUDAN" -> "South Sudan". */
export function countryDisplayName(countryName: string): string {
  return countryName
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      // Short all-caps tokens are acronyms (DRC, EAC) — keep them verbatim.
      word.length <= 3 && word === word.toUpperCase()
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    )
    .join(" ");
}

/** "UGANDA" + "UGX" -> "Uganda (UGX)" — the header's two-line trigger and
 *  every radio item in the region menu use exactly this format. */
export function regionDisplayName(region: {
  countryName: string;
  currency: string;
}): string {
  return `${countryDisplayName(region.countryName)} (${region.currency})`;
}

/** Convenience for callers that only have the region list — accepts any
 *  RegionConfig-like array (structural typing). */
export function regionDisplayNameFor(
  regions: { region: string; countryName: string; currency: string }[],
  code: string
): string {
  const r = regions.find((x) => x.region === code);
  return r ? regionDisplayName(r) : "";
}
