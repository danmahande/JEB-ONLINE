"use client";

import Image from "next/image";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import type { RegionConfig } from "@/lib/types";
import {
  HARDWARE_UNITS,
  buildQuickAddPayload,
  formatLocalAmount,
  formatLocalNumber,
  marginSummary,
  quickAddPreviewPrice,
  roundLocalAmount,
  suggestProductCode,
} from "@/lib/admin-pricing";
import { countryDisplayName } from "@/lib/region-display";
import { ProductImageField } from "./product-image-field";
import type { ManagedProduct } from "./product-types";

type VariantDraft = { label: string; packPrice: string; weightKg: string };

type ProductResponse = {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  product?: ManagedProduct;
};

const inputClass =
  "h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30";

export function QuickAddForm({
  ugRegion,
  regions,
  existingCodes,
  onSaved,
  onCancel,
  onOpenFullForm,
}: {
  ugRegion: { currency: string; rateToUsd: number };
  regions: RegionConfig[];
  existingCodes: string[];
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
  onOpenFullForm: () => void;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<"GRAINS" | "HARDWARE">("GRAINS");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [unit, setUnit] = useState<(typeof HARDWARE_UNITS)[number]>("PIECE");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState("");
  const [code, setCode] = useState(() => suggestProductCode("GRAINS", "", existingCodes));
  const [codeEdited, setCodeEdited] = useState(false);
  const [brand, setBrand] = useState("");
  const [hsCode, setHsCode] = useState("");
  const [originCountry, setOriginCountry] = useState("UG");
  const [unitCost, setUnitCost] = useState("");
  const [minStock, setMinStock] = useState("");
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<"publish" | "draft" | null>(null);
  const [uploading, setUploading] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const stockRef = useRef<HTMLInputElement>(null);

  const unitLabel = category === "GRAINS" ? "kg" : unit.toLowerCase();
  const mainPerKg = Number(price.replace(/,/g, "").trim());

  function handleNameChange(value: string) {
    setName(value);
    if (!codeEdited) setCode(suggestProductCode(category, value, existingCodes));
  }

  function handleCategoryChange(next: "GRAINS" | "HARDWARE") {
    setCategory(next);
    if (!codeEdited) setCode(suggestProductCode(next, name, existingCodes));
  }

  const preview = useMemo(() => {
    const payload = buildQuickAddPayload(
      {
        name,
        category,
        price,
        stock,
        image,
        description,
        unit,
        code,
        existingCodes,
        brand,
        hsCode,
        originCountry,
        unitCost,
        minStock,
        variants: variants
          .filter(
            (variant) =>
              variant.label.trim() || variant.packPrice.trim() || variant.weightKg.trim()
          )
          .map((variant) => ({
            label: variant.label.trim(),
            packPriceLocal: Number(variant.packPrice.replace(/,/g, "").trim()) || 0,
            weightKg: Number(variant.weightKg) || 0,
          })),
        isActive: true,
      },
      ugRegion
    );
    return quickAddPreviewPrice(payload, ugRegion);
  }, [
    brand,
    category,
    code,
    description,
    existingCodes,
    hsCode,
    image,
    minStock,
    name,
    originCountry,
    price,
    stock,
    unit,
    unitCost,
    variants,
    ugRegion,
  ]);

  const canPublish =
    name.trim().length > 0 &&
    price.trim().length > 0 &&
    Number(price.replace(/,/g, "")) > 0 &&
    stock.trim().length > 0 &&
    Number(stock.replace(/,/g, "")) >= 0 &&
    image.trim().length > 0;

  function focusFirstProblem(nextErrors: Record<string, string>) {
    if (nextErrors.name) nameRef.current?.focus();
    else if (nextErrors.price) priceRef.current?.focus();
    else if (nextErrors.stock) stockRef.current?.focus();
    else if (nextErrors.image) {
      document.getElementById("product-photo-take")?.focus();
    }
  }

  function validate(publish: boolean): Record<string, string> {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Add a name";
    const parsedPrice = Number(price.replace(/,/g, "").trim());
    const parsedStock = Number(stock.replace(/,/g, "").trim());
    if (publish) {
      if (!price.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        next.price = `Enter the price per ${unitLabel}`;
      }
      if (!stock.trim() || !Number.isFinite(parsedStock) || parsedStock < 0) {
        next.stock = `Enter how many ${unitLabel} you have now`;
      }
      if (!image.trim()) next.image = "Add a photo so customers can see it";
    } else {
      if (price.trim() && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
        next.price = `Enter the price per ${unitLabel}`;
      }
      if (stock.trim() && (!Number.isFinite(parsedStock) || parsedStock < 0)) {
        next.stock = `Enter how many ${unitLabel} you have now`;
      }
    }
    // Pack rows: the first pack is the default (its price is the main price
    // times its weight), so only later rows ask for a price.
    variants.forEach((variant, index) => {
      const touched =
        variant.label.trim() || variant.packPrice.trim() || variant.weightKg.trim();
      if (!touched) return;
      if (!variant.label.trim()) next[`pack-${index}-label`] = "Name this pack";
      if (index > 0 && !(Number(variant.packPrice.replace(/,/g, "").trim()) > 0)) {
        next[`pack-${index}-price`] = "Enter the price of this pack";
      }
      if (!(Number(variant.weightKg.trim()) > 0)) {
        next[`pack-${index}-weight`] = "Enter the weight in kg";
      }
    });
    return next;
  }

  function reset() {
    setName("");
    setCategory("GRAINS");
    setCode(suggestProductCode("GRAINS", "", existingCodes));
    setPrice("");
    setStock("");
    setUnit("PIECE");
    setDescription("");
    setImage("");
    setCodeEdited(false);
    setBrand("");
    setHsCode("");
    setOriginCountry("UG");
    setUnitCost("");
    setMinStock("");
    setVariants([]);
    setErrors({});
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || uploading) return;
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "data-mode"
    ) !== "draft";
    const nextErrors = validate(publish);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstProblem(nextErrors);
      return;
    }

    setSaving(publish ? "publish" : "draft");
    let nextCode = code;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const payload = buildQuickAddPayload(
        {
          name,
          category,
          price,
          stock,
          image,
          description,
          unit,
          code: nextCode,
          existingCodes,
          brand,
          hsCode,
          originCountry,
          unitCost,
          minStock,
          variants: variants
            .filter(
              (variant) =>
                variant.label.trim() ||
                variant.packPrice.trim() ||
                variant.weightKg.trim()
            )
            .map((variant) => ({
              label: variant.label.trim(),
              packPriceLocal:
                Number(variant.packPrice.replace(/,/g, "").trim()) || 0,
              weightKg: Number(variant.weightKg) || 0,
            })),
          isActive: publish,
        },
        ugRegion
      );

      try {
        const response = await fetch("/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as ProductResponse;

        if (response.status === 401) {
          router.replace("/admin/login");
          return;
        }
        if (response.status === 409 && attempt === 0) {
          nextCode = suggestProductCode(category, name, [
            ...existingCodes,
            nextCode,
          ]);
          setCode(nextCode);
          setCodeEdited(true);
          continue;
        }
        if (!response.ok || !result.success || !result.product) {
          const fieldError = Object.values(result.fieldErrors ?? {})
            .flat()
            .find((message): message is string => Boolean(message));
          setErrors({
            form:
              (result.error ?? "The product could not be saved. Try again.") +
              (fieldError ? ` ${fieldError}` : ""),
          });
          return;
        }

        const saved = result.product;
        const savedName = saved.productLabel;
        const slug = saved.slug;
        reset();
        await onSaved();
        toast({
          variant: "success",
          title:
            savedName +
            (publish ? " is now on the shop" : " is saved as a hidden draft"),
          description: publish ? (
            <span>
              Customers can see it now.{" "}
              <button
                className="min-h-11 font-semibold text-brand underline underline-offset-4"
                onClick={() => nameRef.current?.focus()}
                type="button"
              >
                Add another
              </button>
            </span>
          ) : (
            "Show it when you are ready."
          ),
          action: publish ? (
            <ToastAction
              altText="View on shop"
              className="min-h-11"
              onClick={() =>
                window.open(`/p/${encodeURIComponent(slug)}`, "_blank", "noopener")
              }
            >
              View on shop
            </ToastAction>
          ) : undefined,
        });
        return;
      } catch {
        setErrors({ form: "The product could not be saved. Check your connection and try again." });
        return;
      }
    }
    setSaving(null);
    setErrors({
      form: "That product code is already in use. Change the code and try again.",
    });
  }

  return (
    <form className="space-y-6" onSubmit={(event) => void save(event)}>
      {errors.form ? (
        <p
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <ProductImageField
            heading
            onChange={(next) => {
              setImage(next);
              if (next && errors.image) {
                setErrors((current) => ({ ...current, image: "" }));
              }
            }}
            onUploadingChange={setUploading}
            value={image}
          />
          {errors.image ? (
            <p className="-mt-3 text-sm text-destructive" role="alert">
              {errors.image}
            </p>
          ) : null}

          <div className="space-y-2">
            <label className="block text-base font-medium text-ink" htmlFor="quick-name">
              Name
            </label>
            <input
              className={inputClass}
              id="quick-name"
              maxLength={120}
              onChange={(event) => handleNameChange(event.target.value)}
              placeholder="White maize"
              ref={nameRef}
              value={name}
            />
            {errors.name ? (
              <p className="text-sm text-destructive" role="alert">
                {errors.name}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <p className="text-base font-medium text-ink">What is it?</p>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
              <button
                aria-checked={category === "GRAINS"}
                className={`min-h-16 rounded-md border p-4 text-left transition-colors ${
                  category === "GRAINS"
                    ? "border-brand bg-green-50 ring-2 ring-brand/30"
                    : "border-line bg-white hover:bg-mist"
                }`}
                onClick={() => handleCategoryChange("GRAINS")}
                role="radio"
                type="button"
              >
                <span className="block text-base font-semibold text-ink">Grain</span>
                <span className="block text-sm text-hush">Sold by the kilogram</span>
              </button>
              <button
                aria-checked={category === "HARDWARE"}
                className={`min-h-16 rounded-md border p-4 text-left transition-colors ${
                  category === "HARDWARE"
                    ? "border-brand bg-green-50 ring-2 ring-brand/30"
                    : "border-line bg-white hover:bg-mist"
                }`}
                onClick={() => handleCategoryChange("HARDWARE")}
                role="radio"
                type="button"
              >
                <span className="block text-base font-semibold text-ink">Hardware</span>
                <span className="block text-sm text-hush">Sold by the piece</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {category === "HARDWARE" ? (
              <div className="space-y-2">
                <label className="block text-base font-medium text-ink" htmlFor="quick-unit">
                  Sold by
                </label>
                <select
                  className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink"
                  id="quick-unit"
                  onChange={(event) =>
                    setUnit(event.target.value as (typeof HARDWARE_UNITS)[number])
                  }
                  value={unit}
                >
                  {HARDWARE_UNITS.map((option) => (
                    <option key={option} value={option}>
                      {option.toLowerCase()}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="space-y-2">
              <label className="block text-base font-medium text-ink" htmlFor="quick-price">
                {category === "GRAINS" ? "Price per kg" : `Price per ${unit.toLowerCase()}`}
              </label>
              <div className="flex items-center gap-1">
                <span className="shrink-0 text-base font-medium text-hush">
                  {ugRegion.currency}
                </span>
                <input
                  className={inputClass}
                  id="quick-price"
                  inputMode="decimal"
                  onChange={(event) => setPrice(event.target.value)}
                  placeholder="2000"
                  ref={priceRef}
                  value={price}
                />
                <span className="shrink-0 text-sm text-hush">per {unitLabel}</span>
              </div>
              {errors.price ? (
                <p className="text-sm text-destructive" role="alert">
                  {errors.price}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <label className="block text-base font-medium text-ink" htmlFor="quick-stock">
                {category === "GRAINS"
                  ? "Stock you have now (kg)"
                  : `Stock you have now (${unit.toLowerCase()}s)`}
              </label>
              <input
                className={inputClass}
                id="quick-stock"
                inputMode="decimal"
                onChange={(event) => setStock(event.target.value)}
                placeholder="1000"
                ref={stockRef}
                value={stock}
              />
              {errors.stock ? (
                <p className="text-sm text-destructive" role="alert">
                  {errors.stock}
                </p>
              ) : null}
            </div>
          </div>

          <details className="rounded-md border border-line bg-white p-4">
            <summary className="cursor-pointer text-base font-medium text-ink">
              Add a description (optional)
            </summary>
            <textarea
              className="mt-3 min-h-24 w-full rounded-md border border-line bg-white px-3 py-2 text-base text-ink focus-visible:border-brand"
              maxLength={4000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Where it comes from, how it is packed, who buys it..."
              value={description}
            />
          </details>

          <details className="rounded-md border border-line bg-white p-4">
            <summary className="cursor-pointer text-base font-medium text-ink">
              More details (optional)
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="quick-code">
                  Product code
                </label>
                <input
                  className={inputClass}
                  id="quick-code"
                  maxLength={40}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase());
                    setCodeEdited(true);
                  }}
                  value={code}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="quick-brand">
                  Brand
                </label>
                <input
                  className={inputClass}
                  id="quick-brand"
                  maxLength={120}
                  onChange={(event) => setBrand(event.target.value)}
                  value={brand}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="quick-hs">
                  Customs code
                </label>
                <input
                  className={inputClass}
                  id="quick-hs"
                  maxLength={40}
                  onChange={(event) => setHsCode(event.target.value)}
                  value={hsCode}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="quick-origin">
                  Country of origin
                </label>
                <select
                  className="h-12 w-full rounded-md border border-line bg-white px-3 text-base text-ink"
                  id="quick-origin"
                  onChange={(event) => setOriginCountry(event.target.value)}
                  value={originCountry}
                >
                  {regions.map((region) => (
                    <option key={region.region} value={region.region}>
                      {countryDisplayName(region.countryName)}
                    </option>
                  ))}
                  {regions.some((region) => region.region === originCountry) ? null : (
                    <option value={originCountry}>{originCountry}</option>
                  )}
                </select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink" htmlFor="quick-cost">
                  What it costs you (optional)
                </label>
                <div className="flex items-center gap-1">
                  <span className="shrink-0 text-sm font-medium text-hush">
                    {ugRegion.currency}
                  </span>
                  <input
                    className={inputClass}
                    id="quick-cost"
                    inputMode="decimal"
                    onChange={(event) => setUnitCost(event.target.value)}
                    value={unitCost}
                  />
                  <span className="shrink-0 text-sm text-hush">per {unitLabel}</span>
                </div>
                {(() => {
                  const summary = marginSummary(
                    mainPerKg,
                    Number(unitCost.replace(/,/g, "").trim())
                  );
                  if (!summary) return null;
                  return summary.profit >= 0 ? (
                    <p className="text-sm font-medium text-green-800">
                      Profit: {formatLocalNumber(summary.profit, ugRegion.rateToUsd)}{" "}
                      {ugRegion.currency} per {unitLabel} ({summary.percent} percent)
                    </p>
                  ) : (
                    <p className="text-sm font-medium text-amber-800">
                      You would lose {formatLocalNumber(-summary.profit, ugRegion.rateToUsd)}{" "}
                      {ugRegion.currency} per {unitLabel}
                    </p>
                  );
                })()}
              </div>
              <div className="space-y-2">
                <label
                  className="block text-sm font-medium text-ink"
                  htmlFor="quick-min-stock"
                >
                  Warn me when stock is below ({unitLabel})
                </label>
                <input
                  className={inputClass}
                  id="quick-min-stock"
                  inputMode="decimal"
                  onChange={(event) => setMinStock(event.target.value)}
                  placeholder={category === "GRAINS" ? "100" : "5"}
                  value={minStock}
                />
              </div>
              {category === "GRAINS" ? (
                <div className="sm:col-span-2">
                  <details
                    className="rounded-md border border-line bg-white p-3"
                    open={variants.length > 0}
                  >
                    <summary className="cursor-pointer text-sm font-semibold text-ink">
                      Pack sizes (advanced)
                    </summary>
                    <p className="mt-2 text-sm leading-6 text-hush">
                      Use this only if you sell the same product in different
                      pack sizes, for example a 10 kg bag and a 50 kg bag.
                      Grain sold by the kilogram does not need it.
                    </p>
                    <div className="mt-3">
                      <button
                        className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist"
                        onClick={() =>
                          setVariants((current) => [
                            ...current,
                            { label: "", packPrice: "", weightKg: "" },
                          ])
                        }
                        type="button"
                      >
                        Add a pack size
                      </button>
                    </div>
                    {variants.map((variant, index) => {
                      const isDefault = index === 0;
                      const packWeight = Number(variant.weightKg.trim());
                      const packPriceNumber = Number(
                        variant.packPrice.replace(/,/g, "").trim()
                      );
                      const perKg =
                        !isDefault && packPriceNumber > 0 && packWeight > 0
                          ? roundLocalAmount(
                              packPriceNumber / packWeight,
                              ugRegion.rateToUsd
                            )
                          : null;
                      const muchDifferent =
                        perKg !== null &&
                        mainPerKg > 0 &&
                        Math.abs(perKg - mainPerKg) / mainPerKg > 0.3;
                      return (
                        <div
                          className="mt-3 rounded-md border border-line bg-mist p-3"
                          key={`quick-variant-${index}`}
                        >
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
                            <div className="space-y-1">
                              <label
                                className="block text-sm font-medium text-hush"
                                htmlFor={`quick-pack-label-${index}`}
                              >
                                Pack name
                              </label>
                              <input
                                className={inputClass}
                                id={`quick-pack-label-${index}`}
                                maxLength={80}
                                onChange={(event) =>
                                  setVariants((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, label: event.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="50 KG BAG"
                                value={variant.label}
                              />
                              {errors[`pack-${index}-label`] ? (
                                <p className="text-sm text-destructive" role="alert">
                                  {errors[`pack-${index}-label`]}
                                </p>
                              ) : null}
                            </div>
                            <div className="space-y-1">
                              {isDefault ? (
                                <span className="block text-sm font-medium text-hush">
                                  Price of this pack
                                </span>
                              ) : (
                                <label
                                  className="block text-sm font-medium text-hush"
                                  htmlFor={`quick-pack-price-${index}`}
                                >
                                  Price of this pack
                                </label>
                              )}
                              {isDefault ? (
                                <p className="min-h-12 py-3 text-sm font-medium text-ink">
                                  Same as the main price
                                </p>
                              ) : (
                                <>
                                  <div className="flex items-center gap-1">
                                    <span className="shrink-0 text-sm font-medium text-hush">
                                      {ugRegion.currency}
                                    </span>
                                    <input
                                      className={inputClass}
                                      id={`quick-pack-price-${index}`}
                                      inputMode="decimal"
                                      onChange={(event) =>
                                        setVariants((current) =>
                                          current.map((item, itemIndex) =>
                                            itemIndex === index
                                              ? {
                                                  ...item,
                                                  packPrice: event.target.value,
                                                }
                                              : item
                                          )
                                        )
                                      }
                                      placeholder="50000"
                                      value={variant.packPrice}
                                    />
                                  </div>
                                  {errors[`pack-${index}-price`] ? (
                                    <p className="text-sm text-destructive" role="alert">
                                      {errors[`pack-${index}-price`]}
                                    </p>
                                  ) : null}
                                </>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label
                                className="block text-sm font-medium text-hush"
                                htmlFor={`quick-pack-weight-${index}`}
                              >
                                Weight (kg)
                              </label>
                              <input
                                className={inputClass}
                                id={`quick-pack-weight-${index}`}
                                inputMode="decimal"
                                onChange={(event) =>
                                  setVariants((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, weightKg: event.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="50"
                                value={variant.weightKg}
                              />
                              {errors[`pack-${index}-weight`] ? (
                                <p className="text-sm text-destructive" role="alert">
                                  {errors[`pack-${index}-weight`]}
                                </p>
                              ) : null}
                            </div>
                            <div className="flex items-end">
                              <button
                                className="min-h-11 w-full rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-mist sm:w-auto"
                                onClick={() =>
                                  setVariants((current) =>
                                    current.filter((_, itemIndex) => itemIndex !== index)
                                  )
                                }
                                type="button"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          {!isDefault && perKg !== null ? (
                            <div className="mt-2 space-y-1">
                              <p className="text-sm text-hush">
                                That is {formatLocalNumber(perKg, ugRegion.rateToUsd)}{" "}
                                {ugRegion.currency} per kg.
                              </p>
                              {muchDifferent ? (
                                <p className="text-sm text-amber-800">
                                  This pack costs a lot more per kg than the main
                                  pack. Check the price.
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </details>
                </div>
              ) : null}
            </div>
          </details>
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <p className="text-sm font-medium text-hush">How customers will see it</p>
          <div className="mt-2 overflow-hidden rounded-md border border-line bg-white">
            <div className="relative aspect-[4/3] bg-slate-100">
              <Image
                alt=""
                className="object-cover"
                fill
                sizes="320px"
                src={image || "/products/placeholder.png"}
              />
            </div>
            <div className="p-3">
              <p className="text-base font-semibold text-ink">
                {name.trim() || "Your product"}
              </p>
              <p className="mt-1 text-base text-slate-700">
                {preview
                  ? `${formatLocalAmount(preview.amount, ugRegion)} / ${preview.unit}`
                  : `Add a price per ${unitLabel}`}
              </p>
            </div>
          </div>
        </aside>
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
        <button
          className="min-h-12 rounded-md bg-brand px-6 text-base font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          data-mode="publish"
          disabled={saving !== null || uploading || !canPublish}
          type="submit"
        >
          {saving === "publish"
            ? "Saving..."
            : uploading
              ? "Adding photo..."
              : "Save and show on shop"}
        </button>
        <button
          className="min-h-12 rounded-md border border-line bg-white px-6 text-base font-semibold text-ink hover:bg-mist disabled:opacity-50"
          data-mode="draft"
          disabled={saving !== null || uploading || !name.trim()}
          type="submit"
        >
          {saving === "draft" ? "Saving..." : "Save as draft (hidden)"}
        </button>
        <div className="flex gap-4 sm:ml-auto">
          <button
            className="min-h-12 text-base font-semibold text-brand underline underline-offset-4"
            onClick={onOpenFullForm}
            type="button"
          >
            Use the full form
          </button>
          <button
            className="min-h-12 text-base font-semibold text-hush underline underline-offset-4"
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
