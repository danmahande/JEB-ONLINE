"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import type { Product, RegionConfig } from "@/lib/types";
import { fmt, lineTotalUsd } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useCart, useRegion } from "@/lib/store";
import { useScrolled } from "@/hooks/use-scrolled";
import { pluralizeUnit } from "@/lib/units";
import { SORT_OPTIONS, sortProducts, type CatalogSortKey } from "@/lib/catalog-sort";
import type { CatalogCategory } from "@/lib/catalog-category";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  buildGrainCartLine,
  defaultProductVariant,
  grainStockLimit,
  productPricePerKg,
  storedWeightKg,
} from "@/lib/variants";
import TileQuantity from "@/components/storefront/tile-quantity";

/* Stock pill — the owner switch. Set to false to hide the In stock /
   Low stock pill on every tile (e.g. before a stock-taking).
   "Low stock" reads the product's OWN minStock level (stocking units:
   bags for grain, pieces for hardware); LOW_STOCK_UNITS is only the
   fallback for products whose minStock is missing or zero. */
const SHOW_STOCK_PILL = true;
const LOW_STOCK_UNITS = 10;

/* Category pill icons — the catalog's two racks plus the all-products
   grid. 16px, currentColor, decorative (the label carries the name). */
function CategoryIcon({ kind }: { kind: "all" | "grains" | "hardware" }) {
  if (kind === "grains") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="M2 22 16 8" />
        <path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
        <path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
        <path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
        <path d="M19 2v2" />
      </svg>
    );
  }
  if (kind === "hardware") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="m15 12-8.37 8.37a2.12 2.12 0 1 1-3-3L12 9" />
        <path d="m18 15 4-4" />
        <path d="m21.5 11.5-1.91 1.91a2.12 2.12 0 1 1-3-3L18.5 8.5" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </svg>
  );
}

function ProductSkeleton({ index }: { index: number }) {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(11,46,28,0.06)] animate-pulse"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <div className="aspect-[4/3] max-h-[118px] bg-paper sm:max-h-[180px]" />
      <div className="flex flex-col gap-2 p-3 max-[340px]:p-2">
        <div className="h-5 rounded bg-paper-deep" />
        <div className="h-4 w-2/3 rounded bg-paper-deep" />
        <div className="mt-auto h-11 rounded-[10px] bg-paper-deep" />
      </div>
    </div>
  );
}

/* The category pills — one row on the page background. Counts come from
   the loaded products; no counts until the feed lands ("Grains 0" would
   be a lie). Same tablist roles and ?cat= behavior the strip always had.
   Icons: a grid for all products, wheat for grains, a hammer for
   hardware. Sand (paper) at rest, forest fill when active. */
const CATEGORY_TABS: {
  key: CatalogCategory;
  label: string;
  icon: "all" | "grains" | "hardware";
}[] = [
  { key: "ALL", label: "All products", icon: "all" },
  { key: "GRAINS", label: "Grains", icon: "grains" },
  { key: "HARDWARE", label: "Hardware", icon: "hardware" },
];

