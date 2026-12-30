"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useCart, useRegion } from "@/lib/store";
import { useCatalog } from "@/hooks/use-catalog";
import { useToast } from "@/hooks/use-toast";
import { reconcileCartLines, shouldReconcileCart } from "@/lib/variants";
import Header from "@/components/storefront/header";
import Hero from "@/components/storefront/hero";
import ProductGrid from "@/components/storefront/product-grid";
import AnnouncementBar from "@/components/storefront/announcement-bar";
import { CartDrawer } from "@/components/storefront/cart-drawer";
import CartBar from "@/components/storefront/cart-bar";
import HelpPill from "@/components/storefront/help-pill";
import Checkout from "@/components/storefront/checkout";
import Confirmation, {
  OrderNotFoundPanel,
} from "@/components/storefront/confirmation";
import TrackOrder from "@/components/storefront/track-order";
import Reveal from "@/components/storefront/reveal";
import Footer from "@/components/storefront/footer";
import ErrorBoundary from "@/components/error-boundary";
import { loadLastOrder, saveLastOrder } from "@/lib/last-order";
import { MINIMUM_ORDER_WEIGHT_KG } from "@/lib/format";
import {
  categoryFromParam,
  categoryToParam,
  type CatalogCategory,
} from "@/lib/catalog-category";
import type { PlacedOrder } from "@/lib/types";

type View = "shop" | "checkout" | "confirmation" | "track";

/* Reviews stay hidden until real, permissioned customer reviews exist. */
const REVIEWS: { quote: string; author: string; company: string }[] = [];

/* The four buying steps in plain words for first-time buyers. Step 1's
   minimum weight rides MINIMUM_ORDER_WEIGHT_KG (src/lib/format.ts) — the
   shared constant, never a hard-coded 100, so the copy cannot drift from
   the rule the cart bar enforces. */
const STEPS: { title: string; body: string }[] = [
  {
    title: "Choose your grain",
    body: `Pick what you need and type the kilograms. The smallest order is ${MINIMUM_ORDER_WEIGHT_KG} kg in total.`,
  },
  {
    title: "Enter your details",
    body: "Tell us your name, phone number and where the goods should go. Choose a bus company if one runs to your town.",
  },
  {
    title: "Pay the full amount",
    body: "Pay by MTN MoMo, Airtel Money, M-Pesa or bank transfer. You see goods, taxes and delivery before you pay.",
  },
  {
    title: "We deliver",
    body: "We send your order from Kampala once your payment arrives. Follow it any time with your order number.",
  },
];

// Custom hook for managing view state with URL sync
function useViewState() {
  const readView = (): View => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("view");
    if (v === "track" || v === "checkout" || v === "confirmation") {
      return v as View;
    }
    return "shop";
  };

  const [view, setView] = useState<View>(() => {
    if (typeof window !== 'undefined') {
      return readView();
    }
    return "shop";
  });

  const updateView = useCallback((newView: View) => {
    setView(newView);

    // Update URL WITHOUT page refresh. pushState, not replaceState: the
    // browser Back button must walk the customer back through the store
    // (checkout -> shop) instead of out of the site entirely.
    const params = new URLSearchParams(window.location.search);
    params.set("view", newView);
    window.history.pushState({}, "", `?${params.toString()}`);
  }, []);

  // Back/Forward rewrite the URL behind React's back — re-sync the rendered
  // view from it. (The search query needs no popstate sync: popstate never
  // reloads the document, so the in-memory query already matches.)
  useEffect(() => {
    const onPopState = () => setView(readView());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return [view, updateView] as const;
}

// Custom hook for search query management
function useSearchQuery() {
  const [query, setQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("q");
      if (q) return q;
    }
    return "";
  });

  const updateQuery = useCallback((newQuery: string) => {
    setQuery(newQuery);
    
    // Update URL without page refresh
    const params = new URLSearchParams(window.location.search);
    if (newQuery) {
      params.set("q", newQuery);
    } else {
      params.delete("q");
    }
    window.history.replaceState({}, "", `?${params.toString()}`);
  }, []);

  return [query, updateQuery] as const;
}

