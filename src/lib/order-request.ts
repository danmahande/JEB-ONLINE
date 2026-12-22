/**
 * Pure validation for POST /api/orders — extracted from the route so the
 * order contract is testable without a database.
 *
 * Every message is plain language for first-time buyers on phones; the
 * route returns them verbatim with a 400 status. The server-side
 * re-pricing, stock checks and the 100 kg minimum live in the route and are
 * untouched — this layer only guards the request's shape.
 *
 * Cash on Delivery is no longer accepted for new orders (pay-before-
 * dispatch): it is rejected with its own plain message so old checkout
 * tabs fail clearly instead of mysteriously.
 */

import { isAcceptedPaymentMethod } from "./payment-methods";

export const ORDER_FIELD_LIMITS = {
  name: 100,
  address: 200,
  city: 80,
  phone: 40,
  email: 254,
  receiverName: 80,
  receiverPhone: 40,
  idempotencyKey: 100,
} as const;

export const EMAIL_PATTERN = /\S+@\S+\.\S+/;

/** "Cash on Delivery" spelled the way the old checkout sent it. */
export const CASH_ON_DELIVERY = "Cash on Delivery";

export type OrderRequestLine = {
  productId: string;
  variantLabel?: string;
  qty: number;
};

export type OrderRequestBody = {
  customerName?: unknown;
  contact?: unknown;
  email?: unknown;
  address?: unknown;
  city?: unknown;
  country?: unknown;
  paymentMethod?: unknown;
  notes?: unknown;
  receiverName?: unknown;
  receiverPhone?: unknown;
  operatorId?: unknown;
  idempotencyKey?: unknown;
  cart?: unknown;
};

export type OrderRequestCheck =
  | { ok: true }
  | { ok: false; error: string };

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function tooLong(label: string, limit: number): OrderRequestCheck {
  return { ok: false, error: `${label} is too long — keep it under ${limit} characters.` };
}

/**
 * Validate the order request body. Returns the first plain-language problem,
 * or ok when the shape is acceptable. The caller still owns re-pricing.
 */
export function validateOrderRequest(body: OrderRequestBody): OrderRequestCheck {
  const name = asString(body.customerName)?.trim() ?? "";
  const phone = asString(body.contact)?.trim() ?? "";
  const email = asString(body.email)?.trim() ?? "";
  const address = asString(body.address)?.trim() ?? "";
  const city = asString(body.city)?.trim() ?? "";
  const country = asString(body.country)?.trim() ?? "";
  const paymentMethod = asString(body.paymentMethod)?.trim() ?? "";
  const receiverName = asString(body.receiverName)?.trim() ?? "";
  const receiverPhone = asString(body.receiverPhone)?.trim() ?? "";

  if (!name) return { ok: false, error: "Enter your full name." };
  if (name.length > ORDER_FIELD_LIMITS.name)
    return tooLong("Your name", ORDER_FIELD_LIMITS.name);
  if (!phone) return { ok: false, error: "Enter a phone number we can call." };
  if (phone.length > ORDER_FIELD_LIMITS.phone)
    return tooLong("Your phone number", ORDER_FIELD_LIMITS.phone);

  // Email is optional: the server only sends the confirmation email when one
  // is given, so an absent email is fine — a malformed one is not.
  if (email) {
    if (!EMAIL_PATTERN.test(email))
      return { ok: false, error: "That email address does not look right." };
    if (email.length > ORDER_FIELD_LIMITS.email)
      return tooLong("Your email address", ORDER_FIELD_LIMITS.email);
  }

  if (address.length > ORDER_FIELD_LIMITS.address)
    return tooLong("Your address", ORDER_FIELD_LIMITS.address);
  if (city.length > ORDER_FIELD_LIMITS.city)
    return tooLong("Your town or city", ORDER_FIELD_LIMITS.city);

  if (!country) return { ok: false, error: "Choose a delivery country." };

  if (!paymentMethod) return { ok: false, error: "Choose how you will pay." };
  if (paymentMethod === CASH_ON_DELIVERY)
    return {
      ok: false,
      error: "We no longer take Cash on Delivery. Choose another way to pay.",
    };
  if (!isCheckoutPaymentKey(paymentMethod))
    return { ok: false, error: "Choose a payment method we accept." };

  if (receiverName.length > ORDER_FIELD_LIMITS.receiverName)
    return tooLong("The receiver's name", ORDER_FIELD_LIMITS.receiverName);
  if (receiverPhone.length > ORDER_FIELD_LIMITS.receiverPhone)
    return tooLong("The receiver's phone number", ORDER_FIELD_LIMITS.receiverPhone);

  const cart = body.cart;
  if (!Array.isArray(cart) || cart.length === 0)
    return { ok: false, error: "Your cart is empty." };
  for (const line of cart) {
    if (!line || typeof line !== "object") continue;
    const { productId, qty } = line as Partial<OrderRequestLine>;
    if (!productId || qty === undefined || !Number.isFinite(qty) || qty <= 0)
      return { ok: false, error: "One of the items in your cart is not valid." };
  }

  return { ok: true };
}

/**
 * The idempotency key is client-generated (crypto.randomUUID()). Anything
 * that is not a short non-empty string is treated as absent — an unusable
 * key must never block an order, it only loses replay protection.
 */
export function normalizeIdempotencyKey(value: unknown): string | null {
  const key = asString(value)?.trim();
  if (!key || key.length > ORDER_FIELD_LIMITS.idempotencyKey) return null;
  return key;
}

function isCheckoutPaymentKey(value: string): boolean {
  return isAcceptedPaymentMethod(value);
}
