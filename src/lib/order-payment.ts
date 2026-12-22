/**
 * Order payment state — the rule set for the pay-before-dispatch model.
 *
 * The store takes no money through a payment gateway: checkout records only
 * the method the buyer intends to use, and the customer pays the FULL
 * amount (goods, import duty, levies, VAT and delivery) before anything is
 * dispatched. Before round 31 there was no record of what actually arrived,
 * so "who has paid" was unanswerable from the dashboard (and the only
 * places to put it — an order note — render on the customer's public
 * tracking page).
 *
 * These helpers are pure so the derivation is testable without a database.
 */

export const PAYMENT_STATUSES = ["unpaid", "partial", "paid"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Methods the owner may record against an order. Kept in step with the
 * storefront's picker (src/lib/payment-methods.ts); "Other" exists because
 * the owner also takes arrangements the site does not list. Cash on
 * Delivery was removed with the pay-before-dispatch model — it is no longer
 * offered at checkout, no longer accepted for new orders, and old orders
 * that used it still display through the legacy label.
 */
export const PAYMENT_METHODS = [
  "MTN MoMo",
  "M-Pesa",
  "Airtel Money",
  "Bank Transfer",
  "Other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Anything smaller than this is treated as already-settled rounding noise. */
export const PAYMENT_EPSILON = 0.01;

/**
 * Hours after placement an unpaid order holds its stock before the
 * expire-unpaid-orders cron cancels it and restocks (part-paid orders are
 * never auto-cancelled).
 */
export const PAYMENT_WINDOW_HOURS = 24;

/**
 * Derives the order's payment state from the amount received against the order
 * total.
 *
 * Overpayment is deliberately reported as "paid", not as a separate state: the
 * money did arrive. The excess is visible in the payment list, and inventing a
 * fourth status would complicate the one filter the owner actually uses.
 */
export function derivePaymentStatus(
  totalAmount: number,
  paidAmountUsd: number
): PaymentStatus {
  if (paidAmountUsd <= 0) return "unpaid";
  if (paidAmountUsd + PAYMENT_EPSILON >= totalAmount) return "paid";
  return "partial";
}

/** Outstanding balance, never negative. */
export function balanceDueUsd(totalAmount: number, paidAmountUsd: number): number {
  const remaining = totalAmount - paidAmountUsd;
  return remaining > PAYMENT_EPSILON ? remaining : 0;
}

export function isPaymentStatus(value: string): value is PaymentStatus {
  return (PAYMENT_STATUSES as readonly string[]).includes(value);
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

/** Payment-deadline stamp for a newly placed order: placement + 24 hours. */
export function paymentDueAtFromPlacement(placedAt: Date): Date {
  return new Date(placedAt.getTime() + PAYMENT_WINDOW_HOURS * 60 * 60 * 1000);
}

/**
 * Whether an order's payment window has run out. Only UNPAID orders are
 * overdue — a part-paid order has money attached and is the owner's call,
 * never the cron's.
 */
export function isPaymentOverdue(
  paymentDueAt: Date | string | null | undefined,
  paymentStatus: string,
  now: Date
): boolean {
  if (paymentStatus !== "unpaid" || !paymentDueAt) return false;
  const dueAt =
    typeof paymentDueAt === "string" ? new Date(paymentDueAt) : paymentDueAt;
  return dueAt.getTime() <= now.getTime();
}

/** Sentence-case labels for the customer and the admin list. */
export function paymentStatusLabel(status: string): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "partial":
      return "Part paid";
    case "unpaid":
      return "Awaiting payment";
    default: {
      const plain = status.replaceAll("_", " ");
      return plain.charAt(0).toUpperCase() + plain.slice(1);
    }
  }
}

/**
 * The dispatch gate: an order whose payment status is not "paid" may not
 * move past processing (advance to shipped, or dispatch) unless the admin
 * ticks an override and types a reason, which is saved in the order
 * history. The UI blocks on this predicate and the order API enforces it —
 * the rule lives here, in one place.
 */
export function requiresDispatchOverride(paymentStatus: string): boolean {
  return paymentStatus !== "paid";
}
