"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DragSheetContent } from "@/components/plan/drag-sheet-content";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { UnplannedSheet } from "@/components/unplanned/unplanned-sheet";
import { usePreloadWhenIdle } from "@/components/ui/lazy-loader";
import { EDIT_DIALOGS, ItemFormDialog, TransportFormDialog } from "@/components/trip/edit-dialogs";
import { HOME_ENDPOINT } from "@/components/trip/transport-endpoints";
import { dayTransportDefaults } from "@/lib/day-transport-defaults";
import { cn } from "@/lib/cn";
import { tripPath } from "@/lib/trip-path";
import { recordUsageAction } from "@/lib/usage/client";
import type { SnackStopRef } from "@/lib/snacks";

export type DayAddMenuProps = {
  tripId: string;
  slug: string;
  date: string;
  stop: { id: string; arriveDate: string; departDate: string } | null;
  stopOptions: Array<{ id: string; name: string; arriveDate: string | null; departDate: string | null; timezone: string | null; sortOrder: number; lat?: number | null; lng?: number | null }>;
  homeCurrency: string;
  homeBaseName: string | null;
  homeTimezone?: string | null;
  snack: { open: boolean; stopOptions: SnackStopRef[] };
  unplanned: { open: boolean };
  label: string;
  variant: "primary" | "dashed" | "round";
  size: "md";
  className?: string;
  placement?: "top-bar";
};

/**
 * The Day view's add button (spec 2026-10-13 D5–D7): a menu. Something
 * to do opens the Item form with the day and its covering Stop; A flight,
 * train or drive opens the Transport form with the day-derived endpoints and
 * the departure date set; Something unplanned and A snack, once the day has arrived,
 * open their sheets.
 */
export function DayAddMenu({ tripId, slug, date, stop, stopOptions, homeCurrency, homeBaseName, homeTimezone, snack, unplanned, label, variant, size, className, placement }: DayAddMenuProps) {
  usePreloadWhenIdle(EDIT_DIALOGS);
  const [which, setWhich] = React.useState<"item" | "transport" | "unplanned" | "snack" | null>(null);
  const [itemOpens, setItemOpens] = React.useState(0);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const picked = React.useRef(false);
  const wide = useMediaQuery("(min-width: 768px)");
  const defaults = dayTransportDefaults(date, stop, HOME_ENDPOINT, stopOptions);
  const stopPoint = stopOptions.find((s) => s.id === stop?.id);
  const rankNear = stopPoint?.lat != null && stopPoint.lng != null ? { lat: stopPoint.lat, lng: stopPoint.lng } : undefined;
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const closeForm = () => {
    setWhich(null);
    if (wide === false) setTimeout(() => triggerRef.current?.focus(), 50);
  };
  const trigger =
    variant === "round" ? (
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        className={cn(
          "grid place-items-center rounded-full bg-foreground text-background",
          placement === "top-bar"
            ? "relative size-9 after:absolute after:-inset-1 after:content-['']"
            : "pressable size-11 border-2 border-border shadow-pop shadow-pop-coral",
          className,
        )}
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
    ) : (
      <Button ref={triggerRef} variant={variant} size={size} className={className}>
        <Plus className="size-4" aria-hidden="true" />
        {label}
      </Button>
    );
  const openForm = (next: "item" | "transport" | "unplanned" | "snack") => {
    if (next === "item") setItemOpens((n) => n + 1);
    setWhich(next);
  };
  const pick = (next: "item" | "transport" | "unplanned" | "snack") => {
    picked.current = true;
    setSheetOpen(false);
    openForm(next);
  };
  const rowClass = "flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-body font-bold";
  return (
    <>
      {wide === false ? (
        <Sheet
          open={sheetOpen}
          onOpenChange={(o) => {
            if (o) {
              picked.current = false;
              recordUsageAction("add-to-day-opened");
            }
            setSheetOpen(o);
          }}
        >
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <DragSheetContent
            hideCloseIcon
            onDismiss={() => setSheetOpen(false)}
            onCloseAutoFocus={(e) => {
              if (picked.current) e.preventDefault();
            }}
          >
            <SheetTitle className="font-display text-page leading-none">{label}</SheetTitle>
            <div role="group" aria-label="What to add" className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card">
              <button type="button" onClick={() => pick("item")} className={rowClass}>
                Something to do
              </button>
              {unplanned.open ? (
                <button type="button" onClick={() => pick("unplanned")} className={rowClass}>
                  Something unplanned
                </button>
              ) : null}
              <button type="button" onClick={() => pick("transport")} className={rowClass}>
                A flight, train or drive
              </button>
              {snack.open ? (
                <button type="button" onClick={() => pick("snack")} className={rowClass}>
                  A snack
                </button>
              ) : null}
            </div>
          </DragSheetContent>
        </Sheet>
      ) : (
        <DropdownMenu
          onOpenChange={(o) => {
            if (o) recordUsageAction("add-to-day-opened");
          }}
        >
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => openForm("item")}>Something to do</DropdownMenuItem>
            {unplanned.open ? <DropdownMenuItem onSelect={() => openForm("unplanned")}>Something unplanned</DropdownMenuItem> : null}
            <DropdownMenuItem onSelect={() => openForm("transport")}>A flight, train or drive</DropdownMenuItem>
            {snack.open ? <DropdownMenuItem onSelect={() => openForm("snack")}>A snack</DropdownMenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {/* Mounted from its first open and kept while closed so it animates out; a fresh
          instance per open, so one whose code failed to load asks for it again. */}
      {itemOpens > 0 && (
        <ItemFormDialog
          key={itemOpens}
          tripId={tripId}
          stops={stopOptions}
          tripStartDate={date}
          defaultUnscheduled={false}
          defaultDate={date}
          defaultStopId={stop?.id ?? null}
          open={which === "item"}
          onOpenChange={(o) => {
            if (!o) closeForm();
          }}
          homeCurrency={homeCurrency}
        />
      )}
      <UnplannedSheet
        tripId={tripId}
        date={date}
        stopId={stop?.id ?? null}
        rankNear={rankNear}
        open={which === "unplanned"}
        onOpenChange={(o) => {
          if (!o) closeForm();
        }}
      />
      <SnackFormSheet
        tripId={tripId}
        open={which === "snack"}
        onOpenChange={(o) => {
          if (!o) closeForm();
        }}
        date={date}
        dates={[date]}
        stopOptionsByDate={{ [date]: snack.stopOptions }}
      />
      {/* Mounted only while open, so its form state resets each time (as itinerary-manager does). */}
      {which === "transport" && (
        <TransportFormDialog
          tripId={tripId}
          stops={stopOptions}
          defaultFromStopId={defaults.fromStopId}
          defaultToStopId={defaults.toStopId}
          defaultAnchorStopId={stop?.id}
          defaultDate={date}
          open
          onOpenChange={(o) => {
            if (!o) closeForm();
          }}
          homeCurrency={homeCurrency}
          homeBaseName={homeBaseName}
          homeTimezone={homeTimezone}
          settingsHref={tripPath(slug, "/settings")}
        />
      )}
    </>
  );
}
