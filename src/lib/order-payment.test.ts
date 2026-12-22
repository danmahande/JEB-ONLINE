import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PAYMENT_EPSILON,
  PAYMENT_WINDOW_HOURS,
  balanceDueUsd,
  derivePaymentStatus,
  isPaymentMethod,
  isPaymentOverdue,
  isPaymentStatus,
  paymentDueAtFromPlacement,
  paymentStatusLabel,
  requiresDispatchOverride,
} from "./order-payment";

// Context: this store takes no money on the site, so before round 31 there was
// nowhere to record what actually arrived and the owner's central daily
// question — "who has paid?" — was unanswerable from the dashboard. These pin
// the derivation that hangs off the new payment ledger.
describe("derivePaymentStatus", () => {
  it("is unpaid with nothing received", () => {
    assert.equal(derivePaymentStatus(100, 0), "unpaid");
    assert.equal(derivePaymentStatus(0, 0), "unpaid");
  });

  it("is partial while the balance is outstanding", () => {
    assert.equal(derivePaymentStatus(100, 1), "partial");
    assert.equal(derivePaymentStatus(100, 50), "partial");
    assert.equal(derivePaymentStatus(100, 99), "partial");
  });

  it("is paid once the total is covered, including small shortfalls", () => {
    assert.equal(derivePaymentStatus(100, 100), "paid");
    assert.equal(derivePaymentStatus(100, 250), "paid");
    // a cent short is rounding noise, not an unpaid order
    assert.equal(derivePaymentStatus(100, 100 - PAYMENT_EPSILON), "paid");
  });

  it("treats a zero-total order as settled the moment anything arrives", () => {
    // Guards a division-shaped bug: no percentage maths anywhere in this fn.
    assert.equal(derivePaymentStatus(0, 5), "paid");
  });
});

describe("balanceDueUsd", () => {
  it("never reports a negative balance", () => {
    assert.equal(balanceDueUsd(100, 0), 100);
    assert.equal(balanceDueUsd(100, 40), 60);
    assert.equal(balanceDueUsd(100, 100), 0);
    assert.equal(balanceDueUsd(100, 500), 0);
  });
});

describe("payment vocabularies", () => {
  it("recognises exactly the supported statuses and methods", () => {
    assert.equal(isPaymentStatus("unpaid"), true);
    assert.equal(isPaymentStatus("partial"), true);
    assert.equal(isPaymentStatus("paid"), true);
    assert.equal(isPaymentStatus("refunded"), false);
    assert.equal(isPaymentStatus(""), false);

    assert.equal(isPaymentMethod("MTN MoMo"), true);
    assert.equal(isPaymentMethod("Bank Transfer"), true);
    assert.equal(isPaymentMethod("Other"), true);
    assert.equal(isPaymentMethod("Bitcoin"), false);
  });

  it("labels for the owner without leaking raw enum values", () => {
    // Sentence case for first-time buyers on phones (the label also renders
    // on the customer's own tracking page).
    assert.equal(paymentStatusLabel("unpaid"), "Awaiting payment");
    assert.equal(paymentStatusLabel("partial"), "Part paid");
    assert.equal(paymentStatusLabel("paid"), "Paid");
    assert.equal(paymentStatusLabel("something_new"), "Something new");
  });

  it("requires an override to send an order while money is outstanding, and only then", () => {
    assert.equal(requiresDispatchOverride("unpaid"), true);
    assert.equal(requiresDispatchOverride("partial"), true);
    assert.equal(requiresDispatchOverride("paid"), false);
  });
});

describe("payment window (pay-before-dispatch)", () => {
  it("places the deadline exactly one window after placement", () => {
    const placedAt = new Date("2026-12-22T09:00:00Z");
    const dueAt = paymentDueAtFromPlacement(placedAt);
    assert.equal(
      dueAt.getTime() - placedAt.getTime(),
      PAYMENT_WINDOW_HOURS * 60 * 60 * 1000
    );
  });

  it("is overdue only for UNPAID orders past the deadline", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    const pastDue = "2026-12-22T09:00:00Z"; // 25h before `now`
    const notYetDue = "2026-12-23T11:00:00Z"; // 1h after `now`

    // unpaid + past due → overdue (the cron's one case)
    assert.equal(isPaymentOverdue(pastDue, "unpaid", now), true);
    assert.equal(isPaymentOverdue(new Date(pastDue), "unpaid", now), true);
    // not yet due
    assert.equal(isPaymentOverdue(notYetDue, "unpaid", now), false);
    // exactly on the deadline counts as overdue
    assert.equal(
      isPaymentOverdue(new Date("2026-12-23T10:00:00Z"), "unpaid", now),
      true
    );
    // part-paid orders are NEVER the cron's call — money is attached
    assert.equal(isPaymentOverdue(pastDue, "partial", now), false);
    assert.equal(isPaymentOverdue(pastDue, "paid", now), false);
    // legacy rows without a deadline never expire
    assert.equal(isPaymentOverdue(null, "unpaid", now), false);
    assert.equal(isPaymentOverdue(undefined, "unpaid", now), false);
  });
});
