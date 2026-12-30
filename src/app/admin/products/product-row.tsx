"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  formatLocalAmount,
  formatLocalNumber,
  priceUnitLabel,
  productLocalPrice,
  productPackWeightKg,
  usdUnitPriceForLocalProductPrice,
} from "@/lib/admin-pricing";
import { productPricePerKg } from "@/lib/variants";
import type { ManagedProduct, StockMovementRow } from "./product-types";

const inputClass =
  "h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

type PriceNotice = {
  from: number;
  to: number;
  oldUsd: number;
};

export function ProductRow({
  product,
  region,
  showUsd,
  toggling,
  onToggleActive,
  onEdit,
  onOpenPhoto,
  onReload,
  onError,
}: {
  product: ManagedProduct;
  region: { currency: string; rateToUsd: number } | null;
  showUsd: boolean;
  toggling: boolean;
  onToggleActive: () => void;
  onEdit: () => void;
  onOpenPhoto: () => void;
  onReload: (message?: string) => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [priceOpen, setPriceOpen] = useState(false);
  const router = useRouter();
  const [priceValue, setPriceValue] = useState("");
  const [priceError, setPriceError] = useState("");
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceNotice, setPriceNotice] = useState<PriceNotice | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [stockOpen, setStockOpen] = useState(false);
  const [stockValue, setStockValue] = useState("");
  const [stockError, setStockError] = useState("");
  const [stockSaving, setStockSaving] = useState(false);
  const [exactStock, setExactStock] = useState(false);

  const [fullDelta, setFullDelta] = useState("");
  const [fullReason, setFullReason] = useState("receipt");
  const [fullNote, setFullNote] = useState("");
  const [fullError, setFullError] = useState("");
  const [fullBusy, setFullBusy] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [movements, setMovements] = useState<StockMovementRow[] | null>(null);

  const unit = priceUnitLabel(product);
  const localPrice = region ? productLocalPrice(product, region) : null;
  const perUnitUsd =
    product.category === "GRAINS"
      ? productPricePerKg(
          product.unitSellingPrice,
          product.variants,
          productPackWeightKg(product)
        ) ?? 0
      : product.unitSellingPrice;
  const lowStock = product.currentStock <= product.minStock;
  const soldOut =
    product.category === "GRAINS"
      ? (product.currentStockKg ?? 0) <= 0
      : product.currentStock <= 0;

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    []
  );

  useEffect(() => {
    if (!priceNotice) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setPriceNotice(null), 10_000);
    return () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
  }, [priceNotice]);

  async function savePrice() {
    setPriceError("");
    const parsed = Number(priceValue.replace(/,/g, "").trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPriceError(`Enter a price greater than zero.`);
      return;
    }
    if (!region) {
      setPriceError("The Uganda exchange rate is not loaded. Refresh and try again.");
      return;
    }
    const nextUsd = usdUnitPriceForLocalProductPrice({
      product,
      local: parsed,
      rateToUsd: region.rateToUsd,
    });
    if (nextUsd === null) {
      setPriceError("This grain product has no pack weight. Open Edit all details to fix it.");
      return;
    }

    setPriceSaving(true);
    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ unitSellingPrice: nextUsd }),
        }
      );
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
      };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setPriceError(result.error ?? "The price could not be saved. Try again.");
        return;
      }
      setPriceOpen(false);
      setPriceValue("");
      setPriceNotice({
        from: localPrice ?? 0,
        to: parsed,
        oldUsd: product.unitSellingPrice,
      });
      await onReload(
        `${product.productLabel}: ${formatLocalNumber(localPrice ?? 0, region.rateToUsd)} to ${formatLocalNumber(parsed, region.rateToUsd)} ${region.currency} per ${unit}. Customers see this now.`
      );
    } catch {
      setPriceError("The price could not be saved. Check your connection and try again.");
    } finally {
      setPriceSaving(false);
    }
  }

  async function undoPrice() {
    if (!priceNotice) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setPriceNotice(null);
    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ unitSellingPrice: priceNotice.oldUsd }),
        }
      );
      const result = (await response.json()) as { success: boolean };
      if (!response.ok || !result.success) {
        onError("The old price could not be restored. Try again.");
        return;
      }
      await onReload(`${product.productLabel}: price restored.`);
    } catch {
      onError("The old price could not be restored. Check your connection and try again.");
    }
  }

  async function submitStock() {
    setStockError("");
    const parsed = Number(stockValue.replace(/,/g, "").trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
      setStockError("Enter a number.");
      return;
    }
    if (!exactStock && parsed <= 0) {
      setStockError("Enter how much stock you received.");
      return;
    }
    if (product.category !== "GRAINS" && !Number.isInteger(parsed)) {
      setStockError("Enter a whole number of units.");
      return;
    }

    const packWeight = productPackWeightKg(product);
    let body: Record<string, unknown>;
    if (product.category === "GRAINS") {
      const currentKg =
        product.currentStockKg ?? product.currentStock * (packWeight || 1);
      const deltaKg = exactStock ? parsed - currentKg : parsed;
      if (deltaKg === 0) {
        setStockError("That is already the stock on the shelf.");
        return;
      }
      body = {
        productId: product.productId,
        deltaKg,
        reason: exactStock ? "count_correction" : "receipt",
        note: exactStock ? "Stock count" : "Stock received",
      };
    } else {
      const delta = exactStock ? parsed - product.currentStock : parsed;
      if (delta === 0) {
        setStockError("That is already the stock on the shelf.");
        return;
      }
      body = {
        productId: product.productId,
        delta,
        reason: exactStock ? "count_correction" : "receipt",
        note: exactStock ? "Stock count" : "Stock received",
      };
    }

    setStockSaving(true);
    try {
      const response = await fetch("/api/admin/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { success: boolean; error?: string };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setStockError(result.error ?? "The stock could not be updated. Try again.");
        return;
      }
      setStockOpen(false);
      setStockValue("");
      setExactStock(false);
      await onReload(
        exactStock
          ? `${product.productLabel}: stock set to ${parsed.toLocaleString("en-US")} ${unit}.`
          : `${product.productLabel}: ${parsed.toLocaleString("en-US")} ${unit} added.`
      );
    } catch {
      setStockError("The stock could not be updated. Check your connection and try again.");
    } finally {
      setStockSaving(false);
    }
  }

  async function submitFullAdjustment() {
    setFullError("");
    const delta = Number(fullDelta.replace(/,/g, "").trim());
    if (!Number.isInteger(delta) || delta === 0) {
      setFullError("Enter a non-zero whole number of packs or units.");
      return;
    }
    setFullBusy(true);
    try {
      const response = await fetch("/api/admin/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.productId,
          delta,
          reason: fullReason,
          note: fullNote.trim() || undefined,
        }),
      });
      const result = (await response.json()) as { success: boolean; error?: string };
      if (!response.ok || !result.success) {
        setFullError(result.error ?? "The adjustment failed. Try again.");
        return;
      }
      setFullDelta("");
      setFullNote("");
      await onReload(
        `Stock adjusted for ${product.productLabel} (${delta > 0 ? "+" : ""}${delta}).`
      );
    } catch {
      setFullError("The adjustment failed. Check your connection and try again.");
    } finally {
      setFullBusy(false);
    }
  }

  async function loadHistory() {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    if (movements) return;
    try {
      const response = await fetch(
        `/api/admin/stock?productId=${encodeURIComponent(product.productId)}&take=8`,
        { cache: "no-store" }
      );
      const data = (await response.json()) as {
        success: boolean;
        movements?: StockMovementRow[];
      };
      setMovements(data.success && Array.isArray(data.movements) ? data.movements : []);
    } catch {
      setMovements([]);
    }
  }

  return (
    <li className="border-b border-line p-4 last:border-b-0 md:grid md:grid-cols-[64px_minmax(0,1fr)_180px_180px_auto] md:items-center md:gap-4">
      <div className="flex items-start gap-3 md:col-span-2 md:gap-4">
        <button
          aria-label={`Change photo for ${product.productLabel}`}
          className="relative size-14 shrink-0 overflow-hidden rounded-md border border-line bg-mist"
          onClick={onOpenPhoto}
          type="button"
        >
          {product.image ? (
            <Image
              alt=""
              className="object-cover"
              fill
              sizes="56px"
              src={product.image}
            />
          ) : (
            <span className="flex size-full items-center justify-center px-1 text-center text-xs font-medium leading-tight text-hush">
              No photo
            </span>
          )}
        </button>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-base font-semibold text-ink">{product.productLabel}</h3>
            <span className="rounded-sm bg-mist px-2 py-0.5 text-sm font-medium text-hush">
              {product.category === "GRAINS" ? "Grain" : "Hardware"}
            </span>
            {soldOut ? (
              <span className="rounded-sm bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-800">
                Out of stock
              </span>
            ) : lowStock ? (
              <span className="rounded-sm bg-orange-50 px-2 py-0.5 text-sm font-semibold text-orange-800">
                Low stock
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-hush">
            {product.productId} · {product.unit.toLowerCase()}
          </p>
        </div>
      </div>

      <div className="mt-3 md:mt-0">
        {priceOpen ? (
          <div className="space-y-2 rounded-md border border-line bg-mist p-3">
            <label
              className="block text-sm font-medium text-ink"
              htmlFor={`price-${product.id}`}
            >
              New price per {unit}
            </label>
            <div className="flex items-center gap-1">
              <span className="text-base font-medium text-hush">
                {region?.currency ?? "UGX"}
              </span>
              <input
                className={inputClass}
                id={`price-${product.id}`}
                inputMode="decimal"
                onChange={(event) => setPriceValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void savePrice();
                  }
                }}
                value={priceValue}
              />
              <span className="shrink-0 text-sm text-hush">per {unit}</span>
            </div>
            {priceError ? (
              <p className="text-sm text-destructive" role="alert">
                {priceError}
              </p>
            ) : null}
            {region ? (
              <p className="text-sm leading-6 text-hush">
                Prices are held in US dollars. Today 1 US dollar ={" "}
                {region.rateToUsd.toLocaleString("en-US")} {region.currency}.
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                disabled={priceSaving}
                onClick={() => void savePrice()}
                type="button"
              >
                {priceSaving ? "Saving..." : "Save"}
              </button>
              <button
                className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist"
                onClick={() => {
                  setPriceOpen(false);
                  setPriceError("");
                }}
                type="button"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              className="min-h-11 rounded-md text-left hover:bg-mist"
              onClick={() => {
                setPriceValue(localPrice === null ? "" : String(localPrice));
                setPriceError("");
                setPriceOpen(true);
              }}
              type="button"
            >
              <span className="text-2xl font-semibold text-ink">
                {showUsd
                  ? usd.format(perUnitUsd)
                  : localPrice === null
                    ? "—"
                    : formatLocalAmount(localPrice, region ?? { currency: "UGX", rateToUsd: 1 })}
              </span>
              <span className="text-sm text-hush"> / {unit}</span>
              {/* Dollars appear only when the owner asked for them with the
                  "Show US dollars" toggle; the default view is shillings. */}
              {showUsd && localPrice !== null && region ? (
                <span className="block text-sm text-hush">
                  {formatLocalAmount(localPrice, region)} per {unit}
                </span>
              ) : null}
            </button>
            {priceNotice && region ? (
              <p
                className="mt-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900"
                role="status"
              >
                {product.productLabel}: {formatLocalNumber(priceNotice.from, region.rateToUsd)} to{" "}
                {formatLocalNumber(priceNotice.to, region.rateToUsd)} {region.currency} per {unit}.
                Customers see this now.{" "}
                <button
                  className="min-h-11 font-semibold text-brand underline underline-offset-4"
                  onClick={() => void undoPrice()}
                  type="button"
                >
                  Undo
                </button>
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="mt-3 md:mt-0">
        <p className="text-sm text-hush">
          In stock:{" "}
          <span className={`font-semibold ${lowStock ? "text-destructive" : "text-ink"}`}>
            {product.category === "GRAINS"
              ? `${(product.currentStockKg ?? 0).toLocaleString("en-US", {
                  maximumFractionDigits: 1,
                })} kg`
              : `${product.currentStock.toLocaleString("en-US")} ${product.unit.toLowerCase()}`}
          </span>
        </p>
        {stockOpen ? (
          <div className="mt-2 space-y-2 rounded-md border border-line bg-mist p-3">
            <label
              className="block text-sm font-medium text-ink"
              htmlFor={`stock-${product.id}`}
            >
              {exactStock
                ? `Set the exact stock (${unit})`
                : `How many ${unit} did you receive?`}
            </label>
            <input
              className={inputClass}
              id={`stock-${product.id}`}
              inputMode="decimal"
              onChange={(event) => setStockValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void submitStock();
                }
              }}
              value={stockValue}
            />
            {stockError ? (
              <p className="text-sm text-destructive" role="alert">
                {stockError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                disabled={stockSaving}
                onClick={() => void submitStock()}
                type="button"
              >
                {stockSaving ? "Saving..." : "Save"}
              </button>
              <button
                className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist"
                onClick={() => {
                  setStockOpen(false);
                  setStockError("");
                }}
                type="button"
              >
                Cancel
              </button>
              <button
                className="min-h-11 text-sm font-semibold text-brand underline underline-offset-4"
                onClick={() => {
                  setExactStock((current) => !current);
                  setStockError("");
                }}
                type="button"
              >
                {exactStock ? "Add stock instead" : "Set exact stock"}
              </button>
            </div>
            <details className="rounded-md border border-line bg-white p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">
                Full stock adjustment
              </summary>
              <div className="mt-3 space-y-3">
                <div className="space-y-1">
                  <label
                    className="block text-sm font-medium text-ink"
                    htmlFor={`full-delta-${product.id}`}
                  >
                    Change in {product.unit.toLowerCase()} (+ receipt / − loss)
                  </label>
                  <input
                    className={inputClass}
                    id={`full-delta-${product.id}`}
                    inputMode="numeric"
                    onChange={(event) => setFullDelta(event.target.value)}
                    placeholder="e.g. 40 or -2"
                    value={fullDelta}
                  />
                </div>
                <div className="space-y-1">
                  <label
                    className="block text-sm font-medium text-ink"
                    htmlFor={`full-reason-${product.id}`}
                  >
                    Reason
                  </label>
                  <select
                    className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink"
                    id={`full-reason-${product.id}`}
                    onChange={(event) => setFullReason(event.target.value)}
                    value={fullReason}
                  >
                    <option value="receipt">Stock received</option>
                    <option value="count_correction">Count correction</option>
                    <option value="damage">Damage / loss</option>
                    <option value="adjustment">Other adjustment</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    className="block text-sm font-medium text-ink"
                    htmlFor={`full-note-${product.id}`}
                  >
                    Note (optional)
                  </label>
                  <input
                    className={inputClass}
                    id={`full-note-${product.id}`}
                    maxLength={500}
                    onChange={(event) => setFullNote(event.target.value)}
                    value={fullNote}
                  />
                </div>
                {fullError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {fullError}
                  </p>
                ) : null}
                <button
                  className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                  disabled={fullBusy}
                  onClick={() => void submitFullAdjustment()}
                  type="button"
                >
                  {fullBusy ? "Applying..." : "Apply adjustment"}
                </button>
              </div>
            </details>
            <button
              className="min-h-11 text-sm font-semibold text-brand underline underline-offset-4"
              onClick={() => void loadHistory()}
              type="button"
            >
              {historyOpen ? "Hide stock history" : "Stock history"}
            </button>
            {historyOpen ? (
              movements === null ? (
                <p className="text-sm text-hush">Loading stock history...</p>
              ) : movements.length ? (
                <ul className="divide-y divide-line border-t border-line">
                  {movements.map((movement) => (
                    <li
                      className="flex flex-wrap justify-between gap-2 py-2 text-sm text-hush"
                      key={movement.id}
                    >
                      <span className="text-ink">
                        {movement.delta > 0 ? `+${movement.delta}` : movement.delta}{" "}
                        {movement.unit ?? product.unit} ·{" "}
                        {movement.reason.replaceAll("_", " ")}
                        {movement.note ? ` · ${movement.note}` : ""}
                      </span>
                      <span>
                        {new Date(movement.createdAt).toLocaleString("en-GB", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-hush">No stock movements yet.</p>
              )
            ) : null}
          </div>
        ) : (
          <button
            className="min-h-11 rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-mist"
            onClick={() => {
              setStockValue("");
              setStockError("");
              setExactStock(false);
              setStockOpen(true);
            }}
            type="button"
          >
            Add stock
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 md:mt-0 md:flex-col md:items-end md:justify-start">
        <button
          aria-checked={product.isActive}
          aria-label={`${product.productLabel} ${product.isActive ? "on shop" : "hidden"}`}
          className="flex min-h-11 items-center gap-2"
          disabled={toggling}
          onClick={onToggleActive}
          role="switch"
          type="button"
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
              product.isActive ? "border-brand bg-brand" : "border-line bg-paper-deep"
            }`}
          >
            <span
              className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                product.isActive ? "translate-x-6" : "translate-x-0.5"
              }`}
            />
          </span>
          <span className="text-sm font-medium text-ink">
            {toggling ? "Working..." : product.isActive ? "On shop" : "Hidden"}
          </span>
        </button>
        <button
          className="min-h-11 rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-mist"
          onClick={onEdit}
          type="button"
        >
          Edit all details
        </button>
      </div>
    </li>
  );
}
