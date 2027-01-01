import assert from "node:assert/strict";
import { test } from "node:test";

import {
  categoryFromParam,
  categoryToParam,
  normalizeCategory,
} from "./catalog-category";

/* categoryFromParam — the ?cat= reader. Case-insensitive, and anything
   unknown falls back to ALL so a typo in a shared link can never blank
   the rack. The pre-rename "hardware" spelling resolves to TOOLS so
   links saved before 2027-01 keep landing on the tools rack. */
test("categoryFromParam accepts lowercase names", () => {
  assert.equal(categoryFromParam("grains"), "GRAINS");
  assert.equal(categoryFromParam("tools"), "TOOLS");
});

test("categoryFromParam is case-insensitive", () => {
  assert.equal(categoryFromParam("GRAINS"), "GRAINS");
  assert.equal(categoryFromParam("Tools"), "TOOLS");
  assert.equal(categoryFromParam("GRAINS "), "GRAINS");
});

test("categoryFromParam maps the legacy hardware spelling onto TOOLS", () => {
  assert.equal(categoryFromParam("hardware"), "TOOLS");
  assert.equal(categoryFromParam("HARDWARE"), "TOOLS");
  assert.equal(categoryFromParam("Hardware"), "TOOLS");
});

test("categoryFromParam treats nothing as ALL", () => {
  assert.equal(categoryFromParam(null), "ALL");
  assert.equal(categoryFromParam(undefined), "ALL");
  assert.equal(categoryFromParam(""), "ALL");
  assert.equal(categoryFromParam("   "), "ALL");
});

test("categoryFromParam treats nonsense as ALL", () => {
  assert.equal(categoryFromParam("tool"), "ALL");
  assert.equal(categoryFromParam("grain"), "ALL");
  assert.equal(categoryFromParam("all"), "ALL");
  assert.equal(categoryFromParam("200"), "ALL");
});

/* categoryToParam — the writer. ALL writes no parameter. */
test("categoryToParam writes the lowercase short form", () => {
  assert.equal(categoryToParam("GRAINS"), "grains");
  assert.equal(categoryToParam("TOOLS"), "tools");
  assert.equal(categoryToParam("ALL"), null);
});

/* normalizeCategory — the read-boundary fold. Rows written before the
   2027-01 rename still carry HARDWARE; every feed normalizes through
   here so the storefront speaks one category name. */
test("normalizeCategory folds legacy HARDWARE onto TOOLS", () => {
  assert.equal(normalizeCategory("HARDWARE"), "TOOLS");
  assert.equal(normalizeCategory("TOOLS"), "TOOLS");
  assert.equal(normalizeCategory("GRAINS"), "GRAINS");
  // unknown values pass through untouched — normalization never invents
  assert.equal(normalizeCategory("SEEDS"), "SEEDS");
  assert.equal(normalizeCategory(""), "");
});
