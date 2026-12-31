"use client";

import { useEffect } from "react";

/**
 * iOS lays its keyboard over the page without telling the layout, so a bar at the bottom ends up behind it.
 * This measures the overlap and hands it to CSS as --keyboard-inset.
 */
export function KeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const measure = () => {
      // Pinch zoom also shrinks the visual viewport. That is not a keyboard.
      const hidden = viewport.scale === 1 ? window.innerHeight - viewport.height - viewport.offsetTop : 0;
      root.style.setProperty("--keyboard-inset", `${Math.max(0, Math.round(hidden))}px`);
    };
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      root.style.removeProperty("--keyboard-inset");
    };
  }, []);
  return null;
}
