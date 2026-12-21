"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartLine } from "./types";

interface CartState {
  lines: CartLine[];
  hasHydrated: boolean;
  addLine: (line: CartLine) => void;
  setLine: (line: CartLine) => void;
  removeLine: (productId: string, variantLabel: string) => void;
  setQty: (productId: string, variantLabel: string, qty: number) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      hasHydrated: false,
      addLine: (line) =>
        set((s) => {
          const idx = s.lines.findIndex(
            (l) => l.productId === line.productId && l.variantLabel === line.variantLabel
          );
          if (idx >= 0) {
            const lines = [...s.lines];
            const merged = {
              ...line,
              qty: Math.min(s.lines[idx].qty + line.qty, line.maxStock),
            };
            lines[idx] = merged;
            return { lines };
          }
          return { lines: [...s.lines, line] };
        }),
      setLine: (line) =>
        set((s) => {
          const finiteMax = Number.isFinite(line.maxStock) ? Math.max(0, Math.floor(line.maxStock)) : 0;
          const floored = Number.isFinite(line.qty) ? Math.floor(line.qty) : 0;
          const qty = Math.max(0, Math.min(floored, finiteMax));
          let matched = false;
          const lines = s.lines.flatMap((l) => {
            if (l.productId !== line.productId || l.variantLabel !== line.variantLabel) return [l];
            matched = true;
            return qty > 0 ? [{ ...line, qty }] : [];
          });
          if (!matched && qty > 0) lines.push({ ...line, qty });
          return { lines };
        }),
      removeLine: (productId, variantLabel) =>
        set((s) => ({
          lines: s.lines.filter(
            (l) => !(l.productId === productId && l.variantLabel === variantLabel)
          ),
        })),
      setQty: (productId, variantLabel, qty) =>
        set((s) => ({
          lines: s.lines.map((l) => {
            if (l.productId !== productId || l.variantLabel !== variantLabel) return l;
            const finiteQty = Number.isFinite(qty) ? Math.floor(qty) : 1;
            return { ...l, qty: Math.max(1, Math.min(finiteQty, l.maxStock)) };
          }),
        })),
      clear: () => set({ lines: [] }),
    }),
    {
      name: "meridian-cart",
      version: 2,
      migrate: () => ({ lines: [], hasHydrated: false }),
      // hasHydrated flips in a root useEffect (src/app/page.tsx) — zustand
      // v5's persist never fires onRehydrateStorage's callback here, and a
      // flag persisted as false would otherwise stay false forever.
    }
  )
);

interface RegionState {
  region: string;
  hasHydrated: boolean;
  setRegion: (r: string) => void;
}

export const useRegion = create<RegionState>()(
  persist(
    (set) => ({
      region: "UG",
      hasHydrated: false,
      setRegion: (region) => set({ region }),
    }),
    {
      name: "meridian-region",
      // hasHydrated flips in a root useEffect (src/app/page.tsx) — see cart
      // store note above.
    }
  )
);

/* ── Fly-to-cart flight ──────────────────────────────────────────────────── */

interface FlyState {
  /** viewport coords of the control that fired the add + a remount key */
  fly: { x: number; y: number; key: number } | null;
  flyTo: (x: number, y: number) => void;
  clearFly: () => void;
}

export const useFly = create<FlyState>()((set) => ({
  fly: null,
  flyTo: (x, y) => set({ fly: { x, y, key: Date.now() } }),
  clearFly: () => set({ fly: null }),
}));
