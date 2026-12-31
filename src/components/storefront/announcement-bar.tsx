"use client";

import Link from "next/link";
import { CONTACT_PHONE, CONTACT_WHATSAPP } from "@/lib/site-config";

/* The utility bar — the slim forest strip above the sticky header, from
   sm up (hidden on phones, where every millimetre of the first screen
   belongs to the products). Left: the leaf and the owner's own wording.
   Right: help (the phone or WhatsApp number ONLY when the owner has
   configured one — otherwise a plain Contact us link; nothing is ever
   invented) and Track order with a truck icon. Keyboard focus inside
   the bar turns white (the .ms-announce rule in globals.css — the
   site-wide green outline is too faint on the forest surface). */

const LEAF_ICON = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </svg>
);

const TRUCK_ICON = (
  <svg
    width="14"
    height="14"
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
);

export default function AnnouncementBar({
  onTrack,
}: {
  /* Jump to the track-order view (the storefront passes its handler). */
  onTrack: () => void;
}) {
  const helpNumber = CONTACT_WHATSAPP || CONTACT_PHONE;
  return (
    <div className="ms-announce hidden bg-forest-deep text-white sm:block">
      <div className="mx-auto flex min-h-[36px] items-center justify-between gap-4 px-4 py-1.5 lg:px-6">
        <p className="flex items-center gap-2 text-[13px] leading-snug">
          <span className="text-marigold" aria-hidden="true">
            {LEAF_ICON}
          </span>
          Quality grains · Fair prices · Delivered in Uganda
        </p>
        <div className="flex items-center gap-4 text-[13px] leading-snug">
          <span className="hidden text-white/70 md:inline">Need help?</span>
          {helpNumber ? (
            <a
              href={
                CONTACT_WHATSAPP
                  ? `https://wa.me/${CONTACT_WHATSAPP.replace(/[^\d]/g, "")}`
                  : `tel:${CONTACT_PHONE.replace(/[^\d+]/g, "")}`
              }
              {...(CONTACT_WHATSAPP
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className="rounded font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-white"
            >
              {helpNumber}
            </a>
          ) : (
            <Link
              href="/contact"
              className="rounded font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-white"
            >
              Contact us
            </Link>
          )}
          <button
            type="button"
            onClick={onTrack}
            className="flex items-center gap-1.5 rounded font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-white"
          >
            {TRUCK_ICON}
            Track order
          </button>
        </div>
      </div>
    </div>
  );
}
