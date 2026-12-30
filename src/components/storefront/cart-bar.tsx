"use client";

import { useMemo } from "react";
import { fmt, MINIMUM_ORDER_WEIGHT_KG, quoteCart } from "@/lib/format";
import { useCart } from "@/lib/store";
import type { RegionConfig } from "@/lib/types";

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

  return (
    <aside className="fixed inset-x-3 bottom-3 z-40 rounded-2xl bg-white px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_12px_32px_-8px_rgba(15,61,42,0.35)] sm:inset-x-5 sm:pt-3">
      <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_130px] items-center gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            <p className="truncate text-base font-bold text-ink">
              {shownWeight} kg
            </p>
            <p className="truncate text-base font-semibold text-slate-700">
              {quote && activeRegion ? fmt(quote.total, activeRegion) : "—"}
            </p>
          </div>
          <p className="mt-0.5 min-h-5 text-sm leading-5 text-slate-800" aria-live="polite">
            {canCheckout
              ? "Ready to checkout."
              : `${shownWeight} of ${MINIMUM_ORDER_WEIGHT_KG} kg. Add ${remainingKg} more kg to checkout.`}
          </p>
          <div
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200"
            role="progressbar"
            aria-label="Minimum order progress"
            aria-valuemin={0}
            aria-valuemax={MINIMUM_ORDER_WEIGHT_KG}
            aria-valuenow={Math.min(weightKg, MINIMUM_ORDER_WEIGHT_KG)}
          >
            <div
              className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${
                canCheckout ? "bg-green-700" : "bg-amber-500"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={onCheckout}
          disabled={!canCheckout}
          className="h-12 w-[130px] rounded-lg bg-green-700 px-3 text-lg font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700"
        >
          Checkout
        </button>
      </div>
    </aside>
  );
}
