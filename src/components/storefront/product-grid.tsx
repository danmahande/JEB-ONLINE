"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { Product, RegionConfig } from "@/lib/types";
import { fmt, lineTotalUsd } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useCart, useRegion } from "@/lib/store";
import { useScrolled } from "@/hooks/use-scrolled";
import { pluralizeUnit } from "@/lib/units";
import { SORT_OPTIONS, type CatalogSortKey } from "@/lib/catalog-sort";
import type { CatalogCategory } from "@/lib/catalog-category";
import {
  applyCatalogFilters,
  buildPriceBuckets,
  findBucket,
  hasActiveFilters,
  type CatalogFilters,
  type PriceBucket,
} from "@/lib/catalog-filters";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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

/* When the category is All (and nothing is searched), each section
   shows at most this many tiles before the "See all" link takes over. */
const SECTION_PREVIEW_COUNT = 10;

/* Category pill icons — the catalog's two racks plus the all-products
   grid. 16px, currentColor, decorative (the label carries the name).
   shrink-0 + overflow-visible so a stroke never squeezes or clips
   against the pill's edge; the pill itself carries .ms-tap for a
   44px hit area. */
function CategoryIcon({ kind }: { kind: "all" | "grains" | "hardware" }) {
  if (kind === "grains") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 overflow-visible">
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
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 overflow-visible">
        <path d="m15 12-8.37 8.37a2.12 2.12 0 1 1-3-3L12 9" />
        <path d="m18 15 4-4" />
        <path d="m21.5 11.5-1.91 1.91a2.12 2.12 0 1 1-3-3L18.5 8.5" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 overflow-visible">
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
      <div className="aspect-[16/10] bg-paper" />
      <div className="flex flex-col gap-1 p-2.5 max-[340px]:p-2">
        <div className="h-4 rounded bg-paper-deep" />
        <div className="h-4 w-2/3 rounded bg-paper-deep" />
        <div className="mt-auto h-10 rounded-[10px] bg-paper-deep" />
      </div>
    </div>
  );
}

/* The category pills — one container-aligned row on the page background.
   Counts come from the loaded products; no counts until the feed lands
   ("Grains 0" would be a lie). Same tablist roles the strip always had.
   Phones carry the row in ~250–320 px beside the filter button, so below
   sm the pills drop their icons and use the short labels ("All 14") —
   measured at 320 px the three short pills + gaps sit inside the row
   (All 14 / Grains 7 / Hardware 7 with the 2.5-unit phone padding), so
   every category stays reachable without a hidden horizontal scroll. */
const CATEGORY_TABS: {
  key: CatalogCategory;
  label: string;
  short: string;
  icon: "all" | "grains" | "hardware";
}[] = [
  { key: "ALL", label: "All products", short: "All", icon: "all" },
  { key: "GRAINS", label: "Grains", short: "Grains", icon: "grains" },
  { key: "HARDWARE", label: "Hardware", short: "Hardware", icon: "hardware" },
];

/* ── The filter panel ─────────────────────────────────────────────────
   One component, two mounts: the sticky left rail from lg, and the
   bottom sheet below it. Groups ride <fieldset>/<legend>; every row is
   44 px. Sorting is a radio list, price a checkbox list (computed from
   the prices shown in the selected category), availability one
   checkbox, plus the Clear all link. */

