"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatNights, nightsBetween } from "@/lib/dates";
import { stopHue } from "@/lib/stop-colours";
import { HUE_CLASSES } from "@/lib/hues";
import { planDateRange, type StayStatus } from "@/lib/plan/plan-model";
import type { StopCardStop } from "@/components/plan/types";
import { SurpriseBadge } from "@/components/plan/surprise-badge";
import { StopBadge } from "@/components/plan/stop-badge";

export interface MobileStopRowProps {
  stop: StopCardStop;
  number: number;
  stay: StayStatus | null;
  plansCount: number;
  isPending?: boolean;
  onOpen(): void;
  isToday?: boolean;
  dragProps?: React.HTMLAttributes<HTMLButtonElement>;
}

/** The mobile Plan list's stop row (PLAN.md §7.1): a whole-row tap target that
 * opens the stop sheet (Task 18). Rough rows are long-pressed to reorder
 * (spec D7) via `dragProps`, spread straight onto the button. */
export function MobileStopRow({ stop, number, stay, plansCount, isPending, onOpen, isToday, dragProps }: MobileStopRowProps) {
  const rough = !stop.arriveDate || !stop.departDate;
  const nights = !rough ? nightsBetween(stop.arriveDate as string, stop.departDate as string) : 0;
  const summary = summaryContent(rough, stay, plansCount);

  return (
    <button
      type="button"
      id={`m-stop-${stop.id}`}
      data-mobile-stop-id={stop.id}
      aria-label={`Open ${stop.name}`}
      aria-busy={isPending || undefined}
      onClick={onOpen}
      {...dragProps}
      className={cn(
        "pressable flex min-h-16 w-full scroll-mt-6 items-center gap-3 rounded-lg border-2 border-border px-3 py-2.5 text-left",
        rough ? "border-dashed bg-background" : "bg-card shadow-hard-3",
        isPending && "pointer-events-none opacity-60",
      )}
    >
      <StopBadge number={number} sortOrder={stop.sortOrder} rough={rough} className="size-9 shrink-0 text-body" />

      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-title font-extrabold">{stop.name}</span>
        {isToday && (
          <span className="mb-0.5 inline-flex h-5 items-center rounded-full border-2 border-border bg-sun px-2 text-caption font-bold">Today</span>
        )}
        {summary !== null && summary !== "" && (
          <span
            className={cn(
              "block truncate text-meta font-semibold",
              stay?.kind === "none" ? "text-coral-text" : "text-muted-foreground",
            )}
          >
            {summary}
          </span>
        )}
        {stop.surprise && <SurpriseBadge view={stop.surprise} size="sm" className="mt-1 max-w-full truncate" />}
      </span>

      <span className="flex min-w-[4.5rem] max-w-[40%] shrink-0 flex-col items-end gap-1">
        <span className="max-w-full truncate text-body font-extrabold tabular-nums">
          {rough ? "Rough" : nights === 0 ? "Same day" : planDateRange(stop.arriveDate as string, stop.departDate as string)}
        </span>
        {/* The desktop row (stop-row.tsx) hides the nights pill on a same-day stop; so does this one (LA-187). */}
        {(rough || nights > 0) && (
          <span
            className={cn(
              "max-w-full shrink-0 whitespace-nowrap rounded-full border-2 px-2 text-meta font-extrabold tabular-nums",
              rough ? "border-dashed border-border bg-background" : cn("border-border", HUE_CLASSES[stopHue(stop.sortOrder)].fill),
            )}
          >
            {formatNights(rough ? (stop.nights ?? 1) : nights, { rough })}
          </span>
        )}
      </span>
    </button>
  );
}

function summaryContent(rough: boolean, stay: StayStatus | null, plansCount: number): React.ReactNode {
  if (rough) return null;
  const plans = `${plansCount} ${plansCount === 1 ? "plan" : "plans"}`;
  if (!stay) return plansCount > 0 ? plans : "";
  if (stay.kind === "none") {
    return plansCount > 0 ? `No bed yet · ${plans}` : "No bed yet";
  }
  // covered or partial
  return (
    <>
      <Check className="inline size-3" aria-hidden /> {stay.name}
      {plansCount > 0 ? ` · ${plans}` : ""}
    </>
  );
}
