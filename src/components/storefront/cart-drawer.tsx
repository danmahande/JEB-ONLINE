import { useMemo } from "react";
import Image from "next/image";
import { Drawer } from "vaul";
import { Cross2Icon } from "@radix-ui/react-icons";
import { useCart, useRegion } from "@/lib/store";
import { fmt, MINIMUM_ORDER_WEIGHT_KG, quoteCart } from "@/lib/format";
import { levyTag, pct } from "@/lib/levies";
import { Button } from "@/components/ui/button";
import QuantityInput from "@/components/storefront/quantity-input";
import type { RegionConfig } from "@/lib/types";

export function CartDrawer({
  open,
  onOpenChange,
  regions,
  region,
  onCheckout,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  regions: RegionConfig[];
  region: string;
  onCheckout: () => void;
}) {
  const lines = useCart((s) => s.lines);
  const removeFromCart = useCart((s) => s.removeLine);
  const setQuantity = useCart((s) => s.setQty);
  const clear = useCart((s) => s.clear);
  // Check if active region exists, if not use the first available region
  const displayRegion = regions.find((r) => r.region === region) ?? regions[0];

  /* One quote for every displayed number — the same quoteCart the order API
     mirrors server-side. Never hand-roll duty/VAT sums here: the levies are
     line items of their own (IDF/RDL…), duty comes from region.dutyRate and
     VAT applies on subtotal + duty + levies-in-base. */
  const q = useMemo(
    () => (displayRegion ? quoteCart(lines, displayRegion) : null),
    [lines, displayRegion]
  );

  const totalFmt = (usd: number) =>
    displayRegion ? fmt(usd, displayRegion) : `$${usd.toFixed(2)}`;

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mt-24 max-h-[90vh] overflow-hidden rounded-t-xl bg-white">
          <div className="sticky top-0 z-10 flex w-full items-center justify-center bg-white pb-3 pt-1.5">
            <div className="h-1.5 w-12 rounded-full bg-line" />
          </div>
          {/* The column scrolls only when the screen is too short for
              title + list + totals (the totals block grew when the two
              actions stacked on phones): the list keeps its own scroll
              for long carts, min-heights at one full line item, and the
              container scrolls as the fallback — which is also what
              makes the sticky bottom-0 totals below actually stick.
              The old pb-24 was dead space under the totals inside this
              max-h column (the list scrolls internally, so nothing ever
              rode under it) and it stole 96 px from the list — the
              first line's quantity row was clipped mid-control at
              390×844. */}
          <div className="ms-container flex max-h-[75vh] flex-col overflow-y-auto">
            <div className="flex items-center justify-between pb-4">
              <Drawer.Title className="ms-serif-display text-2xl">Your cart</Drawer.Title>
              <div className="flex items-center gap-4">
                <button
                  onClick={clear}
                  className="min-h-11 px-2 ms-label text-hush hover:text-ink disabled:opacity-40"
                  disabled={lines.length === 0}
                >
                  Clear
                </button>
                <Drawer.Close asChild>
                  <button className="size-11 flex items-center justify-center ms-label ms-tap text-hush hover:text-ink">
                    <Cross2Icon />
                  </button>
                </Drawer.Close>
              </div>
            </div>

            {lines.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
                <p className="ms-serif-display mb-6 text-2xl text-hush">Your cart is empty</p>
                <p className="mb-6 text-hush">Add grains or hardware to continue.</p>
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="px-6 py-3"
                >
                  Continue shopping
                </Button>
              </div>
            ) : (
              <>
                <div className="flex-1 min-h-[160px] overflow-y-auto pb-6">
                  <ul className="space-y-4">
                    {lines.map((l) => (
                      <li
                        key={`${l.productId}-${l.variantLabel}`}
                        className="flex items-center gap-4 border-b border-line pb-4"
                      >
                        <div className="relative size-20 flex-shrink-0 overflow-hidden rounded border border-line bg-muted">
                          <Image
                            src={l.image || "/products/placeholder.png"}
                            alt={l.productLabel}
                            width={80}
                            height={80}
                            className="size-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="min-w-0 break-words font-medium" title={l.productLabel}>{l.productLabel}</p>
                              <p className="text-sm text-hush">
                                {l.variantLabel}
                              </p>
                            </div>
                            <button
                              onClick={() => removeFromCart(l.productId, l.variantLabel)}
                              aria-label={`Remove ${l.productLabel} from cart`}
                              className="size-11 flex items-center justify-center ms-label ms-tap text-hush hover:text-ink"
                            >
                              <Cross2Icon />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center gap-3">
                            <QuantityInput
                              value={l.qty}
                              maxStock={l.maxStock}
                              step={l.variantLabel === "KG" ? 10 : 1}
                              minimum={1}
                              unit={l.variantLabel === "KG" ? "kg" : l.variantLabel}
                              productLabel={l.productLabel}
                              onChange={(next) =>
                                setQuantity(l.productId, l.variantLabel, next)
                              }
                            />
                            <span className="ms-label ml-auto">
                              {totalFmt(l.unitPriceUsd * l.qty)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="sticky bottom-0 border-t border-line bg-white p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
                  {q && (
                    <div className="space-y-3 pb-4">
                      <div className="flex justify-between text-sm">
                        <span>Subtotal</span>
                        <span>{totalFmt(q.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span>Duty ({pct(displayRegion!.dutyRate)})</span>
                        <span>{totalFmt(q.duty)}</span>
                      </div>
                      {q.levies.length > 0 && (
                        <div className="flex justify-between text-sm">
                          <span>Levies ({levyTag(displayRegion!.region)})</span>
                          <span>{totalFmt(q.leviesTotal)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span>VAT ({pct(displayRegion!.vatRate)})</span>
                        <span>{totalFmt(q.vat)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span>Freight</span>
                        <span>{totalFmt(q.shipping)}</span>
                      </div>
                      {displayRegion!.isEac && (
                        <p className="text-xs leading-relaxed text-hush">
                          Bus cargo operator is chosen at checkout — freight is
                          finalized with that operator&apos;s tariff.
                        </p>
                      )}
                      <div className="flex justify-between border-t border-line pt-3 font-bold">
                        <span>Total</span>
                        <span className="text-brand">{totalFmt(q.total)}</span>
                      </div>
                    </div>
                  )}
                  
                  <p className="mb-3 text-sm font-medium text-ink" aria-live="polite">
                    {q && q.totalWeightKg >= MINIMUM_ORDER_WEIGHT_KG
                      ? "Ready to checkout."
                      : `${Math.floor(q?.totalWeightKg ?? 0)} of ${MINIMUM_ORDER_WEIGHT_KG} kg. Add ${Math.max(0, Math.ceil(MINIMUM_ORDER_WEIGHT_KG - (q?.totalWeightKg ?? 0)))} more kg to checkout.`}
                  </p>
                  {/* Phones: the two actions stack — the accent key needs
                      the full row for its "Checkout (USh …)" label (in the
                      two-column grid a 360 px drawer gave it ~146 px and
                      the nowrap label ran past its own padding). From sm
                      the side-by-side pair returns. The checkout key is a
                      plain button wearing ONLY the .ms-key/.ms-key-accent
                      pair — no shadcn variant (bg-brand used to ride
                      underneath and win only because the unlayered steel
                      rule beat it), so the fill is one solid full-bleed
                      surface: no rim, no inner layer, nothing to
                      override it. Focus ring: the site-wide :focus-visible
                      outline (nothing here eats it). */}
                  <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2">
                    <Button
                      variant="outline"
                      onClick={() => onOpenChange(false)}
                      className="px-4 py-3"
                    >
                      Continue shopping
                    </Button>
                    <button
                      type="button"
                      disabled={!q || q.totalWeightKg < MINIMUM_ORDER_WEIGHT_KG}
                      className="ms-key ms-key-accent flex min-h-11 items-center justify-center gap-2 px-4 py-3"
                      onClick={onCheckout}
                    >
                      {`Checkout (${q ? totalFmt(q.total) : "—"})`}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
