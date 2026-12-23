import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { refreshFxRatesIfStale } from "@/lib/fx";
import {
  newOrderAlertEmail,
  orderConfirmationEmail,
  ownerAlertAddress,
  sendAll,
} from "@/lib/mail";
import { leviesFor } from "@/lib/levies";
import {
  defaultProductVariant,
  parseProductVariants,
  productPricePerKg,
  storedWeightKg,
} from "@/lib/variants";
import { MINIMUM_ORDER_WEIGHT_KG } from "@/lib/format";
import { getCustomerSession } from "@/lib/admin-auth";
import { prismaErrorCode } from "@/lib/prisma-error";
import { clientIpFromHeaders } from "@/lib/client-ip";
import {
  ORDER_ATTEMPTS_PER_IP,
  ORDER_ATTEMPTS_PER_PHONE,
  PUBLIC_WRITE_RETRY_AFTER_SECONDS,
  consumePublicWriteBudget,
} from "@/lib/public-write-rate-limit";
import {
  normalizeIdempotencyKey,
  validateOrderRequest,
} from "@/lib/order-request";
import { orderFingerprint, replayDecision } from "@/lib/order-fingerprint";
import {
  CUSTOMER_CALLING_CODE,
  REGION_CALLING_CODES,
  normalizePhone,
} from "@/lib/phone";
import { paymentDueAtFromPlacement } from "@/lib/order-payment";

type CartLine = { productId: string; variantLabel?: string; qty: number };

class StockConflictError extends Error {}

/** Plain 429 for an over-eager device — the checkout toast shows it verbatim. */
function tooManyOrdersResponse() {
  return NextResponse.json(
    {
      success: false,
      error: "Too many orders from this device. Please wait a few minutes or call us.",
    },
    {
      status: 429,
      headers: { "Retry-After": String(PUBLIC_WRITE_RETRY_AFTER_SECONDS) },
    }
  );
}

/**
 * 409 for a keyed retry whose request no longer matches the order that key
 * already produced (the cart or another defining field changed between
 * attempts). Nothing is created; the client shows the stored order number,
 * drops the key, and the next tap places the changed order fresh.
 */
function orderChangedResponse(existingOrderNumber: string) {
  return NextResponse.json(
    {
      success: false,
      code: "ORDER_CHANGED",
      existingOrderNumber,
      error:
        "We already received an order from this checkout with different items.",
    },
    { status: 409 }
  );
}

/**
 * GET /api/orders?orderNumber=DS100001
 * Order tracking lookup — returns order + line items + status events.
 *
 * Round 26 PII repair: this endpoint is PUBLIC and order numbers are
 * sequential (trivially enumerable), so the response is reduced to a
 * strict whitelist of shipment fields. customerInfo (name | phone | email
 * | address), customerName, customerId, notes and account linkage are no
 * longer readable by anonymous callers. The tracking UI never displayed
 * these — the leak was response-only.
 *
 * paymentStatus / paymentDueAt joined the whitelist with the
 * pay-before-dispatch model: the buyer's own tracking page tells them
 * "Awaiting payment" and the 24-hour deadline. Neither is third-party PII.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const orderNumber = searchParams.get("orderNumber")?.trim();
    if (!orderNumber) {
      return NextResponse.json(
        { success: false, error: "orderNumber is required" },
        { status: 400 }
      );
    }

    const order = await db.orderProcessing.findFirst({
      where: {
        OR: [{ orderNumber }, { trackingNumber: orderNumber }],
      },
      include: { lineItems: true, events: { orderBy: { createdAt: "asc" as const } } },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    const publicOrder = {
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      trackingNumber: order.trackingNumber,
      orderDate: order.orderDate,
      status: order.status,
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentDueAt: order.paymentDueAt,
      currency: order.currency,
      fxRate: order.fxRate,
      region: order.region,
      destination: order.destination,
      // Round 27: the dispatch carrier's NAME is shipment metadata, not
      // personal data, so it may join the whitelist. receiverName/Phone are
      // a third party's PII — they stay reachable only through the buyer's
      // own session (/account/orders) and the admin detail page, never here.
      operatorName: order.operatorName,
      freightSource: order.freightSource,
    };
    return NextResponse.json({
      success: true,
      order: publicOrder,
      lineItems: order.lineItems.map((li) => ({
        productId: li.productId,
        productName: li.productName,
        brand: li.brand,
        variant: li.variant,
        qty: li.qty,
        unitSellingPrice: li.unitSellingPrice,
        lineTotal: li.lineTotal,
      })),
      events: order.events.map((ev) => ({
        id: ev.id,
        orderNumber: ev.orderNumber,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        note: ev.note,
        createdAt: ev.createdAt,
      })),
    });
  } catch (error) {
    console.error("GET /api/orders error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to look up order" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/orders
 * Creates an order in upstream-ERP-compatible shape:
 *  - OrderProcessing (orderNumber "DS100001" convention, trackingNumber)
 *  - OrderLineItem rows
 *  - Customer upsert (by phone contact, per ERP behavior — the phone is
 *    normalised through src/lib/phone.ts first so every shape a buyer
 *    types lands on the same stored number)
 *  - Stock decrement inside a transaction
 * Pricing is recomputed server-side from the catalog — client cart is never trusted.
 *
 * Abuse limits (no payment is taken on the site, so unchecked order
 * placement is a free way to hold stock): 20 attempts per IP and 3 per phone
 * number per 10 minutes, plus an idempotency key so a retry after a dropped
 * connection replays the original order instead of double-decrementing
 * stock. The replay lookup runs BEFORE both throttles — a replay is a read,
 * not a new order, so it must never spend a device's budget. A keyed retry
 * whose request fingerprint no longer matches the stored order (the cart
 * changed between attempts) is refused with 409 ORDER_CHANGED instead of
 * silently handing back the old confirmation. Cash on Delivery is no longer
 * accepted — customers pay the full amount before dispatch.
 */
