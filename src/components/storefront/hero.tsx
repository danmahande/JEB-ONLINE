"use client";

import Image from "next/image";

/* The hero — ONE static photograph, no carousel, no arrows, no dots.
   The owner can swap the photograph by editing the three constants
   (source, alt text, and the object-position that frames the subject)
   and replacing the file in /public/products. The copy never mentions
   the minimum order or 100 kg — the cart bar owns that message.
   V3 density heights: 96 px on phones, 200 from md, 216 from lg,
   232 from 2xl — the chrome the catalog competes with is one fifth
   smaller, and the first tile row lands higher on every screen (the
   settled phone stack — header 60 + hero 96 + pills 40 + section
   heading — meets the owner's 230 px first-screen budget with the
   products actually loaded, with headroom). The trust row is retired
   — the utility bar carries those messages. */

const HERO_IMAGE_SRC = "/products/__hero.jpg";
const HERO_IMAGE_ALT = "Grain field and warehouse in Kampala";
const HERO_OBJECT_POSITION = "50% 40%";

export default function Hero({
  onShop,
}: {
  onShop: () => void;
}) {
  return (
    <section aria-label="Hero" className="relative w-full">
      {/* The photograph — full-bleed, priority, one file (under 120 KB) */}
      <div className="relative h-[96px] overflow-hidden md:h-[200px] lg:h-[216px] 2xl:h-[232px]">
        <Image
          src={HERO_IMAGE_SRC}
          alt={HERO_IMAGE_ALT}
          fill
          priority
          sizes="100vw"
          quality={70}
          className="object-cover"
          style={{ objectPosition: HERO_OBJECT_POSITION }}
        />
        {/* Left-to-right forest-deep overlay with a long falloff: solid
           enough for white type on the left (0.94 → 0.72 through the text
           zone), the photograph opening gradually from 45% to clear at
           92% — no hard edge where the green ends. A second, gentle
           bottom wash grounds the band and lifts the CTA off the photo.
             These are the two gradients the design system allows. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(11,46,28,0.94) 0%, rgba(11,46,28,0.72) 45%, rgba(11,46,28,0.18) 76%, rgba(11,46,28,0) 92%), linear-gradient(180deg, rgba(11,46,28,0) 60%, rgba(11,46,28,0.42) 100%)",
          }}
          aria-hidden="true"
        />

        {/* Phones: a two-line display headline, nothing else — the
            products must still start on the first screen. The text sits
            in the shared container so it lines up with the cards.
            w-full matters: ms-container rides margin-inline:auto, and a
            flex-column parent does NOT stretch a child with auto
            cross-axis margins — without w-full the container
            shrink-wraps to the text width and centers, un-anchoring the
            headline from the logo/pills/cards rail (measured: h1 at
            x=630 vs logo at x=139 on a 1830 px viewport). */}
        <div className="absolute inset-0 flex flex-col justify-center md:hidden">
          <div className="ms-container w-full">
            <h1 className="ms-serif-display text-[18px] leading-[1.15] text-white">
              Buy Maize, Beans and Sorghum.
            </h1>
            <p className="ms-serif-display text-[18px] italic leading-[1.15] text-marigold">
              Delivered from Kampala.
            </p>
          </div>
        </div>

        {/* md+: eyebrow, display headline (30 md / 34 lg, two lines at
            most), the promise line, one gold Shop now. Nothing else.
            w-full for the same reason as the phone block above — the
            flex-column parent must stretch the container, not let the
            auto margins float the text block mid-band. */}
        <div className="absolute inset-0 hidden flex-col justify-center md:flex">
          <div className="ms-container flex w-full flex-col gap-2.5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-marigold">
              JEB Online
            </p>
            <h1 className="ms-serif-display max-w-2xl text-[30px] leading-[1.12] text-white lg:text-[34px]">
              Buy Maize, Beans and Sorghum.
              <span className="block italic text-marigold">
                Delivered from Kampala.
              </span>
            </h1>
            <p className="text-[15px] text-white">Fresh. Reliable. Affordable.</p>
            <div className="mt-1.5 flex items-center gap-6">
              <button
                type="button"
                onClick={onShop}
                className="ms-key ms-key-accent inline-flex h-10 items-center gap-2 px-5 text-[15px]"
              >
                Shop now
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
