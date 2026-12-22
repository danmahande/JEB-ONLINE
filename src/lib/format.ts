// Pricing + formatting helpers (client-side quote preview).
// The server re-computes authoritative totals on checkout.

import type { BusOperatorOption, CartLine, RegionConfig, Quote } from "./types";
import { leviesFor } from "./levies";

// The whole-cart minimum counts every line's weight: grain kilograms and hardware weight alike.
export const MINIMUM_ORDER_WEIGHT_KG = 100;

export function quoteCart(
  lines: CartLine[],
  region: RegionConfig,
  operator?: BusOperatorOption | null
): Quote {
  const subtotal = lines.reduce((s, l) => s + l.unitPriceUsd * l.qty, 0);
  const totalWeightKg = lines.reduce((s, l) => s + l.weightKg * l.qty, 0);
  const duty = subtotal * region.dutyRate;
  const levyLines = leviesFor(region.region).map((l) => ({
    code: l.code,
    rate: l.rate,
    amount: subtotal * l.rate,
  }));
  const leviesTotal = levyLines.reduce((s, l) => s + l.amount, 0);
  // Only duty-like charges join the VAT taxable value (Kenya/DRC practice);
  // e.g. Rwanda's 5% withholding tax is an income-tax prepayment, not a levy.
  const leviesInVatBase = leviesFor(region.region)
    .filter((l) => l.inVatBase)
    .reduce((s, l) => s + subtotal * l.rate, 0);
  const vat = (subtotal + duty + leviesInVatBase) * region.vatRate;
  // Round 27: freight comes from the chosen bus cargo operator's tariff —
  // the per-kg rate with a per-consignment minimum — whenever one is
  // selected. Regions without operators (INTL) keep the standard math.
  // Identical formula to the order API, which re-prices server-side.
  const shipping = operator
    ? Math.max(operator.minCharge, operator.cargoRatePerKg * totalWeightKg)
    : region.shippingBase + totalWeightKg * region.shippingPerKg;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    subtotal: round2(subtotal),
    duty: round2(duty),
    levies: levyLines.map((l) => ({ ...l, amount: round2(l.amount) })),
    leviesTotal: round2(leviesTotal),
    vat: round2(vat),
    shipping: round2(shipping),
    total: round2(subtotal + duty + leviesTotal + vat + shipping),
    totalWeightKg: round2(totalWeightKg),
    operatorName: operator ? operator.name : null,
  };
}

/** Format a USD amount into the display currency of a region. */
export function fmt(usd: number, region: RegionConfig): string {
  const value = usd * region.rateToUsd;
  if (region.currency === "USD") {
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  // Local East African currencies: round sensibly
  const rounded =
    region.rateToUsd >= 1000
      ? Math.round(value) // UGX, TZS, RWF — no cents
      : Math.round(value * 10) / 10; // KES — one decimal
  return `${region.symbol} ${rounded.toLocaleString("en-US", { maximumFractionDigits: 1 })}`;
}

/**
 * One cart line's price in USD — unit price × quantity, rounded to cents.
 *
 * For grain lines the quantity IS kilograms (variantLabel "KG"), so this is
 * the per-kilo price times the kilos; for pack lines it is the pack price
 * times the pack count. The review step and the cart surfaces must show THIS
 * number — showing the unit price alone made a 50 kg line look like $2.
 */
export function lineTotalUsd(
  line: Pick<CartLine, "unitPriceUsd" | "qty">
): number {
  return Math.round(line.unitPriceUsd * line.qty * 100) / 100;
}

export function fmtWeight(kg: number): string {
  return kg >= 1000 ? `${(kg / 1000).toFixed(2)}T` : `${Math.round(kg * 10) / 10}KG`;
}
