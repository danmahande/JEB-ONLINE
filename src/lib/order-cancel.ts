/**
 * Cancel an order and return every line to stock — the ONE routine shared by
 * the admin cancel action and the expire-unpaid-orders cron route.
 *
 * It performs exactly what the admin cancel path has always done, inside the
 * caller's transaction: flip the order to `cancelled` (guarded so a status
 * race or an already-paid order cannot be cancelled twice), restock each
 * line (grain kilograms and pack counts), write a StockMovement row per
 * line, and append the public OrderEvent.
 *
 * The guard is the caller's choice: the admin path pins the status it was
 * looking at; the cron path pins `paymentStatus: "unpaid"` plus the payment
 * deadline so a part-paid order can never be expired. When the guard fails,
 * nothing is written and the routine reports `false`.
 */

import type { Prisma } from "@prisma/client";
import {
  defaultProductVariant,
  parseProductVariants,
  storedWeightKg,
} from "./variants";

export type CancellationLineItem = {
  productId: string;
  variant: string | null;
  qty: number;
};

export type CancellationGuard = {
  status?: string;
  paymentStatus?: string;
  paymentDueAt?: { lte: Date };
};

export type CancelOrderOptions = {
  /**
   * Extra conditions the order row must STILL satisfy when the transaction
   * runs — the difference between "cancel what the admin saw" and "cancel
   * only if still unpaid and past due".
   */
  guard?: CancellationGuard;
  /** Status the order is leaving (recorded on the public OrderEvent). */
  fromStatus: string;
  /** Customer-visible OrderEvent note. */
  eventNote: string;
  /** StockMovement ledger note (internal). */
  movementNote?: string;
  /** StockMovement.createdBy — documented values are CUSTOMER and ADMIN. */
  createdBy?: string;
};

export async function cancelOrderAndRestock(
  tx: Prisma.TransactionClient,
  order: { orderNumber: string; lineItems: CancellationLineItem[] },
  options: CancelOrderOptions
): Promise<boolean> {
  const { orderNumber } = order;
  const claim = await tx.orderProcessing.updateMany({
    where: { orderNumber, ...(options.guard ?? {}) },
    data: { status: "cancelled" },
  });
  if (claim.count !== 1) return false;

  for (const li of order.lineItems) {
    const existing = await tx.product.findUnique({
      where: { productId: li.productId },
    });
    if (!existing) throw new Error(`Product ${li.productId} no longer exists`);

    if (existing.category === "GRAINS") {
      const variants = parseProductVariants(existing.variants);
      const baseVariant = defaultProductVariant(variants);
      const baseWeightKg =
        baseVariant?.weightKg ?? storedWeightKg(existing.weight) ?? 1;
      const lineVariant = variants.find((variant) => variant.label === li.variant);
      const weightKg = li.variant === "KG" ? 1 : lineVariant?.weightKg ?? baseWeightKg;
      const restoredKg =
        (existing.currentStockKg ?? existing.currentStock * baseWeightKg) +
        li.qty * weightKg;
      await tx.product.update({
        where: { productId: li.productId },
        data: {
          currentStockKg: restoredKg,
          currentStock: Math.floor((restoredKg + Number.EPSILON) / baseWeightKg),
        },
      });
      await tx.stockMovement.create({
        data: {
          productId: li.productId,
          delta: li.qty * weightKg,
          resultingStock: restoredKg,
          unit: "KG",
          reason: "cancellation",
          note: options.movementNote ?? `Restocked from cancelled order ${orderNumber}`,
          createdBy: options.createdBy ?? "ADMIN",
        },
      });
      continue;
    }

    const product = await tx.product.update({
      where: { productId: li.productId },
      data: { currentStock: { increment: li.qty } },
    });
    await tx.stockMovement.create({
      data: {
        productId: li.productId,
        delta: li.qty,
        resultingStock: product.currentStock,
        unit: product.unit,
        reason: "cancellation",
        note: options.movementNote ?? `Restocked from cancelled order ${orderNumber}`,
        createdBy: options.createdBy ?? "ADMIN",
      },
    });
  }

  await tx.orderEvent.create({
    data: {
      orderNumber,
      fromStatus: options.fromStatus,
      toStatus: "cancelled",
      note: options.eventNote,
    },
  });

  return true;
}
