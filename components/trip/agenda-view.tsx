"use client";

import * as React from "react";
import Link from "next/link";
import { formatLongDate } from "@/lib/dates";
import type { DayPlan, TransportDepartureEntry } from "@/lib/itinerary";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";
import { stopPillClass } from "@/lib/stop-colours";
import { useTripHref } from "@/components/trip/use-trip-href";
import { cn } from "@/lib/cn";

export interface AgendaViewProps {
  tripId: string;
  days: DayPlan[];
  /** Trip-reference-timezone "today" (YYYY-MM-DD), computed by the caller. */
  todayISO: string;
  /**
   * Day titles (CONTEXT.md "Day title", Task 5) keyed by dateISO —
   * `lib/day-titles.ts`'s `titlesByDate`, serialised to a plain object.
   */
  dayTitles?: Record<string, { title: string; stopId: string }>;
}

function countLine(day: DayPlan): string {
  const items = [...day.timedItems, ...day.untimedItems]
    .map((e) => e.item)
    .filter((item) => !item.surprise?.youAreSurprised);
  if (items.length === 0) return "";
  const booked = items.filter((item) => item.bookingState === "BOOKED").length;
  const things = `${items.length} ${items.length === 1 ? "thing" : "things"}`;
  return booked > 0 ? `${things}, ${booked} booked` : things;
}

function travelLine(entry: TransportDepartureEntry): string {
  const t = entry.transport;
  const from = t.depIsHome ? "Home" : (t.depPlace ?? "");
  const to = t.arrIsHome ? "Home" : (t.arrPlace ?? "");
  const mode = TRANSPORT_MODE_META[t.mode as TransportMode]?.label ?? "Transport";
  const modeAndTime = [mode, entry.depTimeLabel].filter(Boolean).join(" ");
  return from.trim() && to.trim() ? `${from} → ${to} · ${modeAndTime}` : modeAndTime;
}

export function AgendaView({ tripId, days, todayISO: today, dayTitles }: AgendaViewProps) {
  const tripHref = useTripHref(tripId);
  const travelling = days.length > 0 && today >= days[0].dateISO && today <= days[days.length - 1].dateISO;

  React.useEffect(() => {
    if (!travelling) return;
    document.getElementById("agenda-today")?.scrollIntoView?.({ block: "center" });
  }, [travelling]);

  return (
    <ul className="mx-auto flex w-full max-w-3xl flex-col gap-1.5 pt-2">
      {days.map((day) => {
        const isToday = day.dateISO === today;
        const departure = day.transportEntries.find(
          (e): e is TransportDepartureEntry => e.kind === "transport-departure",
        );
        const line = departure ? travelLine(departure) : countLine(day);
        const title = dayTitles?.[day.dateISO]?.title;

        return (
          <li key={day.dateISO}>
            <Link
              href={tripHref(`/day/${day.dateISO}`)}
              id={isToday ? "agenda-today" : undefined}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "flex flex-col gap-0.5 rounded-lg border-2 border-border-soft px-3 py-2 transition-colors hover:bg-muted",
                isToday && "border-ink bg-muted",
              )}
            >
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-display text-sm font-extrabold">{formatLongDate(day.dateISO)}</span>
                {day.stop && (
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", stopPillClass(day.stop.sortOrder))}>
                    {day.stop.name}
                  </span>
                )}
                {line && <span className="text-[13px] text-muted-foreground">{line}</span>}
              </span>
              {title && <span className="truncate text-[13px] font-bold text-foreground">{title}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
