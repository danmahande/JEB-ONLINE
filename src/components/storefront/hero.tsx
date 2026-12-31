"use client";

import Image from "next/image";

/* The hero — ONE static photograph, no carousel, no arrows, no dots.
   The owner can swap the photograph by editing the three constants
   (source, alt text, and the object-position that frames the subject)
   and replacing the file in /public/products. The copy never mentions
   the minimum order or 100 kg — the cart bar owns that message.
   Heights are restrained so the first tile row lands on the first
   screen: 120 px on phones, 240 from md, 260 from lg, 280 from 2xl.
   The trust row is retired — the utility bar carries those messages. */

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
      <div className="relative h-[120px] overflow-hidden md:h-[240px] lg:h-[260px] 2xl:h-[280px]">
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
        {/* Left-to-right forest-deep overlay: solid enough for white type
            on the left, the photograph open on the right. The one
            gradient the design system allows. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(11,46,28,0.94) 0%, rgba(11,46,28,0.72) 45%, rgba(11,46,28,0) 100%)",
          }}
          aria-hidden="true"
        />

        {/* Phones: a two-line display headline, nothing else — the
            products must still start on the first screen. The text sits
            in the shared container so it lines up with the cards. */}
        <div className="absolute inset-0 flex flex-col justify-center md:hidden">
          <div className="ms-container">
            <h1 className="ms-serif-display text-[20px] leading-[1.15] text-white">
              Buy Maize, Beans and Sorghum.
            </h1>
            <p className="ms-serif-display text-[20px] italic leading-[1.15] text-marigold">
              Delivered from Kampala.
            </p>
          </div>
        </div>

        {/* md+: eyebrow, display headline (36 md / 42 lg, two lines at
            most), the promise line, one gold Shop now. Nothing else. */}
        <div className="absolute inset-0 hidden flex-col justify-center md:flex">
          <div className="ms-container flex flex-col gap-3">
            <p className="text-sm font-semibold text-marigold">JEB ONLINE</p>
            <h1 className="ms-serif-display max-w-2xl text-[36px] leading-[1.1] text-white lg:text-[42px]">
              Buy Maize, Beans and Sorghum.
              <span className="block italic text-marigold">
                Delivered from Kampala.
              </span>
            </h1>
            <p className="text-base text-white">Fresh. Reliable. Affordable.</p>
            <div className="mt-1 flex items-center gap-6">
              <button
                type="button"
                onClick={onShop}
                className="ms-key ms-key-accent inline-flex min-h-11 items-center gap-2 px-6"
              >
                Shop now
                <svg
                  width="16"
                  height="16"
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
