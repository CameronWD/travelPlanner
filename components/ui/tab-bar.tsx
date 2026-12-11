"use client";

import type { Route } from "next";
import * as React from "react";
import { AppLink } from "@/components/navigation/app-link";
import { useNavState } from "@/components/navigation/navigation-pending";
import { cn } from "@/lib/cn";

export interface TabItem {
  href: Route;
  label: string;
  match?: (path: string) => boolean;
  /**
   * Custom content for this slot instead of the default Link — e.g. a button
   * that opens a sheet rather than navigating. Receives whether this slot is
   * the active one so the caller can match the highlighted styling. The
   * wrapper that supplies this owns everything about the slot (the domain
   * knowledge of what it does); TabBar just gives it the flex-1 layout slot.
   */
  render?: (active: boolean) => React.ReactNode;
  /**
   * Icon shown above the label. Only the app-level tab bar (Trips / Globe /
   * You) passes one — the trip bar (components/trip/mobile-tab-bar.tsx) never
   * does, so its slots render exactly as before.
   */
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  /**
   * A mark that belongs to the icon's box — the Admin queue dot on the You
   * tab (components/shell/app-tab-bar.tsx). Only meaningful with an `icon`;
   * ignored without one.
   */
  indicator?: React.ReactNode;
  /**
   * Overrides the link's accessible name when the visible label is not the
   * whole story ("You, 2 waiting in Admin"). Leave unset to keep the label.
   */
  "aria-label"?: string;
}

/**
 * Collision padding for a popover/menu that can open near the bottom of a
 * phone screen: 16px from every edge, plus the fixed tab bar's height
 * (--tp-tab-bar-h, 4.75rem = 76px) at the bottom, so Radix flips or shifts
 * the menu above the bar instead of drawing it on top.
 */
export const TAB_BAR_MENU_COLLISION_PADDING = { top: 16, right: 16, left: 16, bottom: 16 + 76 } as const;

/**
 * Client Component. Mobile only (< md). Sliding pill indicator.
 * Drop-in replacement for components/trip/mobile-tab-bar.tsx. Height matches --tp-tab-bar-h.
 */
function TabBar({ items, className, "aria-label": ariaLabel = "Main", prefetch = false }: { items: TabItem[]; className?: string; "aria-label"?: string; prefetch?: boolean | "auto" }) {
  // The tapped target lights while its navigation is in flight (ADR 0063);
  // aria-current stays on the page actually shown until the new one lands.
  const { pathname, effectivePathname: path, pendingPathname } = useNavState();
  const matches = (it: TabItem, p: string) => (it.match ? it.match(p) : p.startsWith(it.href));
  // rawIdx can be -1 (no item matches — an unlisted route like a dated day
  // view). idx is ONLY for the pill's position/width math below, which needs
  // a valid array index; each item's own `active` (styling; aria-current
  // does the same on the real pathname) is computed independently per item,
  // never derived from idx, so
  // an unlisted route correctly leaves every item — including item 0 — inactive.
  const rawIdx = items.findIndex(i => matches(i, path));
  const idx = Math.max(0, rawIdx);
  const n = items.length;
  return (
    <nav aria-label={ariaLabel} className={cn("tp-vt-tab-bar fixed inset-x-0 bottom-0 z-40 h-[calc(var(--tp-tab-bar-h)+env(safe-area-inset-bottom))] border-t-2 border-border bg-background px-3 pt-2.5 pb-[calc(1.375rem+env(safe-area-inset-bottom))] md:hidden", className)}>
      <div className="relative flex gap-1.5">
        <span aria-hidden="true" className={cn("absolute left-0 top-0 h-11 rounded-md border-2 border-border bg-coral shadow-hard-1 transition-transform duration-base ease-bounce", rawIdx === -1 && "opacity-0")}
          style={{ width: "calc((100% - " + (n - 1) * 6 + "px) / " + n + ")", transform: "translateX(calc(" + idx + " * (100% + 6px)))" }} />
        {items.map((it) => {
          const active = matches(it, path);
          if (it.render) {
            return <React.Fragment key={it.label}>{it.render(active)}</React.Fragment>;
          }
          return (
            <AppLink key={it.label} href={it.href} prefetch={prefetch} aria-current={matches(it, pathname) ? "page" : undefined}
              aria-label={it["aria-label"]}
              data-pending={pendingPathname != null && matches(it, pendingPathname) ? "true" : undefined}
              className={cn("relative flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 truncate rounded-md text-meta transition-colors duration-fast", active ? "font-extrabold text-on-accent" : "font-semibold text-muted-foreground")}>
              {it.icon ? (
                <span className="relative inline-flex">
                  <it.icon className="size-4" aria-hidden="true" />
                  {it.indicator}
                </span>
              ) : null}
              {it.label}
            </AppLink>
          );
        })}
      </div>
    </nav>
  );
}

export { TabBar };
