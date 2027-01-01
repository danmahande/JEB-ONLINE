import assert from "node:assert/strict";
import { test } from "node:test";

import {
  categoryFromParam,
  categoryToParam,
  normalizeCategory,
} from "./catalog-category";

/* categoryFromParam — the ?cat= reader. Case-insensitive, and anything
   unknown falls back to ALL so a typo in a shared link can never blank
   the rack. The short-lived "tools" spelling resolves to HARDWARE so
   links saved during the 2027-01 rename window keep landing on the
   hardware rack. */
test("categoryFromParam accepts lowercase names", () => {
  assert.equal(categoryFromParam("grains"), "GRAINS");
  assert.equal(categoryFromParam("hardware"), "HARDWARE");
});

test("categoryFromParam is case-insensitive", () => {
  assert.equal(categoryFromParam("GRAINS"), "GRAINS");
  assert.equal(categoryFromParam("Hardware"), "HARDWARE");
  assert.equal(categoryFromParam("GRAINS "), "GRAINS");
});

test("categoryFromParam maps the interim tools spelling onto HARDWARE", () => {
  assert.equal(categoryFromParam("tools"), "HARDWARE");
  assert.equal(categoryFromParam("TOOLS"), "HARDWARE");
  assert.equal(categoryFromParam("Tools"), "HARDWARE");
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
  assert.equal(categoryToParam("HARDWARE"), "hardware");
  assert.equal(categoryToParam("ALL"), null);
});

/* normalizeCategory — the read-boundary fold. Rows written during the
   short 2027-01 "TOOLS" window still carry TOOLS; every feed normalizes
   through here so the storefront speaks one category name. */
test("normalizeCategory folds interim TOOLS onto HARDWARE", () => {
  assert.equal(normalizeCategory("TOOLS"), "HARDWARE");
  assert.equal(normalizeCategory("HARDWARE"), "HARDWARE");
  assert.equal(normalizeCategory("GRAINS"), "GRAINS");
  // unknown values pass through untouched — normalization never invents
  assert.equal(normalizeCategory("SEEDS"), "SEEDS");
  assert.equal(normalizeCategory(""), "");
});
