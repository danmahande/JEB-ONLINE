import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeQuantityInput, tileQuantityState } from "./tile-quantity";

/* The tile amount control's two pure decisions (src/lib/tile-quantity.ts):
   what the box accepts while typing, and what the Add button does with
   it. Rendered behavior is exercised in the browser against a running
   build — the repo has no DOM test setup, so the decision table lives
   here. */

describe("sanitizeQuantityInput (what the tile amount box accepts)", () => {
  it("keeps digits only — letters and symbols fall away", () => {
    assert.equal(sanitizeQuantityInput("1a2b3"), "123");
    assert.equal(sanitizeQuantityInput("abc"), "");
    assert.equal(sanitizeQuantityInput("15kg"), "15");
  });

  it("strips spaces", () => {
    assert.equal(sanitizeQuantityInput(" 15 0 "), "150");
  });

  it("drops decimal points — whole units only", () => {
    assert.equal(sanitizeQuantityInput("12.5"), "125");
    assert.equal(sanitizeQuantityInput("0.5"), "5");
  });

  it("removes leading zeros", () => {
    assert.equal(sanitizeQuantityInput("007"), "7");
    assert.equal(sanitizeQuantityInput("0"), "");
    assert.equal(sanitizeQuantityInput("000"), "");
  });

  it("keeps at most seven digits", () => {
    assert.equal(sanitizeQuantityInput("12345678"), "1234567");
    assert.equal(sanitizeQuantityInput("9999999"), "9999999");
  });

  it("empty stays empty", () => {
    assert.equal(sanitizeQuantityInput(""), "");
  });
});

describe("tileQuantityState (the Add / Update / Added decision)", () => {
  it("an empty box gives a disabled Add when the product is not in the order", () => {
    const state = tileQuantityState({ typed: "", cartQty: 0, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Add");
    assert.equal(state.enabled, false);
    assert.equal(state.quantity, 0);
    assert.equal(state.message, null);
    assert.equal(state.inCart, false);
  });

  it("a typed zero also gives a disabled Add", () => {
    const state = tileQuantityState({ typed: "0", cartQty: 0, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Add");
    assert.equal(state.enabled, false);
  });

  it("a number with plenty of stock gives an enabled Add with that quantity", () => {
    const state = tileQuantityState({ typed: "150", cartQty: 0, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Add");
    assert.equal(state.enabled, true);
    assert.equal(state.quantity, 150);
    assert.equal(state.message, null);
  });

  it("a number above the stock limit is disabled with the honest stock message", () => {
    const state = tileQuantityState({ typed: "150", cartQty: 0, stockLimit: 100, unit: "kg" });
    assert.equal(state.enabled, false);
    assert.equal(
      state.message,
      "Only 100 kg in stock. Enter a smaller amount."
    );
  });

  it("typing the cart quantity gives the calm disabled Added", () => {
    const state = tileQuantityState({ typed: "100", cartQty: 100, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Added");
    assert.equal(state.enabled, false);
    assert.equal(state.quantity, 100);
  });

  it("typing a different valid number gives an enabled Update with that quantity", () => {
    const state = tileQuantityState({ typed: "120", cartQty: 100, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Update");
    assert.equal(state.enabled, true);
    assert.equal(state.quantity, 120);
  });

  it("an empty box with the product in the cart gives a disabled Update", () => {
    const state = tileQuantityState({ typed: "", cartQty: 100, stockLimit: 500, unit: "kg" });
    assert.equal(state.label, "Update");
    assert.equal(state.enabled, false);
    assert.equal(state.quantity, 0);
  });

  it("hardware works the same way in whole units", () => {
    const add = tileQuantityState({ typed: "3", cartQty: 0, stockLimit: 50, unit: "sheets" });
    assert.equal(add.label, "Add");
    assert.equal(add.enabled, true);
    assert.equal(add.quantity, 3);

    const over = tileQuantityState({ typed: "5", cartQty: 0, stockLimit: 2, unit: "sheets" });
    assert.equal(over.enabled, false);
    assert.equal(
      over.message,
      "Only 2 sheets in stock. Enter a smaller amount."
    );
  });

  it("a stock limit of zero disables every amount with the stock message", () => {
    const state = tileQuantityState({ typed: "1", cartQty: 0, stockLimit: 0, unit: "kg" });
    assert.equal(state.enabled, false);
    assert.equal(state.message, "Only 0 kg in stock. Enter a smaller amount.");
  });
});
