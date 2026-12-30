"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Header from "@/components/storefront/header";
import Footer from "@/components/storefront/footer";
import { useStoreChrome } from "@/hooks/use-store-chrome";
import { contactMailto, CONTACT_EMAIL } from "@/lib/site-config";

/* Round 26: a real contact page. Honesty rule (owner decision, round 5)
   applies here too — only contact channels that actually exist are shown.
   The WhatsApp button renders ONLY when NEXT_PUBLIC_WHATSAPP_NUMBER is set
   in the environment (digits in international format, no "+"); until the
   owner publishes a number the page says so plainly instead of faking it. */
const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/[^\d]/g, "");

/* ?topic=quote (the catalog's "Need a large order?" promo card links
   here): the page has no form, so the quote request renders as a short
   note at the top with a subject-prefilled email link, above the usual
   contact details. useSearchParams needs its Suspense boundary for the
   static prerender; the note is the only URL-dependent pixel on the
   page. */
function QuoteNote() {
  const params = useSearchParams();
  if (params.get("topic") !== "quote") return null;
  return (
    <div className="mb-6 max-w-2xl rounded-xl border border-brand bg-paper p-5">
      <p className="text-lg font-semibold text-ink">Request a quote</p>
      <p className="mt-2 text-[15px] leading-relaxed text-ink">
        Tell us the products, the amounts and where they should go, and we
        will reply with one full price — goods, taxes and delivery together.
      </p>
      <a
        className="ms-key mt-4 inline-flex min-h-11 items-center px-5"
        href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
          "Quote request — Jeb Online"
        )}`}
      >
        Email your quote request
      </a>
    </div>
  );
}

export default function ContactContent() {
  const chrome = useStoreChrome();
  return (
    <>
      <Header
        regions={chrome.regions}
        onNavigate={chrome.navigate}
        onOpenCart={chrome.openCart}
        query={chrome.query}
        onQuery={chrome.setQuery}
        onSearchSubmit={chrome.submitSearch}
      />
      <main className="min-h-[calc(100vh-140px)] flex flex-col">
        <div className="px-4 md:px-8 py-12 md:py-16">
          <h1 className="ms-serif-display text-3xl md:text-4xl mb-6">Contact sales</h1>
          <Suspense fallback={null}>
            <QuoteNote />
          </Suspense>
          <div className="max-w-2xl space-y-6">
            <p className="text-body leading-[24px] text-ink">
              Grain lots, hardware equipment, cross-border quotes or customs
              paperwork — the fastest answer comes by email. Orders placed on
              this site can be tracked any time with the order number.
            </p>

            <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)]">
              <p className="ms-label mb-2 text-hush">Email</p>
              <a
                className="ms-price text-lg underline decoration-line underline-offset-4 hover:decoration-brand transition-colors"
                href={contactMailto}
              >
                {CONTACT_EMAIL}
              </a>
              <p className="mt-2 text-sm text-hush">
                Trade quotes, invoices and customs documentation.
              </p>
            </div>

            {WHATSAPP_NUMBER ? (
              <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)]">
                <p className="ms-label mb-2 text-hush">WhatsApp</p>
                <a
                  className="ms-price text-lg underline decoration-line underline-offset-4 hover:decoration-brand transition-colors"
                  href={`https://wa.me/${WHATSAPP_NUMBER}`}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Chat with our sales desk
                </a>
                <p className="mt-2 text-sm text-hush">
                  Order updates and stock checks on the move.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)]">
                <p className="ms-label mb-2 text-hush">WhatsApp</p>
                <p className="text-sm leading-relaxed text-ink">
                  Not online yet — we&apos;re wiring it up. Email us in the
                  meantime and we&apos;ll reply the same business day.
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)]">
              <p className="ms-label mb-2 text-hush">Orders &amp; tracking</p>
              <a
                className="ms-price text-lg underline decoration-line underline-offset-4 hover:decoration-brand transition-colors"
                href="/?view=track"
              >
                Track an order →
              </a>
              <p className="mt-2 text-sm text-hush">
                Use your DS-order number or the TRK tracking number from your
                confirmation.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)]">
              <p className="ms-label mb-3 text-hush">The fine print</p>
              <ul className="space-y-2 text-sm">
                {(
                  [
                    ["PRIVACY POLICY", "/privacy"],
                    ["TERMS OF SERVICE", "/terms"],
                    ["SHIPPING POLICY", "/shipping"],
                  ] as const
                ).map(([label, href]) => (
                  <li key={href}>
                    <a
                      className="ms-label underline decoration-line underline-offset-4 hover:decoration-brand transition-colors"
                      href={href}
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </main>
      <Footer onNavigate={chrome.footerNavigate} />
    </>
  );
}
