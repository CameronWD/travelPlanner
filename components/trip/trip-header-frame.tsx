"use client";

import { usePathname } from "next/navigation";
import { isTripDayPath, isTripHomePath, isTripTomorrowPath, isPageHeaderPath } from "@/components/shell/app-paths";
import { cn } from "@/lib/cn";

/**
 * The trip layout's header box (name, dates, members, bell).
 * Controller ruling R2: it stays on every route below lg; on the Home route
 * (/trips/:id exactly) and the Day view (/trips/:id/day[/:date], spec
 * 2026-09-27 §C) render their own header instead: Home is lg:hidden; the Day
 * view hides it at every width (its h1 is the date, and its own header
 * carries the switcher pill and bell below lg — the 2026-09-27 handoff's
 * phone top bar). Other routes keep it at every width.
 *
 * Routes in PAGE_HEADER_ROUTES render PageHeader, which carries the h1, the
 * trip name as eyebrow, and the bell (TripHeaderTrailing)
 * — so it is hidden there at every width too.
 *
 * data-trip-header stays on this element: the print route hides it by that
 * hook.
 */
export function TripHeaderFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = isTripHomePath(pathname);
  const isDay = isTripDayPath(pathname);
  // The Tomorrow view is the Today view's companion, so it sits under Home's compact phone header; only the desktop Home has its own header.
  const homeHeader = isHome || isTripTomorrowPath(pathname);
  const isPageHeader = isPageHeaderPath(pathname);
  // The Day view hides it at every width: its own header carries the
  // switcher pill and bell below lg, so the date stays the page's only h1.
  const hideAtLg = isHome && !isDay;
  return (
    <div
      data-trip-header
      data-trip-home={homeHeader ? "" : undefined}
      data-trip-day={isDay ? "" : undefined}
      data-trip-page-header={isPageHeader ? "" : undefined}
      className={cn("pb-0 pt-0 sm:pb-4 sm:pt-2", hideAtLg && "lg:hidden", (isDay || isPageHeader) && "hidden")}
    >
      {children}
    </div>
  );
}
