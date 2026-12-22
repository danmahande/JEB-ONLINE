/**
 * The last placed order, held in sessionStorage under "jeb-last-order".
 *
 * Why: the confirmation view is client state. A refresh (or a Back-button
 * walk that restores ?view=confirmation) wiped it and the customer saw
 * NOTHING — no order number, no payment steps — for an order they had just
 * placed and must still pay for. sessionStorage (not localStorage) so it
 * dies with the tab: a shared phone at a market stall must not show the
 * previous customer's order to the next one.
 *
 * Never throws: storage can be unavailable (private mode, blocked cookies)
 * and the confirmation page must still render its "not found" panel.
 */

export const LAST_ORDER_STORAGE_KEY = "jeb-last-order";

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function sessionStorageOrNull(): StorageLike | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

/** Store the order the customer just placed. Best effort, never throws. */
export function saveLastOrder(order: unknown): void {
  const storage = sessionStorageOrNull();
  if (!storage) return;
  try {
    storage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Quota or privacy mode — the in-memory confirmation still works.
  }
}

/**
 * Read the last order placed in this tab, or null when nothing usable is
 * stored (never placed, cleared, corrupted, or storage unavailable).
 */
export function loadLastOrder<T>(): T | null {
  const storage = sessionStorageOrNull();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LAST_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    // A usable record must at least carry the order number — anything else
    // (a half-written value, some other type) is treated as absent.
    if (!parsed || typeof (parsed as { orderNumber?: unknown }).orderNumber !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Forget the stored order (used when the customer starts a new checkout). */
export function clearLastOrder(): void {
  const storage = sessionStorageOrNull();
  if (!storage) return;
  try {
    storage.removeItem(LAST_ORDER_STORAGE_KEY);
  } catch {
    // Nothing to do — a blocked remove leaves a stale record that simply
    // fails the orderNumber check on the next load.
  }
}
