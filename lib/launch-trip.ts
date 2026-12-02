import { readMemberTrips } from "@/lib/membership-reads";
import { tripTodayISO } from "@/lib/trip-today";
import { computeTripPhase, type TripPhase } from "@/lib/trip-phase";

export function pickLaunchTrip<T extends { id: string; phase: TripPhase; startDate: string | null }>(
  trips: T[],
  lastTripId: string | null | undefined,
): T | null {
  const travelling = trips.filter((t) => t.phase === "travelling");
  if (travelling.length === 0) return null;
  const last = lastTripId ? travelling.find((t) => t.id === lastTripId) : undefined;
  if (last) return last;
  return [...travelling].sort(
    (a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? "") || a.id.localeCompare(b.id),
  )[0];
}

export async function loadLaunchTrip(
  userId: string,
  lastTripId: string | null,
): Promise<{ id: string; slug: string | null } | null> {
  const memberships = await readMemberTrips(userId, null);
  const trips = memberships.map(({ trip }) => ({
    id: trip.id,
    slug: trip.slug,
    startDate: trip.startDate,
    phase: computeTripPhase({
      startDate: trip.startDate,
      endDate: trip.endDate,
      today: tripTodayISO(trip.stops, trip.homeTimezone),
    }),
  }));
  const picked = pickLaunchTrip(trips, lastTripId);
  return picked && { id: picked.id, slug: picked.slug };
}
