"use client";

import { useState } from "react";
import {
  ORDER_STAGES,
  type OrderEvent,
  type OrderLine,
  type TrackedOrder,
} from "@/lib/types";
import {
  PAYMENT_WINDOW_HOURS,
  paymentStatusLabel,
} from "@/lib/order-payment";
import { paymentMethodLabel } from "@/lib/payment-methods";

export default function TrackOrder() {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [lineItems, setLineItems] = useState<OrderLine[]>([]);
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "notfound" | "found" | "error">("idle");

  async function lookup() {
    const q = query.trim();
    if (!q) return;
    setState("loading");
    try {
      const res = await fetch(`/api/orders?orderNumber=${encodeURIComponent(q)}`);
      if (res.status === 404) {
        setState("notfound");
        setOrder(null);
        return;
      }
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setOrder(data.order);
      setLineItems(data.lineItems);
      setEvents(data.events);
      setState("found");
    } catch {
      setState("error");
    }
  }

  const stageIdx = (() => {
    if (!order) return -1;
    // closed states (returned / cancelled) render outside the advance rail
    if (order.status === "returned" || order.status === "cancelled") return 0;
    const i = ORDER_STAGES.findIndex((s) => s.key === order.status);
    return i >= 0 ? i : 0;
  })();

  return (
    <section className="px-4 md:px-8 py-10 md:py-14 min-h-[60vh]" aria-label="Track order">
      {/* toolbar module — same control rail as the catalog/checkout */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 md:mb-8 rounded-lg border border-line bg-white px-4 py-3 md:px-5 md:py-3.5">
        <h2 className="ms-display text-2xl md:text-3xl leading-none tracking-tight">TRACK ORDER</h2>
        <p className="ms-label text-hush">LIVE FROM THE WAREHOUSE</p>
      </div>

      <div className="max-w-2xl">
        <div className="flex border border-line bg-white">
          <input
            className="ms-field border-0"
            placeholder="ORDER NO. (E.G. DS100001) OR TRACKING NO."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && lookup()}
            aria-label="Order number"
          />
          <button
            onClick={lookup}
            className="ms-label bg-brand text-white px-6 md:px-10 hover:bg-brand-dark transition-colors"
          >
            {state === "loading" ? "…" : "FIND"}
          </button>
        </div>

        {state === "notfound" && (
          <p className="ms-label mt-4 border border-line bg-white px-4 py-3" role="status">
            NO ORDER FOUND FOR “{query.toUpperCase()}”. CHECK THE NUMBER OR CONTACT SALES.
          </p>
        )}
        {state === "error" && (
          <p className="ms-label mt-4 border border-red-500 text-red-500 bg-white px-4 py-3" role="alert">
            LOOKUP FAILED — TRY AGAIN.
          </p>
        )}

        {state === "found" && order && (
          <div className="mt-8 rounded-lg border border-line bg-white overflow-hidden">
            {/* header */}
            <div className="flex flex-wrap justify-between gap-4 p-5 border-b border-line bg-ink text-white">
              <div>
                <p className="ms-label opacity-60 mb-1">ORDER</p>
                <p className="ms-price text-2xl tracking-tight">{order.orderNumber}</p>
              </div>
              <div className="text-right">
                <p className="ms-label opacity-60 mb-1">TRACKING</p>
                <p className="ms-price text-lg">{order.trackingNumber || "—"}</p>
              </div>
            </div>

            {/* pay-before-dispatch banner — the buyer's own tracking page
                is where “awaiting payment” is most useful: it names the
                amount and the deadline in plain words. */}
            {order.paymentStatus && order.paymentStatus !== "paid" && order.status !== "cancelled" && order.status !== "returned" && (
              <div className="p-5 border-b border-line bg-brand/5">
                <p className="text-sm font-bold text-ink">
                  {order.paymentStatus === "unpaid"
                    ? "Payment not received yet"
                    : "Part payment received"}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-hush">
                  {order.paymentStatus === "unpaid" ? (
                    <>
                      Pay the full amount (
                      <b className="text-ink">${order.totalAmount.toFixed(2)}</b>
                      {order.currency !== "USD" && order.fxRate && (
                        <> ≈ {order.currency} {Math.round(order.totalAmount * order.fxRate).toLocaleString()}</>
                      )}
                      ) with {paymentMethodLabel(order.paymentMethod)}
                      {order.paymentDueAt
                        ? ` by ${new Date(order.paymentDueAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
                        : ` within ${PAYMENT_WINDOW_HOURS} hours of placing the order`}
                      . After that the order is cancelled and the goods go back to stock.
                    </>
                  ) : (
                    <>
                      Status: {paymentStatusLabel(order.paymentStatus)} — our team
                      will call you about the remaining balance.
                    </>
                  )}{" "}
                  Use <b className="text-ink">{order.orderNumber}</b> as your
                  payment reference.
                </p>
              </div>
            )}

            {/* timeline */}
            <div className="p-5 border-b border-line">
              <div className="relative">
                <span
                  className="absolute top-[7px] left-0 right-0 h-0.5 bg-ink opacity-10"
                  aria-hidden="true"
                />
                <span
                  className="absolute top-[7px] left-0 h-0.5 bg-brand"
                  style={{
                    width:
                      order.status === "returned" || order.status === "cancelled"
                        ? "0%"
                        : `${(stageIdx / (ORDER_STAGES.length - 1)) * 100}%`,
                  }}
                  aria-hidden="true"
                />
                <div className="relative flex justify-between">
                  {ORDER_STAGES.map((s, i) => {
                    const closed = order.status === "returned" || order.status === "cancelled";
                    const reached = i <= stageIdx && !closed;
                    return (
                      <div
                        key={s.key}
                        className="flex flex-col items-center text-center gap-2 w-16 sm:w-24"
                      >
                        <span
                          className={`w-4 h-4 ${
                            reached ? "bg-brand" : "bg-white border border-line"
                          }`}
                          aria-hidden="true"
                        />
                        <span className={`ms-label ${reached ? "" : "opacity-30"}`}>
                          {s.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              {order.status === "returned" && (
                <p className="ms-label mt-6 text-center text-red-500">ORDER RETURNED</p>
              )}
              {order.status === "cancelled" && (
                <p className="ms-label mt-6 text-center text-red-500">
                  ORDER CANCELLED — CONTACT SALES IF THIS WASN’T YOU
                </p>
              )}
            </div>

            {/* meta */}
            <div className="grid sm:grid-cols-2 sm:divide-x divide-line border-b border-line">
              <div className="p-5 space-y-1.5">
                <p className="ms-label text-hush mb-2">SHIPMENT</p>
                <p className="text-sm"><b>DESTINATION:</b> {order.destination || "—"}</p>
                <p className="text-sm"><b>PLACED:</b> {new Date(order.orderDate).toLocaleDateString()}</p>
                {order.operatorName && (
                  <p className="text-sm">
                    <b>DISPATCH:</b> via {order.operatorName.toUpperCase()} — your
                    receiver collects at the destination bus terminal under the
                    operator&apos;s waybill
                  </p>
                )}
              </div>
              <div className="p-5 space-y-1.5">
                <p className="ms-label text-hush mb-2">PAYMENT</p>
                <p className="text-sm"><b>METHOD:</b> {paymentMethodLabel(order.paymentMethod)}</p>
                <p className="text-sm">
                  <b>TOTAL:</b> ${order.totalAmount.toFixed(2)}
                  {order.currency !== "USD" && order.fxRate && (
                    <span className="text-hush">
                      {" "}
                      (≈ {order.currency}{" "}
                      {Math.round(order.totalAmount * order.fxRate).toLocaleString()})
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* items */}
            <div className="p-5 border-b border-line">
              <p className="ms-label text-hush mb-3">ITEMS</p>
              <div className="divide-y divide-line">
                {lineItems.map((li, i) => (
                  <div key={i} className="flex justify-between gap-3 py-2.5 text-sm">
                    <span>
                      <b className="uppercase">{li.productName}</b>
                      <span className="text-hush">
                        {" "}
                        · {li.variant} × {li.qty}
                      </span>
                    </span>
                    <span className="font-bold whitespace-nowrap">
                      ${li.lineTotal.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* events */}
            {events.length > 0 && (
              <div className="p-5">
                <p className="ms-label text-hush mb-3">HISTORY</p>
                <ul className="space-y-2">
                  {events.map((ev) => (
                    <li key={ev.id} className="text-caption tracking-wide">
                      <span className="text-hush">
                        {new Date(ev.createdAt).toLocaleString()} —{" "}
                      </span>
                      {ev.note || `${ev.fromStatus} → ${ev.toStatus}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
