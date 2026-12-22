"use client";

import { fmt } from "@/lib/format";
import { useRegion } from "@/lib/store";
import {
  PAYMENT_FALLBACK_INSTRUCTIONS,
  paymentInstructionsFor,
} from "@/lib/site";
import { PAYMENT_WINDOW_HOURS } from "@/lib/order-payment";
import { paymentMethodLabel } from "@/lib/payment-methods";
import type { PlacedOrder, RegionConfig } from "@/lib/types";

export default function Confirmation({
  order,
  regions,
  onContinue,
  onTrack,
}: {
  order: PlacedOrder;
  regions: RegionConfig[];
  onContinue: () => void;
  onTrack: () => void;
}) {
  const active = regions.find((r) => r.region === order.region);
  const regionHasHydrated = useRegion((s) => s.hasHydrated);
  const local = active && regionHasHydrated ? fmt(order.totalAmount, active) : `$${order.totalAmount.toFixed(2)}`;

  /* Pay-before-dispatch: the steps for the chosen method when the owner has
     filled them in, the honest fallback ("we will contact you") until then.
     Either way the order number is the payment reference. */
  const steps = paymentInstructionsFor(order.paymentMethod);
  const instructionLine = steps
    ? steps
    : `${PAYMENT_FALLBACK_INSTRUCTIONS} Use ${order.orderNumber} as your payment reference.`;
  const dueAt = order.paymentDueAt ? new Date(order.paymentDueAt) : null;
  const dueLine = dueAt
    ? `Pay by ${dueAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
    : `Pay within ${PAYMENT_WINDOW_HOURS} hours of placing the order`;

  return (
    <section className="px-4 md:px-8 py-10 md:py-14" aria-label="Order confirmation">
      {/* toolbar module — same control rail as the catalog/checkout, not a magazine headline */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 md:mb-8 rounded-lg border border-line bg-white px-4 py-3 md:px-5 md:py-3.5">
        <h2 className="ms-display text-2xl md:text-3xl leading-none tracking-tight">
          ORDER CONFIRMED
        </h2>
        <p className="ms-label text-hush">NO. {order.orderNumber}</p>
      </div>

      <div className="max-w-xl">
        <div className="rounded-lg border border-line bg-white text-left">
          <div className="grid grid-cols-2 divide-x divide-line border-b border-line">
            <div className="p-4">
              <p className="ms-label text-hush mb-1">ORDER NO.</p>
              <p className="ms-price text-lg">{order.orderNumber}</p>
            </div>
            <div className="p-4">
              <p className="ms-label text-hush mb-1">TRACKING NO.</p>
              <p className="ms-price text-lg break-all">{order.trackingNumber}</p>
            </div>
          </div>

          <div className="p-4 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm border-b border-line">
            <p><span className="text-hush">DESTINATION:</span> <b>{order.destination}</b></p>
            <p><span className="text-hush">ETA:</span> <b>{order.etaDays}</b></p>
            <p>
              <span className="text-hush">DISPATCH:</span>{" "}
              <b>{order.operatorName ? `VIA ${order.operatorName.toUpperCase()}` : "STANDARD FREIGHT"}</b>
            </p>
            <p><span className="text-hush">PAYMENT:</span> <b>{paymentMethodLabel(order.paymentMethod)}</b></p>
            <p><span className="text-hush">AMOUNT TO PAY:</span> <b>{local}</b> <span className="text-hush">(${order.totalAmount.toFixed(2)})</span></p>
          </div>

          {order.receiverName && (
            <div className="p-4 space-y-1.5 text-sm border-b border-line">
              <p className="ms-label text-hush mb-2">TERMINAL COLLECTION</p>
              <p className="leading-relaxed">
                <b>{order.receiverName}</b> ({order.receiverPhone}) collects the
                order at the destination bus terminal. They may be asked for ID
                matching this name.
              </p>
            </div>
          )}

          {/* Pay-before-dispatch, stated plainly: the amount, the deadline,
              the steps. This panel is the customer's single task after the
              order exists — it must not hide behind a phone call. */}
          <div className="p-4 space-y-2 text-sm border-b border-line">
            <p className="ms-label text-hush mb-2">PAY NEXT</p>
            <p className="leading-relaxed">
              Nothing was charged online. Pay the full amount — <b>{local}</b>{" "}
              <span className="text-hush">(${order.totalAmount.toFixed(2)})</span> —{" "}
              with <b>{paymentMethodLabel(order.paymentMethod)}</b>.{" "}
              <b>{dueLine}</b> to keep your order; after that it is cancelled
              and the goods go back to stock.
            </p>
            <p className="leading-relaxed">{instructionLine}</p>
            {order.email === null || order.email === "" ? (
              <p className="leading-relaxed text-hush">
                No email was given, so keep your order number safe — our team
                will call you about payment.
              </p>
            ) : (
              <p className="leading-relaxed text-hush">
                A copy of these steps was emailed to {order.email}.
              </p>
            )}
          </div>

          <div className="p-4 space-y-1.5 text-sm border-t border-line">
            <p className="ms-label text-hush mb-2">COST BREAKDOWN (USD)</p>
            <div className="flex justify-between"><span className="text-hush">SUBTOTAL</span><span>${order.subtotal.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-hush">IMPORT DUTY</span><span>${order.dutyAmount.toFixed(2)}</span></div>
            {!!order.leviesAmount && order.leviesAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-hush">
                  BORDER LEVIES{order.levyLines?.length ? ` (${order.levyLines.map((l) => l.code).join(" + ")})` : ""}
                </span>
                <span>${order.leviesAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between"><span className="text-hush">VAT</span><span>${order.vatAmount.toFixed(2)}</span></div>
            <div className="flex justify-between">
              <span className="text-hush">
                {order.operatorName ? `BUS CARGO — ${order.operatorName.toUpperCase()}` : "FREIGHT"}
              </span>
              <span>${order.shippingAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-line pt-2 items-baseline">
              <span className="ms-label">TOTAL</span>
              <span className="ms-price">${order.totalAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-8">
          <button onClick={onTrack} className="ms-label bg-brand text-white min-h-11 px-8 py-4 hover:bg-brand-dark transition-colors">
            TRACK THIS ORDER →
          </button>
          <button onClick={onContinue} className="ms-label border border-line bg-white min-h-11 px-8 py-4 hover:bg-ink hover:text-white transition-colors">
            CONTINUE SHOPPING
          </button>
        </div>

        <p className="ms-label text-hush mt-6 leading-relaxed">
          YOUR ORDER IS CONFIRMED AS “{order.status.toUpperCase()}” — OUR WAREHOUSE
          TEAM PICKS AND PACKS IT, AND IT IS DISPATCHED WHEN YOUR PAYMENT ARRIVES.
        </p>
      </div>
    </section>
  );
}

/**
 * Friendly "we could not find your order" panel — shown when the
 * confirmation view is opened without the order in memory AND without the
 * jeb-last-order record in this tab (a refresh on another device, a cleared
 * tab, or a deep link). Before this existed the view rendered nothing at
 * all, right after a customer had committed to pay.
 */
export function OrderNotFoundPanel({
  onContinue,
  onTrack,
}: {
  onContinue: () => void;
  onTrack: () => void;
}) {
  return (
    <section className="px-4 md:px-8 py-16" aria-label="Order not found">
      <div className="mx-auto max-w-xl rounded-lg border border-line bg-white p-6 md:p-8 text-center">
        <h2 className="ms-display mb-3 text-2xl normal-case">We can&apos;t find your order on this device</h2>
        <p className="mb-2 text-sm leading-relaxed text-hush">
          This page shows the order you just placed in this tab. If you placed
          an order, it is safe — nothing is lost.
        </p>
        <p className="mb-6 text-sm leading-relaxed text-hush">
          Check the SMS or email we sent you, or track it with your order
          number (it starts with DS) or your phone number.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            onClick={onTrack}
            className="ms-label bg-brand text-white min-h-11 px-8 py-4 hover:bg-brand-dark transition-colors"
          >
            TRACK MY ORDER →
          </button>
          <button
            onClick={onContinue}
            className="ms-label border border-line bg-white min-h-11 px-8 py-4 hover:bg-ink hover:text-white transition-colors"
          >
            CONTINUE SHOPPING
          </button>
        </div>
      </div>
    </section>
  );
}
