"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProductImageField } from "./product-image-field";
import { ProductRow } from "./product-row";
import type { ManagedProduct } from "./product-types";

export function ProductList({
  products,
  loading,
  region,
  showUsd,
  onToggleShowUsd,
  onEdit,
  onToggleActive,
  togglingIds,
  onReload,
  onError,
}: {
  products: ManagedProduct[];
  loading: boolean;
  region: { currency: string; rateToUsd: number } | null;
  showUsd: boolean;
  onToggleShowUsd: (next: boolean) => void;
  onEdit: (product: ManagedProduct) => void;
  onToggleActive: (product: ManagedProduct) => void;
  togglingIds: string[];
  onReload: (message?: string) => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [photoProduct, setPhotoProduct] = useState<ManagedProduct | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const router = useRouter();

  async function savePhoto(image: string) {
    if (!photoProduct) return;
    setPhotoSaving(true);
    setPhotoError("");
    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(photoProduct.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image }),
        }
      );
      const result = (await response.json()) as { success: boolean; error?: string };
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok || !result.success) {
        setPhotoError(result.error ?? "The photo could not be saved. Try again.");
        return;
      }
      const name = photoProduct.productLabel;
      setPhotoProduct(null);
      await onReload(`${name}: photo updated.`);
    } catch {
      setPhotoError("The photo could not be saved. Check your connection and try again.");
    } finally {
      setPhotoSaving(false);
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-hush">
          {loading
            ? "Loading products..."
            : `${products.length} product${products.length === 1 ? "" : "s"}`}
        </p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-ink">
          <input
            checked={showUsd}
            className="size-5 accent-brand"
            onChange={(event) => onToggleShowUsd(event.target.checked)}
            type="checkbox"
          />
          Show US dollars
        </label>
      </div>

      {loading ? (
        <p className="mt-4 rounded-md border border-line bg-white p-5 text-sm text-hush" role="status">
          Loading products...
        </p>
      ) : products.length ? (
        <div className="mt-3 overflow-hidden rounded-md border border-line bg-white">
          <div className="hidden grid-cols-[64px_minmax(0,1fr)_180px_180px_auto] gap-4 border-b border-line bg-mist px-4 py-3 text-sm font-semibold text-hush md:grid">
            <span className="col-span-2">Product</span>
            <span>Price</span>
            <span>Stock</span>
            <span>On shop</span>
          </div>
          <ul>
            {products.map((product) => (
              <ProductRow
                key={product.id}
                onEdit={() => onEdit(product)}
                onError={onError}
                onOpenPhoto={() => setPhotoProduct(product)}
                onReload={onReload}
                onToggleActive={() => onToggleActive(product)}
                product={product}
                region={region}
                showUsd={showUsd}
                toggling={togglingIds.includes(product.id)}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 rounded-md border border-dashed border-line bg-white p-6 text-sm text-hush">
          No products match these filters.
        </p>
      )}

      <Dialog
        open={photoProduct !== null}
        onOpenChange={(open) => {
          if (!open && !photoSaving) setPhotoProduct(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Photo for {photoProduct?.productLabel ?? "product"}
            </DialogTitle>
            <DialogDescription>
              Take a photo or choose one. It is cropped and uploaded right away.
            </DialogDescription>
          </DialogHeader>
          {photoProduct ? (
            <ProductImageField
              onChange={(image) => void savePhoto(image)}
              onUploadingChange={setPhotoSaving}
              value={photoProduct.image ?? ""}
            />
          ) : null}
          {photoError ? (
            <p className="text-sm text-destructive" role="alert">
              {photoError}
            </p>
          ) : null}
          <button
            className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist disabled:opacity-50"
            disabled={photoSaving}
            onClick={() => setPhotoProduct(null)}
            type="button"
          >
            Done
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
