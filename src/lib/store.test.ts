import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { useCart } from "./store";

function line(productId: string, variantLabel: string, qty: number, maxStock = 500) {
  return {
    productId,
    slug: productId,
    productLabel: productId,
    brand: null,
    variantLabel,
    unitPriceUsd: 1,
    weightKg: variantLabel === "KG" ? 1 : 25,
    qty,
    image: null,
    maxStock,
  };
}

describe("cart store variant identity", () => {
  it("setLine keeps another variant of the same product", () => {
    useCart.setState({ lines: [line("maize", "KG", 60), line("maize", "25KG BAG", 2)], hasHydrated: true });
    useCart.getState().setLine(line("maize", "KG", 70));

    const lines = useCart.getState().lines;
    assert.equal(lines.length, 2);
    assert.equal(lines.find((item) => item.variantLabel === "KG")?.qty, 70);
    assert.equal(lines.find((item) => item.variantLabel === "25KG BAG")?.qty, 2);
  });

  it("setLine zero removes only the selected line", () => {
    useCart.setState({ lines: [line("maize", "KG", 60), line("maize", "25KG BAG", 2)], hasHydrated: true });
    useCart.getState().setLine(line("maize", "KG", 0));

    const lines = useCart.getState().lines;
    assert.equal(lines.length, 1);
    assert.equal(lines[0].variantLabel, "25KG BAG");
  });

  it("setLine clamps whole quantity above stock and on invalid input", () => {
    useCart.setState({ lines: [line("maize", "KG", 60, 500)], hasHydrated: true });
    useCart.getState().setLine(line("maize", "KG", 499.9, 500));
    assert.equal(useCart.getState().lines[0].qty, 499);

    useCart.getState().setLine(line("maize", "KG", -2, 500));
    assert.equal(useCart.getState().lines.length, 0);

    useCart.getState().setLine(line("maize", "KG", Number.NaN, 500));
    assert.equal(useCart.getState().lines.length, 0);
  });

  it("addLine merges a converted grain pack as one KG line", () => {
    useCart.setState({ lines: [line("maize", "KG", 60, 500)], hasHydrated: true });
    useCart.getState().addLine(line("maize", "KG", 50, 500));

    const lines = useCart.getState().lines;
    assert.equal(lines.length, 1);
    assert.equal(lines[0].qty, 110);
    assert.equal(lines[0].variantLabel, "KG");
  });
});
