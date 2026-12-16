import { addDays, formatDayLabel } from "@/lib/dates";
import { buildDayModel, daySurprise, type DayRows } from "@/lib/day-view-model";
import { countsTowardDay, orderDayEntries, type DayPlan } from "@/lib/itinerary";
import { stopsCovering } from "@/lib/snacks";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";

export interface ComingUpDay {
  date: string;
  label: string;
  title: string | null;
  stops: string[];
  first: { time: string; title: string } | null;
  count: number;
  surprise: { plannedByName: string } | null;
}

type Entry = ReturnType<typeof orderDayEntries>["entries"][number];

function timeAndTitle(entry: Entry): { time: string | undefined | null; title: string } {
  switch (entry.kind) {
    case "item":
      return { time: entry.item.startTime, title: entry.item.title };
    case "accommodation-checkin":
      return { time: entry.accommodation.checkInTime, title: `Check-in: ${entry.accommodation.name}` };
    case "accommodation-checkout":
      return { time: entry.accommodation.checkOutTime, title: `Check-out: ${entry.accommodation.name}` };
    case "transport-departure":
      return { time: entry.depTimeLabel, title: `Departs: ${TRANSPORT_MODE_META[entry.transport.mode as TransportMode]?.label ?? entry.transport.mode}` };
    case "transport-arrival":
      return { time: entry.arrTimeLabel, title: `Arrives: ${TRANSPORT_MODE_META[entry.transport.mode as TransportMode]?.label ?? entry.transport.mode}` };
  }
}

const isLeftOut = (e: Entry) => e.kind === "item" && (e.item.surprise?.youAreSurprised === true || !countsTowardDay(e.item));

function planned(dayPlan: DayPlan | null) {
  if (!dayPlan) return { first: null, count: 0 };
  const ordered = orderDayEntries(dayPlan);
  const first = ordered.entries.filter((e) => !isLeftOut(e)).map(timeAndTitle).find((e) => e.time);
  const count = [...ordered.entries, ...ordered.anytime].filter((e) => !isLeftOut(e)).length;
  return { first: first ? { time: first.time!, title: first.title } : null, count };
}

export function buildComingUp(rows: DayRows, effectiveDate: string): ComingUpDay[] {
  const tomorrow = addDays(effectiveDate, 1);
  return [tomorrow, addDays(effectiveDate, 2)]
    .filter((date) => date <= rows.endDate)
    .map((date) => {
      const label = date === tomorrow ? "Tomorrow" : formatDayLabel(date);
      const day = buildDayModel(rows, date);
      const surprise = daySurprise(rows.stops, date, day.dayStop?.id ?? null);
      if (surprise?.whole) {
        return { date, label, title: null, stops: [], first: null, count: 0, surprise: { plannedByName: surprise.plannedByName } };
      }
      const stops = stopsCovering(date, rows.stops.filter((s) => !s.surprise?.youAreSurprised)).map((s) => s.name);
      return { date, label, title: day.dayTitle?.title ?? null, stops, ...planned(day.dayPlan), surprise: null };
    });
}
