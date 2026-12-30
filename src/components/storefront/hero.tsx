"use client";

import Image from "next/image";

/* The hero — ONE static photograph, no carousel, no arrows, no dots.
   The owner can swap the photograph by editing the three constants
   (source, alt text, and the object-position that frames the subject)
   and replacing the file in /public/products. The copy never mentions
   the minimum order or 100 kg — the cart bar owns that message.
   Phones: a 120 px sliver with a two-line display headline and nothing
   else, so the products still start on the first screen. */

const HERO_IMAGE_SRC = "/products/__hero.jpg";
const HERO_IMAGE_ALT = "Grain field and warehouse in Kampala";
const HERO_OBJECT_POSITION = "50% 40%";

/* Only things the site really does — no invented promises. */
const TRUST_ITEMS: { label: string; icon: React.ReactNode }[] = [
  {
    label: "See the full price before you pay",
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
  },
  {
    label: "Pay by mobile money or bank",
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="2" width="14" height="20" rx="2" />
        <path d="M12 18h.01" />
      </svg>
    ),
  },
  {
    label: "Track every order",
    icon: (
      <svg
        width="18"
        height="18"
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
];

export default function Hero({
  onShop,
}: {
  onShop: () => void;
}) {
  return (
    <section aria-label="Hero" className="relative w-full">
      {/* The photograph — full-bleed, priority, one file */}
      <div className="relative h-[120px] overflow-hidden md:h-[300px] lg:h-[340px]">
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
        {/* Left-to-right forest overlay: solid enough for white type on
            the left, the photograph open on the right. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(15,61,42,0.92) 0%, rgba(15,61,42,0.72) 45%, rgba(15,61,42,0) 100%)",
          }}
          aria-hidden="true"
        />

        {/* Phones: a two-line display headline, nothing else — the
            products must still start on the first screen. */}
        <div className="absolute inset-0 flex flex-col justify-center px-4 md:hidden">
          <h1 className="ms-serif-display text-[20px] leading-[1.15] text-white">
            Buy Maize, Beans and Sorghum.
          </h1>
          <p className="ms-serif-display text-[20px] italic leading-[1.15] text-marigold">
            Delivered from Kampala.
          </p>
        </div>

        {/* md+: the full hero — eyebrow, display headline, promise,
            Shop now, trust row. */}
        <div className="absolute inset-0 hidden flex-col justify-center gap-3 px-6 md:flex lg:px-10">
          <p className="text-sm font-semibold text-marigold">JEB ONLINE</p>
          <h1 className="ms-serif-display max-w-2xl text-[44px] leading-[1.05] text-white lg:text-[52px]">
            Buy Maize, Beans and Sorghum.
            <span className="block italic text-marigold">
              Delivered from Kampala.
            </span>
          </h1>
          <p className="text-lg text-white">Fresh. Reliable. Affordable.</p>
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
          <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            {TRUST_ITEMS.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-2 text-[15px] text-white"
              >
                <span className="text-marigold" aria-hidden="true">
                  {item.icon}
                </span>
                {item.label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
