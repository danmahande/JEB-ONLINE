"use client";

import Image from "next/image";
import { useState } from "react";
import type { Product, RegionConfig } from "@/lib/types";
import { fmt } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useCart, useRegion } from "@/lib/store";
import {
  defaultProductVariant,
  productPricePerKg,
  storedWeightKg,
} from "@/lib/variants";

const TABS = [
  { key: "ALL", label: "ALL" },
  { key: "GRAINS", label: "GRAINS" },
  { key: "HARDWARE", label: "HARDWARE" },
];

function ProductSkeleton({ index }: { index: number }) {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-white p-2 animate-pulse"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <div className="aspect-[4/3] rounded-lg bg-muted/50" />
      <div className="mt-2 h-5 rounded bg-muted/60" />
      <div className="mt-2 h-4 w-2/3 rounded bg-muted/60" />
      <div className="mt-2 h-11 rounded bg-muted/60" />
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
}) {
  const [tab, setTab] = useState("ALL");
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

  const q = query.trim().toLowerCase();
  const orderedProducts = [...products].sort((a, b) => {
    if (a.category !== b.category) return a.category === "GRAINS" ? -1 : 1;
    return a.productLabel.localeCompare(b.productLabel);
  });
  const filtered = orderedProducts.filter((p) => {
    if (tab !== "ALL" && p.category !== tab) return false;
    if (!q) return true;
    return (
      p.productLabel.toLowerCase().includes(q) ||
      (p.brand || "").toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q)
    );
  });

  function productQuantity(product: Product, variantLabel: string) {
    const lines = cartLines.filter((line) => line.productId === product.productId);
    if (product.category === "GRAINS") {
      const kgLine = lines.find((line) => line.variantLabel === "KG");
      return kgLine?.qty ?? lines.reduce((sum, line) => sum + line.qty * line.weightKg, 0);
    }
    return lines.find((line) => line.variantLabel === variantLabel)?.qty ?? 0;
  }

  return (
    <section
      id="catalog"
      className="bg-white pb-36 pt-3 md:pt-5"
      aria-label="Catalog"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-2 md:px-5">
        <div className="min-w-0">
          <p key={loading ? "loading" : error ? "error" : `${tab}|${q}|${filtered.length}`} className="text-sm font-medium text-slate-700">
            {loading
              ? "Loading stock"
              : error
                ? "Stock unavailable"
                : `${filtered.length} ${filtered.length === 1 ? "item" : "items"} in stock`}
          </p>
          <h2 className="text-lg font-semibold leading-6 text-ink">Shop grains and hardware</h2>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Category filter">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`min-h-10 rounded-md px-3 text-sm font-semibold transition-colors ${
                tab === t.key ? "bg-white text-ink shadow-sm" : "text-slate-700 hover:bg-white/70"
              }`}
            >
              {t.label === "ALL" ? "All" : t.label === "GRAINS" ? "Grains" : "Hardware"}
            </button>
          ))}
        </div>
      </div>

      {/* search status strip — continues the fascia down to the frame */}
      {q && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2">
          <p className="text-sm text-slate-700">
            Showing <span className="font-bold text-ink">{filtered.length}</span> result
            {filtered.length === 1 ? "" : "s"} for &ldquo;{query.trim()}&rdquo;
          </p>
          <button
            onClick={onClearQuery}
            className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-slate-50"
          >
            Clear search
          </button>
        </div>
      )}

      <div className="px-2 sm:px-3">
      {loading ? (
        <div className="grid auto-rows-fr grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3.5">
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
          <p className="font-bold text-lg mb-2">Nothing in {tab} yet.</p>
          <p className="text-sm text-hush mb-6">
            The other shelves have stock — browse the full catalog.
          </p>
          <button
            onClick={() => setTab("ALL")}
            className="ms-label ms-key px-6 py-3"
          >
            SHOW EVERYTHING
          </button>
        </div>
      ) : (
        <div
          key={`${tab}|${q}`}
          className="grid auto-rows-fr grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3.5"
        >
          {filtered.map((p, i) => {
            const isGrain = p.category === "GRAINS";
            const variant = defaultProductVariant(p.variants);
            const fallbackWeightKg = storedWeightKg(p.weight) ?? 0;
            const variantLabel = isGrain ? "KG" : variant?.label ?? p.variant ?? p.unit;
            const packPriceUsd = p.unitSellingPrice + (variant?.priceDelta ?? 0);
            const unitPriceUsd = isGrain
              ? productPricePerKg(p.unitSellingPrice, p.variants, fallbackWeightKg)
              : packPriceUsd;
            const stockLimit = isGrain
              ? p.currentStockKg ?? p.currentStock * (variant?.weightKg ?? fallbackWeightKg)
              : p.currentStock;
            const quantity = productQuantity(p, variantLabel);
            const productLines = cartLines.filter(
              (line) =>
                line.productId === p.productId &&
                (isGrain || line.variantLabel === variantLabel)
            );
            const lineTotalUsd = productLines.reduce(
              (sum, line) => sum + line.unitPriceUsd * line.qty,
              0
            );
            const out = stockLimit <= 0 || (isGrain && unitPriceUsd === null);
            const priceText =
              unitPriceUsd === null
                ? "Price unavailable"
                : active && regionHasHydrated
                  ? fmt(unitPriceUsd, active)
                  : `$${unitPriceUsd.toFixed(2)}`;

            const updateQuantity = (nextQuantity: number) => {
              if (unitPriceUsd === null) return;
              setLine({
                productId: p.productId,
                slug: p.slug,
                productLabel: p.productLabel,
                brand: p.brand,
                variantLabel,
                unitPriceUsd,
                weightKg: isGrain ? 1 : variant?.weightKg ?? fallbackWeightKg,
                qty: nextQuantity,
                image: p.image,
                maxStock: stockLimit,
              });
            };
            return (
              <div
                key={p.productId}
                style={{ animationDelay: `${Math.min(i * 40, 240)}ms` }}
                className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white p-2 shadow-sm"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-slate-100">
                    <Image
                      src={p.image || "/products/placeholder.png"}
                      alt={p.productLabel}
                      fill
                      loading="lazy"
                      sizes="(min-width: 768px) 25vw, 50vw"
                      className="h-full w-full object-cover"
                    />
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
                <div className="flex flex-1 flex-col gap-1.5 px-0.5 pt-2">
                  <p className="hidden" title={p.brand ?? undefined}>{p.brand}</p>
                  <p className="line-clamp-2 min-h-10 text-base font-semibold leading-5 text-ink">
                    {p.productLabel}
                  </p>
                  <p className="min-h-5 text-sm text-slate-700">
                    {priceText}{isGrain ? " / kg" : ` / ${p.unit.toLowerCase()}`}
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
                      <div className="flex min-h-11 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateQuantity(Math.max(0, quantity - 10))}
                          disabled={quantity <= 0}
                          aria-label={`Remove 10 ${isGrain ? "kg" : p.unit.toLowerCase()} of ${p.productLabel}`}
                          className="size-11 shrink-0 rounded-lg border border-line text-xl font-semibold text-ink disabled:cursor-not-allowed disabled:text-slate-400"
                        >
                          −
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`${p.productLabel} quantity`}
                          value={quantity}
                          onChange={(event) => {
                            const raw = event.target.value.trim();
                            const parsed = Number(raw);
                            const next = raw && Number.isFinite(parsed) && parsed >= 0
                              ? Math.floor(parsed)
                              : 0;
                            updateQuantity(next);
                          }}
                          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-white px-1 text-center text-lg font-semibold tabular-nums text-ink"
                        />
                        <span className="w-5 shrink-0 text-xs font-medium text-slate-700">
                          {isGrain ? "kg" : p.unit.toLowerCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(Math.min(stockLimit, quantity + 10))}
                          disabled={quantity >= stockLimit}
                          aria-label={`Add 10 ${isGrain ? "kg" : p.unit.toLowerCase()} of ${p.productLabel}`}
                          className="size-11 shrink-0 rounded-lg bg-green-700 text-xl font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="min-h-5 text-sm font-medium text-ink" aria-live="polite">
                    {quantity > 0 ? `Total: ${active && regionHasHydrated ? fmt(lineTotalUsd, active) : `$${lineTotalUsd.toFixed(2)}`}` : ""}
                  </p>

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

                {/* cursor spotlight — light follows the mouse across the steel */}
                <div className="ms-spot" aria-hidden="true" />
              </div>
            );
          })}

        </div>
      )}
      </div>
    </section>
  );
}
