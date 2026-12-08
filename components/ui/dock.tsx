"use client";

import type { Route } from "next";
import * as React from "react";
import { AppLink } from "@/components/navigation/app-link";
import { useNavState } from "@/components/navigation/navigation-pending";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/cn";

export interface DockItem {
  href: Route;
  label: string;
  muted?: boolean;
  /**
   * Overrides the default path.startsWith(href) active check — needed for
   * exact-match rules and hrefs carrying a query string. Unlike TabBar (which
   * shares one active index across all items and so must never fall back
   * silently), Dock computes `on` per item independently, so an item without
   * `match` only risks over-matching itself — but callers whose href is a
   * prefix of another real route (e.g. a trip's base path) still need it.
   */
  match?: (path: string) => boolean;
  /**
   * Custom content for this slot instead of the default Link — e.g. a menu
   * trigger. Receives whether this slot is active. The wrapper that supplies
   * this owns everything about the slot; Dock just gives it the item's place
   * in the ordered list.
   */
  render?: (active: boolean) => React.ReactNode;
}

/**
 * Client Component. md+ left rail (96px). `search` renders directly
 * under the mark; `children` are pinned to the bottom (the Traveller's avatar
 * menu, or member avatars).
 */
function Dock({ items, children, search, className, "aria-label": ariaLabel = "Trip" }: { items: DockItem[]; children?: React.ReactNode; search?: React.ReactNode; className?: string; "aria-label"?: string }) {
  // The tapped target lights while its navigation is in flight (ADR 0063);
  // aria-current stays on the page actually shown until the new one lands.
  const { pathname, effectivePathname, pendingPathname } = useNavState();
  const matches = (it: DockItem, p: string) => (it.match ? it.match(p) : p.startsWith(it.href));
  return (
    <nav aria-label={ariaLabel} className={cn("rail hidden w-24 shrink-0 flex-col items-center gap-2 overflow-hidden border-r-2 border-border bg-rail py-5 md:flex print:hidden", className)}>
      <div data-rail-scroll className="flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto pb-1">
        {/* /trips, not "/": "/" redirects to /trips, and a redirect that lands on the
            page already shown never changes the URL to settle the pending state on. */}
        <AppLink href="/trips" aria-label="Teepee home" className="mb-3.5 grid size-11 place-items-center rounded-md bg-[hsl(var(--on-accent))]"><Logo variant="mark" size={30} /></AppLink>
        {search}
        {items.map(it => {
          const on = matches(it, effectivePathname);
          if (it.render) {
            return <React.Fragment key={it.label}>{it.render(on)}</React.Fragment>;
          }
          return (
            <AppLink key={it.label} href={it.href} aria-current={matches(it, pathname) ? "page" : undefined}
              data-pending={pendingPathname != null && matches(it, pendingPathname) ? "true" : undefined}
              className={cn("grid h-11 w-16 place-items-center rounded-md border-2 text-caption font-bold", on ? "border-border bg-coral font-extrabold text-on-accent shadow-hard-1" : "border-transparent", it.muted && !on && "text-muted-foreground")}>
              {it.label}
            </AppLink>
          );
        })}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">{children}</div>
    </nav>
  );
}

export { Dock };