function FilterPanel({
  filters,
  onFiltersChange,
  buckets,
  priceFormatter,
  resultCount,
}: {
  filters: CatalogFilters;
  onFiltersChange: (next: CatalogFilters) => void;
  buckets: PriceBucket[];
  /** formats a USD edge in the active region's currency */
  priceFormatter: (usd: number) => string;
  resultCount: number;
}) {
  const set = (patch: Partial<CatalogFilters>) =>
    onFiltersChange({ ...filters, ...patch });

  const bucketLabel = (bucket: PriceBucket) => {
    const low = priceFormatter(bucket.min);
    if (bucket.max === null) return `${low} and above`;
    return `${low} – ${priceFormatter(bucket.max)}`;
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <SlidersHorizontal className="size-4 shrink-0 text-brand" aria-hidden="true" />
        Filter and sort
      </p>

      <fieldset className="flex flex-col gap-1.5 border-t border-line pt-3">
        <legend className="mb-1.5 text-[12px] font-semibold text-hush">Sort by</legend>
        <RadioGroup
          value={filters.sort}
          onValueChange={(value) => set({ sort: value as CatalogSortKey })}
          className="gap-0"
        >
          {SORT_OPTIONS.map((option) => (
            <label
              key={option.key}
              htmlFor={`sort-${option.key}`}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-1 text-[15px] text-ink hover:bg-paper lg:min-h-9 lg:text-[13px]"
            >
              <RadioGroupItem id={`sort-${option.key}`} value={option.key} />
              {option.label}
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5 border-t border-line pt-3">
        <legend className="mb-1.5 text-[12px] font-semibold text-hush">Price range</legend>
        {filters.category === "ALL" ? (
          <p className="px-1 text-[12px] leading-5 text-hush">
            Pick a category first — grain is priced per kilogram,
            hardware per piece.
          </p>
        ) : buckets.length === 0 ? (
          <p className="px-1 text-[12px] leading-5 text-hush">
            No price ranges for this rack yet.
          </p>
        ) : (
          buckets.map((bucket) => (
            <label
              key={bucket.id}
              htmlFor={`price-${bucket.id}`}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-1 text-[15px] text-ink hover:bg-paper lg:min-h-9 lg:text-[13px]"
            >
              <Checkbox
                id={`price-${bucket.id}`}
                checked={filters.price === bucket.id}
                onCheckedChange={(checked) =>
                  set({ price: checked ? bucket.id : null })
                }
              />
              {bucketLabel(bucket)}
            </label>
          ))
        )}
      </fieldset>

      <fieldset className="border-t border-line pt-3">
        <legend className="mb-1.5 text-[12px] font-semibold text-hush">Availability</legend>
        <label
          htmlFor="stock-only"
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-1 text-[15px] text-ink hover:bg-paper lg:min-h-9 lg:text-[13px]"
        >
          <Checkbox
            id="stock-only"
            checked={filters.inStockOnly}
            onCheckedChange={(checked) => set({ inStockOnly: checked === true })}
          />
          In stock only
        </label>
      </fieldset>

      <div className="border-t border-line pt-2.5">
        <button
          type="button"
          onClick={() =>
            onFiltersChange({
              category: filters.category,
              price: null,
              inStockOnly: false,
              sort: filters.sort,
            })
          }
          className="min-h-11 px-1 text-[14px] font-semibold text-brand underline-offset-4 hover:underline lg:min-h-9 lg:text-[13px]"
        >
          Clear all
        </button>
        <p className="sr-only" aria-live="polite">
          {resultCount} products shown
        </p>
      </div>
    </div>
  );
}

export default function ProductGrid({
  products,
  regions,
  region,
  loading,
  error,
  onRetry,
  query,
  onClearQuery,
  filters,
  onFiltersChange,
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
  /** the four catalog filters (?cat=&price=&stock=&sort=), owned by the
      storefront page and the URL — not local state */
  filters: CatalogFilters;
  onFiltersChange: (next: CatalogFilters) => void;
}) {
  const [notifyOpen, setNotifyOpen] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyDone, setNotifyDone] = useState<Set<string>>(new Set());
  // product currently POSTing its restock alert + the last inline failure,
  // so a rejected signup stays open with the reason instead of silently dying
  const [notifyBusy, setNotifyBusy] = useState<string | null>(null);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  // the below-lg filter sheet
  const [sheetOpen, setSheetOpen] = useState(false);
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
  /* The one filter pipeline: category + price + stock, then sort (grains
     stay before hardware in every order). Sections read the same list. */
  const filtered = useMemo(
    () =>
      products.filter((p) => {
        if (!q) return true;
        return (
          p.productLabel.toLowerCase().includes(q) ||
          (p.brand || "").toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q)
        );
      }),
    [products, q]
  );
  const visible = useMemo(
    () => applyCatalogFilters(filtered, filters),
    [filtered, filters]
  );

  /* The two sections (All category, no search): each rack filtered the
     same way, previewed to SECTION_PREVIEW_COUNT. */
  const sectioned = filters.category === "ALL" && !q;
  const grainSection = useMemo(
    () =>
      applyCatalogFilters(filtered, { ...filters, category: "GRAINS" }),
    [filtered, filters]
  );
  const hardwareSection = useMemo(
    () =>
      applyCatalogFilters(filtered, { ...filters, category: "HARDWARE" }),
    [filtered, filters]
  );

  /* Price buckets come from the selected category's shown prices (per kg
     for grain, per unit for hardware). */
  const buckets = useMemo(
    () => buildPriceBuckets(filtered, filters.category),
    [filtered, filters.category]
  );
  const activeBucket = findBucket(buckets, filters.price);

  /* Price edges in the region's currency (falls back to USD before the
     region store hydrates — the same fallback the tile prices use). */
  const priceFormatter = (usd: number) =>
    active && regionHasHydrated ? fmt(usd, active) : `$${usd.toFixed(2)}`;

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
        ? `Showing ${visible.length} ${visible.length === 1 ? "result" : "results"} for ${query.trim()}`
        : `Showing ${visible.length} ${visible.length === 1 ? "product" : "products"}`;

  /* Active-filter chips: the category (when not All), the price range,
     in stock only. Each clears itself; Clear all resets the set. */
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.category !== "ALL") {
    chips.push({
      key: "category",
      label:
        filters.category === "GRAINS" ? "Grains" : "Hardware",
      clear: () => onFiltersChange({ ...filters, category: "ALL" }),
    });
  }
  if (activeBucket) {
    chips.push({
      key: "price",
      label: `${priceFormatter(activeBucket.min)}${
        activeBucket.max === null ? " and above" : ` – ${priceFormatter(activeBucket.max)}`
      }`,
      clear: () => onFiltersChange({ ...filters, price: null }),
    });
  } else if (filters.price) {
    // a shared link with a bucket the current feed no longer produces —
    // still filtered (applyCatalogFilters reads the raw range); show the
    // raw range on the chip rather than pretending nothing is set
    const raw = filters.price.split("-");
    chips.push({
      key: "price",
      label: `${raw[0]}${raw[1] ? ` – ${raw[1]}` : " and above"}`,
      clear: () => onFiltersChange({ ...filters, price: null }),
    });
  }
  if (filters.inStockOnly) {
    chips.push({
      key: "stock",
      label: "In stock only",
      clear: () => onFiltersChange({ ...filters, inStockOnly: false }),
    });
  }
  const showChips = chips.length > 0;
  const activeFilterCount = chips.length;

  function productQuantity(product: Product, variantLabel: string) {
    const line = cartLines.find(
      (candidate) =>
        candidate.productId === product.productId &&
        candidate.variantLabel === (product.category === "GRAINS" ? "KG" : variantLabel)
    );
    return line?.qty ?? 0;
  }

  /* ── One tile ─────────────────────────────────────────────────── */
  function renderTile(p: Product) {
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
        <div className="relative aspect-[16/10] overflow-hidden bg-paper">
          <Image
            src={p.image || "/products/placeholder.png"}
            alt={p.productLabel}
            fill
            loading="lazy"
            sizes="(min-width: 1792px) 16vw, (min-width: 1024px) 20vw, (min-width: 768px) 25vw, 50vw"
            className="h-full w-full object-cover"
          />
          {/* Stock pill — white at 92 percent over the photo,
              green dot in stock, amber dot low stock; nothing
              when sold out. Under 20 px tall (12 px text on
              py-0.5). SHOW_STOCK_PILL at the top of this file
              turns it off entirely. */}
          {showStockPill && (
            <span className="absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-white/[0.92] px-2 py-0.5 text-[12px] font-semibold text-ink">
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
        <div className="flex flex-1 flex-col gap-1 p-2.5 max-[340px]:p-2">
          <p className="hidden" title={p.brand ?? undefined}>{p.brand}</p>
          <p className="line-clamp-2 min-h-9 min-w-0 text-[14px] font-semibold leading-[18px] text-ink lg:line-clamp-1 lg:min-h-[18px]" title={p.productLabel}>
            {p.productLabel}
          </p>
          <p className="flex flex-wrap items-baseline gap-x-1">
            <span className="text-[16px] font-bold leading-5 tabular-nums text-ink">
              {priceText}
            </span>
            <span className="text-[12px] text-hush">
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
  }

  /* ── The grid shells ──────────────────────────────────────────── */
  /* data-grid="products" — the measurement hook (the filter panel's
     RadioGroup also renders a .grid class; this attribute names the
     real product grids unambiguously). V3 density: one 12 px gutter at
     every width (was 12/14), the auto-fill floor stays 224 px — with the
     container's wide-screen lift (globals.css) a 1830 px viewport runs
     five columns beside the rail, 1440 px runs four.
     Below 360 px the floor drops to 136 px so phones 308–359 px wide
     still get TWO columns (at the 150 px floor a 335 px viewport ran one
     giant 311 px card). 136 px keeps the buy row usable — the tile's own
     max-[340px] compact variants (p-2 padding, 66 px Add button) leave
     the kg box ~50 px. Under ~308 px auto-fill falls back to one column
     rather than overflowing. */
  const gridClass =
    "grid auto-rows-fr gap-3 [--card-min:150px] max-[359px]:[--card-min:136px] [grid-template-columns:repeat(auto-fill,minmax(var(--card-min),1fr))] sm:[--card-min:224px]";

  function renderSection(
    key: CatalogCategory,
    title: string,
    list: Product[]
  ) {
    const preview = list.slice(0, SECTION_PREVIEW_COUNT);
    const rest = list.length - preview.length;
    return (
      <section aria-label={title} className="mb-6 last:mb-0">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="ms-section-title-sm text-ink">
            {title}
            <span className="ml-2 text-[12px] font-normal text-hush">
              {list.length} {list.length === 1 ? "product" : "products"}
            </span>
          </h3>
          {rest > 0 && (
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, category: key })}
              className="ms-tap shrink-0 py-1 text-[13px] font-semibold text-brand underline-offset-4 hover:underline"
            >
              See all {list.length}
            </button>
          )}
        </div>
        <div data-grid="products" className={gridClass}>{preview.map(renderTile)}</div>
      </section>
    );
  }

  const catalogBody = loading ? (
    <div data-grid="products" className={gridClass}>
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
  ) : visible.length === 0 && q ? (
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
  ) : visible.length === 0 ? (
    /* filters (not search) emptied the rack — the fix is clearing
       filters, not clearing a query */
    <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
      <p className="font-bold text-lg mb-2 text-ink">
        Nothing matches these filters.
      </p>
      <p className="text-sm text-hush mb-6">
        The shelves have stock — try clearing a filter.
      </p>
      <button
        onClick={() =>
          onFiltersChange({
            category: "ALL",
            price: null,
            inStockOnly: false,
            sort: filters.sort,
          })
        }
        className="ms-key min-h-11 px-6"
      >
        Clear filters
      </button>
    </div>
  ) : sectioned ? (
    <div className="flex flex-col gap-6">
      {grainSection.length > 0 && renderSection("GRAINS", "Grains", grainSection)}
      {hardwareSection.length > 0 && renderSection("HARDWARE", "Hardware", hardwareSection)}
      {grainSection.length === 0 && hardwareSection.length === 0 && (
        <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(11,46,28,0.06)]">
          <p className="font-bold text-lg mb-2 text-ink">Nothing matches these filters.</p>
          <button
            onClick={() =>
              onFiltersChange({
                category: "ALL",
                price: null,
                inStockOnly: false,
                sort: filters.sort,
              })
            }
            className="ms-key mt-2 min-h-11 px-6"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  ) : (
    <div data-grid="products" className={gridClass}>{visible.map(renderTile)}</div>
  );

  return (
    <>
      {/* Pills + count + the below-lg Filter-and-sort pill — one
          container-aligned row. Phones: it scrolls away with the page;
          from md it is sticky under the header with the scroll shadow. */}
      <div
        data-scrolled={scrolled ? "true" : undefined}
        className="ms-scroll-shadow bg-mist py-0 md:sticky md:top-[var(--header-height)] md:z-10 md:py-0 lg:mt-3"
      >
        <div className="ms-container flex items-center gap-2">
          <div
            className="flex min-w-0 flex-1 snap-x snap-proximity items-center gap-1.5 max-[639px]:gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Category filter"
          >
            {CATEGORY_TABS.map((tab) => {
              const isActive = filters.category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onFiltersChange({ ...filters, category: tab.key })}
                  className={
                    "ms-tap flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-full border px-3.5 max-[639px]:px-2.5 text-[14px] font-semibold transition-colors duration-150 md:min-h-9 md:px-4 " +
                    (isActive
                      ? "border-brand bg-brand text-white"
                      : "border-transparent bg-paper text-ink hover:bg-paper-deep")
                  }
                >
                  <span className="hidden shrink-0 sm:inline-flex">
                    <CategoryIcon kind={tab.icon} />
                  </span>
                  <span className="sm:hidden">
                    {showCounts ? `${tab.short} ${counts[tab.key]}` : tab.short}
                  </span>
                  <span className="hidden sm:inline">
                    {showCounts ? `${tab.label} ${counts[tab.key]}` : tab.label}
                  </span>
                </button>
              );
            })}
          </div>
          {/* From md the count is visible at the right end; on phones it
              lives in the off-screen live region below. */}
          <p className="hidden shrink-0 text-[13px] text-hush md:block">
            {loading ? (
              "Loading stock"
            ) : error ? (
              "Stock unavailable"
            ) : q ? (
              <>
                Showing{" "}
                <span className="font-semibold text-ink">{visible.length}</span>{" "}
                {visible.length === 1 ? "result" : "results"} for
                &ldquo;{query.trim()}&rdquo;
              </>
            ) : (
              <>
                Showing{" "}
                <span className="font-semibold text-ink">{visible.length}</span>{" "}
                {visible.length === 1 ? "product" : "products"}
              </>
            )}
          </p>
          {q && !loading && !error && (
            <button
              onClick={onClearQuery}
              className="hidden min-h-9 rounded-[10px] border border-line bg-white px-3 text-[13px] font-semibold text-ink hover:bg-paper md:inline-flex"
            >
              Clear search
            </button>
          )}
          {/* Below lg: the Filter and sort pill (44 px, sliders icon, a
              count badge while filters are active). From lg the sticky
              panel replaces it. */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label={`Filter and sort${activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ""}`}
            className="ms-tap relative flex size-10 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-white text-ink transition-colors hover:bg-paper lg:hidden"
          >
            <SlidersHorizontal className="size-[18px] shrink-0" aria-hidden="true" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-marigold px-1 text-xs font-bold text-forest-deep">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
        <p className="sr-only md:hidden" aria-live="polite">
          {countAnnouncement}
        </p>
      </div>

      {/* Active filter chips — sand pills, each with a 44 px × hit area,
          plus Clear all. */}
      {showChips && !loading && !error && (
        <div className="ms-container flex flex-wrap items-center gap-2 pt-2.5 lg:pt-1">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="flex min-h-8 items-center gap-1 rounded-full bg-paper pl-3 pr-1 text-[13px] font-semibold text-ink"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.clear}
                aria-label={`Remove filter: ${chip.label}`}
                className="ms-tap flex size-8 items-center justify-center rounded-full text-base leading-none text-hush hover:text-ink"
              >
                &times;
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() =>
              onFiltersChange({
                category: "ALL",
                price: null,
                inStockOnly: false,
                sort: filters.sort,
              })
            }
            className="ms-tap flex min-h-8 items-center px-1 text-[13px] font-semibold text-brand underline-offset-4 hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      <section
        id="catalog"
        className="bg-mist pb-[calc(var(--cartbar-h,56px)+20px+env(safe-area-inset-bottom))] pt-0 scroll-mt-[calc(var(--header-height)+48px)] md:pt-2"
        aria-label="Catalog"
      >
        <div className="ms-container">
          {/* From lg: the sticky filter rail beside the grid; the grid
              keeps its auto-fill rules inside the remaining width. V3:
              216 px rail, one 20 px gutter — a secondary panel, not a
              co-star. The sticky top sits BELOW the stuck pills band
              (header + 36 px pills + 12 px air): at header+12 the white
              rail used to slide under the pills row and cover it. */}
          <div className="flex items-start gap-5">
            <aside className="sticky top-[calc(var(--header-height)+48px)] hidden w-[216px] shrink-0 rounded-xl border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(11,46,28,0.06)] lg:block">
              <FilterPanel
                filters={filters}
                onFiltersChange={onFiltersChange}
                buckets={buckets}
                priceFormatter={priceFormatter}
                resultCount={visible.length}
              />
            </aside>
            <div className="min-w-0 flex-1">{catalogBody}</div>
          </div>
        </div>
      </section>

      {/* Below lg: the same groups in a bottom sheet with a sticky
          Show-products action. Radix traps focus and closes on Escape. */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85vh] rounded-t-xl border-line bg-white p-0"
        >
          <SheetHeader className="border-b border-line pb-3">
            <SheetTitle className="ms-label text-left text-ink">
              Filter and sort
            </SheetTitle>
          </SheetHeader>
          <div className="max-h-[55vh] overflow-y-auto px-4 py-2">
            <FilterPanel
              filters={filters}
              onFiltersChange={onFiltersChange}
              buckets={buckets}
              priceFormatter={priceFormatter}
              resultCount={visible.length}
            />
          </div>
          <div className="sticky bottom-0 border-t border-line bg-white p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="ms-key min-h-11 w-full"
            >
              Show {visible.length} {visible.length === 1 ? "product" : "products"}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
