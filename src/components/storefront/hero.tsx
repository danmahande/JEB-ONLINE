"use client";

import Image from "next/image";

/* The hero — ONE static photograph, no carousel, no arrows, no dots.
   The owner can swap the photograph by editing the three constants
   (source, alt text, and the object-position that frames the subject)
   and replacing the file in /public/products. The copy never mentions
   the minimum order or 100 kg — the cart bar owns that message. No
   phone numbers, no ratings, no badge claims — the three trust items
   are facts (grading, delivery reach, payment methods).

   Composition (owner mockup, 2027-01): the grain-hands photograph with
   the hands pouring grain clear on the right, a left-to-right forest
   scrim (#0F3D2A → #173D2B) carrying a left-aligned copy stack — gold
   eyebrow, serif headline with the marigold italic accent, one promise
   line, the gold Shop now key, and the three trust items along the
   bottom. The source photo is pre-cropped to a 1920x784 band with the
   cupped hands at ~70% of its width, so the subject lands right of the
   text at every breakpoint; object-position 42% keeps the hands inside
   the visible band from the 390px phone to the 1830px desktop.

   Heights stay disciplined: 96 px on phones — the eyebrow, the wrapped
   two-line headline and the italic fit the V3 band and keep the first
   tile row inside the owner's 230 px first-screen budget — 216 from
   md, 224 from lg, 240 from 2xl (mockup budget: 230–340 desktop max),
   so the catalog starts immediately. */

const HERO_IMAGE_SRC = "/products/__hero.jpg";
const HERO_IMAGE_ALT = "Farmer pouring freshly harvested grain from cupped hands";
const HERO_OBJECT_POSITION = "50% 42%";

/* The three trust items — factual, no invented claims. Icons are 16 px
   lucide outlines in marigold; the labels carry the meaning (aria). */
const TRUST_ITEMS: { label: string; icon: React.ReactNode }[] = [
  {
    label: "Verified Quality",
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    label: "Kampala to Your District",
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M1 3h15v13H1z" />
        <path d="M16 8h4l3 3v5h-7V8z" />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
      </svg>
    ),
  },
  {
    label: "Secure Mobile Money",
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1 1 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

export default function Hero({
  onShop,
}: {
  onShop: () => void;
}) {
  return (
    <section aria-label="Hero" className="ms-hero relative w-full">
      {/* The photograph — full-bleed, priority, one file (under 120 KB) */}
      <div className="relative h-[96px] overflow-hidden md:h-[216px] lg:h-[224px] 2xl:h-[240px]">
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
        {/* The scrim — one class, three tuned bands (.ms-hero-scrim in
            globals.css): the phone band holds the dark green almost to
            70% (the wrapped headline and the italic stay over it), md
            holds ~0.9 through the copy stack plus the icon-less trust
            row, lg+ clears sooner (the stack and its trust row sit
            well inside the left half). The class also carries the
            gentle bottom wash that grounds the band. */}
        <div className="ms-hero-scrim absolute inset-0" aria-hidden="true" />

        {/* Phones: the gold eyebrow and the display headline wrapped to
            two short lines, then the italic accent — tightly framed so
            the products still start on the first screen. The lines stay
            under ~45% of the band and the italic (19 px bold = large
            text) under ~70%, both inside the phone scrim’s dark zone —
            measured, not guessed (the single-line 18 px headline used
            to end at 81% over the bright grain at 1.4:1). The text sits
            in the shared container so it lines up with the cards.
            w-full matters: ms-container rides margin-inline:auto, and a
            flex-column parent does NOT stretch a child with auto
            cross-axis margins — without w-full the container
            shrink-wraps to the text width and centers, un-anchoring the
            headline from the logo/pills/cards rail. */}
        <div className="absolute inset-0 flex flex-col justify-center md:hidden">
          <div className="ms-container w-full">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-marigold">
              JEB Online
            </p>
            <h1 className="ms-serif-display mt-1 text-[18px] leading-[1.15] text-white">
              Buy Maize, Beans
              <span className="block">and Sorghum.</span>
            </h1>
            <p className="ms-serif-display text-[19px] italic leading-[1.2] text-marigold">
              Delivered from Kampala.
            </p>
          </div>
        </div>

        {/* md+: the mockup's copy stack — eyebrow, display headline
            (30 md / 34 lg, two lines at most), the promise line, one
            gold Shop now (h-11, a real 44 px target), and the three
            trust items. w-full for the same reason as the phone block
            above — the flex-column parent must stretch the container,
            not let the auto margins float the text block mid-band. */}
        <div className="absolute inset-0 hidden flex-col justify-center md:flex">
          <div className="ms-container flex w-full flex-col gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-marigold">
              JEB Online
            </p>
            <h1 className="ms-serif-display max-w-2xl text-[30px] leading-[1.12] text-white lg:text-[34px]">
              Buy Maize, Beans and Sorghum.
              <span className="block italic text-marigold">
                Delivered from Kampala.
              </span>
            </h1>
            <p className="text-[15px] leading-snug text-white">Fresh. Reliable. Affordable.</p>
            <div className="mt-1 flex items-center gap-6">
              <button
                type="button"
                onClick={onShop}
                className="ms-key ms-key-accent inline-flex h-11 items-center gap-2 px-5 text-[15px]"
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
            {/* The three trust items — one quiet row along the band's
                baseline. The marigold icons join from lg: below that the
                row runs to ~64% of a 768 px band and needs every pixel
                of scrim under the labels; at lg+ the whole row sits
                inside the left half with the icons to spare. */}
            <ul className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 lg:gap-x-6">
              {TRUST_ITEMS.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center gap-1.5 text-[13px] font-medium text-white"
                >
                  <span className="hidden shrink-0 text-marigold lg:inline-flex">
                    {item.icon}
                  </span>
                  {item.label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
