import assert from "node:assert/strict";
import { describe, it, beforeEach, afterEach } from "node:test";
import {
  LAST_ORDER_STORAGE_KEY,
  clearLastOrder,
  loadLastOrder,
  saveLastOrder,
} from "./last-order";

// Context: the confirmation view lived only in React state, so a refresh
// after placing an order showed nothing — no number, no payment steps, for
// an order the customer still had to pay. The fix stores the placed order in
// sessionStorage (per-tab: a shared market-stall phone never shows the
// previous customer's order). These pin the storage contract, including the
// "never throws" property the confirmation page depends on.
//
// Node has no sessionStorage, so these tests polyfill the global with an
// in-memory Storage — the module reads the same global the browser provides.

type Order = { orderNumber: string; totalAmount: number };

function installStorage(): Map<string, string> {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    },
  });
  return map;
}

describe("last-order sessionStorage", () => {
  let map: Map<string, string>;

  beforeEach(() => {
    map = installStorage();
  });

  afterEach(() => {
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  });

  it("round-trips a placed order through the real global", () => {
    const order: Order = { orderNumber: "DS100482", totalAmount: 512.4 };
    saveLastOrder(order);
    assert.deepEqual(loadLastOrder<Order>(), order);
    assert.equal(map.get(LAST_ORDER_STORAGE_KEY), JSON.stringify(order));
  });

  it("uses the prescribed jeb-last-order key", () => {
    assert.equal(LAST_ORDER_STORAGE_KEY, "jeb-last-order");
    saveLastOrder({ orderNumber: "DS1", totalAmount: 1 });
    assert.equal(map.has("jeb-last-order"), true);
  });

  it("returns null when nothing was ever stored", () => {
    assert.equal(loadLastOrder(), null);
  });

  it("treats corrupt or non-order records as absent instead of throwing", () => {
    map.set(LAST_ORDER_STORAGE_KEY, "{not json");
    assert.equal(loadLastOrder(), null);
    map.set(LAST_ORDER_STORAGE_KEY, JSON.stringify({ no: "order number" }));
    assert.equal(loadLastOrder(), null);
  });

  it("clearLastOrder removes the record", () => {
    saveLastOrder({ orderNumber: "DS1", totalAmount: 1 });
    clearLastOrder();
    assert.equal(loadLastOrder(), null);
    assert.equal(map.has(LAST_ORDER_STORAGE_KEY), false);
  });

  it("never throws when sessionStorage is blocked (private mode)", () => {
    // accessing the global throws — the module must swallow it and move on
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    assert.doesNotThrow(() => saveLastOrder({ orderNumber: "DS1" }));
    assert.equal(loadLastOrder(), null);
    assert.doesNotThrow(() => clearLastOrder());
  });
});
