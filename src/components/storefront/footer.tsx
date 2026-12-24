"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Reveal from "@/components/storefront/reveal";
import { CHECKOUT_PAYMENT_METHODS } from "@/lib/payment-methods";
import {
  BUSINESS_ADDRESS,
  BUSINESS_HOURS,
  CONTACT_EMAIL,
  CONTACT_PHONE,
  CONTACT_WHATSAPP,
  FOOTER_BG_SRC,
  SOCIAL_LINKS,
  contactMailto,
  visibleContactItems,
} from "@/lib/site-config";
import type { CatalogCategory } from "@/lib/catalog-category";

/* Footer — the ink block that lands the page. Structure follows the
   owner's reference: a slanted top edge (the section above shows through
   the wedge), a darkened photo behind the content on desktop only
   (phones on mobile data never download it), four columns with small
   green square markers, a full-width newsletter strip, and a centered
   copyright bar.

   The honesty rules stay: sentence case body text, nothing under 13px,
   nothing below text-white/70, white hover with underline, 44px tap
   targets on phones, one email link in its natural case, real payment
   chips, a real newsletter, and NOTHING invented — the phone, WhatsApp,
   address, hours and social blocks render only when the owner fills in
   the config (src/lib/site-config.ts). */

/* One class string for every footer link: 15px, white/80, hover/focus
   white + underline. Phones get 44px rows (min-h-11); from md the rows
   relax to py-1.5. */
const FOOTER_LINK =
  "flex min-h-11 items-center text-[15px] text-white/80 transition-colors hover:text-white hover:underline underline-offset-4 md:min-h-0 md:py-1.5";

/* Column heading — short uppercase label on the display face, 15px,
   semibold, 0.06em tracking, with the 10px green square before it
   (.ms-footer-heading in globals.css carries the type; it is its own
   rule because .ms-display's unlayered weight and tracking would beat
   any utility layered on top of it). */
function ColumnHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="ms-footer-heading flex items-center gap-2">
      <span className="h-2.5 w-2.5 shrink-0 bg-brand" aria-hidden="true" />
      {children}
    </p>
  );
}

/* The category links the footer offers: All products / Grains / Hardware.
   On the storefront these ride the category setter (soft navigation,
   ?cat= via replaceState); everywhere else they fall back to real
   /?cat=… routes, which mount the storefront with the filter applied. */
const CATEGORY_LINKS: {
  label: string;
  category: CatalogCategory;
  href: string;
}[] = [
  { label: "All products", category: "ALL", href: "/" },
  { label: "Grains", category: "GRAINS", href: "/?cat=grains" },
  { label: "Hardware", category: "HARDWARE", href: "/?cat=hardware" },
];

type SubStatus =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done" }
  | { kind: "error"; message: string };

/* The newsletter — a real form with a real endpoint, now as the full-width
   strip below the columns: label on the left, the form on the right
   (stacked on phones). States stay machine-simple: idle → sending → done
   (or error). */
