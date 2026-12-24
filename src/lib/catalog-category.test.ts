import assert from "node:assert/strict";
import { test } from "node:test";

import {
  categoryFromParam,
  categoryToParam,
} from "./catalog-category";

/* categoryFromParam — the ?cat= reader. Case-insensitive, and anything
   unknown falls back to ALL so a typo in a shared link can never blank
   the rack. */
test("categoryFromParam accepts lowercase names", () => {
  assert.equal(categoryFromParam("grains"), "GRAINS");
  assert.equal(categoryFromParam("hardware"), "HARDWARE");
});

test("categoryFromParam is case-insensitive", () => {
  assert.equal(categoryFromParam("GRAINS"), "GRAINS");
  assert.equal(categoryFromParam("Hardware"), "HARDWARE");
  assert.equal(categoryFromParam("GRAINS "), "GRAINS");
});

test("categoryFromParam treats nothing as ALL", () => {
  assert.equal(categoryFromParam(null), "ALL");
  assert.equal(categoryFromParam(undefined), "ALL");
  assert.equal(categoryFromParam(""), "ALL");
  assert.equal(categoryFromParam("   "), "ALL");
});

test("categoryFromParam treats nonsense as ALL", () => {
  assert.equal(categoryFromParam("tools"), "ALL");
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
