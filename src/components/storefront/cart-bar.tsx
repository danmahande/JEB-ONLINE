"use client";

import { useMemo } from "react";
import { fmt, MINIMUM_ORDER_WEIGHT_KG, quoteCart } from "@/lib/format";
import { useCart } from "@/lib/store";
import type { RegionConfig } from "@/lib/types";

/* The cart bar — the floating forest panel that follows the customer
   while they shop. The progress line tracks the 100 kg MINIMUM ORDER
   (the shared constant from src/lib/format.ts, never a hard-coded 100;
   there is no free-delivery threshold — that is a pricing decision this
   bar does not make). White text on forest; the marigold fill and the
   marigold Checkout key are the accents. Keyboard focus inside the bar
   turns white (the .ms-cartbar rule in globals.css — the site-wide
   green outline is too faint on the forest surface). */

export default function CartBar({
  regions,
  region,
  onCheckout,
}: {
  regions: RegionConfig[];
  region: string;
  onCheckout: () => void;
}) {
  const lines = useCart((state) => state.lines);
  const activeRegion = regions.find((item) => item.region === region) ?? regions[0];
  const quote = useMemo(
    () => (activeRegion ? quoteCart(lines, activeRegion) : null),
    [lines, activeRegion]
  );
  const weightKg = quote?.totalWeightKg ?? 0;
  const remainingKg = Math.max(0, Math.ceil(MINIMUM_ORDER_WEIGHT_KG - weightKg));
  const canCheckout = Boolean(quote && weightKg >= MINIMUM_ORDER_WEIGHT_KG);
  const progress = Math.min(100, (weightKg / MINIMUM_ORDER_WEIGHT_KG) * 100);
  const shownWeight = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(weightKg);
  const lineCount = lines.length;

  return (
    <aside className="ms-cartbar fixed inset-x-3 bottom-3 z-40 rounded-2xl bg-ink px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] text-white shadow-[0_12px_32px_-8px_rgba(23,61,43,0.45)] sm:inset-x-5">
      <div className="mx-auto grid max-w-5xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        {/* Cart icon with the line-count badge (marigold, ink numerals) */}
        <span className="relative flex size-11 items-center justify-center" aria-hidden="true">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          {lineCount > 0 && (
            <span
              key={lineCount}
              className="ms-badge-pop absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-marigold px-1 text-xs font-bold text-ink"
            >
              {lineCount}
            </span>
          )}
        </span>

        {/* Live numbers: weight · total, then the minimum-order progress */}
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="text-base font-bold text-white">
              {shownWeight} kg
            </span>
            <span className="text-base font-semibold text-white/90">
              {quote && activeRegion ? fmt(quote.total, activeRegion) : "—"}
            </span>
          </p>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-label="Minimum order progress"
            aria-valuemin={0}
            aria-valuemax={MINIMUM_ORDER_WEIGHT_KG}
            aria-valuenow={Math.min(weightKg, MINIMUM_ORDER_WEIGHT_KG)}
          >
            <div
              className="h-full rounded-full bg-marigold transition-[width] motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p
            className="mt-1 min-h-5 text-[13px] leading-5 text-white sm:text-sm"
            aria-live="polite"
          >
            {canCheckout
              ? "Ready to checkout."
              : `Add ${remainingKg} more kg to reach the ${MINIMUM_ORDER_WEIGHT_KG} kg minimum`}
          </p>
        </div>

        {/* The one marigold action — Checkout */}
        <button
          type="button"
          onClick={onCheckout}
          disabled={!canCheckout}
          className={
            "h-12 rounded-xl px-5 text-base font-bold transition-colors " +
            (canCheckout
              ? "bg-marigold text-ink hover:bg-marigold-dark"
              : "cursor-not-allowed bg-white/15 text-white/70")
          }
        >
          Checkout
        </button>
      </div>
    </aside>
  );
}
