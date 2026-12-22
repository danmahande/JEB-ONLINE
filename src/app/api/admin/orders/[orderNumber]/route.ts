import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import {
  adminCanCancel,
  isOrderStatus,
  nextStatus,
} from "@/lib/order-workflow";
import {
  orderStatusUpdateEmail,
  sendEmail,
} from "@/lib/mail";
import { isSameOriginRequest } from "@/lib/request-origin";
import { dispatchSchema } from "@/lib/admin-order-payment-schema";
import {
  paymentStatusLabel,
  requiresDispatchOverride,
} from "@/lib/order-payment";
import { cancelOrderAndRestock } from "@/lib/order-cancel";

export const dynamic = "force-dynamic";

type ActionBody = {
  action?: "advance" | "cancel" | "note" | "dispatch";
  note?: unknown;
  trackingNumber?: unknown;
  /** Owner's typed reason for sending an unpaid / part-paid order anyway. */
  paymentOverrideReason?: unknown;
};

function parseEmail(customerInfo: string): string | null {
  const match = customerInfo.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
  return match ? match[0] : null;
}

/**
 * GET /api/admin/orders/[orderNumber]
 * Full owner view of one order: customer block, line items, event history,
 * and the stock movements linked to it (cancellation restocks).
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ orderNumber: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Sign in to manage orders." },
        { status: 401 }
      );
    }

    const { orderNumber } = await context.params;
    const order = await db.orderProcessing.findUnique({
      where: { orderNumber },
      include: {
        lineItems: { orderBy: { createdAt: "asc" } },
        events: { orderBy: { createdAt: "asc" } },
        // The owner's private payment ledger. This handler is admin-only; the
        // PUBLIC tracking handler is a separate route and must never include it.
        payments: { orderBy: { receivedAt: "desc" } },
      },
    });
    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found." },
        { status: 404 }
      );
    }

    const productIds = Array.from(new Set(order.lineItems.map((li) => li.productId)));
    // Recent ledger activity for the products on this order — gives the
    // owner the stock context around the order (cancellation restocks land
    // here with the order number in the note).
    const movements = await db.stockMovement.findMany({
      where: { productId: { in: productIds } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json(
      { success: true, order, movements },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("GET /api/admin/orders/[orderNumber] error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load the order." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/orders/[orderNumber]  { action, note? }
 * action=advance — walk the order one step: new_order → processing →
 *                  shipped → delivered. Writes the OrderEvent and emails
 *                  the customer when their address is on the order.
 * action=cancel  — cancel from new_order/processing; restocks every line
 *                  inside the transaction with StockMovement rows.
 * action=note    — attach a customer-visible note (tracking events are
 *                  public, so the admin UI says so in plain words).
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ orderNumber: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { success: false, error: "Request origin could not be verified." },
      { status: 403 }
    );
  }

  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Sign in to manage orders." },
        { status: 401 }
      );
    }

    let body: ActionBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Request body must be valid JSON." },
        { status: 400 }
      );
    }
    const action = body.action;
    if (
      action !== "advance" &&
      action !== "cancel" &&
      action !== "note" &&
      action !== "dispatch"
    ) {
      return NextResponse.json(
        { success: false, error: "Unknown action." },
        { status: 400 }
      );
    }
    const note =
      typeof body.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 500)
        : null;
    // The dispatch gate's key: without a typed reason the API refuses to
    // move an unpaid / part-paid order out the door (see requiresDispatchOverride).
    const paymentOverrideReason =
      typeof body.paymentOverrideReason === "string" &&
      body.paymentOverrideReason.trim()
        ? body.paymentOverrideReason.trim().slice(0, 200)
        : null;

    const { orderNumber } = await context.params;
    const order = await db.orderProcessing.findUnique({
      where: { orderNumber },
      include: { lineItems: true },
    });
    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found." },
        { status: 404 }
      );
    }

    // action === "dispatch" — record the REAL waybill and mark shipped.
    // Before this existed, the tracking number the customer saw was the
    // placeholder generated at checkout (TRK-<order>-<region>) and there was no
    // surface anywhere in the admin that could replace it.
    if (action === "dispatch") {
      const parsed = dispatchSchema.safeParse({
        trackingNumber: body.trackingNumber,
        note,
      });
      if (!parsed.success) {
        return NextResponse.json(
          {
            success: false,
            error: "Enter the operator's waybill or tracking number.",
            fieldErrors: parsed.error.flatten().fieldErrors,
          },
          { status: 400 }
        );
      }
      if (order.status === "cancelled" || order.status === "returned") {
        return NextResponse.json(
          { success: false, error: "This order is closed and cannot be dispatched." },
          { status: 409 }
        );
      }
      if (order.status === "delivered") {
        return NextResponse.json(
          { success: false, error: "This order is already delivered." },
          { status: 409 }
        );
      }

      const { trackingNumber, note: dispatchNote } = parsed.data;
      const target = order.status === "shipped" ? "shipped" : "shipped";

      // Pay-before-dispatch gate: an order with money outstanding leaves the
      // warehouse only with the owner's typed reason. The 409 (not 400) says
      // "the request was fine, the order's state is not".
      if (requiresDispatchOverride(order.paymentStatus) && !paymentOverrideReason) {
        return NextResponse.json(
          {
            success: false,
            error: `This order is ${paymentStatusLabel(order.paymentStatus).toLowerCase()} — record the payment first, or give a reason to send it anyway.`,
          },
          { status: 409 }
        );
      }

      await db.$transaction(async (tx) => {
        await tx.orderProcessing.update({
          where: { orderNumber },
          data: {
            trackingNumber,
            trackingIsPlaceholder: false,
            dispatchedAt: order.dispatchedAt ?? new Date(),
            status: target,
          },
        });
        await tx.orderEvent.create({
          data: {
            orderNumber,
            fromStatus: order.status,
            toStatus: target,
            note: paymentOverrideReason
              ? `${
                  dispatchNote ?? `Dispatched — tracking number ${trackingNumber}.`
                } Sent before full payment: ${paymentOverrideReason}.`
              : dispatchNote ?? `Dispatched — tracking number ${trackingNumber}.`,
          },
        });
      });

      const customerEmail = parseEmail(order.customerInfo);
      if (customerEmail) {
        await sendEmail(
          customerEmail,
          orderStatusUpdateEmail(
            orderNumber,
            target,
            dispatchNote ?? `Dispatched — tracking number ${trackingNumber}.`
          )
        );
      }

      return NextResponse.json(
        {
          success: true,
          order: { orderNumber, status: target, trackingNumber },
          // Recorded for the owner, never shown to the customer.
          paymentWarning: requiresDispatchOverride(order.paymentStatus)
            ? `This order is ${paymentStatusLabel(order.paymentStatus).toLowerCase()} — confirm payment was received.`
            : undefined,
        },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (action === "advance") {
      const target = nextStatus(order.status);
      if (!target) {
        return NextResponse.json(
          {
            success: false,
            error:
              order.status === "cancelled" || order.status === "returned"
                ? "This order is closed and can no longer advance."
                : "This order is already delivered.",
          },
          { status: 409 }
        );
      }

      // The advance leg that matters for money is processing → shipped (the
      // goods leave). Advancing new_order → processing stays free — picking
      // and packing can begin while payment is on its way.
      if (
        target === "shipped" &&
        requiresDispatchOverride(order.paymentStatus) &&
        !paymentOverrideReason
      ) {
        return NextResponse.json(
          {
            success: false,
            error: `This order is ${paymentStatusLabel(order.paymentStatus).toLowerCase()} — record the payment first, or give a reason to send it anyway.`,
          },
          { status: 409 }
        );
      }

      await db.$transaction(async (tx) => {
        await tx.orderProcessing.update({
          where: { orderNumber, status: order.status },
          data: { status: target },
        });
        await tx.orderEvent.create({
          data: {
            orderNumber,
            fromStatus: order.status,
            toStatus: target,
            note: paymentOverrideReason
              ? `${
                  note ?? `Status advanced to ${target.replaceAll("_", " ")} by the warehouse.`
                } Sent before full payment: ${paymentOverrideReason}.`
              : note ?? `Status advanced to ${target.replaceAll("_", " ")} by the warehouse.`,
          },
        });
      });

      const customerEmail = parseEmail(order.customerInfo);
      if (customerEmail) {
        await sendEmail(customerEmail, orderStatusUpdateEmail(orderNumber, target, note));
      }

      return NextResponse.json(
        {
          success: true,
          order: { orderNumber, status: target },
          // Surfaced so the UI can say it, and so the honest state of the
          // order travels with the reply (the gate itself is enforced above).
          paymentWarning: requiresDispatchOverride(order.paymentStatus)
            ? `This order is ${paymentStatusLabel(order.paymentStatus).toLowerCase()} — confirm payment was received.`
            : undefined,
        },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (action === "cancel") {
      if (!adminCanCancel(order.status)) {
        return NextResponse.json(
          {
            success: false,
            error:
              order.status === "cancelled"
                ? "This order is already cancelled."
                : "Shipped or delivered orders cannot be cancelled.",
          },
          { status: 409 }
        );
      }

      // The ONE cancel routine — the same guarded flip + restock + ledger
      // + public event the expire-unpaid-orders cron uses
      // (src/lib/order-cancel.ts), pinned on the status the admin saw.
      const cancelled = await db.$transaction((tx) =>
        cancelOrderAndRestock(tx, order, {
          guard: { status: order.status },
          fromStatus: order.status,
          eventNote:
            note ?? "Order cancelled by the store — items returned to stock.",
          movementNote: `Restocked from cancelled order ${orderNumber}`,
          createdBy: "ADMIN",
        })
      );
      if (!cancelled) {
        return NextResponse.json(
          {
            success: false,
            error:
              "The order changed while you were working — reload and try again.",
          },
          { status: 409 }
        );
      }

      const customerEmail = parseEmail(order.customerInfo);
      if (customerEmail) {
        await sendEmail(
          customerEmail,
          orderStatusUpdateEmail(orderNumber, "cancelled", note ?? "Your order was cancelled and any payment arrangements will be handled by our team.")
        );
      }

      return NextResponse.json(
        { success: true, order: { orderNumber, status: "cancelled" } },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // action === "note"
    if (!note) {
      return NextResponse.json(
        { success: false, error: "Write a note first." },
        { status: 400 }
      );
    }
    await db.orderEvent.create({
      data: {
        orderNumber,
        fromStatus: order.status,
        toStatus: order.status,
        note,
      },
    });
    return NextResponse.json(
      { success: true, order: { orderNumber, status: order.status } },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    if (isOrderStatusGuardError(error)) {
      return NextResponse.json(
        { success: false, error: "The order changed while you were working — reload and try again." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/orders/[orderNumber] error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update the order." },
      { status: 500 }
    );
  }
}

/**
 * Prisma surfaces the failed `where: { orderNumber, status }` guard as P2002
 * (unique-constraint shape) or P2025 depending on the engine path — duck-type
 * both codes rather than trusting instanceof (R22 lesson).
 */
function isOrderStatusGuardError(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null
      ? (error as { code?: unknown }).code
      : undefined;
  return code === "P2002" || code === "P2025";
}
