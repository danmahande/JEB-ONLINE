/**
 * Auth gate for the cron cleanup routes (src/app/api/cron/**).
 *
 * Extracted as a pure function so the decision can be unit-tested without a
 * request context (cron-auth.test.ts) and shared by every cron route:
 *
 *  - production WITHOUT a configured secret: refuse with 503 — an open
 *    cleanup endpoint that cancels orders is not acceptable, so the route
 *    fails loudly (one error log line) instead of silently running open;
 *  - production (or any environment) WITH a secret: the caller must present
 *    `Authorization: Bearer <secret>`; the comparison is constant-time
 *    (crypto.timingSafeEqual) so the secret cannot be recovered by timing;
 *  - non-production WITHOUT a secret: allowed through, so local runs and CI
 *    keep working with zero configuration.
 *
 * Returns a plain result object — no NextResponse here — so the function
 * stays free of framework imports and the route wraps the outcome itself.
 */

import { timingSafeEqual } from "crypto";

export type CronAuthResult =
  | { ok: true }
  | {
      ok: false;
      status: 503 | 401;
      body: { success: false; error: string };
    };

export function checkCronAuth({
  secret,
  authorizationHeader,
  isProduction,
}: {
  secret: string | undefined;
  authorizationHeader: string | null;
  isProduction: boolean;
}): CronAuthResult {
  // No secret configured.
  if (!secret) {
    if (isProduction) {
      console.error(
        "CRON_AUTH: CRON_SECRET is not configured — refusing to run in production."
      );
      return {
        ok: false,
        status: 503,
        body: { success: false, error: "Cron secret is not configured." },
      };
    }
    // Local/CI convenience: run without a secret outside production.
    return { ok: true };
  }

  // Secret configured: require `Authorization: Bearer <secret>`.
  const expected = `Bearer ${secret}`;
  const given = authorizationHeader ?? "";
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  // Length check first — timingSafeEqual throws on mismatched lengths, and
  // the token's length is public anyway (it prefixes the secret).
  const authorized = a.length === b.length && timingSafeEqual(a, b);
  if (!authorized) {
    return {
      ok: false,
      status: 401,
      body: { success: false, error: "Unauthorized" },
    };
  }
  return { ok: true };
}
