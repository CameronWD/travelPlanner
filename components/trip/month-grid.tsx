"use client";

import * as React from "react";
import { AppLink } from "@/components/navigation/app-link";
import { BedDouble, DoorOpen, Navigation } from "lucide-react";
import { cn } from "@/lib/cn";
import { buildMonthGrid, MONTH_GRID_WEEKDAYS } from "@/lib/month-grid";
import { formatLongDate, monthKey, parseISODate } from "@/lib/dates";
import { TRANSPORT_MODE_META, TRANSPORT_MODE_LIST } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";
import { countsTowardDay, type DayPlan } from "@/lib/itinerary";
import { PACKED_DAY_THRESHOLD } from "@/lib/flags";
import { stopBandBorderClass, stopHue, stopPillClass } from "@/lib/stop-colours";
import { HUE_CLASSES } from "@/lib/hues";
import { dayThings, stopBands, type BandStop } from "@/lib/calendar/month-layout";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { useTripHref } from "@/components/trip/use-trip-href";

const MAX_MARKERS = 3;
// eslint-disable-next-line no-restricted-syntax -- micro size outside the scale
const MICRO_STOP_NAME = "text-[7px]";

type Marker = { key: string; mode: TransportMode } | { key: string; stay: "Check-in" | "Check-out" };

function MarkerIcon({ marker, over }: { marker: Marker; over: string }) {
  if ("mode" in marker) {
    const Icon = TRANSPORT_MODE_META[marker.mode]?.icon ?? Navigation;
    return <Icon className={cn("size-3.5 shrink-0", over)} aria-hidden="true" />;
  }
  const Icon = marker.stay === "Check-in" ? BedDouble : DoorOpen;
  return (
    <span role="img" aria-label={marker.stay} className={cn("inline-flex shrink-0", over)}>
      <Icon className="size-3.5" aria-hidden="true" />
    </span>
  );
}

export interface MonthGridProps {
  tripId: string;
  monthAnchorISO: string;
  days: DayPlan[];
  tripStart: string;
  tripEnd: string;
  /** Trip-reference-timezone "today" (YYYY-MM-DD); its tile gets `aria-current="date"`. */
  todayISO?: string;
  /** When provided, day cells accept dropped items (the drag source is the wishlist rail, not the cell). */
  onDropItem?: (itemId: string, dateISO: string) => void;
  /**
   * Day titles (CONTEXT.md "Day title", Task 5) keyed by dateISO —
   * `lib/day-titles.ts`'s `titlesByDate`, serialised to a plain object.
   */
  dayTitles?: Record<string, { title: string; stopId: string }>;
  /** Public holiday lines (lib/holidays/trip-days.ts) keyed by dateISO. */
  holidayDates?: Record<string, string[]>;
}

/**
 * Kit Days month grid (Days.jsx / DDays.jsx): seven outlined day tiles per
 * week — 50px on a phone, 96px from `sm` — with a stop legend underneath.
 * A stop's days wear its colour from lib/stop-colours.ts (the soft pill tint
 * plus the left band); today is the lifted, hard-shadowed tile.
 */
