"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Makes a selection highlight glide between options instead of jumping.
 *
 * Render the highlight inside whichever option is selected and attach the returned ref; when `key`
 * changes, the highlight starts where the previous option was and animates into place (FLIP).
 * A repeated run (React StrictMode) finds nothing to move, so it never gets stuck mid-way.
 */
export function useGlide<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const last = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) {
      last.current = null;
      return;
    }
    const from = last.current;
    const to = { left: host.offsetLeft, top: host.offsetTop, width: host.offsetWidth, height: host.offsetHeight };
    last.current = to;
    if (!from || (from.left === to.left && from.top === to.top) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, width: `${from.width}px`, height: `${from.height}px` },
        { transform: "translate(0, 0)", width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [key]);
  return ref;
}
