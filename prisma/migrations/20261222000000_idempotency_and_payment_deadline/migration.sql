-- Pay-before-dispatch follow-up: duplicate-order protection + payment deadline.
--
-- idempotencyKey: checkout now sends one client-generated key per checkout
-- attempt. A retry after a dropped connection replays the ORIGINAL order
-- instead of creating a second one that decrements stock twice. The unique
-- index is the race guard: two simultaneous requests with the same key
-- cannot both succeed — the loser sees the unique violation and is handed
-- the existing order. Nullable: rows placed before the key existed, and
-- clients that do not send one, store NULL (Postgres allows many NULLs).
--
-- paymentDueAt: placement time + 24 hours (PAYMENT_WINDOW_HOURS in
-- src/lib/order-payment.ts). The expire-unpaid-orders cron cancels unpaid
-- orders past this stamp and restocks them exactly as the admin cancel path
-- does; part-paid orders are never auto-cancelled. Nullable: legacy rows
-- have no deadline and never expire.
--
-- Never applied automatically — `prisma migrate deploy` (vercel.json
-- buildCommand) runs it in the owner's pipeline, never from an agent
-- session against production.

ALTER TABLE "OrderProcessing" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "OrderProcessing" ADD COLUMN "paymentDueAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "OrderProcessing_idempotencyKey_key" ON "OrderProcessing"("idempotencyKey");
