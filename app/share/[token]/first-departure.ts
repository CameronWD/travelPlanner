import type { TransportMode } from "@/lib/enum-values";
import { journeyOut } from "@/lib/connections";
import { shareArrivalName } from "@/lib/share/place-name";
import { MODE_LABELS } from "./share-rows";
import type { ShareTransportRow } from "./share-leg";

const REAL: readonly TransportMode[] = ["FLIGHT", "TRAIN", "BUS", "FERRY"];

const departure = (t: { depAt: Date | string | null }) => new Date(t.depAt!).getTime();

// Within the journey into the first Stop when there is one, else the legs that can come before it:
// the first flight, train, bus or ferry by departure, else (only drives) the first drive.
export function firstDeparture<T extends ShareTransportRow>(
  rows: readonly T[],
  firstStop: { id: string; arriveDate: string } | null,
  depDateISO: (t: T) => string,
): T | null {
  const out = journeyOut(rows.map((t) => ({ ...t, reference: null })), firstStop?.id ?? null).map((t) => t.id);
  const journey = rows.filter((t) => out.includes(t.id));
  if (journey.some((t) => !t.depAt && REAL.includes(t.mode))) return null;
  const beforeFirstStop = (t: T) => !t.fromStopId && !t.arrIsHome && t.depAt !== null && firstStop !== null && depDateISO(t) <= firstStop.arriveDate;
  return realDeparture(journey.length > 0 ? journey : rows.filter(beforeFirstStop));
}

export function realDeparture<T extends ShareTransportRow>(legs: readonly T[]): T | null {
  const timed = legs.filter((t) => t.depAt).sort((a, b) => departure(a) - departure(b));
  return timed.find((t) => REAL.includes(t.mode)) ?? timed[0] ?? null;
}

export function departureTitle(t: { mode: string; arrPlace: string | null; arrIsHome: boolean | null }, stopName: string | null | undefined): string {
  const word = MODE_LABELS[t.mode] ?? "Transport";
  const to = shareArrivalName(t, stopName);
  return t.arrIsHome ? `${word} home` : to ? `${word} to ${to}` : word;
}
