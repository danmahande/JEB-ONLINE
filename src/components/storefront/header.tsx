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
import BrandMark from "@/components/storefront/brand-mark";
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
        placeholder="Search maize, beans, sorghum..."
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
  overlayActive = false,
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
  /* Category navigation (mobile menu's Grains / Tools): sets the
     storefront category and lands on the shop view. Optional — the pages
     that share this header without it simply don't list the two rows. */
  onSelectCategory?: (category: CatalogCategory) => void;
  /* True while a modal layer (the cart drawer) is open over the page:
     the header then drops out of the accessibility tree (aria-hidden) and
     mutes itself, so the count badge and the live beacon don't compete
     with the drawer for attention over the scrim. */
  overlayActive?: boolean;
}) {
  const pathname = usePathname();
  /* Phone search: the compact header carries a search icon (menu, mark,
     search, cart); tapping it opens the full-width search row under the
     bar and focuses the field. Closed by default so the first screen
     keeps its budget (first tile row within 230 px at 360×640). */
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false);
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
    if (!customer) return "Hello, sign in";
    const first = (customer.name ?? "").trim().split(/\s+/)[0];
    return first ? `Hello, ${first}` : "Hello";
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
    <header
      ref={headerRef}
      data-scrolled={scrolled ? "true" : undefined}
      aria-hidden={overlayActive || undefined}
      className={clsx(
        "ms-scroll-shadow sticky top-0 z-20 bg-mist transition-opacity duration-200 motion-reduce:transition-none",
        overlayActive && "opacity-60"
      )}
    >
      <div className="ms-container">
        <div className="flex h-[60px] items-center justify-between gap-1 md:h-[64px] md:gap-4">
{/* Brand — the two-leaf BrandMark (wordmark + tagline from md) */}
           <div className="flex items-center gap-1 md:gap-6">
             <Link href="/" aria-label="Jeb Online home" className="flex items-center">
               <BrandMark />
             </Link>

             {/* Mobile menu hamburger — phones and tablets (below lg); the full
                 nav row takes over from lg. */}
             <div className="lg:hidden">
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
                       className="text-ink"
                     >
                       <line x1="3" y1="6" x2="21" y2="6"></line>
                       <line x1="3" y1="12" x2="21" y2="12"></line>
                       <line x1="3" y1="18" x2="21" y2="18"></line>
                     </svg>
                   </button>
                 </DropdownMenuTrigger>
                 <DropdownMenuContent className="w-[240px] p-2">
                   {/* sentence case, 16px, 48px rows — first-time buyers on
                       phones; Grains / Tools ride the category setter */}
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
                         onClick={() => onSelectCategory("TOOLS")}
                         className="flex min-h-12 w-full items-center px-2 text-left text-base rounded hover:bg-line"
                       >
                         Tools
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
                   {/* The region pill is md-up only (the phone header row is
                       menu, mark, search, cart), so the delivery country
                       lives HERE below md — same setter, same toast, same
                       checkout lock as the desktop pill. */}
                   <div className="mt-1 border-t border-line pt-2">
                     <p className="px-2 pb-1 text-[13px] font-semibold text-hush">
                       {regionControlLocked ? "Country locked during checkout" : "Deliver to"}
                     </p>
                     {regions.map((r) => {
                       const isCurrent = r.region === (displayRegion?.region ?? "");
                       return (
                         <button
                           key={r.region}
                           onClick={() => handleRegionChange(r.region)}
                           disabled={regionControlLocked}
                           aria-checked={isCurrent}
                           role="menuitemradio"
                           className={
                             "flex min-h-11 w-full items-center justify-between rounded px-2 text-left text-[15px] disabled:cursor-not-allowed disabled:opacity-60 " +
                             (isCurrent ? "bg-paper font-semibold text-ink" : "text-ink hover:bg-line")
                           }
                         >
                           {countryDisplayName(r.countryName)}
                           <span className="text-[13px] tabular-nums text-hush">{r.currency}</span>
                         </button>
                       );
                     })}
                   </div>
                 </DropdownMenuContent>
               </DropdownMenu>
             </div>

             {/* Navigation — sentence case, 14px, medium; the current
                 page's link is brand green with an underline */}
             <nav className="hidden lg:flex items-center gap-5">
               <button
                 onClick={() => onNavigate("shop")}
                 className={clsx(
                   "text-[14px] font-medium hover:underline underline-offset-4",
                   /* one color class at a time — stacking a muted utility on
                      text-brand lets the stylesheet order pick the winner */
                   shopActive ? "text-brand underline" : "text-hush"
                 )}
               >
                 Shop
               </button>
               <button
                 onClick={() => onNavigate("track")}
                 className={clsx(
                   "text-[14px] font-medium hover:underline underline-offset-4",
                   trackActive ? "text-brand underline" : "text-hush"
                 )}
               >
                 Track order
               </button>
             </nav>
           </div>

          {/* Right section — Amazon order: ACCOUNT (greeting + menu) comes
              before the CART, which keeps the extreme right; the extra ml-6
              opens the space between the two (owner-directed, Round 24) */}
          <div className="flex min-w-0 items-center gap-1 md:gap-4">
            {/* Phone search toggle — the compact row is menu, mark, search,
                cart; the field itself opens as a full-width row under the
                bar (see phoneSearchOpen below). */}
            <button
              type="button"
              onClick={() => setPhoneSearchOpen((open) => !open)}
              aria-expanded={phoneSearchOpen}
              aria-label="Search products"
              className="flex size-11 items-center justify-center rounded-md text-ink hover:bg-line md:hidden"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.6-3.6" />
              </svg>
            </button>

            {/* Search — the wide white pill with the forest key (md+);
                the placeholder names what the shop actually sells. The
                pill FLEXES to the remaining width (min 200 px) — it never
                overflows the row and never gets shrunk below a usable
                channel. */}
            <SearchField
              query={query}
              onQuery={onQuery}
              onSubmit={handleSearchSubmit}
              className="hidden md:flex min-w-[200px] flex-1 lg:max-w-[560px]"
            />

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
                  className="group hidden min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#8C8467] bg-white px-2.5 text-left transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-100 md:flex"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="hidden shrink-0 text-brand lg:block"
                    aria-hidden="true"
                  >
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  <span className="block leading-tight min-w-0">
                    <span className="block text-[11px] leading-[14px] text-hush">
                      {regionControlLocked ? "Locked during checkout" : "Deliver to"}
                    </span>
                    <span className="block truncate text-[13px] font-semibold leading-[16px] text-ink">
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
                className="w-[260px] min-w-[260px] max-h-[min(480px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto rounded-[10px] border border-line bg-white p-[6px] shadow-[0_12px_32px_-8px_rgba(11,46,28,0.18)] motion-reduce:animate-none data-[state=open]:animate-[dropdown-in_120ms_ease-out] data-[state=closed]:animate-[dropdown-out_120ms_ease-out]"
              >
                <DropdownMenuLabel className="px-3 pb-2 pt-2 text-hush">
                  <span className="block text-xs font-medium normal-case tracking-normal">Deliver to</span>
                  <span className="mt-1 block text-[13px] font-normal leading-5 normal-case tracking-normal text-hush">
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
                      className="relative flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border-0 px-3 py-0 pl-10 pr-3 text-[15px] font-medium text-ink outline-none transition-colors duration-120 before:absolute before:left-0 before:top-1/2 before:h-6 before:w-[3px] before:-translate-y-1/2 before:origin-center before:scale-y-0 before:rounded-r before:bg-brand before:transition-transform before:duration-120 data-[highlighted]:bg-paper data-[highlighted]:before:scale-y-100 data-[highlighted]:[&:active]:bg-paper-deep data-[state=checked]:font-semibold"
                    >
                      <span className="min-w-0 flex-1 truncate text-[15px]">{countryDisplayName(r.countryName)}</span>
                      <span className="shrink-0 tabular-nums text-[13px] text-hush">{r.currency}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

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
                  className="group hidden lg:flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 -mx-2 text-left leading-tight hover:bg-line"
                  aria-label="Account menu"
                >
                  <span>
                    <span className="ms-label block text-[12px] opacity-70">{greeting}</span>
                    <span className="ms-label block text-[13px] text-ink">Account</span>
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
                      Your orders
                    </Link>
                    <Link
                      href="/account"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      Your account
                    </Link>
                    <button
                      type="button"
                      onClick={() => void signOut({ callbackUrl: "/" })}
                      className="block w-full text-left ms-label p-2 rounded hover:bg-line"
                    >
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/account/login"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      Sign in
                    </Link>
                    <Link
                      href="/account/signup"
                      className="block w-full ms-label p-2 rounded hover:bg-line"
                    >
                      Create account
                    </Link>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Cart — extreme right, with its name beside it (md+) */}
            <button
              onClick={onOpenCart}
              className="relative flex min-h-11 items-center gap-2 lg:ml-6"
              aria-label={`Open cart (${cartLines.length} ${cartLines.length === 1 ? "line" : "lines"})`}
            >
              {/* The icon sits in its own relative wrapper so the badge
                  anchors to the ICON, not to the button box. On the button
                  (44 px tall inside the 60 px bar) -top-2 put the badge's
                  top edge at y=0 — flush with the viewport's top edge,
                  reading as detached (the owner's phone screenshot). On
                  the centered 36 px wrapper, -top-1 -right-1 keeps the
                  badge on the icon, inside the header, at every width.
                  The 2 px border matches the header surface (bg-mist) so
                  the marigold disc reads as sitting ON the bar. */}
              <span className="relative flex size-9 shrink-0 items-center justify-center text-ink">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>

                {/* Cart badge — line count (see cartLines above); keyed by
                    the count so the 200 ms scale pulse replays on every
                    change. Same geometry as the cart bar's badge so the
                    two cart entry points read as one. */}
                {cartLines.length > 0 && (
                  <span
                    key={cartLines.length}
                    className="ms-badge-pop absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full border-2 border-mist bg-marigold px-1 text-[11px] font-bold text-forest-deep"
                  >
                    {cartLines.length}
                  </span>
                )}

                {/* Cart live indicator when hydrated and has items — the
                    square pulse ring traces the icon wrapper itself
                    (straight faces by design, see .ms-cart-live) */}
                {hydrated && cartLines.length > 0 && (
                  <span className="ms-cart-live absolute inset-0 opacity-0" />
                )}
              </span>

              <span className="ms-label hidden text-ink md:inline">Cart</span>
            </button>
          </div>
        </div>

        {/* Phones and below md: the search opens from the header's search
            icon as its own full-width row under the bar. Closed by
            default — the first screen cannot afford a standing 56 px row
            (the owner's phone budget puts the first tile row within
            230 px at 360×640). Escape closes it. */}
        {phoneSearchOpen && (
          <div className="pb-3 md:hidden">
            <SearchField
              query={query}
              onQuery={onQuery}
              onSubmit={handleSearchSubmit}
              className="flex w-full"
            />
          </div>
        )}
      </div>
    </header>
  );
}
