"use client";

import * as React from "react";
import { X } from "lucide-react";
import { AppLink } from "@/components/navigation/app-link";
import { useNavState } from "@/components/navigation/navigation-pending";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { DialogClose } from "@/components/ui/dialog";
import { TabBar, type TabItem } from "@/components/ui/tab-bar";
import { primaryNav, moreNav, isNavActive, isDaysActive } from "@/components/trip/trip-nav";
import { NAV_ICONS } from "@/components/trip/nav-icons";
import { useDaysHref } from "@/components/trip/days-href-context";
import { useWaiting } from "@/components/trip/waiting/waiting-context";
import { useTripSlug } from "@/components/trip/use-trip-href";
import { tripPath } from "@/lib/trip-path";
import type { TripPhase } from "@/lib/trip-phase";
import { openFeedback } from "@/components/feedback/feedback-events";
import { OPEN_SHARE_EVENT } from "@/components/trip/share-events";
import { cn } from "@/lib/cn";
import { recordUsageAction, recordUsageMoreRow } from "@/lib/usage/client";

export function MobileTabBar({ tripId, phase, tomorrow }: { tripId: string; phase?: TripPhase; tomorrow?: string | null }) {
  // The tapped target lights while its navigation is in flight (ADR 0063);
  // aria-current (and the More trigger's "selected" name) stays on the page
  // actually shown until the new one lands.
  const { pathname: realPathname, effectivePathname: pathname, pendingPathname } = useNavState();
  const daysHref = useDaysHref();
  const tripRef = useTripSlug(tripId);
  const base = tripPath(tripRef);
  const [open, setOpen] = React.useState(false);
  const { snacks, journalDays } = useWaiting();
  const waitingCount = (label: string) =>
    label === "Journal" && journalDays > 0
      ? `${journalDays} to catch up`
      : label === "Snacks" && snacks > 0
        ? `${snacks} waiting on you`
        : null;
  const somethingWaiting = snacks + journalDays > 0;
  const moreRef = React.useRef<HTMLButtonElement>(null);

  const nav = primaryNav(tripRef); // Home, Plan, Days, Calendar, Money, Summary, Reviews
  const more = moreNav(tripRef); // Wishlist, Journal, Snacks, Checklists, Files, Activity, Settings, Help
  const byLabel = (label: string) => nav.find((i) => i.label === label)!;

  // Unlike the desktop rail (trip-nav.tsx), which promotes Wishlist to its
  // own item, mobile keeps the primary row at four items (Home, Plan, Days,
  // Money) plus More as the fifth — so all eleven routes that have no other
  // mobile entry point (Calendar, Summary, Reviews, Wishlist, Journal, Snacks,
  // Checklists, Files, Activity, Settings, Help) stay behind this one sheet.
  // While Travelling Plan drops out of the row and into the sheet instead,
  // Home reads Today, and Tomorrow opens the Tomorrow view; Money goes
  // into the sheet too while Tomorrow takes its slot.
  const travelling = phase === "travelling";
  const tomorrowHref = travelling && tomorrow ? tripPath(tripRef, "/tomorrow") : null;
  const moneyInSheet = tomorrowHref !== null;
  const ordered = [byLabel("Calendar"), byLabel("Summary"), byLabel("Reviews"), ...more];
  const promoted = ["Files", "Checklists", "Journal", "Snacks"];
  const sheetItems = travelling
    ? [
        ...promoted.map((label) => ordered.find((i) => i.label === label)!),
        byLabel("Plan"),
        ...(moneyInSheet ? [byLabel("Money")] : []),
        ...ordered.filter((i) => !promoted.includes(i.label)),
      ]
    : ordered;
  const sheetActive = sheetItems.some((item) => isNavActive(item.href, pathname, base));
  const sheetActiveItem = sheetItems.find((item) => isNavActive(item.href, realPathname, base));

  const items: TabItem[] = [
    { href: byLabel("Home").href, label: travelling ? "Today" : "Home", icon: NAV_ICONS.Home, match: (p) => isNavActive(byLabel("Home").href, p, base) },
    ...(tomorrowHref ? [{ href: tomorrowHref, label: "Tomorrow", icon: NAV_ICONS.Tomorrow, match: (p: string) => isNavActive(tomorrowHref, p, base) }] : []),
    ...(travelling ? [] : [{ href: byLabel("Plan").href, label: "Plan", icon: NAV_ICONS.Plan, match: (p: string) => isNavActive(byLabel("Plan").href, p, base) }]),
    { href: daysHref ?? byLabel("Days").href, label: "Days", icon: NAV_ICONS.Days, match: (p) => isDaysActive(byLabel("Days").href, p, base) },
    ...(moneyInSheet ? [] : [{ href: byLabel("Money").href, label: "Money", icon: NAV_ICONS.Money, match: (p: string) => isNavActive(byLabel("Money").href, p, base) }]),
    {
      href: tripPath(tripRef, "/more"),
      label: "More",
      match: () => sheetActive,
      render: (active) => (
        <button
          ref={moreRef}
          type="button"
          onClick={() => {
            recordUsageAction("more-opened");
            setOpen(true);
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          // Not aria-current="page" — this opens a sheet, it isn't a page,
          // and the real current item inside the sheet already carries
          // aria-current (below). The accessible name carries the same
          // "a route behind this trigger is current" signal instead.
          aria-label={
            somethingWaiting
              ? `${sheetActiveItem ? `More trip sections, ${sheetActiveItem.label} selected` : "More"}, things waiting on you`
              : sheetActiveItem
                ? `More trip sections, ${sheetActiveItem.label} selected`
                : undefined
          }
          className={cn(
            "relative flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 truncate rounded-md text-meta transition-colors duration-fast",
            active ? "font-extrabold text-on-accent" : "font-semibold text-muted-foreground",
          )}
        >
          <span className="relative inline-flex">
            <NAV_ICONS.More className="size-4" aria-hidden="true" />
            {somethingWaiting && (
              <span
                aria-hidden="true"
                data-testid="more-waiting-dot"
                className="pointer-events-none absolute -right-1.5 -top-1 size-3 rounded-full border-2 border-background bg-destructive"
              />
            )}
          </span>
          More
        </button>
      ),
    },
  ];

  return (
    <>
      <TabBar items={items} aria-label="Trip sections" prefetch="auto" />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" hideClose>
          <div className="flex items-center gap-3">
            <SheetTitle className="min-w-0 flex-1 font-display text-page leading-none">More</SheetTitle>
            <DialogClose className="grid size-11 shrink-0 place-items-center rounded-sm border-2 border-border bg-card text-foreground">
              <X className="size-5" strokeWidth={2.5} aria-hidden="true" />
              <span className="sr-only">Close</span>
            </DialogClose>
          </div>
          <SheetDescription className="sr-only">Jump to a trip section</SheetDescription>
          <div role="group" aria-label="Trip sections" className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openFeedback(moreRef.current);
              }}
              className="flex min-h-12 w-full items-center px-3.5 text-left text-body font-bold"
            >
              Feedback
            </button>
            {sheetItems.map((item) => (
              <AppLink
                key={item.label}
                href={item.href}
                onClick={() => {
                  recordUsageMoreRow(item.label);
                  setOpen(false);
                }}
                aria-current={isNavActive(item.href, realPathname, base) ? "page" : undefined}
                data-pending={pendingPathname != null && isNavActive(item.href, pendingPathname, base) ? "true" : undefined}
                className="flex min-h-12 w-full items-center justify-between px-3.5 text-left text-body font-bold aria-[current=page]:bg-muted"
              >
                {item.label}
                {waitingCount(item.label) && (
                  <span className="text-meta font-semibold text-muted-foreground">{waitingCount(item.label)}</span>
                )}
              </AppLink>
            ))}
            {travelling && (
              <button
                type="button"
                onClick={() => {
                  recordUsageAction("more-row-chosen", "share");
                  setOpen(false);
                  window.dispatchEvent(new Event(OPEN_SHARE_EVENT));
                }}
                className="flex min-h-12 w-full items-center px-3.5 text-left text-body font-bold aria-[current=page]:bg-muted"
              >
                Share
              </button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
