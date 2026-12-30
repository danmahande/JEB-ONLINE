"use client";

import { useState } from "react";
import { pluralizeUnit } from "@/lib/units";

/**
 * What clearing the field (every digit deleted) means for the cart.
 *
 * On the product tiles (minimum === 0) an empty field is a real quantity —
 * zero — so the cart must hear about it immediately: the line is removed
 * and the cart bar and totals update at once instead of waiting for blur.
 *
 * In the cart drawer and quick view (minimum > 0) an empty field is a
 * typing state: nothing is removed while the customer edits, and blur
 * restores the minimum. Removing a drawer line stays with the Remove
 * button, never with the emptied field.
 *
 * Exported pure so the empty-field decision is unit-testable without a DOM
 * (the repo has no DOM test setup).
 */
export interface ClearedQuantityField {
  /** text the field should show after clearing */
  text: string;
  /** quantity to push to the cart now, or null to defer (blur restores) */
  value: number | null;
}

export function clearedQuantityField(minimum: number): ClearedQuantityField {
  if (minimum > 0) return { text: "", value: null };
  return { text: "", value: 0 };
}

export default function QuantityInput({
  value,
  maxStock,
  step,
  minimum = 1,
  unit,
  productLabel,
  onChange,
  compact = false,
}: {
  value: number;
  maxStock: number;
  step: number;
  minimum?: number;
  unit: string;
  productLabel: string;
  onChange: (next: number) => void;
  compact?: boolean;
}) {
  const [text, setText] = useState(value > 0 ? String(value) : "");
  const [syncedValue, setSyncedValue] = useState(value);
  if (syncedValue !== value) {
    setSyncedValue(value);
    setText(value > 0 ? String(value) : "");
  }

  const clamp = (next: number) => {
    if (!Number.isFinite(next)) return minimum;
    const floored = Math.floor(next);
    if (floored <= 0) return minimum === 0 ? 0 : minimum;
    return Math.min(floored, Math.max(0, Math.floor(maxStock)));
  };

  const changeText = (raw: string) => {
    if (raw.trim().startsWith("-")) {
      setText(minimum === 0 ? "0" : String(minimum));
      onChange(minimum);
      return;
    }

    if (raw === "") {
      // Tiles (minimum 0): clearing the box is a real zero — remove the line
      // from the cart now. Drawer/quick view (minimum > 0): keep typing
      // state; blur restores the minimum and nothing is removed.
      const cleared = clearedQuantityField(minimum);
      setText(cleared.text);
      if (cleared.value !== null) onChange(cleared.value);
      return;
    }

    const decimalIndex = raw.indexOf(".");
    const wholeText = decimalIndex >= 0 ? raw.slice(0, decimalIndex) : raw;
    const digits = wholeText.replace(/[^0-9]/g, "");

    // Ignore letters and symbols that are not a sign or decimal separator.
    if (digits === "") return;

    const next = clamp(Number(digits));
    setText(next > 0 ? String(next) : "");
    onChange(next);
  };

  const changeBy = (delta: number) => {
    const base = Number.isFinite(value) ? value : minimum;
    const next = clamp(base + delta);
    setText(next > 0 ? String(next) : "");
    onChange(next);
  };

  const readout = `${value} ${pluralizeUnit(unit, value)}`;
  const inputTextSize = String(Math.abs(value)).length >= 4 ? "text-sm" : "text-base";

  return (
    <div className="min-w-0" role="group" aria-label={`${productLabel} quantity`}>
      <div className="flex min-w-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => changeBy(-step)}
          disabled={value <= (minimum === 0 ? 0 : minimum)}
          aria-label={`Decrease ${productLabel} quantity by ${step}${unit === "kg" ? " kg" : ""}`}
          className="size-11 shrink-0 rounded-xl border border-[#8C8467] bg-white text-xl font-semibold text-ink hover:bg-paper disabled:cursor-not-allowed disabled:text-hush/60 disabled:hover:bg-white"
        >
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${productLabel} quantity${unit === "kg" ? " in kg" : ""}`}
          placeholder={minimum === 0 ? "0" : undefined}
          value={text}
          onChange={(event) => changeText(event.target.value)}
          onBlur={() => {
            if (text === "") {
              setText(minimum > 0 ? String(minimum) : "0");
              onChange(minimum);
            }
          }}
          className={`h-11 min-w-0 flex-1 rounded-xl border border-[#8C8467] bg-white text-center font-semibold tabular-nums text-ink ${inputTextSize}`}
        />
        <button
          type="button"
          onClick={() => changeBy(step)}
          disabled={value >= maxStock}
          aria-label={`Increase ${productLabel} quantity by ${step}${unit === "kg" ? " kg" : ""}`}
          className="size-11 shrink-0 rounded-xl border border-brand bg-brand text-xl font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:border-paper-deep disabled:bg-paper-deep disabled:text-hush"
        >
          +
        </button>
      </div>
      <p className="mt-1.5 w-full text-center text-sm leading-5 text-hush" aria-live="polite">
        {readout}
      </p>
    </div>
  );
}
