/**
 * Payment methods shared by the storefront checkout and the order API.
 *
 * One list so the client picker and the server validation can never drift:
 * the keys are exactly what the order API persists (prisma
 * `paymentMethod String`), the label/description pair is plain language for
 * first-time buyers on phones.
 *
 * Cash on Delivery was removed (pay-before-dispatch model): customers pay
 * the full amount before anything is dispatched, so it is not offered for
 * new orders and the order API rejects it. Old orders that used it still
 * display through the legacy label below — nothing throws on them.
 */

export type PaymentMethodOption = {
  /** Value persisted as the order's paymentMethod (never change a key). */
  key: string;
  /** Plain-language name shown to the customer. */
  label: string;
  /** One-line plain description under the label. */
  description: string;
};

/** What checkout offers and the order API accepts for new orders. */
export const CHECKOUT_PAYMENT_METHODS: readonly PaymentMethodOption[] = [
  { key: "MTN MoMo", label: "MTN MoMo", description: "Mobile money" },
  { key: "Airtel Money", label: "Airtel Money", description: "Mobile money" },
  { key: "M-Pesa", label: "M-Pesa", description: "Mobile money" },
  { key: "Bank Transfer", label: "Bank transfer", description: "Send from your bank" },
];

export const NEW_ORDER_PAYMENT_KEYS: readonly string[] =
  CHECKOUT_PAYMENT_METHODS.map((m) => m.key);

/**
 * Methods retired from checkout that still exist on old orders. Display-only:
 * they keep historical orders readable in admin and Track order.
 */
const LEGACY_PAYMENT_METHOD_LABELS: Record<string, string> = {
  "Cash on Delivery": "Cash on delivery (no longer offered)",
};

export function isAcceptedPaymentMethod(value: string): boolean {
  return NEW_ORDER_PAYMENT_KEYS.includes(value);
}

/**
 * Display label for any stored payment method: current keys get their plain
 * label, retired keys get a legacy label, and unknown values (owner-typed
 * "Other" arrangements and anything else) pass through unchanged instead of
 * throwing.
 */
export function paymentMethodLabel(method: string): string {
  const legacy = LEGACY_PAYMENT_METHOD_LABELS[method];
  if (legacy) return legacy;
  const current = CHECKOUT_PAYMENT_METHODS.find((m) => m.key === method);
  if (current) return current.label;
  return method;
}
