"use client";

import Link from "next/link";
import { House } from "lucide-react";
import { useTripHref } from "@/components/trip/use-trip-href";
import { Button } from "@/components/ui/button";
import { formatDayLabel } from "@/lib/dates";

export interface HomeBaseBookendProps {
  tripId: string;
  name: string;
  /** "origin" = trip start (rendered at the top); "return" = trip end (bottom). */
  variant: "origin" | "return";
  dateISO: string | null;
  /** Jump-list anchor id override — the mobile list (PLAN.md §7.1) passes
   * `m-home-base-top`/`m-home-base-bottom` so its bookend doesn't collide
   * with the desktop list's own anchor of the same name. */
  anchorId?: string;
  gap?: { label: string; onAdd: () => void };
}

/**
 * The Home base bookend row (PLAN.md §1.3): a slim dashed row, not a Stop —
 * not draggable, not deletable. Clicking it opens trip settings, where the
 * Home base is edited. Keeps the jump ids the Stops list scrolls to.
 */
export function HomeBaseBookend({ tripId, name, variant, dateISO, anchorId, gap }: HomeBaseBookendProps) {
  const id = anchorId ?? (variant === "origin" ? "home-base-top" : "home-base-bottom");
  const tripHref = useTripHref(tripId);
  const meta = dateISO ? `Home base · ${variant === "origin" ? "leave" : "back"} ${formatDayLabel(dateISO)}` : "Home base";
  const home = (
    <Link
      prefetch={false}
      id={id}
      href={tripHref("/settings")}
      aria-label={`Home base: ${name}, edit in trip settings`}
      className="pressable flex h-11 scroll-mt-6 items-center gap-2.5 rounded-md border-2 border-dashed border-border bg-background px-3.5"
    >
      <House className="size-4" aria-hidden />
      <span className="text-body font-bold">{name}</span>
      <span className="text-meta font-semibold text-muted-foreground">{meta}</span>
    </Link>
  );
  if (!gap) return home;
  const gapRow = (
    <div className="flex h-11 items-center gap-2.5 rounded-md border-2 border-dashed border-border bg-background pl-3.5 pr-1">
      <span className="min-w-0 flex-1 truncate text-meta font-semibold text-muted-foreground">{gap.label}</span>
      <Button type="button" size="sm" variant="secondary" aria-label={`Add ${gap.label}`} onClick={gap.onAdd}>
        Add
      </Button>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {variant === "origin" ? (
        <>
          {home}
          {gapRow}
        </>
      ) : (
        <>
          {gapRow}
          {home}
        </>
      )}
    </div>
  );
}
