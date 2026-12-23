import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkCronAuth } from "./cron-auth";

// Context: the cron sweeper (/api/cron/expire-unpaid-orders) cancelled
// orders while answering to ANY caller whenever CRON_SECRET was unset —
// fine locally, unacceptable in production. These pin the shared gate's
// contract: production without a secret refuses with 503, the Bearer
// compare is constant-time and length-guarded (never throws, never leaks
// by timing), and non-production keeps the zero-config local/CI path.

describe("checkCronAuth", () => {
  it("production without a configured secret refuses with 503", () => {
    const result = checkCronAuth({
      secret: undefined,
      authorizationHeader: null,
      isProduction: true,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 503);
      assert.deepEqual(result.body, {
        success: false,
        error: "Cron secret is not configured.",
      });
    }
  });

  it("production with the correct Bearer header passes", () => {
    const result = checkCronAuth({
      secret: "s3cret-cron-token",
      authorizationHeader: "Bearer s3cret-cron-token",
      isProduction: true,
    });
    assert.equal(result.ok, true);
  });

  it("production with a wrong header of a different length is rejected with 401", () => {
    const result = checkCronAuth({
      secret: "s3cret-cron-token",
      authorizationHeader: "Bearer wrong-token",
      isProduction: true,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 401);
      assert.equal(result.body.success, false);
    }
  });

  it("production with a wrong header of the same length is rejected with 401", () => {
    // Same length, different bytes — timingSafeEqual must never be fed
    // mismatched lengths (it throws), and the compare must still fail.
    const result = checkCronAuth({
      secret: "s3cret-cron-token",
      authorizationHeader: "Bearer s3cret-cron-tokeX",
      isProduction: true,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 401);
    }
  });

  it("production with a missing header is rejected with 401", () => {
    const result = checkCronAuth({
      secret: "s3cret-cron-token",
      authorizationHeader: null,
      isProduction: true,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 401);
    }
  });

  it("non-production without a secret is allowed through", () => {
    const result = checkCronAuth({
      secret: undefined,
      authorizationHeader: null,
      isProduction: false,
    });
    assert.equal(result.ok, true);
  });
});
