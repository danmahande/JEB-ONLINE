"use client";

import { useState } from "react";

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
      setText("");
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

  const unitLabel = unit === "kg" ? "kg" : unit;

  return (
    <div className="flex items-center gap-1" role="group" aria-label={`${productLabel} quantity`}>
      <button
        type="button"
        onClick={() => changeBy(-step)}
        disabled={value <= (minimum === 0 ? 0 : minimum)}
        aria-label={`Decrease ${productLabel} quantity by ${step}${unit === "kg" ? " kg" : ""}`}
        className="size-11 shrink-0 rounded-lg border border-line text-xl font-semibold text-ink disabled:cursor-not-allowed disabled:text-slate-400"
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
        className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-white px-1 text-center text-lg font-semibold tabular-nums text-ink"
      />
      <span className="w-6 shrink-0 text-xs font-medium text-slate-700" aria-hidden="true">
        {unitLabel}
      </span>
      <button
        type="button"
        onClick={() => changeBy(step)}
        disabled={value >= maxStock}
        aria-label={`Increase ${productLabel} quantity by ${step}${unit === "kg" ? " kg" : ""}`}
        className="size-11 shrink-0 rounded-lg border border-line bg-green-700 text-xl font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-600"
      >
        +
      </button>
    </div>
  );
}
