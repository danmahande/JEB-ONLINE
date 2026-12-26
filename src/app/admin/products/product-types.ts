import type { ProductVariant } from "@/lib/types";

/** A catalog row as the admin API serializes it (GET /api/admin/products). */
export type ManagedProduct = {
  id: string;
  productId: string;
  productLabel: string;
  description: string | null;
  brand: string | null;
  variant: string | null;
  category: "GRAINS" | "HARDWARE" | string;
  unit: string;
  weight: string | null;
  minStock: number;
  unitCost: number;
  unitSellingPrice: number;
  currentStock: number;
  currentStockKg?: number | null;
  isActive: boolean;
  slug: string;
  image: string | null;
  hsCode: string | null;
  originCountry: string;
  variants: ProductVariant[];
};

/** A StockMovement ledger row (GET /api/admin/stock). */
export type StockMovementRow = {
  id: string;
  productId: string;
  delta: number;
  resultingStock: number;
  unit?: string | null;
  reason: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
};
