import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CUSTOMER_CALLING_CODE,
  REGION_CALLING_CODES,
  normalizePhone,
} from "./phone";

// Context: the customer lookup keys on the stored contact string. Buyers on
// East African handsets type the same number in a dozen shapes — "0772 123
// 456", "+256 772 123 456", "00256772123456" — and before this module every
// shape was a DIFFERENT customer. These pin the one-shape contract every
// valid input must land on, and the plain reasons the UI can phrase.

describe("normalizePhone — every valid shape lands on one stored value", () => {
  it("keeps a +256 number as-is", () => {
    assert.deepEqual(normalizePhone("+256772123456"), {
      ok: true,
      value: "+256772123456",
    });
  });

  it("expands a local 07xx number to the Uganda calling code", () => {
    assert.deepEqual(normalizePhone("0772 123 456"), {
      ok: true,
      value: "+256772123456",
    });
    assert.deepEqual(normalizePhone("0772123456"), {
      ok: true,
      value: "+256772123456",
    });
  });

  it("treats a 00 international prefix as +", () => {
    assert.deepEqual(normalizePhone("00256772123456"), {
      ok: true,
      value: "+256772123456",
    });
  });

  it("prefixes the calling code when the caller typed none", () => {
    assert.deepEqual(normalizePhone("772123456"), {
      ok: true,
      value: "+256772123456",
    });
  });

  it("keeps a number already starting with the calling code", () => {
    assert.deepEqual(normalizePhone("256772123456"), {
      ok: true,
      value: "+256772123456",
    });
  });

  it("strips the spacing shapes real handsets produce", () => {
    const shapes = [
      "(0772) 123-456",
      "0772-123-456",
      " 0772 123 456 ",
      "+256 772 123 456",
    ];
    for (const shape of shapes) {
      assert.deepEqual(normalizePhone(shape), {
        ok: true,
        value: "+256772123456",
      });
    }
  });

  it("respects the destination's calling code for receiver phones", () => {
    // TZ 255, SD 249, CD 243 — a receiver in Dar es Salaam typing 0754...
    // must NOT become +256754...
    assert.deepEqual(normalizePhone("0754123456", REGION_CALLING_CODES.TZ), {
      ok: true,
      value: "+255754123456",
    });
    assert.deepEqual(normalizePhone("0912345678", REGION_CALLING_CODES.SD), {
      ok: true,
      value: "+249912345678",
    });
    assert.deepEqual(normalizePhone("0812345678", REGION_CALLING_CODES.CD), {
      ok: true,
      value: "+243812345678",
    });
    assert.equal(CUSTOMER_CALLING_CODE, "256");
  });

  it("covers every storefront destination region", () => {
    assert.deepEqual(REGION_CALLING_CODES, {
      UG: "256",
      TZ: "255",
      SD: "249",
      CD: "243",
    });
  });
});

describe("normalizePhone — invalid input reports a reason, never throws", () => {
  it("flags an empty value", () => {
    assert.deepEqual(normalizePhone(""), { ok: false, error: "empty" });
    assert.deepEqual(normalizePhone("   "), { ok: false, error: "empty" });
    // null-ish inputs happen when a form field is uncontrolled for a frame
    assert.deepEqual(normalizePhone(null as unknown as string), {
      ok: false,
      error: "empty",
    });
  });

  it("flags non-digit junk", () => {
    assert.deepEqual(normalizePhone("pay me"), { ok: false, error: "invalid" });
    assert.deepEqual(normalizePhone("+25677212345a"), {
      ok: false,
      error: "invalid",
    });
  });

  it("flags numbers outside E.164 digit bounds", () => {
    // expands to +25677123 (8 digits) — too short for any network
    assert.deepEqual(normalizePhone("077123"), { ok: false, error: "too_short" });
    // 16 digits — one past the E.164 ceiling
    assert.deepEqual(normalizePhone("+2567721234567890"), {
      ok: false,
      error: "too_long",
    });
  });
});
