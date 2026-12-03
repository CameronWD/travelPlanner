"use client";
import * as React from "react";
import { useSearchParams } from "next/navigation";

const FOCUS_MS = 2400;

/** `?item=<id>` (an Item Flag's link, lib/next-steps.ts flagHref): scrolls the Day view to that Item's row and highlights it briefly. */
export function FocusDayItem() {
  const itemId = useSearchParams()?.get("item") ?? null;
  React.useEffect(() => {
    if (!itemId) return;
    // The phone and desktop trees are both in the DOM, one hidden by CSS: only the shown copy has an offsetParent.
    const row = [...document.querySelectorAll<HTMLElement>(`[data-day-item="${CSS.escape(itemId)}"]`)].find((el) => el.offsetParent !== null);
    if (!row) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    row.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    row.setAttribute("data-focused", "");
    const timer = window.setTimeout(() => row.removeAttribute("data-focused"), FOCUS_MS);
    return () => {
      window.clearTimeout(timer);
      row.removeAttribute("data-focused");
    };
  }, [itemId]);
  return null;
}
