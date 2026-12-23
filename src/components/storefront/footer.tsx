"use client";

import { useState } from "react";
import Link from "next/link";
import Reveal from "@/components/storefront/reveal";
import { CHECKOUT_PAYMENT_METHODS } from "@/lib/payment-methods";
import { CONTACT_EMAIL, contactMailto } from "@/lib/site-config";

/* Footer — the ink block that lands the page. Flat and calm like the tiles
   above it: sentence case, nothing under 13px, white/70 contrast floor on
   navy (green on ink is ~2.8:1 and unreadable, so links hover WHITE, never
   green), 44px tap targets on phones.

   Round 5 corrections (owner decisions), kept short: every link and button
   here is REAL — the newsletter posts to /api/subscribe, the SHOP column
   carries only destinations the catalog actually filters, and nothing is
   invented (no certificates, address, phone, hours, fake stats, fake
   reviews). */

/* One class string for every footer link: 15px, white/80, hover/focus
   white + underline. Phones get 44px rows (min-h-11); from md the rows
   relax to py-1.5. */
const FOOTER_LINK =
  "flex min-h-11 items-center text-[15px] text-white/80 transition-colors hover:text-white hover:underline underline-offset-4 md:min-h-0 md:py-1.5";

type SubStatus =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done" }
  | { kind: "error"; message: string };

/* The newsletter — a real form with a real endpoint. States are
   machine-simple on purpose: idle → sending → done (or error). */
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
    <div className="mt-8 max-w-sm">
      <label
        htmlFor="footer-newsletter-email"
        className="block text-sm text-white/80"
      >
        Get price updates by email (optional)
      </label>
      {status.kind === "done" ? (
        <p
          className="mt-3 flex flex-wrap items-center gap-2 text-[15px] text-white"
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
        <form onSubmit={submit} noValidate className="mt-3">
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
          <p className="mt-2 text-[13px] text-white/70">
            Price updates only. No spam.
          </p>
        </form>
      )}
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
}: {
  onNavigate: (v: "shop" | "track", q?: string) => void;
}) {
  return (
    <footer
      className="mt-auto border-t border-white/10 bg-ink text-white"
      aria-label="Footer"
    >
      {/* the two zones share the storefront body's own horizontal rhythm
          (px-2 sm:px-3 — the hero and catalog wrapper), so the footer's
          left edge lines up with the tiles at every width */}
      <div className="px-2 py-12 sm:px-3 md:py-14">
        <Reveal className="grid gap-8 lg:grid-cols-12">
          {/* Left zone — brand, payments, newsletter */}
          <div className="lg:col-span-5">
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
            <NewsletterSignup />
          </div>

          {/* Right zone — three link columns. On phones Shop and Help sit
              side by side and Legal wraps as a row of inline links above
              the bottom bar, keeping the footer short. */}
          <div className="lg:col-span-7">
            <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3 md:gap-x-8">
              <nav aria-label="Shop">
                <p className="text-sm font-semibold text-white">Shop</p>
                <ul className="mt-3">
                  {(
                    [
                      ["All products", ""],
                      ["Grains", "grains"],
                      ["Hardware", "hardware"],
                    ] as const
                  ).map(([label, q]) => (
                    <li key={label}>
                      <button
                        type="button"
                        onClick={() => onNavigate("shop", q || undefined)}
                        className={FOOTER_LINK}
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Help">
                <p className="text-sm font-semibold text-white">Help</p>
                <ul className="mt-3">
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
                  <li className="mt-2 md:mt-1">
                    {/* TODO(owner): add phone / WhatsApp here when published. */}
                    <a
                      href={contactMailto}
                      className="flex min-h-11 items-center break-all text-[15px] text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white md:min-h-0 md:py-1.5"
                    >
                      Email us: {CONTACT_EMAIL}
                    </a>
                  </li>
                </ul>
              </nav>

              <nav aria-label="Legal" className="col-span-2 md:col-span-1">
                <p className="text-sm font-semibold text-white">Legal</p>
                <ul className="mt-3 flex flex-wrap gap-x-6 md:block">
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
            </div>
          </div>
        </Reveal>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-2 py-4 sm:px-3">
        <p className="text-sm text-white/70">
          © {new Date().getFullYear()} Jeb Online · Kampala, Uganda
        </p>
        <button
          type="button"
          onClick={backToTop}
          className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white/70 transition-colors hover:text-white hover:underline underline-offset-4"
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
    </footer>
  );
}