export function MonthGrid({
  tripId,
  monthAnchorISO,
  days,
  tripStart,
  tripEnd,
  todayISO,
  onDropItem,
  dayTitles,
  holidayDates,
}: MonthGridProps) {
  const tripHref = useTripHref(tripId);
  const weeks = React.useMemo(() => buildMonthGrid(monthAnchorISO), [monthAnchorISO]);
  const byDate = React.useMemo(
    () => new Map(days.map((d) => [d.dateISO, d] as const)),
    [days],
  );
  const [dragOver, setDragOver] = React.useState<string | null>(null);

  const inWindow = (dateISO: string) => dateISO >= tripStart && dateISO <= tripEnd;

  const bandStops = React.useMemo(() => {
    const seen = new Map<string, BandStop>();
    for (const d of days) if (d.stop) seen.set(d.stop.id, d.stop);
    return [...seen.values()];
  }, [days]);
  const bandWeeks = React.useMemo(
    () =>
      weeks.map((week) =>
        stopBands(week.map((c) => (c.inMonth && c.dateISO >= tripStart && c.dateISO <= tripEnd ? c.dateISO : null)), bandStops),
      ),
    [weeks, bandStops, tripStart, tripEnd],
  );
  const sortOrderByStop = new Map(bandStops.map((s) => [s.id, s.sortOrder] as const));

  // Legend: each stop seen on this month's in-window days, in date order.
  const legend = React.useMemo(() => {
    const month = monthKey(monthAnchorISO);
    const seen = new Map<string, NonNullable<DayPlan["stop"]>>();
    for (const d of days) {
      const shown = monthKey(d.dateISO) === month && d.dateISO >= tripStart && d.dateISO <= tripEnd;
      if (d.stop && shown && !seen.has(d.stop.id)) {
        seen.set(d.stop.id, d.stop);
      }
    }
    return [...seen.values()];
  }, [days, monthAnchorISO, tripStart, tripEnd]);

  // Markers legend: Check-in/Check-out are always shown (every month can have
  // one); Transport modes are shown only for the modes actually seen on this
  // month's in-window days.
  const modesInMonth = React.useMemo(() => {
    const month = monthKey(monthAnchorISO);
    const seen = new Set<TransportMode>();
    for (const d of days) {
      const shown = monthKey(d.dateISO) === month && d.dateISO >= tripStart && d.dateISO <= tripEnd;
      if (!shown) continue;
      for (const t of d.transportEntries) seen.add(t.transport.mode as TransportMode);
    }
    return TRANSPORT_MODE_LIST.filter((m) => seen.has(m.value));
  }, [days, monthAnchorISO, tripStart, tripEnd]);

  return (
    <div className="flex flex-col gap-2.5">
      {/* Weekday header — kit micro/label type; the tiles carry the full date for assistive tech. */}
      <div
        aria-hidden="true"
        className="grid grid-cols-7 gap-1 px-0.5 text-center text-label text-muted-foreground sm:gap-2 sm:text-left lg:text-meta"
      >
        {MONTH_GRID_WEEKDAYS.map((wd) => (
          <span key={wd}>
            <span className="sm:hidden">{wd[0]}</span>
            <span className="hidden sm:inline">{wd}</span>
          </span>
        ))}
      </div>

      {/* Weeks */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2 lg:auto-rows-fr">
        {bandWeeks.flatMap((bands, weekIdx) =>
          bands.map((band) => (
            <span
              key={`band-${weekIdx}-${band.startCol}`}
              data-stop-band={band.stopId}
              aria-hidden="true"
              style={{ gridRow: weekIdx + 1, gridColumn: `${band.startCol + 1} / span ${band.span}` }}
              className={cn(
                "pointer-events-none z-10 mx-1 mt-1 hidden min-w-0 self-start truncate rounded-sm px-2 py-0.5 text-label leading-tight lg:block lg:text-meta",
                HUE_CLASSES[stopHue(sortOrderByStop.get(band.stopId) ?? 0)].chip,
              )}
            >
              {band.name}
            </span>
          )),
        )}
        {weeks.flatMap((week, weekIdx) => week.map((cell, colIdx) => {
          const place = { gridRow: weekIdx + 1, gridColumn: colIdx + 1 };
          const tile = "@container flex h-[50px] min-w-0 flex-col overflow-hidden rounded-sm border-2 p-1 sm:h-24 sm:rounded-md sm:p-2 lg:h-auto lg:min-h-28 lg:overflow-visible xl:px-2.5 xl:pb-2.5";

          if (!cell.inMonth) {
            // Kit: the month's leading/trailing slots are empty space, not dim days.
            return (
              <div key={cell.dateISO} data-month-pad="" aria-hidden="true" style={place} className={cn(tile, "invisible border-transparent xl:pt-2.5")} />
            );
          }

          const dayNum = parseISODate(cell.dateISO).getUTCDate();
          const numberClass = "font-display text-meta font-extrabold leading-none sm:text-title";

          if (!inWindow(cell.dateISO)) {
            // In the month, outside the trip: the kit's soft-outlined, muted tile.
            return (
              <div key={cell.dateISO} role="presentation" style={place} className={cn(tile, "border-border-soft text-muted-foreground xl:pt-2.5")}>
                <span className={numberClass}>{dayNum}</span>
              </div>
            );
          }

          const day = byDate.get(cell.dateISO);
          const visible = (entries: DayPlan["timedItems"]) => entries.filter((e) => !e.item.surprise?.youAreSurprised && countsTowardDay(e.item));
          const timed = visible(day?.timedItems ?? []);
          const untimed = visible(day?.untimedItems ?? []);
          const itemCount = timed.length + untimed.length;
          const packed = timed.length > PACKED_DAY_THRESHOLD;
          const things = dayThings([...timed, ...untimed].map((e) => e.item));
          const thingsLabel = `${itemCount} ${itemCount === 1 ? "thing" : "things"}`;
          const isToday = cell.dateISO === todayISO;

          const accommodationLabels = (day?.accommodationEntries ?? []).map((a) =>
            a.kind === "accommodation-checkin" ? "check-in" : "check-out",
          );
          const transportLabels = (day?.transportEntries ?? []).map((t) => {
            const modeLabel = TRANSPORT_MODE_META[t.transport.mode as TransportMode]?.label ?? "Transport";
            return `${modeLabel.toLowerCase()} ${t.kind === "transport-departure" ? "departs" : "arrives"}`;
          });

          const markers: Marker[] = [
            ...(day?.transportEntries ?? []).map((t): Marker => ({ key: `${t.kind}-${t.transport.id}`, mode: t.transport.mode as TransportMode })),
            ...(day?.accommodationEntries ?? []).map((a): Marker => ({
              key: `${a.kind}-${a.accommodation.id}`,
              stay: a.kind === "accommodation-checkin" ? "Check-in" : "Check-out",
            })),
          ];

          const holidayLines = holidayDates?.[cell.dateISO] ?? [];

          const label = [
            formatLongDate(cell.dateISO),
            day?.stop?.name,
            day?.stop?.country,
            dayTitles?.[cell.dateISO]?.title ?? null,
            itemCount > 0 ? thingsLabel : null,
            packed ? "busy day" : null,
            isToday ? "today" : null,
            ...holidayLines,
            ...accommodationLabels,
            ...transportLabels,
          ]
            .filter(Boolean)
            .join(", ");

          const dropProps = onDropItem
            ? {
                onDragOver: (e: React.DragEvent) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOver(cell.dateISO);
                },
                onDragLeave: () => setDragOver((d) => (d === cell.dateISO ? null : d)),
                onDrop: (e: React.DragEvent) => {
                  e.preventDefault();
                  setDragOver(null);
                  const id = e.dataTransfer.getData("text/item-id");
                  if (id) onDropItem(id, cell.dateISO);
                },
              }
            : {};

          return (
            <AppLink
              key={cell.dateISO}
              href={tripHref(`/day/${cell.dateISO}`)}
              aria-label={label}
              style={place}
              title={holidayLines.length > 0 ? holidayLines.join("\n") : undefined}
              aria-current={isToday ? "date" : undefined}
              {...dropProps}
              className={cn(
                tile,
                "border-border transition-[transform,box-shadow] duration-fast ease-pop hover:shadow-hard-1",
                day?.stop
                  ? cn(stopPillClass(day.stop.sortOrder), stopBandBorderClass(day.stop.sortOrder), "border-l-4 sm:border-l-8 lg:pt-9")
                  : "bg-card text-foreground xl:pt-2.5",
                isToday && "-translate-x-px -translate-y-px shadow-hard-1 sm:-translate-x-0.5 sm:-translate-y-0.5 sm:shadow-hard-2",
                onDropItem && dragOver === cell.dateISO && "ring-2 ring-primary ring-offset-2 ring-offset-background",
              )}
            >
              <span className="flex flex-nowrap items-start justify-between gap-1">
                <span className={cn(numberClass, "shrink-0")}>{dayNum}</span>
                {holidayLines.length > 0 ? <span data-holiday aria-hidden="true" className="mt-0.5 size-1.5 shrink-0 rotate-45 border border-current sm:mt-1 sm:size-2" /> : null}
                <span className="hidden min-w-0 flex-wrap items-center justify-end gap-0.5 sm:flex lg:flex-nowrap lg:overflow-hidden">
                  {markers.map((marker, i) => <MarkerIcon key={marker.key} marker={marker} over={i >= MAX_MARKERS ? "lg:hidden" : ""} />)}
                  {markers.length > MAX_MARKERS && (
                    <span className="hidden shrink-0 text-caption font-bold leading-none lg:inline-flex lg:text-meta">+{markers.length - MAX_MARKERS}</span>
                  )}
                </span>
              </span>

              {day?.stop && (
                // One line, ellipsis, never a break inside a word (LA-125): the cell is
                // a dense grid, so the name clamps and the title carries the rest.
                <span title={day.stop.name} className={cn(MICRO_STOP_NAME, "mt-1 shrink-0 truncate font-extrabold uppercase leading-tight sm:mt-2 sm:text-caption sm:tracking-[0.08em] lg:hidden")}>
                  {day.stop.name}
                </span>
              )}
              {day?.stop?.country && (
                <span title={day.stop.country} className="hidden shrink-0 truncate text-caption font-semibold leading-tight lg:block lg:text-meta">{day.stop.country}</span>
              )}
              {dayTitles?.[cell.dateISO]?.title && (
                <span className="mt-0.5 hidden shrink-0 truncate text-caption font-bold leading-tight sm:block">
                  {dayTitles[cell.dateISO].title}
                </span>
              )}
              {things.shown.length > 0 && (
                <ul data-day-things className="mt-1 hidden min-w-0 flex-col gap-0.5 lg:flex">
                  {things.shown.map((t) => (
                    <li key={t.id} title={t.label} aria-label={t.label} className="truncate text-caption font-semibold leading-tight lg:text-meta">
                      {t.time && <span className="hidden @min-[96px]:inline">{t.time} </span>}
                      {t.title}
                    </li>
                  ))}
                  {things.more > 0 && <li className="text-caption font-bold leading-tight text-muted-foreground lg:text-meta">+{things.more} more</li>}
                </ul>
              )}
              {itemCount > 0 && (
                // No aria-label here — the enclosing Link already names the day with
                // `thingsLabel` (see `label` above), so a label on the chip itself
                // would just be inert duplicate text in the accessibility tree.
                <Badge
                  variant={packed ? "coral" : "default"}
                  // shrink-0 + last child: after the text, never over it (LA-126). The
                  // long label is a container query on the cell, not a viewport step —
                  // a cell beside the wishlist panel at 1280 is narrower than one at 1024 alone.
                  className="mt-auto hidden max-w-full shrink-0 self-start sm:inline-flex lg:hidden"
                >
                  <span className="@min-[104px]:hidden">{itemCount}</span>
                  <span className="hidden @min-[104px]:inline">{thingsLabel}</span>
                </Badge>
              )}
            </AppLink>
          );
        }))}
      </div>

      {legend.length > 0 && (
        <ul aria-label="Stops" className="flex flex-wrap gap-1.5">
          {legend.map((stop) => (
            <li key={stop.id} className={cn(badgeVariants(), stopPillClass(stop.sortOrder))}>
              {stop.name}
            </li>
          ))}
        </ul>
      )}

      {/* Marker key: what the top-right tile glyphs mean — Check-in/Check-out
          are constant, Transport modes only when seen this month. */}
      <ul aria-label="Markers" className="flex flex-wrap gap-3">
        <li className="flex items-center gap-1.5 text-meta font-semibold text-muted-foreground">
          <BedDouble className="size-3.5 shrink-0" aria-hidden="true" />
          Check-in
        </li>
        <li className="flex items-center gap-1.5 text-meta font-semibold text-muted-foreground">
          <DoorOpen className="size-3.5 shrink-0" aria-hidden="true" />
          Check-out
        </li>
        {modesInMonth.map((m) => (
          <li key={m.value} className="flex items-center gap-1.5 text-meta font-semibold text-muted-foreground">
            <m.icon className="size-3.5 shrink-0" aria-hidden="true" />
            {m.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
