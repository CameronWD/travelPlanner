import { stopHue } from "@/lib/stop-colours";
import { legEndPoints } from "@/lib/travel-stats-loader";
import type { StopTone, WrappedLeg, WrappedPerson, WrappedStop } from "@/lib/wrapped/types";

export function toPerson(id: string, displayName: string): WrappedPerson {
  const name = displayName.split(/\s+/)[0]!;
  return { id, name, initial: [...name][0]!.toUpperCase() };
}

export function takingPart(
  people: readonly WrappedPerson[],
  entries: readonly { authorId: string }[],
  verdicts: readonly { authorId: string; score: number | null }[],
): WrappedPerson[] {
  const ids = new Set([...entries, ...verdicts.filter((v) => v.score !== null)].map((r) => r.authorId));
  return people.filter((p) => ids.has(p.id));
}

export function toStops(
  stops: readonly { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number }[],
  hiddenStopIds: readonly string[],
): WrappedStop[] {
  const hidden = new Set(hiddenStopIds);
  return stops
    .filter((s) => !hidden.has(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      arriveDate: s.arriveDate,
      departDate: s.departDate,
      tone: stopHue(s.sortOrder) as StopTone,
    }));
}

export function toLegs(
  transports: readonly (Omit<WrappedLeg, "from" | "to"> & { depIsHome: boolean; arrIsHome: boolean })[],
  stops: readonly { id: string; lat: number | null; lng: number | null }[],
  trip: { homeLat: number | null; homeLng: number | null },
): WrappedLeg[] {
  const stopsById = new Map(stops.map((s) => [s.id, s]));
  const home = trip.homeLat != null && trip.homeLng != null ? { lat: trip.homeLat, lng: trip.homeLng } : null;
  return transports.map((t) => ({
    mode: t.mode,
    fromStopId: t.fromStopId,
    toStopId: t.toStopId,
    ...legEndPoints(t, stopsById, home),
    depAt: t.depAt,
    arrAt: t.arrAt,
  }));
}
