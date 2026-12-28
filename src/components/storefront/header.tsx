"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { useCart, useRegion } from "@/lib/store";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Lock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useScrolled } from "@/hooks/use-scrolled";
import { countryDisplayName, regionDisplayName } from "@/lib/region-display";
import type { CatalogCategory } from "@/lib/catalog-category";
import type { RegionConfig } from "@/lib/types";

/* Owner-directed restoration (Round 23): the navy ticker strip above the
   bar lived here from 59c01c2 until 8477ce5 deleted it as a drive-by while
   fixing the CartDrawer. Two of its lines are owner-mandated and now LIVE:
   - SERVING: the served countries, derived from the RegionConfig rows the
     storefront already fetches from /api/fx (never a hardcoded list — a
     corridor joins the ticker the moment it joins the DB).
   - LIVE FX: 1 USD ≈ each corridor currency, from the same feed. /api/fx
     refreshes rateToUsd from open.er-api.com on a 6h TTL (src/lib/fx.ts),
     so these numbers are the real market rates the checkout charges.
   The strip collapses on scroll and carries the Kampala clock masked into
   its right edge — both verbatim from the original design. */

/* The store's single search (Option A) — PERSISTENT: always open,
   no grip button, no collapse choreography. One component, two
   mounts: inline in the header bar on md+, full-width row under
   the bar on mobile. Both share the one query state owned by the
   storefront, so typing in either filters the same rack. */
function SearchField({
  query,
  onQuery,
  onSubmit,
  className,
}: {
  query: string;
  onQuery: (q: string) => void;
  onSubmit: () => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim()) onSubmit();
      }}
      className={`ms-hsearch ${className ?? ""}`}
    >
      <span className="ms-hsearch-mark" aria-hidden="true">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.6-3.6" />
        </svg>
      </span>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") inputRef.current?.blur();
        }}
        placeholder="SEARCH CATALOG…"
        className="ms-hsearch-input"
        aria-label="Search products"
      />
      <button type="submit" className="ms-hsearch-key ms-key" aria-label="Search catalog">
        Search
      </button>
    </form>
  );
}

