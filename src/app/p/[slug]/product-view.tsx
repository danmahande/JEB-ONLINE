"use client";

import { useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/storefront/header";
import Footer from "@/components/storefront/footer";
import { CartDrawer } from "@/components/storefront/cart-drawer";
import FlyDot from "@/components/storefront/fly-dot";
import { useCart, useFly, useRegion } from "@/lib/store";
import { fmt } from "@/lib/format";
import { leviesFor } from "@/lib/levies";
import { useToast } from "@/hooks/use-toast";
import type { Product, RegionConfig } from "@/lib/types";
import QuantityInput from "@/components/storefront/quantity-input";
import {
  buildGrainCartLine,
  grainStockLimit,
  productPricePerKg,
  storedWeightKg,
} from "@/lib/variants";

/* A product's own address — /p/[slug]. Same steel as the rack: the tile
   becomes a full sheet, the image pane keeps its glass and sticker stack,
   and the details column reuses the quick-view's controls milled one size
   larger. The page is reachable from the quick-view's "Full product page"
   link, from the sitemap, and straight from a shared URL. */
export default function ProductView({
  product,
  regions,
}: {
  product: Product;
  regions: RegionConfig[];
}) {
  const router = useRouter();
  const addLine = useCart((s) => s.addLine);
  const flyTo = useFly((s) => s.flyTo);
  const region = useRegion((s) => s.region);
  const regionHasHydrated = useRegion((s) => s.hasHydrated);
  const { toast } = useToast();

  // same hydration contract as the home view (src/app/page.tsx): zustand v5
  // persist never fires the rehydrate callback here, so flip post-hydration
  const [cartOpen, setCartOpen] = useState(false);
  const [query, setQuery] = useState("");

  // open on the BASE pack (closest to 0 delta) — the one the catalog advertises
  const [variantIdx, setVariantIdx] = useState(() => {
    let best = 0;
    let bestAbs = Infinity;
    product.variants.forEach((pv, i) => {
      const a = Math.abs(pv.priceDelta);
      if (a < bestAbs) {
        bestAbs = a;
        best = i;
      }
    });
    return best;
  });
  const [qty, setQty] = useState(product.category === "GRAINS" ? 10 : 1);

  // restock alert — same endpoint the sold-out tiles post to
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [notifyDone, setNotifyDone] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);

  const v = useMemo(() => product.variants[variantIdx], [product.variants, variantIdx]);
  const active = regions.find((r) => r.region === region);
  const displayRegion = active || regions[0]; // Use first region as fallback
  const isGrain = product.category === "GRAINS";
  const fallbackWeightKg = storedWeightKg(product.weight) ?? 0;
  const priceUsd = isGrain
    ? productPricePerKg(product.unitSellingPrice, product.variants, fallbackWeightKg)
    : product.unitSellingPrice + (v?.priceDelta || 0);
  const displayPriceUsd = priceUsd ?? 0;
  const stockLimit = isGrain ? grainStockLimit(product) : product.currentStock;
  const out = stockLimit <= 0 || priceUsd === null;
  const totalFmt = (usd: number) =>
    displayRegion && regionHasHydrated ? fmt(usd, displayRegion) : `$${usd.toFixed(2)}`;

  function handleAdd() {
    if (out) return;
    if (isGrain) {
      const line = buildGrainCartLine(product, qty);
      if (!line) return;
      addLine(line);
      toast({
        title: "Added to cart",
        description: `${product.productLabel} · ${line.qty} kg`,
      });
    } else {
      if (!v || priceUsd === null) return;
      addLine({
        productId: product.productId,
        slug: product.slug,
        productLabel: product.productLabel,
        brand: product.brand,
        variantLabel: v.label,
        unitPriceUsd: priceUsd,
        weightKg: v.weightKg,
        qty,
        image: product.image,
        maxStock: product.currentStock,
      });
      toast({
        title: "Added to cart",
        description: `${product.productLabel} · ${v.label} × ${qty}`,
      });
    }

    const el = document.getElementById("pdp-add");
    if (el) {
      const r = el.getBoundingClientRect();
      flyTo(r.left + r.width / 2, r.top + r.height / 2);
    }
  }

  async function handleNotify(e: FormEvent) {
    e.preventDefault();
    setNotifyError(null);
    setNotifyBusy(true);
    try {
      const res = await fetch("/api/restock-notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.productId, email: notifyEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Could not save the alert");
      setNotifyDone(true);
      toast({
        title: data.already ? "Already on the list" : "We'll notify you",
        description: `${product.productLabel} — restock alert set for ${notifyEmail.trim()}.`,
      });
      setNotifyEmail("");
    } catch (err) {
      setNotifyError(err instanceof Error ? err.message : "Could not save the alert");
    } finally {
      setNotifyBusy(false);
    }
  }

  const nav = (view: "shop" | "track") =>
    router.push(view === "shop" ? "/?view=shop" : "/?view=track");

  return (
    <div className="ms-root min-h-screen flex flex-col">
      <Header
        regions={regions}
        onNavigate={nav}
        onOpenCart={() => setCartOpen(true)}
        query={query}
        onQuery={setQuery}
        onSearchSubmit={() => {
          if (query.trim()) router.push(`/?q=${encodeURIComponent(query.trim())}`);
        }}
      />

      <main className="flex-1 flex flex-col">
        <div className="ms-view-in flex-1 flex flex-col">
          <section className="bg-mist py-10 md:py-14" aria-label={product.productLabel}>
            {/* toolbar module — same control rail as the catalog/checkout */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-0 rounded-t-2xl border border-b-0 border-line bg-white px-4 py-3 md:px-5 md:py-3.5">
              <Link
                href="/?view=shop"
                className="ms-label text-hush hover:text-brand transition-colors"
              >
                ← Catalog
              </Link>
              <p className="ms-label text-hush truncate">
                {product.category} / {product.brand || product.merchantName}
              </p>
            </div>

            {/* the sheet — one product on the shopfront frame */}
            <div className="ms-shopfront">
              <div className="grid md:grid-cols-2 rounded-b-2xl border border-t-0 border-line bg-white overflow-hidden shadow-[0_1px_2px_rgba(23,61,43,0.06),0_12px_24px_-16px_rgba(23,61,43,0.28)]">
                {/* image pane — glass, sticker stack, same as the rack tiles */}
                <div className="relative aspect-square bg-paper border-b md:border-b-0 md:border-r border-line">
                  <Image
                    src={product.image || "/products/placeholder.png"}
                    alt={product.productLabel}
                    fill
                    priority
                    sizes="(min-width: 768px) 50vw, 100vw"
                    className="object-cover"
                  />
                  <div className="ms-sticker-stack absolute top-3 left-3 flex flex-col items-start gap-1.5 pointer-events-none">
                    <span className="ms-label ms-sticker px-2.5 py-1 text-ink">
                      {product.category === "GRAINS" ? "Grains" : "Hardware"}
                    </span>
                    {active?.isEac && active.dutyRate === 0 && (
                      <span className="ms-label ms-sticker bg-brand text-white px-2.5 py-1">
                        0% duty
                      </span>
                    )}
                  </div>
                  <span className="ms-label absolute bottom-3 left-3 rounded-lg border border-line bg-white/[0.92] px-2.5 py-1 text-ink">
                    HS {product.hsCode} · origin {product.originCountry}
                  </span>
                </div>

                {/* details column */}
                <div className="p-5 md:p-8 flex flex-col">
                  <p className="ms-label text-hush mb-2">
                    {product.brand} · {product.unitSellingPrice > 0 ? product.merchantName : ""}
                  </p>
                  <h1 className="ms-serif-display min-w-0 break-words text-3xl md:text-4xl mb-4" title={product.productLabel}>
                    {product.productLabel}
                  </h1>

                  {product.description && (
                    <p className="text-sm leading-relaxed mb-6 opacity-80">
                      {product.description}
                    </p>
                  )}

                  {/* pack rail — the same selector slot as the rack */}
                  {product.variants.length > 1 && !isGrain && (
                    <div className="mb-5">
                      <p className="ms-label mb-2 text-hush">Select pack</p>
                      <div
                        className="flex flex-wrap gap-2"
                        role="group"
                        aria-label={`Pack options for ${product.productLabel}`}
                      >
                        {product.variants.map((pv, i) => (
                          <button
                            key={pv.label}
                            onClick={() => setVariantIdx(i)}
                            aria-pressed={i === variantIdx}
                            className={`ms-weight-toggle ${i === variantIdx ? "is-on" : ""}`}
                          >
                            {pv.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* price + stock */}
                  <div className="flex items-baseline justify-between border-t border-line pt-4 mt-auto">
                    <div>
                      <p className="ms-label text-hush mb-1">Price</p>
                      <p
                        key={region}
                        className="ms-price ms-price-flash text-2xl md:text-3xl tracking-tight text-brand"
                      >
                        {priceUsd === null ? "Price unavailable" : totalFmt(displayPriceUsd)}
                      </p>
                    </div>
                    <p className={`ms-label text-right ${out ? "text-red-500" : ""}`}>
                      {out ? (
                        "Sold out"
                      ) : (
                        <>
                          {stockLimit.toLocaleString("en-US")} {isGrain ? "kg" : product.unit} in stock
                        </>
                      )}
                    </p>
                  </div>

                  {/* qty + add / restock alert */}
                  {out ? (
                    <div className="mt-5">
                      {notifyDone ? (
                        <p className="ms-label text-brand flex items-center gap-2">
                          <span aria-hidden="true">✓</span> On the list — we&apos;ll email
                          when it&apos;s back
                        </p>
                      ) : (
                        <form onSubmit={handleNotify} className="flex flex-col gap-1.5">
                          <p className="ms-label mb-1 text-hush">
                            Notify me when it&apos;s back in stock
                          </p>
                          <div className="flex gap-1.5">
                            <input
                              type="email"
                              required
                              value={notifyEmail}
                              onChange={(e) => setNotifyEmail(e.target.value)}
                              placeholder="you@company.com"
                              aria-label={`Email for ${product.productLabel} restock alert`}
                              aria-invalid={notifyError ? true : undefined}
                              className="ms-field flex-1 min-w-0"
                            />
                            <button
                              type="submit"
                              disabled={notifyBusy}
                              className="ms-label ms-key ms-key-ink px-4 shrink-0 disabled:opacity-40"
                            >
                              {notifyBusy ? "…" : "→"}
                            </button>
                          </div>
                          {notifyError && (
                            <p className="text-caption text-red-500" role="alert">
                              {notifyError}
                            </p>
                          )}
                        </form>
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-2 mt-5 items-end">
                      <div className="min-w-0 flex-1" role="group" aria-label="Quantity">
                        <p className="ms-label mb-2 text-hush">Quantity</p>
                        <QuantityInput
                          value={qty}
                          maxStock={stockLimit}
                          step={isGrain ? 10 : 1}
                          minimum={1}
                          unit={isGrain ? "kg" : product.unit.toLowerCase()}
                          productLabel={product.productLabel}
                          onChange={setQty}
                        />
                      </div>
                      <button
                        id="pdp-add"
                        onClick={handleAdd}
                        className="ms-label ms-key flex-1 px-6 py-4"
                      >
                        {qty > 1 ? `Add ${qty} to cart` : "Add to cart"}
                      </button>
                    </div>
                  )}

                  {/* corridor note — the same copy the quick-view quotes */}
                  <p className="ms-label mt-4 text-hush">
                    {active?.isEac && active.dutyRate === 0
                      ? leviesFor(active.region).length > 0
                        ? `EAC origin — no import duty. Border levies and VAT apply at checkout.`
                        : `EAC origin — no import duty. VAT applies at checkout.`
                      : active?.isEac
                        ? `EAC corridor — transitional duty, levies and VAT estimated at checkout.`
                        : `International orders — duty estimated at checkout.`}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer onNavigate={nav} />

      {/* fly-to-cart dot — page-level so it can reach the header badge */}
      <FlyDot />

      <CartDrawer
        open={cartOpen}
        regions={regions}
        region={region}
        onOpenChange={setCartOpen}
        onCheckout={() => {
          if (useCart.getState().lines.length === 0) return;
          setCartOpen(false);
          router.push("/?view=checkout");
        }}
      />
    </div>
  );
}
