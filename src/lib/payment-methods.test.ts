import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CHECKOUT_PAYMENT_METHODS,
  NEW_ORDER_PAYMENT_KEYS,
  isAcceptedPaymentMethod,
  paymentMethodLabel,
} from "./payment-methods";

// Context: the checkout picker and the order API each kept their own list of
// payment methods, so the two could drift (and did — the API accepted "Cash"
// spellings the UI never offered). One shared list now feeds both. These pin
// that contract: what is offered, what is accepted, and how retired methods
// still render on historical orders.

describe("the shared payment method list", () => {
  it("offers exactly the four pay-before-dispatch methods", () => {
    assert.deepEqual(NEW_ORDER_PAYMENT_KEYS, [
      "MTN MoMo",
      "Airtel Money",
      "M-Pesa",
      "Bank Transfer",
    ]);
    // every option carries the plain-language pair the radio group renders
    for (const option of CHECKOUT_PAYMENT_METHODS) {
      assert.equal(typeof option.label, "string");
      assert.equal(typeof option.description, "string");
    }
  });

  it("no longer offers Cash on Delivery", () => {
    assert.equal(isAcceptedPaymentMethod("Cash on Delivery"), false);
    assert.equal(isAcceptedPaymentMethod("Cash"), false);
    assert.equal(NEW_ORDER_PAYMENT_KEYS.includes("Cash on Delivery"), false);
  });

  it("describes the phone-money rail in plain language (M-Pesa is one brand on it)", () => {
    // Only the description explains the rail — the key is persisted verbatim
    // by the order API and the label stays the brand the customer dials.
    const mPesa = CHECKOUT_PAYMENT_METHODS.find((m) => m.key === "M-Pesa");
    assert.equal(mPesa?.label, "M-Pesa");
    assert.equal(mPesa?.description, "Mobile money");
  });

  it("accepts exactly the keys it offers", () => {
    for (const key of NEW_ORDER_PAYMENT_KEYS) {
      assert.equal(isAcceptedPaymentMethod(key), true);
    }
    assert.equal(isAcceptedPaymentMethod(""), false);
    assert.equal(isAcceptedPaymentMethod("Bitcoin"), false);
  });
});

describe("paymentMethodLabel — old orders must stay readable", () => {
  it("labels the current keys in plain language", () => {
    assert.equal(paymentMethodLabel("MTN MoMo"), "MTN MoMo");
    assert.equal(paymentMethodLabel("Bank Transfer"), "Bank transfer");
  });

  it("labels the retired key so history explains itself", () => {
    assert.equal(
      paymentMethodLabel("Cash on Delivery"),
      "Cash on delivery (no longer offered)"
    );
  });

  it("passes unknown values through instead of throwing", () => {
    // The owner records "Other" arrangements; admin history may hold
    // anything a human once typed.
    assert.equal(paymentMethodLabel("Other"), "Other");
    assert.equal(paymentMethodLabel("Western Union"), "Western Union");
  });
});
