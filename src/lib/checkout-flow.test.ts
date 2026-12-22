import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STEP_ONE_FIELDS,
  hasStepOneError,
  shouldReturnToStepOne,
} from "./checkout-flow";

// Context: two dead ends a first-time buyer could hit on a phone:
//
// 1. The bus-company list arrives LATE (slow /api/shipping/operators) while
//    the customer is already on Review or Pay. If the destination turns out
//    to need an operator and none is chosen, Place order fails on fields
//    that only render on step 1 — the customer is stuck looking at an error
//    they cannot fix on the current screen.
// 2. Place order fails validation on a step-1 field while the customer is
//    on step 3 — same trap.
//
// Both decisions are pure so they can be pinned here without rendering React.

describe("shouldReturnToStepOne — late operator lists", () => {
  it("sends the customer back when an operator becomes required too late", () => {
    assert.equal(
      shouldReturnToStepOne({
        step: 2,
        operatorRequired: true,
        operatorChosen: false,
      }),
      true
    );
    assert.equal(
      shouldReturnToStepOne({
        step: 3,
        operatorRequired: true,
        operatorChosen: false,
      }),
      true
    );
  });

  it("leaves the customer where they are otherwise", () => {
    // step 1 renders the picker — nothing to go back to
    assert.equal(
      shouldReturnToStepOne({
        step: 1,
        operatorRequired: true,
        operatorChosen: false,
      }),
      false
    );
    // an operator IS chosen (or was kept through the step)
    assert.equal(
      shouldReturnToStepOne({
        step: 3,
        operatorRequired: true,
        operatorChosen: true,
      }),
      false
    );
    // destinations without a fleet never require one
    assert.equal(
      shouldReturnToStepOne({
        step: 2,
        operatorRequired: false,
        operatorChosen: false,
      }),
      false
    );
  });
});

describe("hasStepOneError — failed validation must be visible", () => {
  it("detects an error on any step-1 field", () => {
    assert.equal(hasStepOneError({ name: "Enter your full name." }), true);
    assert.equal(hasStepOneError({ operatorId: "Choose a bus company." }), true);
    assert.equal(hasStepOneError({ receiverPhone: "Enter the receiver's phone." }), true);
  });

  it("ignores errors that render on the current (later) step", () => {
    assert.equal(hasStepOneError({ paymentMethod: "Choose how you will pay." }), false);
    assert.equal(hasStepOneError({}), false);
  });

  it("keeps the step-1 field list in step with the form", () => {
    assert.deepEqual(STEP_ONE_FIELDS, [
      "name",
      "email",
      "phone",
      "address",
      "city",
      "operatorId",
      "receiverName",
      "receiverPhone",
    ]);
  });
});