export async function POST(req: NextRequest) {
  try {
    const customerSession = await getCustomerSession();
    const body = await req.json();
    const {
      customerName,
      contact, // phone
      email,
      address,
      city,
      country, // region code: UG | SD | TZ | CD
      paymentMethod,
      notes,
      receiverName, // Round 27 — person collecting at the destination bus terminal
      receiverPhone,
      operatorId, // BusOperator id — required when the region is served by operators
      idempotencyKey: rawIdempotencyKey, // one per checkout attempt (crypto.randomUUID())
      cart, // CartLine[]
    } = body as {
      customerName?: string;
      contact?: string;
      email?: string;
      address?: string;
      city?: string;
      country?: string;
      paymentMethod?: string;
      notes?: string;
      receiverName?: string;
      receiverPhone?: string;
      operatorId?: string;
      idempotencyKey?: string;
      cart?: CartLine[];
    };

    const idempotencyKey = normalizeIdempotencyKey(rawIdempotencyKey);

    /* Everything that defines WHAT is being bought, hashed once here and
       stored with the order — compared on every keyed retry (see
       src/lib/order-fingerprint.ts). Computed from the raw body so it is
       available before validation, exactly like the replay lookup below. */
    const requestFingerprint = idempotencyKey
      ? orderFingerprint({
          country,
          paymentMethod,
          operatorId,
          contact,
          cart,
        })
      : null;

    // ---------- idempotent replay (BEFORE the throttles — a replay is a
    // ---------- read, never a new order, so it spends no budget) ----------
    // A retry of the same checkout attempt (dropped connection, double tap)
    // must return the order that already exists, not a second one. A legacy
    // row (fingerprint NULL, placed before the column existed) replays as
    // before; a retry whose fingerprint DIFFERS means the cart changed since
    // the first attempt — refuse with 409 ORDER_CHANGED so the customer is
    // never shown a confirmation for items they no longer want.
    if (idempotencyKey) {
      const existing = await db.orderProcessing.findUnique({
        where: { idempotencyKey },
        include: { lineItems: true },
      });
      if (existing) {
        const decision = replayDecision(existing, requestFingerprint ?? "");
        if (decision === "conflict") {
          return orderChangedResponse(existing.orderNumber);
        }
        const regionCfg = await db.regionConfig.findUnique({
          where: { region: existing.region },
        });
        if (regionCfg) return replayedOrderResponse(existing, regionCfg);
      }
    }

    // ---------- throttle: 20 order attempts per IP per 10 minutes ----------
    const ipThrottle = await consumePublicWriteBudget(
      db,
      "orders-ip",
      clientIpFromHeaders(req.headers),
      new Date(),
      { maxAttempts: ORDER_ATTEMPTS_PER_IP }
    );
    if (ipThrottle.limited) return tooManyOrdersResponse();

    // ---------- request shape (pure, tested in order-request.test.ts) ----------
    const shape = validateOrderRequest(body);
    if (!shape.ok) {
      return NextResponse.json(
        { success: false, error: shape.error },
        { status: 400 }
      );
    }
    // validateOrderRequest guarantees these are non-empty strings; the
    // locals keep that narrowing for the rest of the handler.
    const countryValue = (country ?? "").trim();
    const paymentMethodValue = (paymentMethod ?? "").trim();
    const customerNameTrimmed = (customerName ?? "").trim();

    // ---------- phone normalisation (customers match on the same number) ----------
    const customerPhone = normalizePhone(
      contact ?? "",
      CUSTOMER_CALLING_CODE
    );
    if (!customerPhone.ok) {
      return NextResponse.json(
        {
          success: false,
          error: "Enter a valid phone number, for example 0772 123 456",
        },
        { status: 400 }
      );
    }

    // ---------- throttle: 3 order attempts per phone per 10 minutes ----------
    const phoneThrottle = await consumePublicWriteBudget(
      db,
      "orders-phone",
      customerPhone.value,
      new Date(),
      { maxAttempts: ORDER_ATTEMPTS_PER_PHONE }
    );
    if (phoneThrottle.limited) return tooManyOrdersResponse();

    // Convert with the freshest stored rate (refreshed upstream, TTL-gated).
    await refreshFxRatesIfStale();
    const regionCfg = await db.regionConfig.findUnique({ where: { region: countryValue } });
    if (!regionCfg) {
      return NextResponse.json(
        { success: false, error: "Unsupported destination" },
        { status: 400 }
      );
    }

    // ---------- bus cargo operator (Round 27) ----------
    // Regions with an active operator fleet MUST be shipped via one of them —
    // freight is quoted from the chosen operator's tariff, the goods are
    // booked under a receipt in that operator's name, and a receiver must be
    // named for terminal collection. INTL (and any region whose fleet is
    // deactivated) keeps the standard delivery math. The operator is resolved
    // SERVER-SIDE from the catalog: the client sends an id, never money.
    const activeOperators = await db.busOperator.findMany({
      where: { regionCode: countryValue, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    let selectedOperator: {
      id: string;
      name: string;
      cargoRatePerKg: number;
      minCharge: number;
      transitDaysMin: number;
      transitDaysMax: number;
    } | null = null;

    if (operatorId !== undefined && operatorId !== null && operatorId !== "") {
      selectedOperator =
        activeOperators.find((o) => o.id === operatorId) ?? null;
      if (!selectedOperator) {
        return NextResponse.json(
          {
            success: false,
            error: `The selected bus company does not serve ${regionCfg.countryName} — pick one from the list.`,
          },
          { status: 400 }
        );
      }
    } else if (activeOperators.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Select a bus company for this destination.",
        },
        { status: 400 }
      );
    }

    let receiverPhoneValue: string | null = null;
    if (selectedOperator) {
      if (!receiverName?.trim() || !receiverPhone?.trim()) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Receiver name and phone at the destination bus terminal are required for bus cargo.",
          },
          { status: 400 }
        );
      }
      // Receiver phones are local to the DESTINATION country.
      const receiverCheck = normalizePhone(
        receiverPhone,
        REGION_CALLING_CODES[countryValue] ?? CUSTOMER_CALLING_CODE
      );
      if (!receiverCheck.ok) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Enter a valid phone number for the person collecting, for example 0772 123 456",
          },
          { status: 400 }
        );
      }
      receiverPhoneValue = receiverCheck.value;
    }

    // ---------- server-side pricing ----------
    type Resolved = {
      productId: string;
      productName: string;
      brand: string | null;
      variant: string;
      qty: number;
      unitSellingPrice: number;
      lineTotal: number;
      weightKg: number;
      unitWeightKg: number;
      currentStock: number;
      grainStockKg: number | null;
      basePackWeightKg: number;
    };

    const resolved: Resolved[] = [];
    const insufficient: string[] = [];

    for (const line of cart!) {
      if (!line?.productId || !Number.isFinite(line.qty) || line.qty <= 0) continue;
      const qty = Math.floor(line.qty);
      const p = await db.product.findUnique({ where: { productId: line.productId } });
      if (!p || !p.isActive) {
        insufficient.push(line.productId + " (unavailable)");
        continue;
      }
      // Guarded shared reader: a damaged row degrades to "no variants" here
      // instead of throwing mid-pricing and failing the whole order.
      const variants = parseProductVariants(p.variants);
      const baseVariant = defaultProductVariant(variants);
      const v =
        variants.find((x) => x.label === line.variantLabel) ?? variants[0] ?? {
          label: p.variant || p.unit,
          priceDelta: 0,
          weightKg: storedWeightKg(p.weight) ?? 0,
        };

      const basePackWeightKg =
        baseVariant?.weightKg ?? storedWeightKg(p.weight) ?? 0;
      const isKiloLine = p.category === "GRAINS" && line.variantLabel === "KG";
      const unitSellingPrice = isKiloLine
        ? productPricePerKg(p.unitSellingPrice, variants, basePackWeightKg)
        : p.unitSellingPrice + (v.priceDelta || 0);
      const unitWeightKg = isKiloLine ? 1 : v.weightKg || 0;
      const grainStockKg =
        p.category === "GRAINS"
          ? p.currentStockKg ?? p.currentStock * basePackWeightKg
          : null;
      const stockWeightKg = unitWeightKg * qty;

      if (
        (p.category === "GRAINS" && (grainStockKg ?? 0) < stockWeightKg) ||
        (p.category !== "GRAINS" && p.currentStock < qty)
      ) {
        insufficient.push(`${p.productLabel} (${p.currentStock} ${p.unit} left)`);
        continue;
      }
      if (unitSellingPrice === null || !Number.isFinite(unitSellingPrice)) {
        insufficient.push(`${p.productLabel} (price unavailable)`);
        continue;
      }
      resolved.push({
        productId: p.productId,
        productName: p.productLabel,
        brand: p.brand,
        variant: v.label,
        qty,
        unitSellingPrice,
        lineTotal: unitSellingPrice * qty,
        weightKg: stockWeightKg,
        unitWeightKg,
        currentStock: p.currentStock,
        grainStockKg,
        basePackWeightKg,
      });
    }

    if (insufficient.length > 0) {
      return NextResponse.json(
        { success: false, error: `Insufficient stock: ${insufficient.join(", ")}` },
        { status: 409 }
      );
    }
    if (resolved.length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid line items in cart" },
        { status: 400 }
      );
    }

    const subtotal = resolved.reduce((s, l) => s + l.lineTotal, 0);
    const totalWeightKg = resolved.reduce((s, l) => s + l.weightKg, 0);
    if (totalWeightKg < MINIMUM_ORDER_WEIGHT_KG) {
      const remainingKg = Math.ceil(MINIMUM_ORDER_WEIGHT_KG - totalWeightKg);
      return NextResponse.json(
        {
          success: false,
          error: `Minimum order is ${MINIMUM_ORDER_WEIGHT_KG} kg. Add ${remainingKg} more kg.`,
        },
        { status: 400 }
      );
    }
    // National border levies still charged on top of (zero) duty — mirrors
    // quoteCart() in src/lib/format.ts. Response-only: not persisted to the
    // OrderProcessing table (no levies column); the totalAmount includes them.
    const levyCfg = leviesFor(regionCfg.region);
    const levyLines = levyCfg.map((l) => ({
      code: l.code,
      rate: l.rate,
      amount: subtotal * l.rate,
    }));
    const leviesAmount = levyLines.reduce((s, l) => s + l.amount, 0);
    const leviesInVatBase = levyCfg
      .filter((l) => l.inVatBase)
      .reduce((s, l) => s + subtotal * l.rate, 0);
    const dutyAmount = subtotal * regionCfg.dutyRate;
    const vatAmount = (subtotal + dutyAmount + leviesInVatBase) * regionCfg.vatRate;
    // Delivery: bus company tariff (per-kg with a per-consignment minimum)
    // when an operator is chosen; the standard region math otherwise.
    const shippingAmount = selectedOperator
      ? Math.max(
          selectedOperator.minCharge,
          selectedOperator.cargoRatePerKg * totalWeightKg
        )
      : regionCfg.shippingBase + totalWeightKg * regionCfg.shippingPerKg;
    const totalAmount = subtotal + dutyAmount + leviesAmount + vatAmount + shippingAmount;

    const customerNameValue = customerNameTrimmed;
    const contactValue = customerPhone.value;
    const customerInfo = [
      customerNameValue,
      contactValue,
      email?.trim() || null,
      [address?.trim(), city?.trim()].filter(Boolean).join(", "),
      regionCfg.countryName,
    ]
      .filter(Boolean)
      .join(" | ");

    // The sequence is generated atomically inside the transaction via the
    // Counter model — $transaction rolls back the increment if any later step
    // throws, so a failed attempt re-uses the same rolled-back sequence value
    // and the P2002 retry below stays a no-op safety net.
    // NOTE: must stay an arrow function — a hoisted `function` declaration
    // would defeat TS narrowing of regionCfg / paymentMethod from the
    // validation guards above.
    const createOrderAttempt = async () => {
      // ---------- transaction: counter → customer → order → lines → stock ----------
      return db.$transaction(async (tx) => {
        const now = new Date();
        const counter = await tx.counter.upsert({
          where: { name: "order_seq" },
          update: { value: { increment: 1 } },
          create: { name: "order_seq", value: 1 },
        });
        const seq = counter.value;
        const orderNumber = `DS${100000 + seq}`;
        const orderId = `ORD-${now.getTime()}-${seq}`;
        const trackingNumber = `TRK-${orderNumber}-${regionCfg.region}`;
        const baseContact = contactValue;
        const existing = await tx.customer.findUnique({
          where: { contact: baseContact },
        });
        let customerId: string;
        if (existing) {
          await tx.customer.update({
            where: { contact: baseContact },
            data: {
              totalOrders: existing.totalOrders + 1,
              totalOrderValue: existing.totalOrderValue + totalAmount,
              address: address?.trim() || existing.address,
              email: email?.trim() || existing.email,
              country: countryValue,
            },
          });
          customerId = existing.customerId;
        } else {
          const cust = await tx.customer.create({
            data: {
              customerId: `CUS-${now.getTime()}`,
              name: customerNameValue,
              contact: baseContact,
              email: email?.trim() || null,
              address: [address?.trim(), city?.trim()].filter(Boolean).join(", ") || null,
              country: countryValue,
              createdBy: "STOREFRONT",
              totalOrders: 1,
              totalOrderValue: totalAmount,
            },
          });
          customerId = cust.customerId;
        }

        const order = await tx.orderProcessing.create({
          data: {
            orderId,
            orderNumber,
            customerId,
            customerName: customerNameValue,
            customerInfo,
            totalAmount: Math.round(totalAmount * 100) / 100,
            paymentMethod: paymentMethodValue,
            status: "new_order",
            trackingNumber,
            createdBy: "STOREFRONT",
            currency: regionCfg.currency,
            fxRate: regionCfg.rateToUsd,
            region: countryValue,
            destination: regionCfg.countryName,
            dutyAmount: Math.round(dutyAmount * 100) / 100,
            vatAmount: Math.round(vatAmount * 100) / 100,
            shippingAmount: Math.round(shippingAmount * 100) / 100,
            totalWeightKg: Math.round(totalWeightKg * 100) / 100,
            receiverName: selectedOperator ? receiverName!.trim() : null,
            receiverPhone: selectedOperator ? receiverPhoneValue : null,
            operatorName: selectedOperator ? selectedOperator.name : null,
            operatorRatePerKg: selectedOperator
              ? selectedOperator.cargoRatePerKg
              : null,
            operatorMinCharge: selectedOperator
              ? selectedOperator.minCharge
              : null,
            freightSource: selectedOperator ? "bus_operator" : "standard",
            notes: notes?.trim() || null,
            customerAccountId: customerSession?.user.id ?? null,
            idempotencyKey,
            // What this key bought, hashed — compared on every keyed retry
            // (see src/lib/order-fingerprint.ts). NULL for key-less orders.
            idempotencyFingerprint: idempotencyKey ? requestFingerprint : null,
            // Stock is taken at placement — the 24-hour deadline is what
            // keeps an unpaid order from holding it forever.
            paymentDueAt: paymentDueAtFromPlacement(now),
            lineItems: {
              create: resolved.map((l) => ({
                orderNumber,
                productId: l.productId,
                productName: l.productName,
                brand: l.brand,
                variant: l.variant,
                qty: l.qty,
                unitSellingPrice: l.unitSellingPrice,
                lineTotal: Math.round(l.lineTotal * 100) / 100,
              })),
            },
          },
        });

        for (const l of resolved) {
          if (l.grainStockKg !== null) {
            const stockUpdate = await tx.product.updateMany({
              where: {
                productId: l.productId,
                isActive: true,
                currentStockKg: { gte: l.weightKg },
              },
              data: { currentStockKg: { decrement: l.weightKg } },
            });
            if (stockUpdate.count !== 1) {
              throw new StockConflictError(`Insufficient stock for ${l.productName}`);
            }
            const remaining = await tx.product.findUnique({
              where: { productId: l.productId },
              select: { currentStockKg: true },
            });
            const remainingKg = remaining?.currentStockKg ?? 0;
            await tx.product.update({
              where: { productId: l.productId },
              data: {
                currentStock: Math.floor(
                  (remainingKg + Number.EPSILON) / l.basePackWeightKg
                ),
              },
            });
          } else {
            const stockUpdate = await tx.product.updateMany({
              where: {
                productId: l.productId,
                isActive: true,
                currentStock: { gte: l.qty },
              },
              data: { currentStock: { decrement: l.qty } },
            });
            if (stockUpdate.count !== 1) {
              throw new StockConflictError(`Insufficient stock for ${l.productName}`);
            }
          }
        }

        await tx.orderEvent.create({
          data: {
            orderNumber,
            fromStatus: "",
            toStatus: "new_order",
            note: `Order placed via storefront — destination ${regionCfg.countryName}`,
          },
        });

        return order;
      });
    };

    let created: Awaited<ReturnType<typeof createOrderAttempt>>;
    for (let attempt = 0; ; attempt++) {
      try {
        created = await createOrderAttempt();
        break;
      } catch (error) {
        const target =
          typeof error === "object" && error !== null
            ? (error as { meta?: { target?: unknown } }).meta?.target
            : undefined;
        // Same-key race: another request carrying this idempotency key won
        // the create (unique index) — hand back its order instead of
        // surfacing a 500. This is what makes "tap Place order again" safe.
        // The winner carries the same fingerprint contract as the pre-create
        // replay above: a matching fingerprint (or a legacy NULL row) replays;
        // a DIFFERENT fingerprint means the two racing requests did not hold
        // the same cart — the loser hears 409 ORDER_CHANGED, not a stale
        // confirmation.
        if (
          idempotencyKey &&
          prismaErrorCode(error) === "P2002" &&
          Array.isArray(target) &&
          target.includes("idempotencyKey")
        ) {
          const winner = await db.orderProcessing.findUnique({
            where: { idempotencyKey },
            include: { lineItems: true },
          });
          if (winner) {
            const decision = replayDecision(winner, requestFingerprint ?? "");
            if (decision === "conflict") {
              return orderChangedResponse(winner.orderNumber);
            }
            return replayedOrderResponse(winner, regionCfg);
          }
          // The winner row vanished (rolled back?) — fall through and let
          // the attempt retry, the key is free again.
        }
        // orderNumber and orderId are both @unique and both derive from the
        // same sequence — a P2002 on either means another checkout claimed it.
        // (R22 auditor repair: instanceof failed under the production bundle —
        // see src/lib/prisma-error.ts — so the retry below never fired.)
        const isSequenceConflict =
          prismaErrorCode(error) === "P2002" &&
          Array.isArray(target) &&
          (target.includes("orderNumber") || target.includes("orderId"));
        if (!isSequenceConflict || attempt >= 2) throw error;
      }
    }

    // ---------- emails ----------
    // Awaited but individually failure-isolated: a dead mail provider adds
    // at most ~1s and never fails a placed order. Without RESEND_API_KEY
    // both sends are logged to the server console instead (log-only mode).
    const emailPayload = {
      orderNumber: created.orderNumber,
      trackingNumber: created.trackingNumber,
      customerName: customerNameValue,
      totalAmount: created.totalAmount,
      paymentMethod: created.paymentMethod,
      destination: created.destination,
      paymentDueAt: created.paymentDueAt,
      items: resolved.map((l) => ({
        productName: l.productName,
        variant: l.variant,
        qty: l.qty,
        lineTotal: Math.round(l.lineTotal * 100) / 100,
      })),
    };
    const ownerAddress = ownerAlertAddress();
    await sendAll(
      ...(email
        ? [{ to: email.trim(), template: orderConfirmationEmail(emailPayload, regionCfg) }]
        : []),
      ...(ownerAddress ? [{ to: ownerAddress, template: newOrderAlertEmail(emailPayload) }] : [])
    );

    return NextResponse.json(
      {
        success: true,
        order: {
          orderId: created.orderId,
          orderNumber: created.orderNumber,
          trackingNumber: created.trackingNumber,
          status: created.status,
          totalAmount: created.totalAmount,
          currency: created.currency,
          fxRate: created.fxRate,
          region: created.region,
          destination: created.destination,
          subtotal: Math.round(subtotal * 100) / 100,
          dutyAmount: created.dutyAmount,
          leviesAmount: Math.round(leviesAmount * 100) / 100,
          levyLines: levyLines.map((l) => ({
            ...l,
            amount: Math.round(l.amount * 100) / 100,
          })),
          vatAmount: created.vatAmount,
          shippingAmount: created.shippingAmount,
          totalWeightKg: created.totalWeightKg,
          paymentMethod: created.paymentMethod,
          // Effective transit window: the operator's own tariff window when a
          // bus company carries the goods, the region's structured window
          // next, the seeded string last.
          etaDays: selectedOperator
            ? `${selectedOperator.transitDaysMin}-${selectedOperator.transitDaysMax} DAYS`
            : regionCfg.etaDays,
          operatorName: created.operatorName,
          freightSource: created.freightSource,
          receiverName: created.receiverName,
          receiverPhone: created.receiverPhone,
          // The confirmation panel needs to know whether an email was given
          // (it shows the "keep your order number" line when none was).
          email: email?.trim() || null,
          paymentDueAt: created.paymentDueAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof StockConflictError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 409 }
      );
    }
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to place order" },
      { status: 500 }
    );
  }
}

