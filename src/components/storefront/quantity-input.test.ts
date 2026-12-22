import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clearedQuantityField } from "./quantity-input";

// Risk 3 follow-up to 9e3728b: on the product tiles (minimum === 0) clearing
// the number box must reach the cart at once as a real zero, so the line is
// removed immediately instead of waiting for blur. In the cart drawer and
// quick view (minimum > 0) the emptied field is a typing state — nothing is
// removed and blur restores the minimum. The repo has no DOM test setup, so
// the empty-field decision is a pure function tested here; the full field
// behavior (sync, blur, typing after clear) is exercised in the browser
// regression suite against a running build.
describe("clearedQuantityField (empty number box — what the cart hears)", () => {
  it("clearing a tile field (minimum 0) pushes a real zero to the cart", () => {
    assert.deepEqual(clearedQuantityField(0), { text: "", value: 0 });
  });

  it("clearing a drawer or quick-view field (minimum 1) defers — nothing is removed", () => {
    assert.deepEqual(clearedQuantityField(1), { text: "", value: null });
  });

  it("any higher minimum keeps the same deferred typing state", () => {
    assert.deepEqual(clearedQuantityField(5), { text: "", value: null });
  });
});
