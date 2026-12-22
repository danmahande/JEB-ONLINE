/**
 * Phone normalisation for checkout — one function, used on both sides of the
 * order API so customers are matched on the SAME number string.
 *
 * Buyers type phone numbers in every shape seen on East African handsets:
 * "0772 123 456", "+256 772 123 456", "00256772123456", "(0772) 123-456".
 * The customer lookup keys on the stored contact string, so a repeat buyer
 * must land on the same stored value no matter which shape they typed.
 *
 * Result shape: E.164-style "+256772123456". Invalid input never throws —
 * it reports a reason the UI can phrase plainly.
 *
 * Note: existing saved customers were NOT migrated. Until the owner cleans
 * up duplicates, a customer saved before this change is still keyed on the
 * raw string they originally typed.
 */

/** The business is in Kampala — customer phones default to Uganda. */
export const CUSTOMER_CALLING_CODE = "256";

/** Calling code of each destination region (receiver phones). */
export const REGION_CALLING_CODES: Record<string, string> = {
  UG: "256",
  TZ: "255",
  SD: "249",
  CD: "243",
};

/** E.164 digit bounds (the + is not a digit). */
export const PHONE_MIN_DIGITS = 9;
export const PHONE_MAX_DIGITS = 15;

export type PhoneNormalization =
  | { ok: true; value: string }
  | { ok: false; error: "empty" | "invalid" | "too_short" | "too_long" };

/**
 * Normalise one phone number.
 *
 * - strips spaces, dashes and brackets
 * - a leading 00 becomes +
 * - a leading 0 (no +) becomes +{defaultCallingCode}
 * - a leading + is kept
 * - a local number missing both (e.g. 772123456, or one already starting
 *   with the calling code) gets the calling code prefixed so every valid
 *   input lands in the same "+<calling code><digits>" shape
 * - 9–15 digits required
 */
export function normalizePhone(
  raw: string,
  defaultCallingCode: string = CUSTOMER_CALLING_CODE
): PhoneNormalization {
  const compact = (raw ?? "").replace(/[\s\-()]/g, "").trim();
  if (!compact) return { ok: false, error: "empty" };

  let e164: string;
  if (compact.startsWith("+")) {
    e164 = compact;
  } else if (compact.startsWith("00")) {
    e164 = `+${compact.slice(2)}`;
  } else if (compact.startsWith("0")) {
    e164 = `+${defaultCallingCode}${compact.slice(1)}`;
  } else if (compact.startsWith(defaultCallingCode)) {
    e164 = `+${compact}`;
  } else {
    e164 = `+${defaultCallingCode}${compact}`;
  }

  const digits = e164.slice(1);
  if (!/^\d+$/.test(digits)) return { ok: false, error: "invalid" };
  if (digits.length < PHONE_MIN_DIGITS) return { ok: false, error: "too_short" };
  if (digits.length > PHONE_MAX_DIGITS) return { ok: false, error: "too_long" };
  return { ok: true, value: e164 };
}