/**
 * The stored fields the replay response needs (a Prisma order row with its
 * line items satisfies this structurally).
 */
type ReplayableOrder = {
  orderId: string;
  orderNumber: string;
  trackingNumber: string | null;
  status: string;
  totalAmount: number;
  currency: string;
  fxRate: number;
  region: string;
  destination: string | null;
  dutyAmount: number;
  vatAmount: number;
  shippingAmount: number;
  totalWeightKg: number;
  paymentMethod: string;
  operatorName: string | null;
  freightSource: string;
  receiverName: string | null;
  receiverPhone: string | null;
  paymentDueAt: Date | null;
  customerId: string;
  lineItems: { lineTotal: number }[];
};

/**
 * Rebuild the SUCCESS response for an order that already exists (idempotent
 * replay) — same shape and 201 status as a fresh create, so the client's
 * confirmation flow cannot tell the difference. Subtotal and levy lines are
 * recomputed from the stored line items and the CURRENT region config;
 * those fields are display-only and were never persisted.
 */
async function replayedOrderResponse(
  order: ReplayableOrder,
  regionCfg: { region: string; etaDays: string }
): Promise<NextResponse> {
  const [customer, operator] = await Promise.all([
    db.customer.findUnique({
      where: { customerId: order.customerId },
      select: { email: true },
    }),
    order.operatorName
      ? db.busOperator.findFirst({
          where: { regionCode: order.region, name: order.operatorName },
        })
      : Promise.resolve(null),
  ]);

  const subtotal = order.lineItems.reduce((s, li) => s + li.lineTotal, 0);
  const levyLines = leviesFor(regionCfg.region).map((l) => ({
    code: l.code,
    rate: l.rate,
    amount: Math.round(subtotal * l.rate * 100) / 100,
  }));
  const leviesAmount = levyLines.reduce((s, l) => s + l.amount, 0);

  return NextResponse.json(
    {
      success: true,
      order: {
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        trackingNumber: order.trackingNumber,
        status: order.status,
        totalAmount: order.totalAmount,
        currency: order.currency,
        fxRate: order.fxRate,
        region: order.region,
        destination: order.destination,
        subtotal: Math.round(subtotal * 100) / 100,
        dutyAmount: order.dutyAmount,
        leviesAmount: Math.round(leviesAmount * 100) / 100,
        levyLines,
        vatAmount: order.vatAmount,
        shippingAmount: order.shippingAmount,
        totalWeightKg: order.totalWeightKg,
        paymentMethod: order.paymentMethod,
        etaDays: operator
          ? `${operator.transitDaysMin}-${operator.transitDaysMax} DAYS`
          : regionCfg.etaDays,
        operatorName: order.operatorName,
        freightSource: order.freightSource,
        receiverName: order.receiverName,
        receiverPhone: order.receiverPhone,
        email: customer?.email ?? null,
        paymentDueAt: order.paymentDueAt,
      },
    },
    { status: 201 }
  );
}
