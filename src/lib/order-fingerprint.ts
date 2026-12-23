/**
 * Order-request fingerprinting (server-side only — imports node:crypto).
 *
 * An idempotency key alone cannot tell a SAFE retry from a CHANGED one: the
 * same key replayed with a different cart must not silently hand back the
 * old order as if the new one had been placed. `orderFingerprint` digests
 * everything about a request that defines WHAT is being bought:
 *
 *   country + paymentMethod + operatorId + normalised contact + cart lines
 *
 * The digest is stored next to the idempotency key on the order. On a
 * keyed retry the stored and fresh digests are compared by
 * `replayDecision`:
 *
 *   - no row for the key            -> "create"  (nothing exists yet)
 *   - stored fingerprint is NULL    -> "replay"  (legacy row, pre-migration:
 *                                          behaves exactly as before)
 *   - fingerprints match            -> "replay"  (true retry of the same
 *                                          checkout attempt — safe)
 *   - fingerprints differ           -> "conflict" (the cart or any defining
 *                                          field changed: 409 ORDER_CHANGED,
 *                                          nothing new is created)
 *
 * Deliberately NOT part of the fingerprint: name, email, address, city,
 * notes — fixing a typo in those must not turn a retry into a conflict.
 *
 * Stability rules that make retries hash equally regardless of how the
 * client serialised them:
 *   - contact goes through normalizePhone (the same normalisation the
 *     order API applies before storing), so "0772 000 111" and
 *     "0772000111" hash identically;
 *   - line quantity is floored (120.7 === 120 — the API floors too);
 *   - lines are sorted by productId, then variantLabel, so the cart's
 *     order does not matter;
 *   - the JSON is built with a fixed key order and no whitespace.
 */

import { createHash } from "crypto";

import { CUSTOMER_CALLING_CODE, normalizePhone } from "@/lib/phone";

export type FingerprintCartLine = {
  productId: string;
  variantLabel?: string;
  qty: number;
};

export type OrderFingerprintInput = {
  country?: string | null;
  paymentMethod?: string | null;
  operatorId?: string | null;
  contact?: string | null;
  cart?: FingerprintCartLine[] | null;
};

type NormalisedLine = {
  productId: string;
  variantLabel: string;
  qty: number;
};

function normalisedLines(cart: FingerprintCartLine[] | null | undefined): NormalisedLine[] {
  if (!Array.isArray(cart)) return [];
  return cart
    .filter(
      (l): l is FingerprintCartLine =>
        typeof l?.productId === "string" && l.productId.length > 0
    )
    .map((l) => ({
      productId: l.productId,
      variantLabel: typeof l.variantLabel === "string" ? l.variantLabel : "",
      qty: Number.isFinite(l.qty) ? Math.floor(l.qty) : 0,
    }))
    .sort((x, y) =>
      x.productId === y.productId
        ? x.variantLabel.localeCompare(y.variantLabel)
        : x.productId.localeCompare(y.productId)
    );
}

export function orderFingerprint(input: OrderFingerprintInput): string {
  const phone = normalizePhone(input.contact ?? "", CUSTOMER_CALLING_CODE);
  const contact =
    phone.ok
      ? phone.value
      : (input.contact ?? "").trim();

  const payload = {
    country: (input.country ?? "").trim(),
    paymentMethod: (input.paymentMethod ?? "").trim(),
    operatorId: (input.operatorId ?? "").trim(),
    contact,
    cart: normalisedLines(input.cart),
  };

  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export type ReplayDecision = "create" | "replay" | "conflict";

/**
 * Decide what a keyed request must do against the row that already holds
 * its idempotency key (null row = no such order exists yet).
 */
export function replayDecision(
  existing: { idempotencyFingerprint: string | null } | null,
  requestFingerprint: string
): ReplayDecision {
  if (!existing) return "create";
  if (existing.idempotencyFingerprint === null) return "replay";
  return existing.idempotencyFingerprint === requestFingerprint
    ? "replay"
    : "conflict";
}