function NewsletterSignup() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<SubStatus>({ kind: "idle" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!value) return;
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setStatus({ kind: "error", message: data.error || "Try again." });
        return;
      }
      setStatus({ kind: "done" });
      setEmail("");
    } catch {
      setStatus({ kind: "error", message: "Network error — try again." });
    }
  };

  return (
    <div className="mt-8 rounded-[12px] border border-white/10 bg-white/5 p-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
        <div className="shrink-0 md:max-w-[260px]">
          <label
            htmlFor="footer-newsletter-email"
            className="block text-[15px] text-white/80"
          >
            Get price updates by email (optional)
          </label>
          <p className="mt-1 text-[13px] text-white/70">
            Price updates only. No spam.
          </p>
        </div>
        {status.kind === "done" ? (
          <p
            className="flex flex-wrap items-center gap-2 text-[15px] text-white"
            role="status"
          >
            <span
              className="inline-flex h-6 items-center rounded-full bg-brand px-2 text-white"
              aria-hidden="true"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </span>
            You are on the list. We will send the next price update.
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="min-w-0 flex-1">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="footer-newsletter-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                /* Tailwind-only styling on a bare input — unlayered .ms-field
                   would beat these utilities and paint the field solid white
                   on the ink wall (round-5 lesson, kept). 16px text so phones
                   do not zoom on focus. flex only from sm: in the phone column
                   a bare flex-1 would set flex-basis 0 on the main axis and
                   collapse the 44px height to the text minimum. */
                className="h-11 w-full rounded-lg border border-white/30 bg-white/10 px-3 text-base text-white outline-none transition-colors placeholder:text-white/60 focus:border-white/70 disabled:opacity-50 sm:flex-1"
                disabled={status.kind === "sending"}
              />
              <button
                type="submit"
                className="h-11 rounded-lg bg-brand px-5 text-base font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
                disabled={status.kind === "sending"}
              >
                {status.kind === "sending" ? "Sending…" : "Subscribe"}
              </button>
            </div>
            {status.kind === "error" && (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {status.message}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

/* Back to top — jumps instantly under prefers-reduced-motion (the CSS
   scroll-behavior rule only covers CSS-triggered scrolls, so the media
   query is checked here too). */
function backToTop() {
  const reduce =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

export default function Footer({
  onNavigate,
  onSelectCategory,
}: {
  onNavigate: (v: "shop" | "track", q?: string) => void;
  /* Category links (All products / Grains / Hardware): the storefront
     passes its category setter; pages without it get real /?cat=… links. */
  onSelectCategory?: (category: CatalogCategory) => void;
}) {
  const contactBlocks = visibleContactItems({
    phone: CONTACT_PHONE,
    whatsapp: CONTACT_WHATSAPP,
    address: BUSINESS_ADDRESS,
    hours: BUSINESS_HOURS,
  });

  return (
    <footer
      className="ms-footer relative mt-auto bg-ink text-white"
      aria-label="Footer"
    >
      {/* Photo background, desktop only — hidden md:block, so a phone on
          mobile data never requests it. The navy gradient (95% → 85% ink)
          keeps every text color above 4.5:1 over the brightest part of
          the photo. */}
      <div className="absolute inset-0 hidden md:block" aria-hidden="true">
        <Image
          src={FOOTER_BG_SRC}
          alt=""
          fill
          loading="lazy"
          quality={55}
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/95 to-ink/85" />
      </div>

      <div className="relative">
        {/* the columns and the newsletter strip share the storefront
            body's own horizontal rhythm (px-2 sm:px-3 — the hero and
            catalog wrapper), so the footer's left edge lines up with the
            tiles at every width. Top padding adds --cut so the slanted
            edge never clips content or a focus outline. */}
        <div className="px-2 pb-12 pt-[calc(var(--cut)+48px)] sm:px-3 md:pb-14 md:pt-[calc(var(--cut)+56px)]">
          <Reveal className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4 lg:gap-x-8">
            {/* Brand column — wordmark, blurb, social (when the owner adds
                it), payment chips. Phones: full width. */}
            <div className="col-span-2 lg:col-span-1">
              <p className="text-2xl font-bold text-white">
                Jeb Online
                <span
                  className="ml-2 inline-block h-2.5 w-2.5 bg-brand align-middle"
                  aria-hidden="true"
                />
              </p>
              <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-white/80">
                Grains and hardware from Kampala, delivered across East Africa.
                You see the full price, including taxes and delivery, before you
                pay.
              </p>
              {SOCIAL_LINKS.length > 0 && (
                <ul className="mt-6 flex flex-wrap gap-3">
                  {SOCIAL_LINKS.map((social) => (
                    <li key={`${social.label}:${social.href}`}>
                      <a
                        href={social.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        className="flex size-11 items-center justify-center border border-white/40 text-white transition-colors hover:border-white hover:bg-white/10"
                      >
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
                          <path d="M7 17 17 7" />
                          <path d="M9 7h8v8" />
                        </svg>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-6">
                <p className="text-sm text-white/70">You can pay with</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {CHECKOUT_PAYMENT_METHODS.map((m) => (
                    <li
                      key={m.key}
                      className="rounded-full border border-white/25 px-3 py-1 text-sm text-white/85"
                    >
                      {m.label}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Quick links */}
            <nav aria-label="Quick links">
              <ColumnHeading>Quick links</ColumnHeading>
              <ul className="mt-3">
                {CATEGORY_LINKS.map(({ label, category, href }) => (
                  <li key={label}>
                    {onSelectCategory ? (
                      <button
                        type="button"
                        onClick={() => onSelectCategory(category)}
                        className={FOOTER_LINK}
                      >
                        {label}
                      </button>
                    ) : (
                      <Link href={href} className={FOOTER_LINK}>
                        {label}
                      </Link>
                    )}
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate("track")}
                    className={FOOTER_LINK}
                  >
                    Track your order
                  </button>
                </li>
                <li>
                  {/* On the shop view the band exists and the anchor
                      scrolls to it; from another view, switch to shop
                      first and scroll once it mounts (double rAF waits
                      out the view switch). */}
                  <a
                    href="#how-it-works"
                    onClick={(e) => {
                      if (document.getElementById("how-it-works")) return;
                      e.preventDefault();
                      onNavigate("shop");
                      requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                          document
                            .getElementById("how-it-works")
                            ?.scrollIntoView();
                        });
                      });
                    }}
                    className={FOOTER_LINK}
                  >
                    How buying works
                  </a>
                </li>
                <li>
                  <Link href="/contact" className={FOOTER_LINK}>
                    Contact us
                  </Link>
                </li>
              </ul>
            </nav>

            {/* Contact — the email block always; phone, WhatsApp, address
                and hours only once the owner fills them in. Every block
                carries the small green square above it. */}
            <nav aria-label="Contact">
              <ColumnHeading>Contact</ColumnHeading>
              <ul className="mt-3 space-y-4">
                {contactBlocks.map((block) => (
                  <li key={block.kind}>
                    <span
                      className="mb-2 block h-2.5 w-2.5 bg-brand"
                      aria-hidden="true"
                    />
                    {block.kind === "email" && (
                      <a
                        href={contactMailto}
                        className="flex min-h-11 items-center break-all text-[15px] text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white md:min-h-0 md:py-1.5"
                      >
                        Email us: {CONTACT_EMAIL}
                      </a>
                    )}
                    {block.kind === "phone" && (
                      <a
                        href={`tel:${block.value.replace(/[^\d+]/g, "")}`}
                        className={FOOTER_LINK}
                      >
                        Call us: {block.value}
                      </a>
                    )}
                    {block.kind === "whatsapp" && (
                      <a
                        href={`https://wa.me/${block.value.replace(/[^\d]/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={FOOTER_LINK}
                      >
                        WhatsApp: {block.value}
                      </a>
                    )}
                    {block.kind === "address" && (
                      <p className="py-1.5 text-[15px] leading-relaxed text-white/80">
                        {block.value}
                      </p>
                    )}
                    {block.kind === "hours" && (
                      <div className="py-1.5">
                        {block.rows.map((row) => (
                          <p
                            key={`${row.label}:${row.value}`}
                            className="text-[15px] leading-relaxed text-white/80"
                          >
                            {row.label}: {row.value}
                          </p>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </nav>

            {/* Legal — a wrapping row of inline links on phones, a column
                from lg. */}
            <nav aria-label="Legal" className="col-span-2 lg:col-span-1">
              <ColumnHeading>Legal</ColumnHeading>
              <ul className="mt-3 flex flex-wrap gap-x-6 lg:block">
                {(
                  [
                    ["Privacy policy", "/privacy"],
                    ["Terms of service", "/terms"],
                    ["Shipping policy", "/shipping"],
                  ] as const
                ).map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} className={FOOTER_LINK}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Reveal>

          <NewsletterSignup />
        </div>

        {/* Bottom bar — thin divider, centered copyright, Back to top at
            the right on desktop and under it on phones. */}
        <div className="grid justify-items-center gap-3 border-t border-white/10 px-2 py-4 sm:px-3 md:grid-cols-[1fr_auto_1fr] md:items-center md:justify-items-stretch">
          <p className="text-sm text-white/70 md:col-start-2 md:text-center">
            © {new Date().getFullYear()} Jeb Online · Kampala, Uganda
          </p>
          <button
            type="button"
            onClick={backToTop}
            className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white/70 transition-colors hover:text-white hover:underline underline-offset-4 md:col-start-3 md:justify-self-end"
          >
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
              <path d="M12 19V5" />
              <path d="M5 12l7-7 7 7" />
            </svg>
            Back to top
          </button>
        </div>
      </div>
    </footer>
  );
}