// Custom hook for the category (?cat=) — the URL's second filter. Every
// change is a replaceState: switching racks must not litter the Back
// button's history with every tab tap.
function useCategoryParam() {
  const [category, setCategory] = useState<CatalogCategory>(() => {
    if (typeof window !== "undefined") {
      return categoryFromParam(
        new URLSearchParams(window.location.search).get("cat")
      );
    }
    return "ALL";
  });

  const updateCategory = useCallback((next: CatalogCategory) => {
    setCategory(next);
    const params = new URLSearchParams(window.location.search);
    const param = categoryToParam(next);
    if (param) {
      params.set("cat", param);
    } else {
      params.delete("cat");
    }
    window.history.replaceState(
      {},
      "",
      params.toString() ? `?${params.toString()}` : window.location.pathname
    );
  }, []);

  return [category, updateCategory] as const;
}

/* The category navigation lives in ProductGrid now — one row of pills
   with the sort control, on the page background (sticky under the
   header from md). This page still owns the category value (?cat=)
   and passes it down, exactly as before. */

export default function Storefront() {
  const { products, regions, loading, error, retry } = useCatalog();
  const cartLines = useCart((s) => s.lines);
  // True only once the persisted cart (meridian-cart in localStorage) has
  // been read — flipped by the root effect below, same as the region store.
  // The reconcile effect must not judge saved lines before this is true.
  const cartHydrated = useCart((s) => s.hasHydrated);
  const region = useRegion((s) => s.region);
  const setRegion = useRegion((s) => s.setRegion);
  const cartWeightKg = cartLines.reduce(
    (total, line) => total + line.weightKg * line.qty,
    0
  );

  const [view, setView] = useViewState();
  const [query, setQuery] = useSearchQuery();
  const [category, setCategory] = useCategoryParam();
  
  const [cartOpen, setCartOpen] = useState(false);
  const { toast } = useToast();
  const reconciledCatalogLoad = useRef(false);

  // The confirmation must survive a refresh: the placed order is written to
  // sessionStorage ("jeb-last-order") when it happens, and read back HERE —
  // in the state initialiser, so the restored confirmation paints on the
  // first client render instead of flashing the "not found" panel first.
  // loadLastOrder is guarded (null on the server, in private mode, and for
  // corrupt records) — the fallback panel still renders when nothing usable
  // is stored.
  const [placed, setPlaced] = useState<PlacedOrder | null>(() =>
    loadLastOrder<PlacedOrder>()
  );

  // Hydration management
  useEffect(() => {
    useCart.setState({ hasHydrated: true });
    useRegion.setState({ hasHydrated: true });
  }, []);

  // A saved region the catalog no longer serves (stale localStorage, a
  // removed corridor) must not strand the storefront on a region with no
  // prices: once the list lands, keep the saved code when it is still
  // served, otherwise fall back to UG (the shop's home market) or the
  // first served region. Writes only through the zustand setter (no
  // setState-in-effect) and guards on the mismatch, so it cannot loop.
  // While checkout is open the region is locked (checkout pins its own
  // country) — this repair waits until checkout unmounts and unlocks.
  const regionLocked = useRegion((s) => s.locked);
  useEffect(() => {
    if (regionLocked) return;
    if (regions.length === 0) return;
    if (regions.some((r) => r.region === region)) return;
    const fallback = regions.some((r) => r.region === "UG")
      ? "UG"
      : regions[0].region;
    setRegion(fallback);
  }, [regions, region, setRegion, regionLocked]);

  // Reconcile persisted cart lines against one completed live catalog load.
  // Compare before setState to prevent an infinite cart -> effect -> cart loop.
  useEffect(() => {
    // A new fetch is in flight — the next completed load must be allowed to
    // reconcile again, so clear the once-guard now.
    if (loading) {
      reconciledCatalogLoad.current = false;
      return;
    }
    // Failed load, empty-success catalog (a transient failure must never
    // read as "every product is gone"), cart not yet read from storage, or
    // an already-reconciled load: WAIT. Do not mark the load as reconciled —
    // a later good load (retry, refetch, hydration flip) still gets its turn.
    if (
      !shouldReconcileCart({
        loading,
        error,
        productCount: products.length,
        hasHydrated: cartHydrated,
        alreadyReconciled: reconciledCatalogLoad.current,
      })
    ) {
      return;
    }
    reconciledCatalogLoad.current = true;

    const updates = reconcileCartLines(cartLines, products);
    if (!updates.changed) return;
    useCart.setState({ lines: updates.lines });
    toast({
      title: "Cart updated",
      description: "Unavailable items were removed and live prices or stock were applied.",
    });
  }, [cartLines, loading, error, products, toast, cartHydrated]);

  // `?cart=1` opens the drawer on arrival. The pages that are not the
  // storefront (privacy, terms, shipping, contact) render the same header, so
  // their cart button deep-links here instead of doing nothing.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("cart") !== "1") return;
    setCartOpen(true);
    params.delete("cart");
    window.history.replaceState(
      {},
      "",
      params.toString() ? `?${params.toString()}` : window.location.pathname
    );
  }, []);

  // Scroll to top utility function
  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goShop = useCallback(() => {
    setView("shop");
    scrollToTop();
  }, [setView, scrollToTop]);

  const goTrack = useCallback(() => {
    setView("track");
    scrollToTop();
  }, [setView, scrollToTop]);

  /* Footer SHOP links: category queries ride the same ?q= filter the
     search bar uses — GRAINS lands on the grains rack, not a lie. */
  const goShopQuery = useCallback(
    (q?: string) => {
      setView("shop");
      if (q) {
        setQuery(q);
        document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
      } else {
        scrollToTop();
      }
    },
    [setView, setQuery, scrollToTop]
  );

  /* Category navigation (the strip's tabs from the footer and the mobile
     menu): set the category — never the search box — and land on the shop
     view. Grains / Hardware scroll down to the rack; All products returns
     to the top. A category click must not add a history entry, and
     setView pushes one even for a no-op "shop" → "shop", so it only runs
     when the view actually has to change. */
  const goShopCategory = useCallback(
    (next: CatalogCategory) => {
      if (view !== "shop") setView("shop");
      setCategory(next);
      const scrollToCatalog = () =>
        document
          .getElementById("catalog")
          ?.scrollIntoView({ behavior: "smooth" });
      if (next === "ALL") {
        scrollToTop();
        return;
      }
      if (document.getElementById("catalog")) {
        scrollToCatalog();
        return;
      }
      // coming from another view — wait out the switch, then scroll
      requestAnimationFrame(() => {
        requestAnimationFrame(scrollToCatalog);
      });
    },
    [view, setView, setCategory, scrollToTop]
  );

  // Header search submit: the header has no seat over the catalog — scroll
  // down to the rack so the query's effect is visible (same as the hero).
  const scrollToCatalog = useCallback(() => {
    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
  }, []);

  // Error boundary fallback component
  if (error) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header
          regions={regions}
          onNavigate={(v) => (v === "shop" ? goShop() : goTrack())}
          onOpenCart={() => setCartOpen(true)}
          query={query}
          onQuery={setQuery}
          onSearchSubmit={scrollToCatalog}
          regionLocked={false}
        />
        <main className="flex-1 flex flex-col items-center justify-center p-8">
          <div className="text-center">
            <h2 className="text-xl font-bold mb-4">Something went wrong</h2>
            <p className="mb-4">{typeof error === 'string' ? error : 'An error occurred'}</p>
            <button 
              onClick={retry}
              className="ms-key min-h-11 px-6"
            >
              Try again
            </button>
          </div>
        </main>
        <Footer
          onNavigate={(v, q) => (v === "shop" ? goShopQuery(q) : goTrack())}
        />
      </div>
    );
  }

  return (
    <div className="ms-root min-h-screen flex flex-col">
      {/* The slim announcement bar — every view except checkout, where
          distractions are removed. It scrolls away; only the header
          sticks. */}
      {view !== "checkout" && <AnnouncementBar onTrack={goTrack} />}
      <Header
        regions={regions}
        onNavigate={(v) => (v === "shop" ? goShop() : goTrack())}
        onOpenCart={() => setCartOpen(true)}
        query={query}
        onQuery={setQuery}
        onSearchSubmit={scrollToCatalog}
        regionLocked={view === "checkout"}
        onSelectCategory={goShopCategory}
      />

      <ErrorBoundary>
        <main className="flex-1 flex flex-col">
          {/* keyed by view — remounts replay the soft fade-rise on every switch */}
          <div key={view} className="ms-view-in flex-1 flex flex-col">
            {view === "shop" && (
              <>
                <Hero
                  onShop={() => {
                    const catalogElement = document.getElementById("catalog");
                    if (catalogElement) {
                      catalogElement.scrollIntoView({ behavior: "smooth" });
                    }
                  }}
                />
                <ProductGrid
                  products={products}
                  regions={regions}
                  region={region}
                  loading={loading}
                  error={error}
                  onRetry={retry}
                  query={query}
                  onClearQuery={() => setQuery("")}
                  category={category}
                  onCategoryChange={setCategory}
                />
                {/* How buying works — four plain steps for first-time
                  buyers: serif heading with the leaf accent, sand step
                  cards, brand number chips. The wrapper uses the product
                  grid's own horizontal padding (px-3) so left edges line
                  up with the tiles. The EAC customs fact-check that used
                  to live in the plaque copy moved to
                  docs/eac-customs-facts.md. */}
                <section
                  id="how-it-works"
                  className="border-t border-line bg-mist py-12 md:py-16"
                  aria-label="How buying works"
                >
                  <div className="px-3">
                    <Reveal>
                      <h2 className="ms-serif-display flex items-center gap-2.5 text-[28px] leading-tight text-ink">
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="shrink-0 text-brand"
                          aria-hidden="true"
                        >
                          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
                          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
                        </svg>
                        How buying works
                      </h2>
                      <p className="mt-2 text-base text-hush">
                        Four simple steps. You see the full price before you pay.
                      </p>
                      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {STEPS.map((step, i) => (
                          <div
                            key={step.title}
                            className="rounded-xl border border-line bg-paper p-5 transition-colors duration-150 hover:border-[#8C8467] focus-within:border-[#8C8467]"
                          >
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-base font-bold text-white"
                              aria-hidden="true"
                            >
                              {i + 1}
                            </span>
                            <h3 className="mt-4 text-[17px] font-semibold text-ink">
                              {step.title}
                            </h3>
                            <p className="mt-2 text-[15px] leading-[1.5] text-hush">
                              {step.body}
                            </p>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={goTrack}
                        className="mt-6 inline-flex min-h-11 items-center text-[15px] font-semibold text-brand underline-offset-4 hover:underline"
                      >
                        Track an order
                      </button>
                    </Reveal>

                    {REVIEWS.length > 0 && (
                      <div className="mt-12">
                        <h2 className="text-2xl font-semibold text-ink md:text-[28px]">
                          What customers say
                        </h2>
                        <div className="mt-6 grid gap-4 md:grid-cols-2">
                          {REVIEWS.map((r) => (
                            <figure
                              key={r.author}
                              className="rounded-xl border border-line bg-white p-5"
                            >
                              <blockquote className="text-base text-ink">
                                &ldquo;{r.quote}&rdquo;
                              </blockquote>
                              <figcaption className="mt-4">
                                <p className="text-sm font-semibold text-ink">
                                  {r.author}
                                </p>
                                <p className="text-sm text-hush">
                                  {r.company}
                                </p>
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}

            {view === "checkout" && (
              <Checkout
                regions={regions}
                onPlaced={(o) => {
                  setPlaced(o);
                  saveLastOrder(o);
                  setView("confirmation");
                  scrollToTop();
                }}
                onBack={goShop}
              />
            )}

            {view === "confirmation" &&
              (placed ? (
                <Confirmation
                  order={placed}
                  regions={regions}
                  onContinue={goShop}
                  onTrack={goTrack}
                />
              ) : (
                <OrderNotFoundPanel onContinue={goShop} onTrack={goTrack} />
              ))}

            {view === "track" && <TrackOrder />}
          </div>
        </main>
      </ErrorBoundary>

      <Footer
        onNavigate={(v, q) => (v === "shop" ? goShopQuery(q) : goTrack())}
        onSelectCategory={goShopCategory}
      />

      {view !== "checkout" && <HelpPill raised={view === "shop"} />}

      {view === "shop" && (
        <CartBar
          regions={regions}
          region={region}
          onCheckout={() => {
            if (cartWeightKg < MINIMUM_ORDER_WEIGHT_KG) return;
            setView("checkout");
            scrollToTop();
          }}
        />
      )}
      <CartDrawer
        open={cartOpen}
        regions={regions}
        region={region}
        onOpenChange={setCartOpen}
        onCheckout={() => {
          if (cartWeightKg < MINIMUM_ORDER_WEIGHT_KG) return;
          setCartOpen(false);
          setView("checkout");
          scrollToTop();
        }}
      />
    </div>
  );
}
