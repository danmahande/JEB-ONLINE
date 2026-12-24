/* Test-only localStorage shim. zustand's persist middleware only wires its
   storage (and the store.persist API) when a storage exists at
   store-creation time; in Node there is no window.localStorage, so a test
   that needs to observe what persist actually writes must install this
   shim BEFORE importing ./store. Import order matters: this module must be
   the first import of the test file that uses it. */

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

type WindowWithLocalStorage = { localStorage: Storage };

const globalScope = globalThis as unknown as {
  window?: WindowWithLocalStorage;
};

if (!globalScope.window) {
  globalScope.window = {
    localStorage: new MemoryStorage() as unknown as Storage,
  };
}

export const localStorageShim = globalScope.window.localStorage;
