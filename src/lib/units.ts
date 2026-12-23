export function pluralizeUnit(unit: string, quantity: number): string {
  const normalized = unit.trim().toLowerCase();
  if (!normalized) return "";

  const measures = new Set(["kg", "g", "l", "m", "m2", "m²", "pcs"]);
  if (measures.has(normalized)) return normalized;

  const safeSingulars: Record<string, string> = {
    sheets: "sheet",
    pieces: "piece",
    cartons: "carton",
    boxes: "box",
    bags: "bag",
    bundles: "bundle",
    rolls: "roll",
    litres: "litre",
    liters: "liter",
    pairs: "pair",
    sets: "set",
  };

  if (quantity === 1) {
    if (safeSingulars[normalized]) return safeSingulars[normalized];

    if (normalized.endsWith("ies") && normalized.length > 3) {
      return `${normalized.slice(0, -3)}y`;
    }
    if (
      normalized.endsWith("xes") ||
      normalized.endsWith("zes") ||
      normalized.endsWith("ches") ||
      normalized.endsWith("shes")
    ) {
      return normalized.slice(0, -2);
    }
    if (normalized.endsWith("s") && !normalized.endsWith("ss") && normalized.length > 1) {
      return normalized.slice(0, -1);
    }
    return normalized;
  }

  if (normalized.endsWith("s") || measures.has(normalized)) return normalized;
  if (/[sxz]$/.test(normalized) || /(ch|sh)$/.test(normalized)) return `${normalized}es`;
  if (/[^aeiou]y$/i.test(normalized)) return `${normalized.slice(0, -1)}ies`;
  return `${normalized}s`;
}
