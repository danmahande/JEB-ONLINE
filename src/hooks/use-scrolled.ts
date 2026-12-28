"use client";

import { useEffect, useState } from "react";

/**
 * True once the page has scrolled past a few pixels. Powers the
 * data-scrolled attribute behind the storefront header's (and the
 * sticky filter row's) scroll shadow — a passive listener that never
 * loops, and no shadow at all before the page moves.
 */
export function useScrolled(threshold = 4) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);
  return scrolled;
}
