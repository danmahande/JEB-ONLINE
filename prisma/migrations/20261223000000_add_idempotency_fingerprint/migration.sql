-- OrderProcessing: fingerprint of the request that created each order.
--
-- An idempotency key alone cannot tell a safe retry (same cart, lost
-- response) from a changed one (cart edited between attempts): the second
-- must not silently hand back the first order's confirmation. The route
-- (src/app/api/orders/route.ts) now hashes what defines the purchase —
-- country, payment method, operator, normalised contact, sorted cart lines
-- with floored quantities (src/lib/order-fingerprint.ts) — and stores the
-- digest here next to the idempotency key.
--
-- Additive and nullable on purpose:
--   * every row written before this migration keeps NULL and replays
--     exactly as before (legacy semantics, covered by tests);
--   * orders placed WITHOUT an idempotency key also stay NULL;
--   * nothing about the existing columns, indexes or constraints changes.
--
-- Never run against the production database from a sandbox — apply through
-- the normal release process (prisma migrate deploy) instead.

ALTER TABLE "OrderProcessing" ADD COLUMN "idempotencyFingerprint" TEXT;
