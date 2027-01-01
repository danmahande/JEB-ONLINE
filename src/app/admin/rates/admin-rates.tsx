"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ProductVariant } from "@/lib/types";
import {
  formatLocalAmount,
  productLocalPrice,
  rateChangeCheck,
  type PricingRegion,
  type RateChangeLevel,
} from "@/lib/admin-pricing";
import { countryDisplayName } from "@/lib/region-display";

type RateRegion = {
  region: string;
  countryName: string;
  currency: string;
  symbol: string;
  rateToUsd: number;
  autoRefresh: boolean;
  fxUpdatedAt: string | null;
};

type ExampleProduct = {
  id: string;
  productLabel: string;
  category: "GRAINS" | "HARDWARE" | string;
  unit: string;
  weight: string | null;
  unitSellingPrice: number;
  variants: ProductVariant[];
};

type RatesResponse = {
  success: boolean;
  error?: string;
  regions?: RateRegion[];
  products?: ExampleProduct[];
};

const inputClass =
  "h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30";

function when(iso: string | null): string {
  if (!iso) return "Not yet";
  return new Date(iso).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Four decimals is plenty for a rate; the live feed sends nine. */
function rateInputValue(rate: number): string {
  return String(Number(rate.toFixed(4)));
}

/** "900" or "10.5" — a percent the owner can read back. */
function formatPercent(percent: number): string {
  return String(Math.round(Math.abs(percent) * 10) / 10);
}

function priceFor(
  product: ExampleProduct,
  region: PricingRegion
): { amount: number; unit: string } | null {
  const amount = productLocalPrice(product, region);
  if (amount === null) return null;
  return {
    amount,
    unit: product.category === "GRAINS" ? "kg" : product.unit.toLowerCase(),
  };
}

export function AdminRates() {
  const router = useRouter();
  const [regions, setRegions] = useState<RateRegion[]>([]);
  const [products, setProducts] = useState<ExampleProduct[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmRegion, setConfirmRegion] = useState<string | null>(null);
  const [pendingRate, setPendingRate] = useState<number | null>(null);
  const [confirmLevel, setConfirmLevel] = useState<RateChangeLevel>("ok");
  const [confirmPercent, setConfirmPercent] = useState(0);
  const [confirmTick, setConfirmTick] = useState(false);
  const [undo, setUndo] = useState<{
    region: string;
    currency: string;
    oldRate: number;
    newRate: number;
  } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingRegion, setSavingRegion] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    []
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/rates", { cache: "no-store" });
      const result = (await response.json()) as RatesResponse;
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success || !result.regions) {
        setError(result.error ?? "Exchange rates could not be loaded.");
        return;
      }
      setRegions(result.regions);
      setProducts(result.products ?? []);
      setDrafts(
        Object.fromEntries(
          result.regions.map((region) => [region.region, rateInputValue(region.rateToUsd)])
        )
      );
    } catch {
      setError("Exchange rates could not be loaded. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  const examples = useMemo(() => {
    if (!confirmRegion || pendingRate === null) return [];
    const region = regions.find((item) => item.region === confirmRegion);
    if (!region) return [];
    return products.map((product) => ({
      product,
      before: priceFor(product, {
        currency: region.currency,
        rateToUsd: region.rateToUsd,
      }),
      after: priceFor(product, {
        currency: region.currency,
        rateToUsd: pendingRate,
      }),
    }));
  }, [confirmRegion, pendingRate, products, regions]);

  function askConfirm(region: RateRegion) {
    setError("");
    setNotice("");
    const value = Number(drafts[region.region]);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a rate greater than zero.");
      return;
    }
    const change = rateChangeCheck(region.rateToUsd, value);
    setPendingRate(value);
    setConfirmRegion(region.region);
    setConfirmLevel(change.level);
    setConfirmPercent(change.percent);
    setConfirmTick(false);
  }

  async function saveRate() {
    if (!confirmRegion || pendingRate === null) return;
    const before = regions.find((item) => item.region === confirmRegion);
    const oldRate = before?.rateToUsd ?? pendingRate;
    const currency = before?.currency ?? "";
    setSavingRegion(confirmRegion);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/rates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // confirmLargeChange goes out only after the owner ticked
        // "Yes, this rate is correct" on a change the page flagged.
        body: JSON.stringify({
          region: confirmRegion,
          rateToUsd: pendingRate,
          ...(confirmTick ? { confirmLargeChange: true } : {}),
        }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
        region?: RateRegion;
      };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setError(result.error ?? "The exchange rate could not be saved.");
        return;
      }
      if (result.region) {
        const updated = result.region;
        setRegions((current) =>
          current.map((item) =>
            item.region === updated.region ? updated : item
          )
        );
        setDrafts((current) => ({
          ...current,
          [updated.region]: rateInputValue(updated.rateToUsd),
        }));
      }
      setUndo({ region: confirmRegion, currency, oldRate, newRate: pendingRate });
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), 30_000);
      setConfirmRegion(null);
      setPendingRate(null);
      setConfirmTick(false);
    } catch {
      setError("The exchange rate could not be saved. Check your connection and retry.");
    } finally {
      setSavingRegion(null);
    }
  }

  async function undoRate() {
    if (!undo) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setSavingRegion(undo.region);
    setError("");
    setNotice("");
    try {
      // Restoring the old rate is itself a big change whenever the save was
      // one, so the undo always carries the confirmation.
      const response = await fetch("/api/admin/rates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region: undo.region,
          rateToUsd: undo.oldRate,
          confirmLargeChange: true,
        }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
        region?: RateRegion;
      };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setError(result.error ?? "The old rate could not be restored. Try again.");
        return;
      }
      if (result.region) {
        const updated = result.region;
        setRegions((current) =>
          current.map((item) =>
            item.region === updated.region ? updated : item
          )
        );
        setDrafts((current) => ({
          ...current,
          [updated.region]: rateInputValue(updated.rateToUsd),
        }));
      }
      setNotice(
        `Rate changed back to ${undo.oldRate.toLocaleString("en-US")} ${undo.currency}.`
      );
      setUndo(null);
    } catch {
      setError("The old rate could not be restored. Check your connection and try again.");
    } finally {
      setSavingRegion(null);
    }
  }

  async function toggleAuto(region: RateRegion, next: boolean) {
    setError("");
    setNotice("");
    setSavingRegion(region.region);
    try {
      const response = await fetch("/api/admin/rates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region: region.region, autoRefresh: next }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
        region?: RateRegion;
      };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setError(result.error ?? "The automatic-update setting could not be saved.");
        return;
      }
      if (result.region) {
        setRegions((current) =>
          current.map((item) =>
            item.region === result.region?.region ? result.region : item
          )
        );
      }
      setNotice(
        next
          ? `${region.currency} will update automatically from the live exchange rate.`
          : `${region.currency} is now held at the rate you set.`
      );
    } catch {
      setError("The automatic-update setting could not be saved. Check your connection and retry.");
    } finally {
      setSavingRegion(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="border-b border-line pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Exchange rates</h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-hush">
          Customers pay in their own currency. These rates turn the US dollar
          prices in your catalog into shillings. The Uganda rate is held steady
          so the prices you set do not move on their own.
        </p>
      </header>

      {undo ? (
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-green-200 bg-green-50 px-4 py-3"
          role="status"
        >
          <p className="text-sm text-green-900">
            Rate changed from {undo.oldRate.toLocaleString("en-US")} to{" "}
            {undo.newRate.toLocaleString("en-US")} {undo.currency}.
          </p>
          <button
            className="min-h-11 rounded-md border border-green-300 bg-white px-4 text-sm font-semibold text-green-900 hover:bg-green-100 disabled:opacity-50"
            disabled={savingRegion === undo.region}
            onClick={() => void undoRate()}
            type="button"
          >
            {savingRegion === undo.region ? "Undoing..." : "Undo"}
          </button>
        </div>
      ) : null}
      {notice ? (
        <p
          className="mt-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
          role="status"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-6 text-sm text-hush" role="status">
          Loading exchange rates...
        </p>
      ) : (
        <section aria-label="Exchange rates" className="mt-6 space-y-3">
          {regions.map((region) => {
            const isConfirming = confirmRegion === region.region;
            return (
              <div
                className="rounded-md border border-line bg-white p-4 sm:p-5"
                key={region.region}
              >
                <div className="grid gap-4 md:grid-cols-[1.1fr_1.3fr_1.2fr] md:items-end">
                  <div>
                    <p className="text-base font-semibold text-ink">
                      {countryDisplayName(region.countryName)}
                    </p>
                    <p className="mt-1 text-sm text-hush">
                      {region.currency} · {region.symbol}
                    </p>
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-ink"
                      htmlFor={`rate-${region.region}`}
                    >
                      1 US dollar =
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        className={inputClass}
                        id={`rate-${region.region}`}
                        inputMode="decimal"
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [region.region]: event.target.value,
                          }))
                        }
                        value={drafts[region.region] ?? ""}
                      />
                      <span className="shrink-0 text-sm font-medium text-hush">
                        {region.currency}
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-6 text-hush">
                      Current rate: {rateInputValue(region.rateToUsd)} {region.currency}{" "}
                      per US dollar · Last changed: {when(region.fxUpdatedAt)}
                    </p>
                    <p className="text-sm leading-6 text-hush">
                      Check today&apos;s rate, for example by searching USD to{" "}
                      {region.currency}.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      aria-checked={region.autoRefresh}
                      className="flex min-h-11 items-center justify-between gap-3 text-left"
                      onClick={() => void toggleAuto(region, !region.autoRefresh)}
                      role="switch"
                      type="button"
                    >
                      <span className="text-sm font-medium text-ink">
                        Update automatically
                      </span>
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                          region.autoRefresh
                            ? "border-brand bg-brand"
                            : "border-line bg-paper-deep"
                        }`}
                      >
                        <span
                          className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                            region.autoRefresh ? "translate-x-6" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    </button>
                    <button
                      className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                      disabled={savingRegion === region.region}
                      onClick={() => askConfirm(region)}
                      type="button"
                    >
                      {savingRegion === region.region ? "Saving..." : "Save rate"}
                    </button>
                  </div>
                </div>

                {!region.autoRefresh ? (
                  <p className="mt-3 text-sm text-hush">
                    This rate is held. It changes only when you save a new one.
                  </p>
                ) : null}

                {isConfirming && pendingRate !== null ? (
                  <div
                    className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4"
                    role="region"
                    aria-label={`Confirm ${region.currency} rate change`}
                  >
                    <p className="text-base font-semibold text-ink">
                      Change 1 US dollar from {region.rateToUsd.toLocaleString("en-US")} to{" "}
                      {pendingRate.toLocaleString("en-US")} {region.currency}?
                    </p>
                    <p className="mt-1 text-sm text-ink">
                      This changes the shilling price of every product.
                    </p>
                    {confirmLevel !== "ok" ? (
                      <div className="mt-3 rounded-md border border-amber-400 bg-amber-100 p-3">
                        <p className="text-sm font-semibold text-amber-900">
                          This is a big change: {formatPercent(confirmPercent)} percent{" "}
                          {confirmPercent >= 0 ? "higher" : "lower"}.
                        </p>
                        {(() => {
                          const example = examples.find(
                            (item) => item.before && item.after
                          );
                          if (!example || !example.before || !example.after) {
                            return null;
                          }
                          return (
                            <p className="mt-1 text-sm leading-6 text-amber-900">
                              For example, {example.product.productLabel} would go
                              from {formatLocalAmount(example.before.amount, region)}{" "}
                              to{" "}
                              {formatLocalAmount(example.after.amount, {
                                currency: region.currency,
                                rateToUsd: pendingRate,
                              })}{" "}
                              per {example.before.unit}. Check the number before
                              you save.
                            </p>
                          );
                        })()}
                        {examples.every((item) => !item.before || !item.after) ? (
                          <p className="mt-1 text-sm leading-6 text-amber-900">
                            Check the number before you save.
                          </p>
                        ) : null}
                        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
                          <input
                            checked={confirmTick}
                            className="size-6 shrink-0 accent-brand"
                            onChange={(event) => setConfirmTick(event.target.checked)}
                            type="checkbox"
                          />
                          <span className="text-sm font-medium text-ink">
                            Yes, this rate is correct
                          </span>
                        </label>
                      </div>
                    ) : null}
                    {examples.length ? (
                      <ul className="mt-3 space-y-2">
                        {examples.map(({ product, before, after }) => (
                          <li
                            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm"
                            key={product.id}
                          >
                            <span className="font-medium text-ink">{product.productLabel}</span>
                            <span className="text-hush">
                              {before
                                ? `${formatLocalAmount(before.amount, region)} / ${before.unit}`
                                : "—"}{" "}
                              →{" "}
                              {after ? (
                                <span className="font-semibold text-ink">
                                  {formatLocalAmount(after.amount, {
                                    currency: region.currency,
                                    rateToUsd: pendingRate,
                                  })}{" "}
                                  / {after.unit}
                                </span>
                              ) : (
                                "—"
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-hush">
                        No products to preview yet.
                      </p>
                    )}
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <button
                        className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                        disabled={
                          savingRegion === region.region ||
                          (confirmLevel !== "ok" && !confirmTick)
                        }
                        onClick={() => void saveRate()}
                        type="button"
                      >
                        {savingRegion === region.region ? "Saving..." : "Yes, change it"}
                      </button>
                      <button
                        className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist"
                        onClick={() => {
                          setConfirmRegion(null);
                          setPendingRate(null);
                        }}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}
