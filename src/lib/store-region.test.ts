import "./storage-shim";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { useRegion } from "./store";
import { localStorageShim } from "./storage-shim";

/* The region lock: checkout pins its country and locks the store for its
   lifetime, so no code path (stale-region repair, a stray header) can
   change the country — and with it currency, duty, levies, VAT, freight
   and bus companies — underneath an order in progress. The shim above
   must be imported first: without window.localStorage zustand's persist
   never attaches its storage, and "what gets persisted" could not be
   observed here. */

describe("region store lock", () => {
  it("starts unlocked", () => {
    assert.equal(useRegion.getState().locked, false);
  });

  it("setRegion changes the region when unlocked", () => {
    useRegion.setState({ region: "UG", locked: false });
    useRegion.getState().setRegion("KE");
    assert.equal(useRegion.getState().region, "KE");
  });

  it("setRegion is ignored while locked", () => {
    useRegion.setState({ region: "UG", locked: false });
    useRegion.getState().lockRegion();
    useRegion.getState().setRegion("KE");
    assert.equal(useRegion.getState().region, "UG");
    assert.equal(useRegion.getState().locked, true);
  });

  it("setRegion works again after unlockRegion()", () => {
    useRegion.setState({ region: "UG", locked: true });
    useRegion.getState().unlockRegion();
    useRegion.getState().setRegion("KE");
    assert.equal(useRegion.getState().region, "KE");
    assert.equal(useRegion.getState().locked, false);
  });

  it("the persisted state never contains locked", () => {
    // What partialize saves — only the region code, so a page reload
    // always starts unlocked (hasHydrated is re-derived by the root
    // effect, same as before).
    const partialize = useRegion.persist.getOptions().partialize;
    assert.ok(partialize, "persist options must define partialize");
    const saved = partialize({
      region: "KE",
      hasHydrated: true,
      locked: true,
      setRegion: () => {},
      lockRegion: () => {},
      unlockRegion: () => {},
    });
    assert.deepEqual(saved, { region: "KE" });
    assert.equal("locked" in saved, false);

    // And what actually lands in localStorage after a locked write.
    useRegion.setState({ region: "UG", locked: false });
    useRegion.getState().lockRegion();
    const raw = localStorageShim.getItem("meridian-region");
    assert.ok(raw, "persist must have written meridian-region");
    const parsed = JSON.parse(raw) as { state: Record<string, unknown> };
    assert.deepEqual(parsed.state, { region: "UG" });
    assert.equal("locked" in parsed.state, false);
    assert.equal("hasHydrated" in parsed.state, false);
  });
});
