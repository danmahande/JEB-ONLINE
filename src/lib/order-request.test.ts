import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CASH_ON_DELIVERY,
  ORDER_FIELD_LIMITS,
  normalizeIdempotencyKey,
  validateOrderRequest,
} from "./order-request";

// Context: POST /api/orders used to inline its validation, so the request
// contract was untestable without a database and the 400s drifted from the
// UI's wording. These pin the pure gate the route now defers to — same
// plain messages first-time buyers see on their phones, one per failure.

function validBody(): Record<string, unknown> {
  return {
    customerName: "Grace Atim",
    contact: "0772 123 456",
    country: "UG",
    paymentMethod: "MTN MoMo",
    cart: [{ productId: "P1", qty: 5 }],
  };
}

describe("validateOrderRequest — the happy shapes", () => {
  it("accepts a complete order", () => {
    assert.deepEqual(validateOrderRequest(validBody()), { ok: true });
  });

  it("accepts an absent email (optional by design)", () => {
    const body = validBody();
    delete body.email;
    assert.deepEqual(validateOrderRequest(body), { ok: true });
  });

  it("accepts an order with no address or city (pickup/terminal flow)", () => {
    const body = validBody();
    delete body.address;
    delete body.city;
    assert.deepEqual(validateOrderRequest(body), { ok: true });
  });
});

describe("validateOrderRequest — one plain message per failure", () => {
  it("wants a name", () => {
    const body = validBody();
    body.customerName = "   ";
    assert.deepEqual(validateOrderRequest(body), {
      ok: false,
      error: "Enter your full name.",
    });
  });

  it("wants a phone", () => {
    const body = validBody();
    body.contact = "";
    assert.deepEqual(validateOrderRequest(body), {
      ok: false,
      error: "Enter a phone number we can call.",
    });
  });

  it("rejects a malformed email only when one is given", () => {
    const body = validBody();
    body.email = "grace-atim";
    const result = validateOrderRequest(body);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error, "That email address does not look right.");
  });

  it("wants a country and a payment method", () => {
    const noCountry = validBody();
    noCountry.country = "";
    assert.deepEqual(validateOrderRequest(noCountry), {
      ok: false,
      error: "Choose a delivery country.",
    });

    const noMethod = validBody();
    noMethod.paymentMethod = "";
    assert.deepEqual(validateOrderRequest(noMethod), {
      ok: false,
      error: "Choose how you will pay.",
    });
  });

  it("rejects Cash on Delivery with its own plain message", () => {
    // Old checkout tabs still send the retired key — the failure must say
    // WHY, not the generic "method we accept" line.
    const body = validBody();
    body.paymentMethod = CASH_ON_DELIVERY;
    const result = validateOrderRequest(body);
    assert.equal(result.ok, false);
    if (!result.ok)
      assert.equal(
        result.error,
        "We no longer take Cash on Delivery. Choose another way to pay."
      );
  });

  it("rejects a payment method outside the shared list", () => {
    const body = validBody();
    body.paymentMethod = "Crypto";
    const result = validateOrderRequest(body);
    assert.equal(result.ok, false);
    if (!result.ok)
      assert.equal(result.error, "Choose a payment method we accept.");
  });

  it("rejects an empty or malformed cart", () => {
    const emptyCart = validBody();
    emptyCart.cart = [];
    assert.deepEqual(validateOrderRequest(emptyCart), {
      ok: false,
      error: "Your cart is empty.",
    });

    const junkLine = validBody();
    junkLine.cart = [{ productId: "P1", qty: 0 }];
    assert.deepEqual(validateOrderRequest(junkLine), {
      ok: false,
      error: "One of the items in your cart is not valid.",
    });
  });

  it("enforces the field length caps", () => {
    const body = validBody();
    body.customerName = "a".repeat(ORDER_FIELD_LIMITS.name + 1);
    const result = validateOrderRequest(body);
    assert.equal(result.ok, false);
    if (!result.ok)
      assert.equal(
        result.error,
        `Your name is too long — keep it under ${ORDER_FIELD_LIMITS.name} characters.`
      );
  });
});

describe("normalizeIdempotencyKey — an unusable key never blocks an order", () => {
  it("passes a trimmed key through", () => {
    assert.equal(normalizeIdempotencyKey("  abc-123  "), "abc-123");
  });

  it("treats missing, empty and oversized values as absent", () => {
    assert.equal(normalizeIdempotencyKey(undefined), null);
    assert.equal(normalizeIdempotencyKey("   "), null);
    assert.equal(
      normalizeIdempotencyKey("k".repeat(ORDER_FIELD_LIMITS.idempotencyKey + 1)),
      null
    );
    // non-strings (a number, an object) are absent too, never a crash
    assert.equal(normalizeIdempotencyKey(42 as unknown as string), null);
    assert.equal(
      normalizeIdempotencyKey({} as unknown as string),
      null
    );
  });
});
