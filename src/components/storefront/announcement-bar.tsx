"use client";

import { MINIMUM_ORDER_WEIGHT_KG } from "@/lib/format";

/* The slim ink bar above the sticky header. NOT sticky itself: it scrolls
   away on purpose so the header (and everything pinned to it) stays slim
   while you shop. It carries the two facts a first-time buyer should know
   before touching the catalog — the shop's minimum weight and the ways to
   pay — in the two lengths a phone can afford. Hidden on checkout, where
   distractions are removed. Keyboard focus inside the bar turns white
   (the .ms-announce rule in globals.css — the site-wide green outline is
   too faint on ink, same as the footer). */

export default function AnnouncementBar({
  onHowItWorks,
}: {
  /* Scroll to #how-it-works; the storefront passes the same handler the
     footer link uses (it switches to the shop view first when the band
     is not mounted yet). */
  onHowItWorks: () => void;
}) {
  return (
    <div className="ms-announce hidden bg-ink text-white sm:block">
      <div className="mx-auto flex min-h-[40px] items-center justify-center px-4 py-2 text-center">
        {/* Under 640 px the short sentence — the named rails and the link
            would wrap the bar to three lines on a small phone. */}
        <p className="text-sm leading-snug sm:hidden">
          Minimum order {MINIMUM_ORDER_WEIGHT_KG} kg · Pay by mobile money or
          bank
        </p>
        <p className="hidden text-sm leading-snug sm:block">
          Minimum order {MINIMUM_ORDER_WEIGHT_KG} kg · Pay with MTN MoMo,
          Airtel Money, M-Pesa or bank transfer ·{" "}
          <button
            type="button"
            onClick={onHowItWorks}
            className="underline underline-offset-4 hover:decoration-2"
          >
            How buying works
          </button>
        </p>
      </div>
    </div>
  );
}
