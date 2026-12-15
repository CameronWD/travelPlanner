import { cache } from "react";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { computeProjection } from "@/lib/trip-projection";
import type { TripDeadline } from "@/lib/trip-deadline";

type TripProjectionRead = { projectedEnd: string | null; hardEndDate: string | null; deadline: TripDeadline | null };

/**
 * Compute a plan's projected end, its hard end date and its deadline (a dated
 * return leg's departure, else the hard end date — ADR 0068) in one round
 * trip, for the Flag detector on the Summary, Home and nav counts, and Make
 * it fit. A lib read (spec 2026-10-14 card 3.N), no longer a published
 * action.
 */
export async function getTripProjection(
  tripId: string,
): Promise<TripProjectionRead> {
  return readProjection(tripId);
}

const readProjection = cache(async (tripId: string): Promise<TripProjectionRead> => {
  await requireTripAccess(tripId);
  return loadTripProjection(tripId);
});

/**
 * getTripProjection's read with no access check of its own: the caller has
 * made one. The Review job (lib/review/input.ts, spec 2026-10-17 R9) runs
 * after its action checked access, with no session, so it cannot call
 * getTripProjection.
 */
export async function loadTripProjection(tripId: string): Promise<TripProjectionRead> {
  const [trip, stops, transports] = await Promise.all([
    db.trip.findUnique({ where: { id: tripId }, select: { startDate: true, hardEndDate: true, roundTrip: true } }),
    db.stop.findMany({
      where: { tripId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, arriveDate: true, departDate: true, nights: true, pinned: true, sortOrder: true, timezone: true },
    }),
    db.transport.findMany({
      where: { tripId },
      select: { mode: true, fromStopId: true, toStopId: true, depAt: true, arrIsHome: true },
    }),
  ]);
  return computeProjection({ trip, stops, transports });
}
