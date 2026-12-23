import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { orderFingerprint, replayDecision } from "./order-fingerprint";

// Context: an idempotency key alone cannot tell a SAFE retry (same cart,
// lost response) from a CHANGED one (cart edited between attempts) — both
// carry the same key, but only the first may get the old order back. These
// pin what the fingerprint digests (and deliberately ignores: name, email,
// address, city, notes), and the create/replay/conflict decision the
// order API makes from the stored digest.

const base = {
  country: "UG",
  paymentMethod: "MTN MoMo",
  operatorId: "op-1",
  contact: "0772 000 111",
  cart: [
    { productId: "GRN-MAIZE-001", variantLabel: "KG", qty: 120 },
    { productId: "GRN-RICE-002", variantLabel: "25KG BAG", qty: 4 },
  ],
};

describe("orderFingerprint — stability", () => {
  it("is stable for the same request", () => {
    assert.equal(orderFingerprint(base), orderFingerprint({ ...base }));
  });

  it("ignores the order of cart lines", () => {
    assert.equal(
      orderFingerprint({ ...base, cart: [...base.cart].reverse() }),
      orderFingerprint(base)
    );
  });

  it("ignores phone formatting (normalizePhone runs first)", () => {
    assert.equal(
      orderFingerprint({ ...base, contact: "0772000111" }),
      orderFingerprint(base)
    );
  });

  it("floors fractional quantities like the order API does", () => {
    const fractional = base.cart.map((l) => ({
      ...l,
      qty: l.qty + 0.7,
    }));
    assert.equal(
      orderFingerprint({ ...base, cart: fractional }),
      orderFingerprint(base)
    );
  });
});

describe("orderFingerprint — sensitivity", () => {
  it("changes when a quantity changes", () => {
    assert.notEqual(
      orderFingerprint({
        ...base,
        cart: [
          { productId: "GRN-MAIZE-001", variantLabel: "KG", qty: 130 },
          { productId: "GRN-RICE-002", variantLabel: "25KG BAG", qty: 4 },
        ],
      }),
      orderFingerprint(base)
    );
  });

  it("changes when the payment method changes", () => {
    assert.notEqual(
      orderFingerprint({ ...base, paymentMethod: "M-Pesa" }),
      orderFingerprint(base)
    );
  });

  it("changes when the operator changes", () => {
    assert.notEqual(
      orderFingerprint({ ...base, operatorId: "op-2" }),
      orderFingerprint(base)
    );
  });

  it("changes when the country changes", () => {
    assert.notEqual(
      orderFingerprint({ ...base, country: "TZ" }),
      orderFingerprint(base)
    );
  });

  it("changes when a cart line is added or removed", () => {
    assert.notEqual(
      orderFingerprint({ ...base, cart: base.cart.slice(0, 1) }),
      orderFingerprint(base)
    );
  });
});

describe("replayDecision", () => {
  const fp = orderFingerprint(base);

  it("says create when no row holds the key", () => {
    assert.equal(replayDecision(null, fp), "create");
  });

  it("replays a legacy row whose fingerprint is NULL (pre-migration order)", () => {
    assert.equal(
      replayDecision({ idempotencyFingerprint: null }, fp),
      "replay"
    );
  });

  it("replays when the stored fingerprint matches the request", () => {
    assert.equal(
      replayDecision({ idempotencyFingerprint: fp }, fp),
      "replay"
    );
  });

  it("conflicts when the stored fingerprint differs (cart changed)", () => {
    const changed = orderFingerprint({ ...base, country: "TZ" });
    assert.equal(
      replayDecision({ idempotencyFingerprint: fp }, changed),
      "conflict"
    );
  });
});