export default function Header({
  regions,
  onNavigate,
  onOpenCart,
  query,
  onQuery,
  onSearchSubmit,
  regionLocked = false,
  onSelectCategory,
}: {
  regions: RegionConfig[];
  onNavigate: (view: "shop" | "track") => void;
  onOpenCart: () => void;
  query: string;
  onQuery: (q: string) => void;
  onSearchSubmit?: () => void;
  /* True while the customer is in checkout: the region (and with it the
     destination country, freight and currency) is part of the order being
     placed, so the selector is locked instead of silently re-pricing a
     half-filled form. */
  regionLocked?: boolean;
  /* Category navigation (mobile menu's Grains / Hardware): sets the
     storefront category and lands on the shop view. Optional — the pages
     that share this header without it simply don't list the two rows. */
  onSelectCategory?: (category: CatalogCategory) => void;
}) {
  const pathname = usePathname();
  /* The badge counts LINES, not quantity: a grain line's qty IS kilograms
     ("50" next to one sack of rice reads as 50 items), so the honest count
     of “what is in the cart” is the number of distinct lines. */
  const cartLines = useCart((s) => s.lines);
  const region = useRegion((s) => s.region || '');
  const setRegion = useRegion((s) => s.setRegion);
  const hydrated = useRegion((s) => s.hasHydrated);
  /* The store lock is set while checkout is mounted (checkout pins its
     country) — same disabled state as the regionLocked prop, so the
     control cannot open even if this header renders outside the
     storefront view that owns the prop. */
  const regionStoreLocked = useRegion((s) => s.locked);
  const regionControlLocked = regionLocked || regionStoreLocked;
  const { toast } = useToast();

  /* Same guarded lookup as checkout: `regions` is empty until the catalog
     fetch lands — never touch regions[0].x bare. A saved region the list no
     longer serves shows the first served region while the page's fallback
     effect repairs the store. */
  const displayRegion = regions.find((r) => r.region === region) ?? regions[0];
  const currentName = displayRegion ? regionDisplayName(displayRegion) : "";

  /* Picking a DIFFERENT region re-prices the whole storefront — say so,
     once, in plain words. Re-picking the current region stays silent. */
  function handleRegionChange(code: string) {
    if (code === (displayRegion?.region ?? "")) return;
    const next = regions.find((r) => r.region === code);
    setRegion(code);
    if (next) {
      toast({
        title: "Prices updated",
        description: `Prices now in ${next.currency}. Delivery to ${countryDisplayName(
          next.countryName
        )}.`,
        variant: "success",
      });
    }
  }
  // Amazon-pattern account entry: greeting + menu need the customer session.
  // undefined = not yet fetched (render the signed-out look; the cart badge
  // waits for hydration the same way), null = confirmed anonymous.
  const [customer, setCustomer] = useState<{ name?: string | null } | null | undefined>(undefined);

  // the storefront greets its customer the way Amazon does — small hello,
  // then the account label. /api/auth/session needs no SessionProvider.
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        if (!alive) return;
        if (s?.user?.role === "customer") setCustomer(s.user);
        else setCustomer(null);
      })
      .catch(() => {
        if (alive) setCustomer(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  const greeting = (() => {
    if (!customer) return "HELLO, SIGN IN";
    const first = (customer.name ?? "").trim().split(/\s+/)[0];
    return first ? `HELLO, ${first.toUpperCase()}` : "HELLO";
  })();

  const handleSearchSubmit = () => {
    if (!query.trim()) return;
    if (onSearchSubmit) {
      onSearchSubmit();
    } else {
      onNavigate("shop");
    }
  };

  /* Current-page markers for the desktop nav. The storefront is one
     route, so "Track order" is current while ?view=track is in the URL
     (read the same way the old control did), and "Shop" is current on
     the storefront and product pages otherwise. */
  const trackActive =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("view") === "track";
  const shopActive =
    (pathname === "/" || pathname.startsWith("/p")) && !trackActive;

  const headerRef = useRef<HTMLElement>(null);
  /* Depth instead of a hairline: the shadow appears only once the page
     has moved (data-scrolled + .ms-scroll-shadow in globals.css, no
     transition under reduced motion). */
  const scrolled = useScrolled();

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    const updateHeaderHeight = () => {
      document.documentElement.style.setProperty("--header-height", `${Math.ceil(header.getBoundingClientRect().height)}px`);
    };
    updateHeaderHeight();

    const observer = new ResizeObserver(updateHeaderHeight);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <header ref={headerRef} data-scrolled={scrolled ? "true" : undefined} className="ms-scroll-shadow sticky top-0 z-20 bg-white">
      <div className="container mx-auto px-3 md:px-6">
        <div className="flex items-center justify-between gap-1 py-2">
{/* Brand */}
           <div className="flex items-center gap-1 md:gap-6">
             {/* Wordmark — 20px bold ink with the same green square the
                 footer wordmark carries, so the two ends of the page match.
                 nowrap + 18px below md: at 360 px the row cannot afford the
                 two-line wrap the old 20px wordmark took (the sticky row
                 was 72-80 px, not the 60 px the phone budget needs). */}
             <Link href="/" className="flex items-center">
               <span className="text-lg font-bold whitespace-nowrap text-ink md:text-xl">Jeb Online</span>
               <span
                 className="ml-2 inline-block h-2.5 w-2.5 bg-brand align-middle"
                 aria-hidden="true"
               />
             </Link>

             {/* Mobile menu hamburger */}
             <div className="md:hidden">
               <DropdownMenu>
                 <DropdownMenuTrigger asChild>
                   <button
                     type="button"
                     aria-label="Menu"
                     className="flex size-11 items-center justify-center rounded-md hover:bg-line"
                   >
                     <svg
                       width="24"
                       height="24"
                       viewBox="0 0 24 24"
                       fill="none"
                       stroke="currentColor"
                       strokeWidth="2"
                       strokeLinecap="round"
                       strokeLinejoin="round"
                       className="ms-label text-ink"
                     >
                       <line x1="3" y1="6" x2="21" y2="6"></line>
                       <line x1="3" y1="12" x2="21" y2="12"></line>
                       <line x1="3" y1="18" x2="21" y2="18"></line>
                     </svg>
                   </button>
                 </DropdownMenuTrigger>
                 <DropdownMenuContent className="w-[200px] p-2">
                   {/* sentence case, 16px, 48px rows — first-time buyers on
                       phones; Grains / Hardware ride the category setter */}
                   <button
                     onClick={() => onNavigate("shop")}
                     className="flex min-h-12 w-full items-center px-2 text-left text-base rounded hover:bg-line"
                   >
                     Shop
                   </button>
                   {onSelectCategory && (
                     <>
                       <button
                         onClick={() => onSelectCategory("GRAINS")}
                         className="flex min-h-12 w-full items-center px-2 text-left text-base rounded hover:bg-line"
                       >
                         Grains
                       </button>
                       <button
                         onClick={() => onSelectCategory("HARDWARE")}
                         className="flex min-h-12 w-full items-center px-2 text-left text-base rounded hover:bg-line"
                       >
                         Hardware
                       </button>
                     </>
                   )}
                   <button
                     onClick={() => onNavigate("track")}
                     className="flex min-h-12 w-full items-center px-2 text-left text-base rounded hover:bg-line"
                   >
                     Track order
                   </button>
                   <Link
                     href="/account"
                     className="flex min-h-12 w-full items-center px-2 text-base rounded hover:bg-line"
                   >
                     Account
                   </Link>
                 </DropdownMenuContent>
               </DropdownMenu>
             </div>

             {/* Navigation — sentence case, 15px, medium; the current
                 page's link is brand green with an underline */}
             <nav className="hidden md:flex items-center gap-6">
               <button
                 onClick={() => onNavigate("shop")}
                 className={clsx(
                   "text-[15px] font-medium hover:underline underline-offset-4",
                   /* one color class at a time — stacking text-slate-700 on
                      text-brand lets the stylesheet order pick the winner */
                   shopActive ? "text-brand underline" : "text-slate-700"
                 )}
               >
                 Shop
               </button>
               <button
                 onClick={() => onNavigate("track")}
                 className={clsx(
                   "text-[15px] font-medium hover:underline underline-offset-4",
                   trackActive ? "text-brand underline" : "text-slate-700"
                 )}
               >
                 Track order
               </button>
             </nav>
           </div>

          {/* Right section — Amazon order: ACCOUNT (greeting + menu) comes
              before the CART, which keeps the extreme right; the extra ml-8
              opens the space between the two (owner-directed, Round 24) */}
          <div className="flex min-w-0 items-center gap-1 md:gap-4">
            {/* Region selector — the same Radix DropdownMenu family as the
                account menu (keyboard + touch + screen reader for free). The
                trigger is a 44px two-line control — a 12px caption ("Deliver
                to", or "Locked during checkout" while checkout is open) over
                a 14px semibold "Uganda (UGX)" in title case from
                src/lib/region-display.ts ("DRC" stays "DRC") — sized for
                first-time buyers on phones. The menu is a radio group: the
                current region is aria-checked, and picking a different one
                re-prices the storefront and says so once. Locked during
                checkout (prop or store) the country + currency stay visible,
                the chevron becomes a lock, and the title names the way out. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  disabled={regionControlLocked}
                  aria-label={`Delivery country: ${currentName}`}
                  title={regionControlLocked ? "Country is locked during checkout. Go back to products to change it." : undefined}
                  aria-disabled={regionControlLocked || undefined}
                  className="group flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 -mx-2 text-left hover:bg-line disabled:cursor-not-allowed disabled:opacity-100"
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
                    className="hidden shrink-0 text-ink sm:block"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M2 12h20" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                  <span className="block leading-tight min-w-0">
                    <span className="block text-xs text-hush">
                      {regionControlLocked ? "Locked during checkout" : "Deliver to"}
                    </span>
                    <span className="block truncate text-sm font-semibold text-ink">
                      {currentName || "—"}
                    </span>
                  </span>
                  {regionControlLocked ? (
                    <Lock
                      size={14}
                      aria-hidden="true"
                      className="shrink-0 text-ink"
                    />
                  ) : (
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="shrink-0 text-ink transition-transform duration-200 group-data-[state=open]:rotate-180"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-[260px] min-w-[260px] max-h-[min(480px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto rounded-[10px] border border-line bg-white p-[6px] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] motion-reduce:animate-none data-[state=open]:animate-[dropdown-in_120ms_ease-out] data-[state=closed]:animate-[dropdown-out_120ms_ease-out]"
              >
                <DropdownMenuLabel className="px-3 pb-2 pt-2 text-hush">
                  <span className="block text-xs font-medium normal-case tracking-normal">Deliver to</span>
                  <span className="mt-1 block text-[13px] font-normal leading-5 normal-case tracking-normal text-slate-600">
                    Prices and delivery change with the country.
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="mx-0 mb-1 mt-1 bg-line" />
                <DropdownMenuRadioGroup
                  value={displayRegion?.region ?? ""}
                  onValueChange={handleRegionChange}
                >
                  {regions.map((r) => (
                    <DropdownMenuRadioItem
                      key={r.region}
                      value={r.region}
                      className="relative flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border-0 px-3 py-0 pl-10 pr-3 text-[15px] font-medium text-ink outline-none transition-colors duration-120 before:absolute before:left-0 before:top-1/2 before:h-6 before:w-[3px] before:-translate-y-1/2 before:origin-center before:scale-y-0 before:rounded-r before:bg-brand before:transition-transform before:duration-120 data-[highlighted]:bg-[#F0F7F2] data-[highlighted]:before:scale-y-100 data-[highlighted]:[&:active]:bg-[#DDEFE3] data-[state=checked]:font-semibold"
                    >
                      <span className="min-w-0 flex-1 truncate text-[15px]">{countryDisplayName(r.countryName)}</span>
                      <span className="shrink-0 tabular-nums text-[13px] text-slate-600">{r.currency}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Search — persistent white channel, inline in the bar (md+) */}
            <SearchField
              query={query}
              onQuery={onQuery}
              onSubmit={handleSearchSubmit}
              className="hidden md:flex w-[clamp(200px,20vw,320px)]"
            />

            {/* Account — Amazon-pattern entry: small greeting over the label,
                menu carries what is relevant to the session state. Round 25:
                the entry must LOOK like a control — pointer cursor, hover
                pill, and a caret that rotates while the menu is open. Radix
                stamps data-state="open" on the trigger; the caret answers
                through the group variant. Same chevron the region select
                uses, same hover family as the hamburger. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group hidden md:flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 -mx-2 text-left leading-tight hover:bg-line"
                  aria-label="Account menu"
                >
                  <span>
                    <span className="ms-label block text-caption opacity-70">{greeting}</span>
                    <span className="ms-label block">ACCOUNT</span>
                  </span>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="shrink-0 text-ink transition-transform duration-200 group-data-[state=open]:rotate-180"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[200px] p-2">
                {customer ? (
                  <>
                    <Link
                      href="/account/orders"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      YOUR ORDERS
                    </Link>
                    <Link
                      href="/account"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      YOUR ACCOUNT
                    </Link>
                    <button
                      type="button"
                      onClick={() => void signOut({ callbackUrl: "/" })}
                      className="block w-full text-left ms-label p-2 rounded hover:bg-line"
                    >
                      SIGN OUT
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/account/login"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      SIGN IN
                    </Link>
                    <Link
                      href="/account/signup"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      CREATE ACCOUNT
                    </Link>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Cart — extreme right, with its name beside it (md+) */}
            <button
              onClick={onOpenCart}
              className="relative flex min-h-11 items-center gap-2 md:ml-8"
              aria-label={`Open cart (${cartLines.length} ${cartLines.length === 1 ? "line" : "lines"})`}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>

              {/* Cart badge — line count (see cartLines above); keyed by
                  the count so the 200 ms scale pulse replays on every change */}
              {cartLines.length > 0 && (
                <span key={cartLines.length} className="ms-badge-pop absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {cartLines.length}
                </span>
              )}

              {/* Cart live indicator when hydrated and has items */}
              {hydrated && cartLines.length > 0 && (
                <span className="ms-cart-live absolute -top-1 -right-1 w-7 h-7 rounded-full opacity-0" />
              )}

              <span className="ms-label hidden md:inline">CART</span>
            </button>
          </div>
        </div>

        {/* sm to md: the same persistent search as its own full-width row.
            Hidden on phones — the 44 px field plus its padding cost 56 px
            the first screen cannot afford (the owner's phone budget puts
            the first tile row within 230 px); search lives in the header
            row from md up and as this row from sm up. */}
        <div className="hidden pb-3 sm:block md:hidden">
          <SearchField
            query={query}
            onQuery={onQuery}
            onSubmit={handleSearchSubmit}
            className="flex w-full"
          />
        </div>
      </div>
    </header>
  );
}
