"use client";

import { useEffect, useMemo, useRef } from "react";
import { fmt, MINIMUM_ORDER_WEIGHT_KG, quoteCart } from "@/lib/format";
import { useCart } from "@/lib/store";
import type { RegionConfig } from "@/lib/types";

/* The cart bar — the forest-deep checkout dock that follows the
   customer while they shop. Desktop (sm+): a full-width docked bar,
   56 px tall (V3 density) — the cart icon with its count badge and the
   live numbers on the left, the 4 px minimum-order progress line with
   its 12 px note in the middle, the one gold Checkout key on the right.
   Phones: a floating card with 12 px side margins whose bottom edge
   rides calc(12 px + env(safe-area-inset-bottom)) so it clears gesture
   home indicators — line one the numbers, line two the short note under
   them, the key on the right, the progress as a 4 px line along the
   bar's bottom edge.

   The progress line tracks the 100 kg MINIMUM ORDER (the shared constant
   from src/lib/format.ts, never a hard-coded 100; there is no
   free-delivery threshold — that is a pricing decision this bar does not
   make). Keyboard focus inside the bar turns white (the .ms-cartbar rule
   in globals.css — the site-wide green outline is too faint on the dark
   surface).

   The bar publishes its own height as --cartbar-h on <html> (measured,
   ResizeObserver-watched) so the catalog's bottom padding can guarantee
   no tile control is ever covered: padding = bar height + 20 px +
   env(safe-area-inset-bottom), which covers the bar's own bottom offset
   (12 px + safe-area) with air to spare. */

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
  /* Nothing measurable in the order (empty, or only zero-qty lines):
     quoteCart still carries the region's shipping BASE, so quote.total
     would read "USh 20,977" next to "0 kg" — a delivery fee for goods
     nobody has ordered. Display-only guard: show the em dash until
     there is something to pay for. The money math itself is
     quoteCart's, untouched (the checkout path is gated at 100 kg). */
  const hasGoods = quote ? quote.subtotal > 0 : false;
  const totalText =
    quote && activeRegion && hasGoods
      ? fmt(quote.total, activeRegion)
      : "—";
  const note = canCheckout
    ? "Ready to checkout."
    : `Add ${remainingKg} more kg to reach the ${MINIMUM_ORDER_WEIGHT_KG} kg minimum`;
  /* Phones carry the note next to the numbers inside a narrow column —
     the full sentence truncates there, so line two is the short form
     (the full sentence lives in the desktop middle column). */
  const noteShort = canCheckout
    ? "Ready to checkout."
    : `Add ${remainingKg} more kg to checkout`;

  /* Publish the measured height (phones and desktop differ) as
     --cartbar-h; the catalog reads it for its bottom padding. */
  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const update = () => {
      document.documentElement.style.setProperty(
        "--cartbar-h",
        `${Math.ceil(bar.getBoundingClientRect().height)}px`
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  return (
    <aside
      ref={barRef}
      className="ms-cartbar fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-xl bg-forest-deep text-white shadow-[0_12px_32px_-8px_rgba(11,46,28,0.45)] sm:inset-x-0 sm:bottom-0 sm:rounded-none"
    >
      <div className="ms-container flex items-center gap-3 py-1.5 sm:py-2">
        {/* Left — the cart icon with the line-count badge (marigold, deep
            forest numerals, a 2 px border in the bar's own surface so the
            disc reads as sitting on the dock) and the live numbers.
            Phones: the note rides under the numbers (line two). The
            icon→numbers gap is 12 px so the badge's 4 px overhang never
            crowds the {kg} kg · {total} text. */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="relative flex size-9 shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <svg
              width="20"
              height="20"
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
                className="ms-badge-pop absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full border-2 border-forest-deep bg-marigold px-1 text-[11px] font-bold text-forest-deep"
              >
                {lineCount}
              </span>
            )}
          </span>
          <p className="flex min-w-0 flex-col leading-tight">
            <span className="flex items-baseline gap-2 text-[14px]">
              <span className="whitespace-nowrap font-bold">{shownWeight} kg</span>
              <span className="whitespace-nowrap font-semibold text-white/90">
                {totalText}
              </span>
            </span>
            {/* line two — phones only (the desktop middle column owns the
                full sentence); the short form fits the narrow column */}
            <span className="truncate text-[12px] text-white sm:hidden" aria-live="polite">
              {noteShort}
            </span>
          </p>
        </div>

        {/* Middle (sm+) — the 4 px progress line and the note. */}
        <div className="hidden min-w-0 flex-1 flex-col gap-1 sm:flex">
          <div
            className="h-1 overflow-hidden rounded-full bg-white/20"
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
          <p className="truncate text-[12px] leading-4 text-white" aria-live="polite">
            {note}
          </p>
        </div>

        {/* Right — the one gold action. Same solid full-bleed accent as
            the drawer's checkout key: marigold fill, forest-deep text,
            no rim (the border stays 1 px but transparent so the enabled
            and disabled keys keep identical metrics). */}
        <button
          type="button"
          onClick={onCheckout}
          disabled={!canCheckout}
          className={
            "h-10 shrink-0 rounded-[10px] border px-4 text-[15px] font-bold transition-colors " +
            (canCheckout
              ? "border-transparent bg-marigold text-forest-deep hover:bg-marigold-dark"
              : "cursor-not-allowed border-white/25 bg-transparent text-white/60")
          }
        >
          Checkout
        </button>
      </div>

      {/* Phones only — the progress as a 4 px line along the bottom edge. */}
      <div
        className="h-1 bg-white/20 sm:hidden"
        role="progressbar"
        aria-label="Minimum order progress"
        aria-valuemin={0}
        aria-valuemax={MINIMUM_ORDER_WEIGHT_KG}
        aria-valuenow={Math.min(weightKg, MINIMUM_ORDER_WEIGHT_KG)}
      >
        <div
          className="h-full bg-marigold transition-[width] motion-reduce:transition-none"
          style={{ width: `${progress}%` }}
        />
      </div>
    </aside>
  );
}
