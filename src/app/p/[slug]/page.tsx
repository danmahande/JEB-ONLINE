import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { refreshFxRatesIfStale } from "@/lib/fx";
import { SITE_URL } from "@/lib/site";
import {
  defaultProductVariant,
  parseProductVariants,
  productPricePerKg,
  storedWeightKg,
} from "@/lib/variants";
import type { Product, ProductVariant, RegionConfig } from "@/lib/types";
import ProductView from "./product-view";
import { resolveProductImage } from "@/lib/product-image";
import { normalizeCategory } from "@/lib/catalog-category";

// Live stock, live FX — every render is a fresh quote. Prices are never
// cached at the edge: a stale "in stock" page would take orders we can't fill.
export const dynamic = "force-dynamic";

function parseVariants(raw: string): ProductVariant[] {
  return parseProductVariants(raw);
}

async function getProduct(slug: string): Promise<Product | null> {
  const p = await db.product.findUnique({ where: { slug } });
  if (!p || !p.isActive) return null;
  const variants = parseVariants(p.variants);
  const isGrain = p.category === "GRAINS";
  const baseWeightKg =
    defaultProductVariant(variants)?.weightKg ?? storedWeightKg(p.weight) ?? 0;
  const pricePerKg = isGrain
    ? productPricePerKg(p.unitSellingPrice, variants, baseWeightKg)
    : null;
  return {
    id: p.id,
    productId: p.productId,
    productLabel: p.productLabel,
    description: p.description,
    brand: p.brand,
    variant: p.variant,
    // one category name on the page even before the rename migration
    // runs (legacy rows still store HARDWARE)
    category: normalizeCategory(p.category),
    merchantId: p.merchantId,
    merchantName: p.merchantName,
    unit: isGrain ? "KG" : p.unit,
    weight: isGrain ? "1KG" : p.weight,
    unitCost: p.unitCost,
    unitSellingPrice: pricePerKg ?? p.unitSellingPrice,
    currentStock: isGrain ? p.currentStockKg ?? 0 : p.currentStock,
    currentStockKg: p.currentStockKg,
    slug: p.slug,
    image: resolveProductImage(p.image, p.slug),
    hsCode: p.hsCode,
    originCountry: p.originCountry,
    variants: isGrain
      ? [{ label: "KG", priceDelta: 0, weightKg: 1 }]
      : variants,
  };
}

async function getRegions(): Promise<RegionConfig[]> {
  // Same contract as /api/fx: freshest stored rates, refreshed when stale.
  await refreshFxRatesIfStale();
  return db.regionConfig.findMany({ orderBy: { region: "asc" } });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: "Product not found — Jeb Online" };

  const description =
    product.description?.trim() ||
    `${product.productLabel} — ${product.category.toLowerCase()} from Uganda, shipped across the EAC and worldwide with duties and freight quoted upfront.`;

  return {
    title: `${product.productLabel} — Jeb Online`,
    description,
    alternates: { canonical: `/p/${product.slug}` },
    openGraph: {
      title: `${product.productLabel} — Jeb Online`,
      description,
      type: "website",
      images: product.image ? [{ url: product.image }] : undefined,
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  const regions = await getRegions();

  // schema.org Product — the shard crawlers and rich results read. Prices are
  // the base USD selling price; region conversion happens client-side.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.productLabel,
    description: product.description || undefined,
    image: product.image ? new URL(product.image, SITE_URL).href : undefined,
    sku: product.productId,
    category: product.category,
    brand: {
      "@type": "Brand",
      name: product.brand || product.merchantName,
    },
    offers: {
      "@type": "Offer",
      url: new URL(`/p/${product.slug}`, SITE_URL).href,
      priceCurrency: "USD",
      price: product.unitSellingPrice.toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability:
        product.currentStock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ProductView product={product} regions={regions} />
    </>
  );
}
