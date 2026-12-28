import { pluralizeUnit } from "./units";

/**
 * The tile amount box accepts digits only — many customers in the
 * villages know exactly how many kilograms they want, so the box must
 * never fight the keypad: letters, spaces and decimal points fall away,
 * leading zeros go, and at most seven digits survive (9,999,999 kg is
 * beyond any order this shop takes). Pure so it is unit-testable
 * without a DOM (the repo has no DOM test setup).
 */
export function sanitizeQuantityInput(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  const withoutLeadingZeros = digits.replace(/^0+/, "");
  return withoutLeadingZeros.slice(0, 7);
}

export interface TileQuantityStateInput {
  /** the sanitized text currently in the amount box ("" when empty) */
  typed: string;
  /** the quantity already in the cart for this product */
  cartQty: number;
  /** the real stock limit for this product */
  stockLimit: number;
  /** the unit shown to the customer ("kg", "sheets"...) — used in the over-stock message */
  unit: string;
}

export interface TileQuantityState {
  /** what the button reads */
  label: "Add" | "Update" | "Added";
  /** whether tapping the button does anything */
  enabled: boolean;
  /** the quantity the button sets when enabled */
  quantity: number;
  /** the over-stock message under the row, or null */
  message: string | null;
  /** whether the product is in the cart */
  inCart: boolean;
}

/**
 * One pure decision for the tile's amount control — the same rules the
 * rendered TileQuantity obeys, testable without React:
 *
 *  - empty box or zero          → disabled Add (or disabled Update when in cart)
 *  - a number above the stock   → disabled, with "Only {stock} {unit} in stock."
 *  - equals the cart quantity   → calm "Added", does nothing
 *  - any other number in stock  → enabled Add (not in cart) or Update (in cart)
 */
export function tileQuantityState({
  typed,
  cartQty,
  stockLimit,
  unit,
}: TileQuantityStateInput): TileQuantityState {
  const parsed = Number.parseInt(typed, 10);
  const value = Number.isFinite(parsed) ? parsed : 0;
  const inCart = cartQty > 0;
  const label: "Add" | "Update" = inCart ? "Update" : "Add";
  if (value <= 0) {
    return { label, enabled: false, quantity: 0, message: null, inCart };
  }
  if (value > stockLimit) {
    return {
      label,
      enabled: false,
      quantity: value,
      message: `Only ${stockLimit} ${pluralizeUnit(unit, stockLimit)} in stock. Enter a smaller amount.`,
      inCart,
    };
  }
  if (inCart && value === cartQty) {
    return { label: "Added", enabled: false, quantity: value, message: null, inCart };
  }
  return { label, enabled: true, quantity: value, message: null, inCart };
}