export default function ProductGrid({
  products,
  regions,
  region,
  loading,
  error,
  onRetry,
  query,
  onClearQuery,
  category,
  onCategoryChange,
}: {
  products: Product[];
  regions: RegionConfig[];
  region: string;
  loading: boolean;
  /** catalog feed failure — renders the warehouse-unreachable state, never
      the "no products match" search-empty panel */
  error?: string | null;
  onRetry?: () => void;
  query: string;
  onClearQuery: () => void;
  /** the category the pills row and this grid share — owned by the
      storefront page (and the ?cat= URL parameter), not local state */
  category: CatalogCategory;
  onCategoryChange: (category: CatalogCategory) => void;
}) {
  const [sortKey, setSortKey] = useState<CatalogSortKey>("featured");
  const [notifyOpen, setNotifyOpen] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyDone, setNotifyDone] = useState<Set<string>>(new Set());
  // product currently POSTing its restock alert + the last inline failure,
  // so a rejected signup stays open with the reason instead of silently dying
  const [notifyBusy, setNotifyBusy] = useState<string | null>(null);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const { toast } = useToast();
  const active = regions.find((r) => r.region === region);
  const regionHasHydrated = useRegion((s) => s.hasHydrated);
  const cartLines = useCart((s) => s.lines);
  const setLine = useCart((s) => s.setLine);
  /* the sticky pills row earns the same scroll shadow as the header */
  const scrolled = useScrolled();
  /* one ref map for every tile's amount box, so a tile's remove button
     can hand focus back to its own box (no hooks inside the map) */
  const amountInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const q = query.trim().toLowerCase();
  /* Filter (category + search), then sort — sortProducts keeps grains
     before hardware in every order and compares prices only inside a
     rack (grain is per kg, hardware per piece). */
  const filtered = sortProducts(
    products.filter((p) => {
      if (category !== "ALL" && p.category !== category) return false;
      if (!q) return true;
      return (
        p.productLabel.toLowerCase().includes(q) ||
        (p.brand || "").toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
      );
    }),
    sortKey
  );
  const activeSort =
    SORT_OPTIONS.find((o) => o.key === sortKey) ?? SORT_OPTIONS[0];

  const counts: Record<CatalogCategory, number> = {
    ALL: products.length,
    GRAINS: products.filter((p) => p.category === "GRAINS").length,
    HARDWARE: products.filter((p) => p.category === "HARDWARE").length,
  };
  // No counts until the feed lands — "Grains 0" would be a lie.
  const showCounts = products.length > 0;
  /* the one sentence both the md-visible count and the phone's off-screen
     live region say — same states the old toolbar line had */
  const countAnnouncement = loading
    ? "Loading stock"
    : error
      ? "Stock unavailable"
      : q
        ? `Showing ${filtered.length} ${filtered.length === 1 ? "result" : "results"} for ${query.trim()}`
        : `Showing ${filtered.length} ${filtered.length === 1 ? "product" : "products"}`;

  function productQuantity(product: Product, variantLabel: string) {
    const line = cartLines.find(
      (candidate) =>
        candidate.productId === product.productId &&
        candidate.variantLabel === (product.category === "GRAINS" ? "KG" : variantLabel)
    );
    return line?.qty ?? 0;
  }

  return (
    <>
      {/* Pills + sort — one container-aligned row on the page background,
          directly under the hero (16 px clear of it from lg). Phones: it
          scrolls away with the page; from md it is sticky under the
          header with the same scroll shadow. Pills overflow horizontally
          with snap and a hidden scrollbar; the count and the sort control
          stay pinned at the right end. Nothing else lives in this row. */}
      <div
        data-scrolled={scrolled ? "true" : undefined}
        className="ms-scroll-shadow bg-mist py-0 md:sticky md:top-[var(--header-height)] md:z-10 md:py-0 lg:mt-3"
      >
        <div className="ms-container flex items-center gap-2">
          <div
            className="flex min-w-0 flex-1 snap-x snap-proximity items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Category filter"
          >
            {CATEGORY_TABS.map((tab) => {
              const isActive = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onCategoryChange(tab.key)}
                  className={
                    "flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-colors duration-150 md:min-h-10 " +
                    (isActive
                      ? "border-brand bg-brand text-white"
                      : "border-transparent bg-paper text-ink hover:bg-paper-deep")
                  }
                >
                  <CategoryIcon kind={tab.icon} />
                  {tab.label}
                  {showCounts && ` ${counts[tab.key]}`}
                </button>
              );
            })}
          </div>
          {/* From md the count is visible before the sort control, as
              today; on phones it lives in the off-screen live region
              below so screen readers still hear it. */}
          <p className="hidden shrink-0 text-sm text-hush md:block">
            {loading ? (
              "Loading stock"
            ) : error ? (
              "Stock unavailable"
            ) : q ? (
              <>
                Showing{" "}
                <span className="font-semibold text-ink">{filtered.length}</span>{" "}
                {filtered.length === 1 ? "result" : "results"} for
                &ldquo;{query.trim()}&rdquo;
              </>
            ) : (
              <>
                Showing{" "}
                <span className="font-semibold text-ink">{filtered.length}</span>{" "}
                {filtered.length === 1 ? "product" : "products"}
              </>
            )}
          </p>
          {q && !loading && !error && (
            <button
              onClick={onClearQuery}
              className="hidden min-h-11 rounded-[10px] border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-paper md:inline-flex"
            >
              Clear search
            </button>
          )}
          {/* Sort — the same Radix dropdown family and menu as before,
              behind a round icon button. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Sort products"
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-white text-ink transition-colors hover:bg-paper md:size-10"
              >
                <ArrowUpDown className="size-5" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="w-[240px] min-w-[240px] rounded-[10px] border border-line bg-white p-[6px] shadow-[0_12px_32px_-8px_rgba(11,46,28,0.18)] motion-reduce:animate-none data-[state=open]:animate-[dropdown-in_120ms_ease-out] data-[state=closed]:animate-[dropdown-out_120ms_ease-out]"
            >
              <DropdownMenuRadioGroup
                value={sortKey}
                onValueChange={(value) => setSortKey(value as CatalogSortKey)}
              >
                {SORT_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem
                    key={option.key}
                    value={option.key}
                    className="min-h-11 rounded-lg border-0 px-3 py-0 pl-10 pr-3 text-[15px] font-medium text-ink transition-colors duration-120 data-[highlighted]:bg-paper data-[highlighted]:[&:active]:bg-paper-deep data-[state=checked]:font-semibold"
                  >
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <p className="sr-only md:hidden" aria-live="polite">
          {countAnnouncement}
        </p>
      </div>

      <section
        id="catalog"
        className="bg-mist pb-[calc(var(--cartbar-h,72px)+24px)] pt-0.5 md:pt-2"
        aria-label="Catalog"
      >
      <div className="ms-container">
      {loading ? (
        <div className="grid auto-rows-fr gap-3 [--card-min:150px] [grid-template-columns:repeat(auto-fill,minmax(var(--card-min),1fr))] sm:[--card-min:224px] md:gap-3.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <ProductSkeleton key={i} index={i} />
          ))}
        </div>
      ) : error ? (
        /* server feed failed — a distinct alarm, worlds apart from an
           empty search result */
        <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
          <p className="ms-serif-display mb-3 text-2xl text-ink md:text-3xl">
            Can&apos;t reach the warehouse
          </p>
          <p className="mb-2 text-sm text-hush">
            The catalog feed failed to load{error ? ` — ${error}` : ""}.
          </p>
          <p className="mb-6 text-sm text-hush">
            Nothing on the shelf is lost — check the connection and pull the
            feed again.
          </p>
          <button onClick={onRetry} className="ms-key min-h-11 px-6">
            Try the feed again
          </button>
        </div>
      ) : products.length === 0 ? (
        /* the catalog is genuinely empty — the owner has not stocked the
           store yet. Worlds apart from a failed feed (above) and from a
           search miss (below): nothing is broken, the shelves are
           waiting for their first receipts. */
        <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
          <p className="ms-serif-display mb-3 text-2xl text-ink md:text-3xl">
            The shelves are being stocked
          </p>
          <p className="mx-auto mb-6 max-w-md text-sm text-hush">
            No products are published yet — the warehouse team loads the
            catalog from the operations dashboard. Check back shortly.
          </p>
        </div>
      ) : filtered.length === 0 && q ? (
        <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
          <p className="font-bold text-lg mb-2 text-ink">No products match &ldquo;{query.trim()}&rdquo;.</p>
          <p className="text-sm text-hush mb-6">
            Try &ldquo;maize&rdquo;, &ldquo;cement&rdquo; or &ldquo;nails&rdquo; — or browse the full catalog.
          </p>
          <button
            onClick={onClearQuery}
            className="ms-key min-h-11 px-6"
          >
            Show everything
          </button>
        </div>
      ) : filtered.length === 0 ? (
        /* a category rack with nothing on it — not a search miss, so the
           fix is switching racks, not clearing a query */
        <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
          <p className="font-bold text-lg mb-2 text-ink">
            Nothing in{" "}
            {category === "GRAINS" ? "Grains" : category === "HARDWARE" ? "Hardware" : "this rack"}{" "}
            yet.
          </p>
          <p className="text-sm text-hush mb-6">
            The other shelves have stock — browse the full catalog.
          </p>
          <button
            onClick={() => onCategoryChange("ALL")}
            className="ms-key min-h-11 px-6"
          >
            Show everything
          </button>
        </div>
      ) : (
        <div
          key={`${category}|${q}|${sortKey}`}
          className="grid auto-rows-fr gap-3 [--card-min:150px] [grid-template-columns:repeat(auto-fill,minmax(var(--card-min),1fr))] sm:[--card-min:224px] md:gap-3.5"
        >
          {filtered.map((p) => {
            const isGrain = p.category === "GRAINS";
            const variant = defaultProductVariant(p.variants);
            const fallbackWeightKg = storedWeightKg(p.weight) ?? 0;
            const variantLabel = isGrain ? "KG" : variant?.label ?? p.variant ?? p.unit;
            const packPriceUsd = p.unitSellingPrice + (variant?.priceDelta ?? 0);
            const unitPriceUsd = isGrain
              ? productPricePerKg(p.unitSellingPrice, p.variants, fallbackWeightKg)
              : packPriceUsd;
            const stockLimit = isGrain
              ? grainStockLimit(p)
              : p.currentStock;
            const quantity = productQuantity(p, variantLabel);
            const productLines = cartLines.filter((line) =>
              line.productId === p.productId &&
              (isGrain ? line.variantLabel === "KG" : line.variantLabel === variantLabel)
            );
            // A tile's running total — one shared helper with the checkout
            // review step (src/lib/format.ts), so a line's price can never
            // read differently on the tile and in the cart.
            const tileTotalUsd = productLines.reduce(
              (sum, line) => sum + lineTotalUsd(line),
              0
            );
            const out = stockLimit <= 0 || (isGrain && unitPriceUsd === null);
            const priceText =
              unitPriceUsd === null
                ? "Price unavailable"
                : active && regionHasHydrated
                  ? fmt(unitPriceUsd, active)
                  : `$${unitPriceUsd.toFixed(2)}`;
            const tileUnit = isGrain ? "kg" : p.unit.toLowerCase();
            /* Price at the V2 scale — 17 px bold with the 13 px unit on
               the same baseline; the pair wraps instead of shrinking. */
            /* The stock pill: green dot + In stock, amber dot + Low stock
               at or below the product's own minStock level (in its stocking
               units), nothing when sold out (the out-of-stock state below
               owns that tile). Gated by the SHOW_STOCK_PILL owner switch at
               the top of this file. */
            const pillPackWeightKg = variant?.weightKg ?? fallbackWeightKg;
            const stockUnits =
              isGrain && pillPackWeightKg > 0
                ? stockLimit / pillPackWeightKg
                : stockLimit;
            const lowStockUnits =
              p.minStock && p.minStock > 0 ? p.minStock : LOW_STOCK_UNITS;
            const lowStock = stockUnits <= lowStockUnits;
            const showStockPill = SHOW_STOCK_PILL && !out;

            const updateQuantity = (nextQuantity: number) => {
              if (isGrain) {
                const line = buildGrainCartLine(p, nextQuantity);
                if (line) setLine(line);
                else if (nextQuantity <= 0) {
                  setLine({
                    productId: p.productId,
                    slug: p.slug,
                    productLabel: p.productLabel,
                    brand: p.brand,
                    variantLabel: "KG",
                    unitPriceUsd: unitPriceUsd ?? 0,
                    weightKg: 1,
                    qty: 0,
                    image: p.image,
                    maxStock: stockLimit,
                  });
                }
                return;
              }
              if (unitPriceUsd === null) return;
              setLine({
                productId: p.productId,
                slug: p.slug,
                productLabel: p.productLabel,
                brand: p.brand,
                variantLabel,
                unitPriceUsd,
                weightKg: variant?.weightKg ?? fallbackWeightKg,
                qty: nextQuantity,
                image: p.image,
                maxStock: stockLimit,
              });
            };
            return (
              <div
                key={p.productId}
                className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(11,46,28,0.06)] transition-[border-color,box-shadow] duration-150 hover:border-[#8C8467] hover:shadow-[0_8px_18px_-10px_rgba(11,46,28,0.35)] motion-reduce:transition-none"
              >
                <div className="relative aspect-[4/3] max-h-[118px] overflow-hidden bg-paper sm:max-h-[180px]">
                    <Image
                      src={p.image || "/products/placeholder.png"}
                      alt={p.productLabel}
                      fill
                      loading="lazy"
                      sizes="(min-width: 1024px) 20vw, (min-width: 768px) 25vw, 50vw"
                      className="h-full w-full object-cover"
                    />
                    {/* Stock pill — white at 92 percent over the photo,
                        green dot in stock, amber dot low stock; nothing
                        when sold out. Under 22 px tall (13 px text on
                        py-0.5). SHOW_STOCK_PILL at the top of this file
                        turns it off entirely. */}
                    {showStockPill && (
                      <span className="absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-white/[0.92] px-2 py-0.5 text-[13px] font-semibold text-ink">
                        <span
                          className={
                            "h-2 w-2 rounded-full " +
                            (lowStock ? "bg-amber-500" : "bg-emerald-500")
                          }
                          aria-hidden="true"
                        />
                        {lowStock ? "Low stock" : "In stock"}
                      </span>
                    )}
                    {/* remove — a round × on the photo, only while the
                        product is in the order, so a customer is never
                        forced to tap minus ten times. 32 px visible,
                        44 px tap area through the after pseudo-element. */}
                    {quantity > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          updateQuantity(0);
                          amountInputs.current[p.productId]?.focus();
                        }}
                        aria-label={`Remove ${p.productLabel} from your order`}
                        className="absolute right-2 top-2 z-10 flex size-8 items-center justify-center rounded-full bg-white/90 text-lg font-semibold leading-none text-ink after:absolute after:-inset-[6px] after:content-['']"
                      >
                        &times;
                      </button>
                    )}
                </div>

                {out && (
                  <span className="sr-only">
                    Out of stock
                  </span>
                )}

                {/* info panel */}
                <div className="flex flex-1 flex-col gap-1.5 p-3 max-[340px]:p-2">
                  <p className="hidden" title={p.brand ?? undefined}>{p.brand}</p>
                  <p className="line-clamp-2 min-h-10 min-w-0 text-[15px] font-semibold leading-5 text-ink lg:line-clamp-1 lg:min-h-5" title={p.productLabel}>
                    {p.productLabel}
                  </p>
                  <p className="flex flex-wrap items-baseline gap-x-1">
                    <span className="text-[17px] font-bold leading-5 tabular-nums text-ink">
                      {priceText}
                    </span>
                    <span className="text-[13px] text-hush">
                      / {pluralizeUnit(tileUnit, 1)}
                    </span>
                  </p>

                  <div className="mt-auto">
                    {out ? (
                      notifyDone.has(p.productId) ? (
                        <span className="flex min-h-11 items-center text-sm font-medium text-green-800">We&apos;ll notify you</span>
                      ) : (
                        <button
                          onClick={(e) => {
                            setNotifyOpen((o) => (o === p.productId ? null : p.productId));
                          }}
                          aria-expanded={notifyOpen === p.productId}
                          className="min-h-11 w-full rounded-[10px] border border-[#8C8467] bg-white px-3 text-sm font-semibold text-ink hover:bg-paper"
                        >
                          {notifyOpen === p.productId ? "Close" : "Notify me"}
                        </button>
                      )
                    ) : (
                      <TileQuantity
                        name={p.productLabel}
                        unit={tileUnit}
                        stockLimit={stockLimit}
                        cartQty={quantity}
                        lineTotalText={
                          active && regionHasHydrated
                            ? fmt(tileTotalUsd, active)
                            : `$${tileTotalUsd.toFixed(2)}`
                        }
                        onSetQuantity={updateQuantity}
                        inputRef={(element) => {
                          amountInputs.current[p.productId] = element;
                        }}
                      />
                    )}
                  </div>

                  {/* restock notify form — sold-out tiles only */}
                  {out && notifyOpen === p.productId && !notifyDone.has(p.productId) && (
                    <form
                      className="flex flex-col gap-1.5 mt-2"
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setNotifyError(null);
                        setNotifyBusy(p.productId);
                        try {
                          const res = await fetch("/api/restock-notify", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ productId: p.productId, email: notifyEmail }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data.success) {
                            throw new Error(data.error || "Could not save the alert");
                          }
                          setNotifyDone((s) => new Set(s).add(p.productId));
                          setNotifyOpen(null);
                          toast({
                            title: data.already ? "Already on the list" : "We'll notify you",
                            description: `${p.productLabel} — restock alert set for ${notifyEmail.trim()}.`,
                          });
                          setNotifyEmail("");
                        } catch (err) {
                          setNotifyError(
                            err instanceof Error ? err.message : "Could not save the alert"
                          );
                        } finally {
                          setNotifyBusy(null);
                        }
                      }}
                    >
                      <div className="flex gap-1.5">
                        <input
                          type="email"
                          required
                          value={notifyEmail}
                          onChange={(e) => setNotifyEmail(e.target.value)}
                          placeholder="you@company.com"
                          aria-label={`Email for ${p.productLabel} restock alert`}
                          aria-invalid={notifyOpen === p.productId && notifyError ? true : undefined}
                          className="ms-field ms-notify-field flex-1 min-w-0"
                        />
                        <button
                          type="submit"
                          disabled={notifyBusy === p.productId}
                          className="ms-key ms-key-ink min-h-11 shrink-0 px-4 disabled:opacity-40"
                        >
                          {notifyBusy === p.productId ? "…" : "→"}
                        </button>
                      </div>
                      {notifyOpen === p.productId && notifyError && (
                        <p className="text-caption text-red-500" role="alert">
                          {notifyError}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              </div>
            );
          })}

        </div>
      )}
      </div>
      </section>
    </>
  );
}
