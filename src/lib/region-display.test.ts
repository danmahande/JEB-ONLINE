import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  countryDisplayName,
  regionDisplayName,
  regionDisplayNameFor,
} from "./region-display";

// Context: RegionConfig stores countryName in the ERP's upper case
// ("UGANDA", "TANZANIA", "DRC"), but the header's region selector shows it
// in title case with the currency ("Uganda (UGX)"). These pin that one
// formatting contract so the trigger, the menu items and the switch toast
// can never drift apart.

describe("countryDisplayName", () => {
  it("title-cases a single stored word", () => {
    assert.equal(countryDisplayName("UGANDA"), "Uganda");
    assert.equal(countryDisplayName("TANZANIA"), "Tanzania");
    assert.equal(countryDisplayName("SUDAN"), "Sudan");
  });

  it("keeps short acronyms as written (DRC stays DRC)", () => {
    assert.equal(countryDisplayName("DRC"), "DRC");
  });

  it("title-cases each word of a multi-word name", () => {
    assert.equal(countryDisplayName("SOUTH SUDAN"), "South Sudan");
    assert.equal(countryDisplayName("UNITED KINGDOM"), "United Kingdom");
  });
});

describe("regionDisplayName", () => {
  it("formats the seeded regions the header contract requires", () => {
    assert.equal(
      regionDisplayName({ countryName: "UGANDA", currency: "UGX" }),
      "Uganda (UGX)"
    );
    assert.equal(
      regionDisplayName({ countryName: "TANZANIA", currency: "TZS" }),
      "Tanzania (TZS)"
    );
    assert.equal(
      regionDisplayName({ countryName: "DRC", currency: "CDF" }),
      "DRC (CDF)"
    );
    assert.equal(
      regionDisplayName({ countryName: "SUDAN", currency: "SDG" }),
      "Sudan (SDG)"
    );
  });
});

describe("regionDisplayNameFor", () => {
  const regions = [
    { region: "CD", countryName: "DRC", currency: "CDF" },
    { region: "UG", countryName: "UGANDA", currency: "UGX" },
  ];

  it("finds the region by code", () => {
    assert.equal(regionDisplayNameFor(regions, "UG"), "Uganda (UGX)");
    assert.equal(regionDisplayNameFor(regions, "CD"), "DRC (CDF)");
  });

  it("returns an empty string for an unknown code", () => {
    assert.equal(regionDisplayNameFor(regions, "XX"), "");
  });
});
