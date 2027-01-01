import type { Metadata, Viewport } from "next";
import { Inter, Libre_Baskerville } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { SITE_URL } from "@/lib/site";
import { SITE_NAME } from "@/lib/site-config";

// Type system: Inter carries every UI surface (owner decision, round 7).
// One serif display face — Libre Baskerville 700 plus its 700 italic — is
// added for storefront HEADLINES at 24px and larger only (hero, section
// headings, confirmation headings), via .ms-serif-display in globals.css.
// Never for body text, buttons, prices, labels or the admin. Both faces
// are self-hosted by next/font — zero runtime requests. Budget: the new
// face totals ≤90KB across every unicode-range subset (87.5KB; a browser
// on the storefront downloads the latin pair only, ~42KB). Only the
// roman 700 preloads; the italic ships preload:false to keep the first
// paint lean (it is one accent line in the hero).
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});
const baskerville = Libre_Baskerville({
  subsets: ["latin"],
  weight: "700",
  style: "normal",
  variable: "--font-display",
  display: "swap",
});
const baskervilleItalic = Libre_Baskerville({
  subsets: ["latin"],
  weight: "700",
  style: "italic",
  variable: "--font-display-italic",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${SITE_NAME} | Grains and hardware from Kampala`,
  description:
    "East African grains and hardware sold across borders. Wholesale catalog, multi-currency pricing, duties and freight calculated at checkout.",
  keywords: [
    "grains wholesale",
    "hardware export",
    "East Africa trade",
    "cross-border commerce",
  ],
  openGraph: {
    title: `${SITE_NAME} | Grains and hardware from Kampala`,
    description:
      "East African grains and hardware sold across borders. One catalog, five currencies, transparent duties and freight.",
    siteName: SITE_NAME,
    type: "website",
  },
};

/* color-scheme: light is the force-dark opt-out. Chrome on Android
   auto-darkens undeclared light pages when the phone is in dark mode —
   the owner's screenshots showed exactly that: the cream/forest storefront
   re-painted near-black with grey icons, patchy button fills and dark
   rims on the marigold keys. Declaring light keeps the designed palette
   (also declared on <html> in globals.css, belt and suspenders).
   theme-color paints the mobile browser chrome to match the cream page
   instead of leaving it grey/dark next to a light site. */
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#F5F0E5",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // schema.org Organization — site-wide identity shard for crawlers
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    description:
      "East African grains and hardware exported across the EAC and worldwide with duties, levies and freight quoted upfront.",
  };

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${baskerville.variable} ${baskervilleItalic.variable}`}
    >
      <body className="antialiased bg-background text-foreground">
        {/* Skip link for accessibility */}
        <a
          id="skip-main"
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:p-4 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
        <Toaster />
      </body>
    </html>
  );
}
