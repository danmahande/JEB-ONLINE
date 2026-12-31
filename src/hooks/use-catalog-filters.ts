"use client";

import { useCallback, useState } from "react";
import {
  filtersToParams,
  parseCatalogFilters,
  type CatalogFilters,
} from "@/lib/catalog-filters";

/* The catalog filters as URL state (?cat=&price=&stock=1&sort=). Every
   change is a replaceState: switching racks or ticking a box must not
   litter the Back button's history with every tap. The parse helpers
   are pure and tolerant — a typo in a shared link never blanks the
   rack (catalog-filters.test.ts pins every case). */
export function useCatalogFiltersParam() {
  const [filters, setFilters] = useState<CatalogFilters>(() => {
    if (typeof window !== "undefined") {
      return parseCatalogFilters(new URLSearchParams(window.location.search));
    }
    return { category: "ALL", price: null, inStockOnly: false, sort: "featured" };
  });

  const updateFilters = useCallback((next: CatalogFilters) => {
    setFilters(next);
    const params = new URLSearchParams(window.location.search);
    for (const key of ["cat", "price", "stock", "sort"]) {
      params.delete(key);
    }
    const written = filtersToParams(next);
    for (const [key, value] of Object.entries(written)) {
      if (value !== null) params.set(key, value);
    }
    window.history.replaceState(
      {},
      "",
      params.toString() ? `?${params.toString()}` : window.location.pathname
    );
  }, []);

  return [filters, updateFilters] as const;
}
