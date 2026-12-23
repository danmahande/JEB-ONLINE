import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pluralizeUnit } from "./units";

describe("pluralizeUnit", () => {
  it("formats ordinary words for quantities 0, 1, 2 and 10", () => {
    assert.equal(pluralizeUnit("sheet", 0), "sheets");
    assert.equal(pluralizeUnit("sheet", 1), "sheet");
    assert.equal(pluralizeUnit("sheet", 2), "sheets");
    assert.equal(pluralizeUnit("sheet", 10), "sheets");
    assert.equal(pluralizeUnit("piece", 0), "pieces");
    assert.equal(pluralizeUnit("piece", 1), "piece");
    assert.equal(pluralizeUnit("carton", 2), "cartons");
  });

  it("does not pluralize units already plural", () => {
    assert.equal(pluralizeUnit("pieces", 0), "pieces");
    assert.equal(pluralizeUnit("pieces", 1), "piece");
    assert.equal(pluralizeUnit("pieces", 10), "pieces");
  });

  it("handles es, ies and unchanged measures", () => {
    assert.equal(pluralizeUnit("box", 2), "boxes");
    assert.equal(pluralizeUnit("bag", 2), "bags");
    assert.equal(pluralizeUnit("bundle", 2), "bundles");
    assert.equal(pluralizeUnit("roll", 2), "rolls");
    assert.equal(pluralizeUnit("litre", 2), "litres");
    assert.equal(pluralizeUnit("pair", 2), "pairs");
    assert.equal(pluralizeUnit("set", 2), "sets");
    assert.equal(pluralizeUnit("kg", 0), "kg");
    assert.equal(pluralizeUnit("kg", 10), "kg");
  });
});
