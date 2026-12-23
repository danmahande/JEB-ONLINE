import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { adminCanCancel } from "@/lib/order-workflow";
import { isPaymentOverdue } from "@/lib/order-payment";
import { cancelOrderAndRestock } from "@/lib/order-cancel";
import { orderStatusUpdateEmail, sendEmail } from "@/lib/mail";
import { checkCronAuth } from "@/lib/cron-auth";

/**
 * GET /api/cron/expire-unpaid-orders
 *
 * The pay-before-dispatch sweeper: unpaid orders past their paymentDueAt
 * (placement + PAYMENT_WINDOW_HOURS) are cancelled and every line is
 * restocked — exactly as the admin cancel path does, through the same
 * routine (src/lib/order-cancel.ts). Part-paid orders are NEVER touched:
 * money is attached, so they stay the owner's call. Legacy rows with no
 * paymentDueAt never expire.
 *
 * Auth (src/lib/cron-auth.ts): in production the route requires
 * `Authorization: Bearer $CRON_SECRET` (constant-time compare); with no
 * secret configured in production it refuses with 503 instead of running
 * open; outside production it runs without a secret for local/CI.
 *
 * Schedule (vercel.json): daily at 00:00 UTC = 03:00 Kampala. The window is
 * 24h, so a daily sweep gives every order 24–48h — lag is always in the
 * customer's favour, never against. Tighten to hourly on a Pro plan if the
 * owner wants the stock back sooner.
 */
export const dynamic = "force-dynamic";

/** Safety cap per run — the sweeper must finish well inside the function timeout. */
const MAX_ORDERS_PER_RUN = 100;

export async function GET(req: NextRequest) {
  const auth = checkCronAuth({
    secret: process.env.CRON_SECRET,
    authorizationHeader: req.headers.get("authorization"),
    isProduction: process.env.NODE_ENV === "production",
  });
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }

  const now = new Date();
  try {
    const candidates = await db.orderProcessing.findMany({
      where: {
        status: { in: ["new_order", "processing"] },
        paymentStatus: "unpaid",
        paymentDueAt: { not: null, lte: now },
      },
      include: { lineItems: true },
      orderBy: { paymentDueAt: "asc" },
      take: MAX_ORDERS_PER_RUN,
    });

    // Re-check with the shared predicate: only truly overdue, still-cancellable,
    // still-unpaid orders proceed (the where clause is the index hint; this is
    // the rule, in one place).
    const expired = candidates.filter(
      (order) =>
        adminCanCancel(order.status) &&
        isPaymentOverdue(order.paymentDueAt, order.paymentStatus, now)
    );

    const cancelledNumbers: string[] = [];
    for (const order of expired) {
      const cancelled = await db.$transaction((tx) =>
        cancelOrderAndRestock(tx, order, {
          // Pin BOTH the payment state and the deadline the sweeper judged —
          // if a payment record lands in between, this transaction loses and
          // the order survives.
          guard: { paymentStatus: "unpaid", paymentDueAt: { lte: now } },
          fromStatus: order.status,
          eventNote:
            "Payment window passed — order cancelled automatically and the goods returned to stock. Place a new order any time.",
          movementNote: `Restocked from expired unpaid order ${order.orderNumber}`,
          createdBy: "ADMIN",
        })
      );
      if (!cancelled) continue; // raced with a payment or the owner — correct outcome
      cancelledNumbers.push(order.orderNumber);

      // Failure-isolated: a dead mail provider must not stop the sweep.
      const email = order.customerInfo.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0];
      if (email) {
        await sendEmail(
          email,
          orderStatusUpdateEmail(
            order.orderNumber,
            "cancelled",
            "We did not receive your payment within 24 hours, so the order was cancelled and the goods went back to stock. Nothing was charged — place a new order any time."
          )
        ).catch(() => undefined);
      }
    }

    return NextResponse.json({
      success: true,
      checked: candidates.length,
      cancelled: cancelledNumbers.length,
      cancelledOrderNumbers: cancelledNumbers,
    });
  } catch (error) {
    console.error("GET /api/cron/expire-unpaid-orders error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to expire unpaid orders." },
      { status: 500 }
    );
  }
}
