"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RegionConfig } from "@/lib/types";
import {
  priceUnitLabel,
  productLocalPrice,
  usdUnitPriceForLocalProductPrice,
} from "@/lib/admin-pricing";
import { countryDisplayName } from "@/lib/region-display";
import { ProductImageField } from "./product-image-field";
import { ProductList } from "./product-list";
import type { ManagedProduct } from "./product-types";
import { QuickAddForm } from "./quick-add-form";

type VariantDraft = {
  label: string;
  priceDelta: string;
  weightKg: string;
};

type ProductDraft = {
  productId: string;
  productLabel: string;
  description: string;
  brand: string;
  variant: string;
  category: "GRAINS" | "HARDWARE";
  unit: string;
  weight: string;
  minStock: string;
  unitCost: string;
  unitSellingPrice: string;
  /** Owner-facing price in the home currency (UGX per kg/unit). Kept beside
   *  the stored dollar price so the full form can speak shillings. */
  unitSellingPriceLocal: string;
  openingStock: string;
  image: string;
  hsCode: string;
  originCountry: string;
  variants: VariantDraft[];
};

type ProductResponse = {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  products?: ManagedProduct[];
  product?: ManagedProduct;
};

function responseError(result: ProductResponse, fallback: string): string {
  const fieldError = Object.values(result.fieldErrors ?? {})
    .flat()
    .find((message): message is string => Boolean(message));
  return fieldError
    ? `${result.error ?? fallback} ${fieldError}`
    : result.error ?? fallback;
}

const emptyDraft: ProductDraft = {
  productId: "",
  productLabel: "",
  description: "",
  brand: "",
  variant: "",
  category: "GRAINS",
  unit: "BAG",
  weight: "",
  minStock: "10",
  unitCost: "0",
  unitSellingPrice: "0",
  unitSellingPriceLocal: "",
  openingStock: "0",
  image: "",
  hsCode: "",
  originCountry: "UG",
  variants: [],
};

function draftFromProduct(
  product: ManagedProduct,
  region?: { currency: string; rateToUsd: number } | null
): ProductDraft {
  const localPrice = region ? productLocalPrice(product, region) : null;
  return {
    productId: product.productId,
    productLabel: product.productLabel,
    description: product.description ?? "",
    brand: product.brand ?? "",
    variant: product.variant ?? "",
    category: product.category === "HARDWARE" ? "HARDWARE" : "GRAINS",
    unit: product.unit,
    weight: product.weight ?? "",
    minStock: String(product.minStock),
    unitCost: String(product.unitCost),
    unitSellingPrice: String(product.unitSellingPrice),
    unitSellingPriceLocal: localPrice === null ? "" : String(localPrice),
    openingStock: String(product.currentStock),
    image: product.image ?? "",
    hsCode: product.hsCode ?? "",
    originCountry: product.originCountry,
    variants: product.variants.map((variant) => ({
      label: variant.label,
      priceDelta: String(variant.priceDelta),
      weightKg: String(variant.weightKg),
    })),
  };
}

