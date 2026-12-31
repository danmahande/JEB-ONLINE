"use client";

import { useRef, useState } from "react";
import { pluralizeUnit } from "@/lib/units";
import { sanitizeQuantityInput, tileQuantityState } from "@/lib/tile-quantity";

/**
 * The catalog tile's amount control — a number box and an Add button,
 * never an automatic amount. Customers in the villages know exactly how
 * many kilograms they want; nothing is added for them and no step is
 * chosen for them (the cart drawer, quick view and product page keep
 * their steppers exactly as they are). Every button state comes from
 * the pure tileQuantityState; typing is cleaned by the pure
 * sanitizeQuantityInput — both unit-tested in src/lib/tile-quantity.test.ts.
 */
export default function TileQuantity({
  name,
  unit,
  stockLimit,
  cartQty,
  lineTotalText,
  onSetQuantity,
  inputRef,
}: {
  name: string;
  /** "kg" for grain, the hardware unit otherwise */
  unit: string;
  stockLimit: number;
  cartQty: number;
  /** the formatted line total (e.g. "UGX 200,000"); the in-cart line renders only when the cart has the product */
  lineTotalText: string;
  /** sets the cart quantity of this product to exactly this number (the grid's clamp + setLine logic) */
  onSetQuantity: (qty: number) => void;
  /** callback ref to the amount box, so the tile's remove button can hand focus back to it */
  inputRef?: (element: HTMLInputElement | null) => void;
}) {
  const [text, setText] = useState(cartQty > 0 ? String(cartQty) : "");
  const [syncedQty, setSyncedQty] = useState(cartQty);
  // The box follows the cart whenever the quantity changes elsewhere
  // (cart drawer, quick view) — the same sync pattern as QuantityInput.
  if (syncedQty !== cartQty) {
    setSyncedQty(cartQty);
    setText(cartQty > 0 ? String(cartQty) : "");
  }
  const [announcement, setAnnouncement] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);

  const state = tileQuantityState({ typed: text, cartQty, stockLimit, unit });

  function commit() {
    if (!state.enabled) return;
    onSetQuantity(state.quantity);
    setAnnouncement(
      state.label === "Update"
        ? `${name} updated to ${state.quantity} ${pluralizeUnit(unit, state.quantity)}`
        : `${state.quantity} ${pluralizeUnit(unit, state.quantity)} of ${name} added`
    );
    // leave focus on the button — the on-screen keyboard closes so the
    // customer can see the tile and the cart bar
    buttonRef.current?.focus();
  }

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint="done"
          autoComplete="off"
          aria-label={
            unit === "kg"
              ? `Kilograms of ${name}`
              : `Number of ${pluralizeUnit(unit, 2)} of ${name}`
          }
          placeholder={unit === "kg" ? "kg" : "Qty"}
          value={text}
          onChange={(event) => setText(sanitizeQuantityInput(event.target.value))}
          className="h-11 min-w-0 flex-1 rounded-[10px] border border-[#8C8467] bg-white text-center text-[15px] font-semibold tabular-nums text-ink lg:h-10 lg:text-[14px]"
        />
        {/* the calm "✓ Added" state stays in the tab order with
            aria-disabled — a natively disabled button would drop the
            focus the customer just placed on it back to the page; the
            button still does nothing (commit() returns early) */}
        <button
          ref={buttonRef}
          type="submit"
          disabled={!state.enabled && state.label !== "Added"}
          aria-disabled={!state.enabled || undefined}
          className={
            "h-11 w-[72px] max-[340px]:w-[66px] shrink-0 rounded-[10px] text-[14px] font-semibold transition-colors duration-150 motion-reduce:transition-none lg:h-10 " +
            (state.label === "Added"
              ? "bg-paper text-brand ring-1 ring-inset ring-brand"
              : "bg-brand text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-paper-deep disabled:text-hush")
          }
        >
          {state.label === "Add" ? (
            <span className="flex items-center justify-center gap-1.5">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              Add
            </span>
          ) : (
            <span>{state.label === "Added" ? "✓ Added" : state.label}</span>
          )}
        </button>
      </div>
      {state.message && (
        <p className="text-[12px] leading-4 text-brand">{state.message}</p>
      )}
      {cartQty > 0 && (
        <p className="text-[12px] leading-4 text-hush">
          {cartQty} {pluralizeUnit(unit, cartQty)} · {lineTotalText}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </form>
  );
}
