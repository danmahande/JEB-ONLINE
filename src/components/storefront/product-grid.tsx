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

function ProductSkeleton({ index }: { index: number }) {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)] animate-pulse"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <div className="aspect-[4/3] bg-slate-100" />
      <div className="flex flex-col gap-2 p-3 max-[340px]:p-2">
        <div className="h-5 rounded bg-muted/60" />
        <div className="h-4 w-2/3 rounded bg-muted/60" />
        <div className="mt-auto h-11 rounded-xl bg-muted/60" />
      </div>
    </div>
  );
}

/* The category pills — the strip and the old toolbar collapsed into one
   row on the page background. Counts come from the loaded products; no
   counts until the feed lands ("Grains 0" would be a lie). Same tablist
   roles and ?cat= behavior the strip always had. */
const CATEGORY_TABS: { key: CatalogCategory; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "GRAINS", label: "Grains" },
  { key: "HARDWARE", label: "Hardware" },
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
      {/* Pills + sort — one row on the page background. Phones: it
          scrolls away with the page; from md it is sticky under the
          header with the same scroll shadow. Pills overflow horizontally
          with snap and a hidden scrollbar; the sort control stays pinned
          at the right end as a 44 px round icon button. */}
      <div
        data-scrolled={scrolled ? "true" : undefined}
        className="ms-scroll-shadow bg-mist px-3 py-1.5 md:sticky md:top-[var(--header-height)] md:z-10 md:py-2.5"
      >
        <div className="flex items-center gap-2">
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
                    "flex min-h-11 shrink-0 snap-start items-center rounded-full border px-3 text-[15px] font-semibold transition-colors duration-150 " +
                    (isActive
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-slate-700 hover:bg-slate-50")
                  }
                >
                  {tab.label}
                  {showCounts && ` ${counts[tab.key]}`}
                </button>
              );
            })}
          </div>
          {/* From md the count is visible before the sort control, as
              today; on phones it lives in the off-screen live region
              below so screen readers still hear it. */}
          <p className="hidden shrink-0 text-sm text-slate-700 md:block">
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
              className="hidden min-h-11 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-slate-50 md:inline-flex"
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
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-white text-ink transition-colors hover:bg-slate-50"
              >
                <ArrowUpDown className="size-5" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="w-[240px] min-w-[240px] rounded-[10px] border border-line bg-white p-[6px] shadow-[0_12px_32px_-8px_rgba(15,61,42,0.18)] motion-reduce:animate-none data-[state=open]:animate-[dropdown-in_120ms_ease-out] data-[state=closed]:animate-[dropdown-out_120ms_ease-out]"
            >
              <DropdownMenuRadioGroup
                value={sortKey}
                onValueChange={(value) => setSortKey(value as CatalogSortKey)}
              >
                {SORT_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem
                    key={option.key}
                    value={option.key}
                    className="min-h-11 rounded-lg border-0 px-3 py-0 pl-10 pr-3 text-[15px] font-medium text-ink transition-colors duration-120 data-[highlighted]:bg-[#F0F7F2] data-[highlighted]:[&:active]:bg-[#DDEFE3] data-[state=checked]:font-semibold"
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
        className="bg-mist pb-36 pt-2 md:pt-5"
        aria-label="Catalog"
      >
      <div className="px-3">
      {loading ? (
        <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-3.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <ProductSkeleton key={i} index={i} />
          ))}
        </div>
      ) : error ? (
        /* server feed failed — a distinct alarm, worlds apart from an
           empty search result */
        <div className="rounded-lg border border-line bg-white px-6 py-16 text-center">
          <p className="ms-display text-2xl md:text-3xl tracking-tight mb-3">
            CAN&apos;T REACH THE WAREHOUSE
            <span className="ml-2 inline-block h-2 w-2 bg-red-500 align-middle" aria-hidden="true" />
          </p>
          <p className="text-sm text-hush mb-2">
            The catalog feed failed to load{error ? ` — ${error}` : ""}.
          </p>
          <p className="text-sm text-hush mb-6">
            Nothing on the rack is lost — check the connection and pull the
            feed again.
          </p>
          <button onClick={onRetry} className="ms-label ms-key px-6 py-3">
            RETRY THE FEED
          </button>
        </div>
      ) : products.length === 0 ? (
        /* the catalog is genuinely empty — the owner has not stocked the
           store yet. Worlds apart from a failed feed (RACK OFFLINE above)
           and from a search miss (below): nothing is broken, the shelves
           are waiting for their first receipts. */
        <div className="rounded-lg border border-line bg-white px-6 py-16 text-center">
          <p className="ms-display text-2xl md:text-3xl tracking-tight mb-3">
            THE RACK IS BEING STOCKED
            <span className="ml-2 inline-block h-2 w-2 bg-brand align-middle" aria-hidden="true" />
          </p>
          <p className="mx-auto mb-6 max-w-md text-sm text-hush">
            No products are published yet — the warehouse team loads the
            catalog from the operations dashboard. Check back shortly.
          </p>
        </div>
      ) : filtered.length === 0 && q ? (
        <div className="rounded-lg border border-line bg-white px-6 py-16 text-center">
          <p className="font-bold text-lg mb-2">No products match &ldquo;{query.trim()}&rdquo;.</p>
          <p className="text-sm text-hush mb-6">
            Try &ldquo;maize&rdquo;, &ldquo;cement&rdquo; or &ldquo;nails&rdquo; — or browse the full catalog.
          </p>
          <button
            onClick={onClearQuery}
            className="ms-label ms-key px-6 py-3"
          >
            SHOW EVERYTHING
          </button>
        </div>
      ) : filtered.length === 0 ? (
        /* a category rack with nothing on it — not a search miss, so the
           fix is switching racks, not clearing a query */
        <div className="rounded-lg border border-line bg-white px-6 py-16 text-center">
          <p className="font-bold text-lg mb-2">
            Nothing in{" "}
            {category === "GRAINS" ? "Grains" : category === "HARDWARE" ? "Hardware" : "this rack"}{" "}
            yet.
          </p>
          <p className="text-sm text-hush mb-6">
            The other shelves have stock — browse the full catalog.
          </p>
          <button
            onClick={() => onCategoryChange("ALL")}
            className="ms-label ms-key px-6 py-3"
          >
            SHOW EVERYTHING
          </button>
        </div>
      ) : (
        <div
          key={`${category}|${q}|${sortKey}`}
          className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-3.5"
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
            /* Keep the amount and its unit on one baseline even in the
               138 px phone tile body: measured against every seeded
               product in all four regions, the widest pairs ("USh 98,050
               / carton" = 138.0 px at 14 px) leave no slack, so amounts
               of 10+ chars (hardware) or 11+ chars (grain) render at
               13 px (≤ 132 px), 9-char hardware amounts at 15 px, and
               the common grain prices keep their 17 px. */
            const amountFontSize = isGrain
              ? priceText.length >= 11
                ? "text-[13px]"
                : "text-[17px]"
              : priceText.length >= 10
                ? "text-[13px]"
                : priceText.length >= 9
                  ? "text-[15px]"
                  : "text-[17px]";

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
                className="flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,61,42,0.06),0_12px_24px_-16px_rgba(15,61,42,0.28)] md:transition-[box-shadow,translate] md:duration-150 md:hover:-translate-y-0.5 md:hover:shadow-[0_1px_2px_rgba(15,61,42,0.06),0_18px_32px_-16px_rgba(15,61,42,0.32)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:transform-none"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                    <Image
                      src={p.image || "/products/placeholder.png"}
                      alt={p.productLabel}
                      fill
                      loading="lazy"
                      sizes="(min-width: 768px) 25vw, 50vw"
                      className="h-full w-full object-cover"
                    />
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

                {/* badges — die-cut stickers stuck on the outside of the
                    glass (Task 39); pointer-events-none so the whole tile
                    stays the hit target */}
                <div className="hidden">
                  <span className="ms-label ms-sticker bg-white px-2 py-1 text-ink">
                    {p.category}
                  </span>
                  {/* duty-free claim only where the quote engine actually
                     charges 0% — the DRC corridor is transitional (Task 61) */}
                  {active?.isEac && active.dutyRate === 0 && (
                    <span className="ms-label ms-sticker bg-emerald-500 text-white px-2 py-1">
                      0% DUTY
                    </span>
                  )}
                  {p.category === "GRAINS" && !out && (
                    <span className="ms-label ms-sticker inline-flex items-center gap-1.5 bg-white/90 text-emerald-700 px-2 py-1">
                      <span className="ms-fresh-dot" aria-hidden="true" />
                      HARVESTED THIS WEEK
                    </span>
                  )}
                </div>
                {out && (
                  <span className="sr-only">
                    Out of stock
                  </span>
                )}

                {/* info panel */}
                <div className="flex flex-1 flex-col gap-2 p-3 max-[340px]:p-2">
                  <p className="hidden" title={p.brand ?? undefined}>{p.brand}</p>
                  <p className="line-clamp-2 min-h-10 min-w-0 text-[15px] font-semibold leading-5 text-ink" title={p.productLabel}>
                    {p.productLabel}
                  </p>
                  <p className="flex items-baseline gap-1">
                    <span className={`${amountFontSize} font-bold leading-6 tabular-nums text-ink`}>
                      {priceText}
                    </span>
                    <span className="text-[13px] text-slate-600">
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
                          className="min-h-11 w-full rounded-lg border border-line px-3 text-sm font-semibold text-ink hover:bg-slate-50"
                        >
                          {notifyOpen === p.productId ? "Close" : "Notify me when available"}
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
                            title: data.already ? "ALREADY ON THE LIST" : "WE'LL NOTIFY YOU",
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
                          className="ms-label ms-key ms-key-ink px-3 shrink-0 disabled:opacity-40"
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