function fieldValue(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

export function AdminProducts() {
  const router = useRouter();
  const [products, setProducts] = useState<ManagedProduct[]>([]);
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  // Snapshot of what the form was opened with, so the dirty check can tell
  // "untouched" from "the owner typed something" without recomputing the
  // product-to-draft mapping on every render.
  const draftBaselineRef = useRef<string>(JSON.stringify(emptyDraft));
  /// Products with an isActive PATCH in flight, so that row's button can be
  /// disabled without freezing the rest of the list.
  const [togglingIds, setTogglingIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  // the form starts COLLAPSED — the inventory list is the daily surface;
  // a ~700px always-open form pushed it below the fold
  const [formOpen, setFormOpen] = useState(false);
  const [quickFormOpen, setQuickFormOpen] = useState(false);
  const [regions, setRegions] = useState<RegionConfig[]>([]);
  const [showUsd, setShowUsd] = useState(false);
  const [filter, setFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadProducts = useCallback(
    async (signal?: AbortSignal, silent = false): Promise<boolean> => {
      if (!silent) setLoading(true);
      setError("");

      try {
        const response = await fetch("/api/admin/products", {
          cache: "no-store",
          signal,
        });
        const result = (await response.json()) as ProductResponse;

        if (response.status === 401) {
          router.replace("/admin/login");
          return false;
        }
        if (!response.ok || !result.success || !Array.isArray(result.products)) {
          setError(result.error ?? "Products could not be loaded.");
          return false;
        }

        setProducts(result.products);
        return true;
      } catch {
        if (!signal?.aborted) {
          setError("Products could not be loaded. Check your connection and retry.");
        }
        return false;
      } finally {
        if (!signal?.aborted && !silent) setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void loadProducts(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [loadProducts]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/fx", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { success?: boolean; regions?: RegionConfig[] }) => {
        if (!cancelled && data.success && Array.isArray(data.regions)) {
          setRegions(data.regions);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const ugRegion = useMemo(
    () => regions.find((region) => region.region === "UG") ?? null,
    [regions]
  );

  const reloadFromRow = useCallback(
    async (message?: string) => {
      setError("");
      const refreshed = await loadProducts(undefined, true);
      if (message) {
        setNotice(refreshed ? message : "Saved, but the product list could not refresh.");
      }
    },
    [loadProducts]
  );

  const visibleProducts = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return products.filter((product) => {
      const matchesQuery =
        !query ||
        product.productLabel.toLowerCase().includes(query) ||
        product.productId.toLowerCase().includes(query) ||
        (product.brand ?? "").toLowerCase().includes(query);
      const matchesCategory =
        categoryFilter === "ALL" || product.category === categoryFilter;
      return matchesQuery && matchesCategory;
    });
  }, [categoryFilter, filter, products]);

  const activeCount = products.filter((product) => product.isActive).length;
  const lowStockCount = products.filter(
    (product) => product.isActive && product.currentStock <= product.minStock
  ).length;
  const editingProduct =
    editingId === null ? null : products.find((product) => product.id === editingId) ?? null;
  const editingLocalPrice =
    editingProduct && ugRegion ? productLocalPrice(editingProduct, ugRegion) : null;
  const effectiveLocalPrice =
    draft.unitSellingPriceLocal ||
    (editingLocalPrice === null ? "" : String(editingLocalPrice));

  function updateDraft<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  /** The full form asks for shillings, but the catalog stores dollars. Keep
   *  both in the draft: the local string is what the owner sees, the dollar
   *  string is what PATCH sends. */
  function updateLocalPrice(value: string) {
    setDraft((current) => {
      const parsed = Number(value.replace(/,/g, "").trim());
      const variants = current.variants
        .filter((variant) => variant.label.trim())
        .map((variant) => ({
          label: variant.label.trim(),
          priceDelta: Number(variant.priceDelta) || 0,
          weightKg: Number(variant.weightKg) || 0,
        }));
      const usdPrice =
        ugRegion && Number.isFinite(parsed) && parsed >= 0
          ? usdUnitPriceForLocalProductPrice({
              product: {
                category: current.category,
                unitSellingPrice: 0,
                variants,
                weight: current.weight,
              },
              local: parsed,
              rateToUsd: ugRegion.rateToUsd,
            })
          : null;
      return {
        ...current,
        unitSellingPriceLocal: value,
        unitSellingPrice: usdPrice === null ? "" : String(usdPrice),
      };
    });
  }

  /**
   * True when the form holds anything the owner typed. Compared against the
   * baseline this form was opened with (an existing product, or empty for a new
   * one), so an untouched edit form is not treated as dirty.
   *
   * draftBaselineRef rather than a computed default because draftFromProduct is
   * not pure-on-call: recomputing it here would fight the controlled inputs.
   */
  function isDraftDirty(): boolean {
    return JSON.stringify(draft) !== draftBaselineRef.current;
  }

  function beginEdit(product: ManagedProduct) {
    if (imageUploading) return;
    const next = draftFromProduct(product, ugRegion);
    setEditingId(product.id);
    setDraft(next);
    draftBaselineRef.current = JSON.stringify(next);
    setFormOpen(true);
    setError("");
    setNotice("");
  }

  function cancelEdit() {
    if (imageUploading) return;
    // A 15-field draft used to be discarded by a button sitting directly under
    // the header the owner just clicked. Ask only when there is something to
    // lose, so the common open-then-close path stays one click.
    if (isDraftDirty() && !window.confirm("Discard the unsaved product details?")) {
      return;
    }
    setEditingId(null);
    setDraft(emptyDraft);
    draftBaselineRef.current = JSON.stringify(emptyDraft);
    setFormOpen(false);
    setError("");
    setNotice("");
  }

  /* scroll/focus moved here from beginEdit: the heading only exists once the
     collapsed form has rendered, so the imperative same-tick DOM lookup would
     miss. The effect fires after render on every open or edit-target change. */
  useEffect(() => {
    if (!formOpen && !quickFormOpen) return;
    const heading = document.getElementById("product-form-heading");
    heading?.scrollIntoView({ behavior: "smooth", block: "start" });
    heading?.focus();
  }, [formOpen, quickFormOpen, editingId]);

  function updateVariant(index: number, field: keyof VariantDraft, value: string) {
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, [field]: value } : variant
      ),
    }));
  }

  function addVariant() {
    setDraft((current) => ({
      ...current,
      variants: [...current.variants, { label: "", priceDelta: "0", weightKg: "0" }],
    }));
  }

  function removeVariant(index: number) {
    setDraft((current) => ({
      ...current,
      variants: current.variants.filter((_, variantIndex) => variantIndex !== index),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (imageUploading) return;
    setError("");
    setNotice("");
    setSaving(true);

    const payload = {
      productId: draft.productId,
      productLabel: draft.productLabel,
      description: draft.description,
      brand: draft.brand,
      variant: draft.variant,
      category: draft.category,
      unit: draft.unit,
      weight: draft.weight,
      minStock: fieldValue(draft.minStock),
      unitCost: fieldValue(draft.unitCost),
      unitSellingPrice: fieldValue(draft.unitSellingPrice),
      image: draft.image,
      hsCode: draft.hsCode,
      originCountry: draft.originCountry,
      variants: draft.variants
        .filter((variant) => variant.label.trim())
        .map((variant) => ({
          label: variant.label,
          priceDelta: fieldValue(variant.priceDelta),
          weightKg: fieldValue(variant.weightKg),
        })),
    };

    try {
      const response = await fetch(
        editingId
          ? `/api/admin/products/${encodeURIComponent(editingId)}`
          : "/api/admin/products",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editingId ? payload : { ...payload, openingStock: fieldValue(draft.openingStock) }
          ),
        }
      );
      const result = (await response.json()) as ProductResponse;

      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setError(
          responseError(result, "Product could not be saved. Check the details and retry.")
        );
        return;
      }

      const refreshed = await loadProducts();
      setEditingId(null);
      setDraft(emptyDraft);
      setFormOpen(false);
      setNotice(
        refreshed
          ? editingId
            ? "Product details saved."
            : "Product added to the catalog."
          : "Product saved, but the product list could not refresh."
      );
    } catch {
      setError("Product could not be saved. Check your connection and retry.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(product: ManagedProduct) {
    setError("");
    setNotice("");
    // A double-click during the PATCH + full list reload (~1-2s) used to fire a
    // second toggle and could land the product in the opposite state from the
    // label the owner read. Per-item flag, not a global one, so other rows stay
    // usable while this one settles.
    setTogglingIds((current) => [...current, product.id]);

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !product.isActive }),
        }
      );
      const result = (await response.json()) as ProductResponse;

      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setError(responseError(result, "Product status could not be changed."));
        return;
      }

      await loadProducts(undefined, true);
      setNotice(product.isActive ? "Product hidden from the storefront." : "Product is live again.");
    } catch {
      setError("Product status could not be changed. Check your connection and retry.");
    } finally {
      setTogglingIds((current) => current.filter((id) => id !== product.id));
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="border-b border-line pb-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">
            Product catalog
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-hush">
            Add and update the products customers can buy. Hiding a product keeps its record
            and order history intact.
          </p>
        </div>
      </header>

      <section
        aria-label="Catalog overview"
        className="mt-6 grid gap-3 sm:grid-cols-3"
      >
        <div className="rounded-md border border-line bg-white p-4">
          <p className="text-sm font-medium text-hush">Products</p>
          <p className="mt-2 text-2xl font-semibold text-ink">{products.length}</p>
        </div>
        <div className="rounded-md border border-line bg-white p-4">
          <p className="text-sm font-medium text-hush">Live in store</p>
          <p className="mt-2 text-2xl font-semibold text-ink">{activeCount}</p>
        </div>
        <div className="rounded-md border border-line bg-white p-4">
          <p className="text-sm font-medium text-hush">At or below the warn level</p>
          <p className="mt-2 text-2xl font-semibold text-ink">{lowStockCount}</p>
        </div>
      </section>

      <section
        aria-label="Product form"
        className="mt-8 rounded-md border border-line bg-white p-5 sm:p-7"
      >
        {quickFormOpen ? (
          <div>
            <div className="flex flex-col gap-2 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-hush">Quick add</p>
                <h2
                  className="mt-1 text-2xl font-semibold tracking-tight text-ink"
                  id="product-form-heading"
                  tabIndex={-1}
                >
                  Add a product
                </h2>
              </div>
              <Button onClick={() => setQuickFormOpen(false)} type="button" variant="outline">
                Close
              </Button>
            </div>
            <div className="mt-6">
              {ugRegion ? (
                <QuickAddForm
                  existingCodes={products.map((product) => product.productId)}
                  onCancel={() => setQuickFormOpen(false)}
                  onOpenFullForm={() => {
                    setQuickFormOpen(false);
                    setEditingId(null);
                    setDraft(emptyDraft);
                    draftBaselineRef.current = JSON.stringify(emptyDraft);
                    setFormOpen(true);
                    setError("");
                    setNotice("");
                  }}
                  onSaved={async () => {
                    await loadProducts(undefined, true);
                  }}
                  regions={regions}
                  ugRegion={ugRegion}
                />
              ) : (
                <p className="text-sm text-hush" role="status">
                  Loading the Uganda exchange rate...
                </p>
              )}
            </div>
          </div>
        ) : formOpen ? (
        <div className="flex flex-col gap-2 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-hush">
              Catalog details
            </p>
            <h2
              className="mt-1 text-2xl font-semibold leading-none tracking-tight text-ink"
              id="product-form-heading"
              tabIndex={-1}
            >
              {editingId ? "Edit product" : "Add a product"}
            </h2>
          </div>
          {editingId ? (
            <Button disabled={imageUploading} onClick={cancelEdit} type="button" variant="secondary">
              Cancel edit
            </Button>
          ) : (
            <Button disabled={imageUploading} onClick={() => setFormOpen(false)} type="button" variant="outline">
              Close
            </Button>
          )}
        </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-hush">
                Add a product
              </p>
              <p className="mt-1 text-sm text-hush">
                A photo, a name, a type, a price and the stock you have. The rest
                can wait.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                aria-expanded={quickFormOpen}
                onClick={() => {
                  setQuickFormOpen(true);
                  setError("");
                  setNotice("");
                }}
                type="button"
                className="sm:shrink-0"
              >
                + Add product
              </Button>
              <button
                className="min-h-11 text-sm font-semibold text-brand underline underline-offset-4"
                onClick={() => {
                  setEditingId(null);
                  setDraft(emptyDraft);
                  draftBaselineRef.current = JSON.stringify(emptyDraft);
                  setFormOpen(true);
                  setError("");
                  setNotice("");
                }}
                type="button"
              >
                Use the full form
              </button>
            </div>
          </div>
        )}

        {formOpen && !quickFormOpen && (
        <form className="mt-6 space-y-7" onSubmit={handleSubmit}>
          <fieldset className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="text-lg font-semibold text-ink">Basics</legend>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-id">
                Product code
              </label>
              <Input
                autoComplete="off"
                className="h-12 text-base"
                id="product-id"
                maxLength={40}
                onChange={(event) => updateDraft("productId", event.target.value)}
                pattern="[A-Za-z0-9][A-Za-z0-9._-]+"
                placeholder="GRN-MAIZE-25"
                required
                value={draft.productId}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-name">
                Name
              </label>
              <Input
                className="h-12 text-base"
                id="product-name"
                maxLength={120}
                onChange={(event) => updateDraft("productLabel", event.target.value)}
                placeholder="White maize"
                required
                value={draft.productLabel}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-category">
                What is it?
              </label>
              <select
                className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink focus-visible:border-brand"
                id="product-category"
                onChange={(event) =>
                  updateDraft(
                    "category",
                    event.target.value === "HARDWARE" ? "HARDWARE" : "GRAINS"
                  )
                }
                value={draft.category}
              >
                <option value="GRAINS">Grain (sold by the kilogram)</option>
                <option value="HARDWARE">Hardware (sold by the piece)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-brand">
                Brand (optional)
              </label>
              <Input
                className="h-12 text-base"
                id="product-brand"
                maxLength={120}
                onChange={(event) => updateDraft("brand", event.target.value)}
                value={draft.brand}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-unit">
                Sold by
              </label>
              <Input
                className="h-12 text-base"
                id="product-unit"
                maxLength={40}
                onChange={(event) => updateDraft("unit", event.target.value)}
                placeholder="BAG, PIECE, CARTON"
                required
                value={draft.unit}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-weight">
                Pack size
              </label>
              <Input
                className="h-12 text-base"
                id="product-weight"
                maxLength={80}
                onChange={(event) => updateDraft("weight", event.target.value)}
                placeholder="25KG"
                value={draft.weight}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-variant">
                Default pack
              </label>
              <Input
                className="h-12 text-base"
                id="product-variant"
                maxLength={120}
                onChange={(event) => updateDraft("variant", event.target.value)}
                placeholder="25KG BAG"
                value={draft.variant}
              />
            </div>
          </fieldset>

          <fieldset className="grid gap-5 border-t border-line pt-6 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="text-lg font-semibold text-ink">Price and stock</legend>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-cost">
                What it costs you (optional, US dollars)
              </label>
              <Input
                className="h-12 text-base"
                id="product-cost"
                min="0"
                onChange={(event) => updateDraft("unitCost", event.target.value)}
                required
                step="0.01"
                type="number"
                value={draft.unitCost}
              />
            </div>
            <div className="space-y-2">
              {ugRegion ? (
                <>
                  <label className="block text-sm font-medium text-ink" htmlFor="product-price">
                    Selling price per {priceUnitLabel(draft)} ({ugRegion.currency})
                  </label>
                  <Input
                    className="h-12 text-base"
                    id="product-price"
                    inputMode="decimal"
                    onChange={(event) => updateLocalPrice(event.target.value)}
                    required
                    value={effectiveLocalPrice}
                  />
                  <p className="text-sm leading-6 text-hush">
                    Prices are held in US dollars. Today 1 US dollar ={" "}
                    {ugRegion.rateToUsd.toLocaleString("en-US")} {ugRegion.currency}.
                  </p>
                </>
              ) : (
                <>
                  <label className="block text-sm font-medium text-ink" htmlFor="product-price">
                    Selling price (US dollars)
                  </label>
                  <Input
                    className="h-12 text-base"
                    id="product-price"
                    min="0"
                    onChange={(event) => updateDraft("unitSellingPrice", event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={draft.unitSellingPrice}
                  />
                </>
              )}
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-ink" htmlFor="product-min-stock">
                Warn me when stock is below
              </label>
              <Input
                className="h-12 text-base"
                id="product-min-stock"
                min="0"
                onChange={(event) => updateDraft("minStock", event.target.value)}
                required
                step="1"
                type="number"
                value={draft.minStock}
              />
            </div>
            <div className="space-y-2">
              {editingId ? (
                <>
                  <label className="block text-sm font-medium text-ink" htmlFor="product-current-stock">
                    Stock you have now
                  </label>
                  <Input
                    className="h-12 text-base"
                    id="product-current-stock"
                    readOnly
                    type="number"
                    value={draft.openingStock}
                  />
                </>
              ) : (
                <>
                  <label className="block text-sm font-medium text-ink" htmlFor="product-opening-stock">
                    Stock you have now
                  </label>
                  <Input
                    className="h-12 text-base"
                    id="product-opening-stock"
                    min="0"
                    onChange={(event) => updateDraft("openingStock", event.target.value)}
                    required
                    step="1"
                    type="number"
                    value={draft.openingStock}
                  />
                </>
              )}
            </div>
          </fieldset>

          <fieldset className="border-t border-line pt-6">
            <legend className="text-lg font-semibold text-ink">Photo</legend>
            <ProductImageField
              onChange={(image) => updateDraft("image", image)}
              onUploadingChange={setImageUploading}
              value={draft.image}
            />
          </fieldset>

          <fieldset className="space-y-5 border-t border-line pt-6">
            <legend className="text-lg font-semibold text-ink">More details</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="product-description">
                  Description (optional)
                </label>
                <textarea
                  className="min-h-24 w-full rounded-md border border-line bg-white px-3 py-2 text-base text-ink focus-visible:border-brand"
                  id="product-description"
                  maxLength={4000}
                  onChange={(event) => updateDraft("description", event.target.value)}
                  value={draft.description}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="product-origin">
                  Country of origin
                </label>
                <select
                  className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink"
                  id="product-origin"
                  onChange={(event) => updateDraft("originCountry", event.target.value)}
                  value={draft.originCountry}
                >
                  {regions.map((region) => (
                    <option key={region.region} value={region.region}>
                      {countryDisplayName(region.countryName)}
                    </option>
                  ))}
                  {regions.some((region) => region.region === draft.originCountry) ? null : (
                    <option value={draft.originCountry}>{draft.originCountry}</option>
                  )}
                </select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="product-hs-code">
                  Customs code (optional)
                </label>
                <Input
                  className="h-12 text-base"
                  id="product-hs-code"
                  maxLength={40}
                  onChange={(event) => updateDraft("hsCode", event.target.value)}
                  value={draft.hsCode}
                />
              </div>
            </div>

            <div className="border-t border-line pt-5">
              <p className="text-base font-semibold text-ink">Pack sizes (advanced)</p>
              <p className="mt-1 text-sm text-hush">
                Add a label, extra price in US dollars, and weight in kilograms for each pack.
              </p>
              <div className="mt-3">
                <Button onClick={addVariant} type="button" variant="secondary">
                  Add a pack size
                </Button>
              </div>
              {draft.variants.length ? (
                <div className="mt-3 space-y-3">
                  {draft.variants.map((variant, index) => (
                    <div
                      className="grid gap-3 rounded-md border border-line bg-mist p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]"
                      key={`variant-${index}`}
                    >
                      <div className="space-y-1">
                        <label
                          className="block text-sm font-medium text-hush"
                          htmlFor={`variant-label-${index}`}
                        >
                          Pack label
                        </label>
                        <Input
                          className="h-12 text-base"
                          id={`variant-label-${index}`}
                          maxLength={80}
                          onChange={(event) => updateVariant(index, "label", event.target.value)}
                          placeholder="25KG BAG"
                          value={variant.label}
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          className="block text-sm font-medium text-hush"
                          htmlFor={`variant-price-${index}`}
                        >
                          Price difference (USD)
                        </label>
                        <Input
                          className="h-12 text-base"
                          id={`variant-price-${index}`}
                          onChange={(event) =>
                            updateVariant(index, "priceDelta", event.target.value)
                          }
                          step="0.01"
                          type="number"
                          value={variant.priceDelta}
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          className="block text-sm font-medium text-hush"
                          htmlFor={`variant-weight-${index}`}
                        >
                          Weight (kg)
                        </label>
                        <Input
                          className="h-12 text-base"
                          id={`variant-weight-${index}`}
                          min="0"
                          onChange={(event) =>
                            updateVariant(index, "weightKg", event.target.value)
                          }
                          step="0.01"
                          type="number"
                          value={variant.weightKg}
                        />
                      </div>
                      <div className="flex items-end">
                        <Button
                          aria-label={`Remove pack size ${index + 1}`}
                          className="w-full sm:w-auto"
                          onClick={() => removeVariant(index)}
                          type="button"
                          variant="outline"
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-md border border-dashed border-line px-4 py-3 text-sm text-hush">
                  No pack sizes. The product will use its default pack and price.
                </p>
              )}
            </div>
          </fieldset>

          <div className="sticky bottom-0 -mx-5 border-t border-line bg-white px-5 py-3 sm:static sm:mx-0 sm:px-0">
            <p className="text-sm leading-6 text-hush">
              Stock changes are made from the product list. Editing these details
              does not change stock.
            </p>
            {error ? (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <Button className="mt-3 w-full sm:w-auto" disabled={saving || imageUploading} type="submit">
              {saving ? "Saving..." : imageUploading ? "Uploading image..." : editingId ? "Save product" : "Add product"}
            </Button>
          </div>
        </form>
        )}
      </section>

      <section aria-labelledby="product-list-heading" className="mt-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-hush">Inventory catalog</p>
            <h2
              className="mt-1 text-2xl font-semibold leading-none tracking-tight text-ink"
              id="product-list-heading"
            >
              Products
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(14rem,1fr)_12rem]">
            <label className="sr-only" htmlFor="product-search">
              Search products
            </label>
            <Input
              className="h-12 text-base"
              id="product-search"
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Search products..."
              type="search"
              value={filter}
            />
            <label className="sr-only" htmlFor="category-filter">
              Filter by category
            </label>
            <select
              className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink focus-visible:border-brand"
              id="category-filter"
              onChange={(event) => setCategoryFilter(event.target.value)}
              value={categoryFilter}
            >
              <option value="ALL">All products</option>
              <option value="GRAINS">Grain</option>
              <option value="HARDWARE">Hardware</option>
            </select>
          </div>
        </div>

        {notice ? (
          <p
            className="mt-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {error}
          </p>
        ) : null}

        <ProductList
          loading={loading}
          onError={setError}
          onEdit={beginEdit}
          onReload={reloadFromRow}
          onToggleActive={(product) => void toggleActive(product)}
          onToggleShowUsd={setShowUsd}
          products={visibleProducts}
          region={ugRegion}
          showUsd={showUsd}
          togglingIds={togglingIds}
        />
      </section>
    </main>
  );
}
