import "server-only";
import { db } from "@/lib/db";
import { requireRowAccess } from "@/lib/guards";
import { REAL_PLAN } from "@/lib/plan-scope";
import { todayISOInZone } from "@/lib/tz";
import { tripTodayISO } from "@/lib/trip-today";
import { type ActionResult, formFail } from "@/lib/action-result";

export const NOT_YET_SKIPPABLE = "Only a day that has come can be skipped.";

async function itemTodayISO(item: { tripId: string; stopId: string | null }): Promise<string> {
  const stop = item.stopId
    ? await db.stop.findFirst({ where: { id: item.stopId, tripId: item.tripId }, select: { timezone: true } })
    : null;
  if (stop?.timezone) return todayISOInZone(stop.timezone);
  const trip = await db.trip.findUnique({
    where: { id: item.tripId },
    select: {
      homeTimezone: true,
      stops: {
        where: { ...REAL_PLAN, arriveDate: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: { id: true, sortOrder: true, timezone: true, arriveDate: true, departDate: true },
      },
    },
  });
  return tripTodayISO(trip?.stops ?? [], trip?.homeTimezone);
}

export async function refusesSkip(item: { tripId: string; date: string | null; stopId: string | null }, skipped: boolean): Promise<boolean> {
  return !item.date || (skipped && item.date > (await itemTodayISO(item)));
}

export async function canSkipItem(itemId: string, at: { date?: string; stopId?: string } = {}): Promise<ActionResult> {
  const { row } = await requireRowAccess("item", itemId);
  const moved = { tripId: row.tripId, date: at.date ?? row.date, stopId: at.stopId ?? row.stopId };
  return (await refusesSkip(moved, true)) ? formFail(NOT_YET_SKIPPABLE) : { success: true };
}
