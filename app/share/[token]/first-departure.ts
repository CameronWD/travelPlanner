import type { TransportMode } from "@/lib/enum-values";
import { journeyOut } from "@/lib/connections";
import { shareArrivalName } from "@/lib/share/place-name";
import { MODE_LABELS } from "./share-rows";
import type { ShareTransportRow } from "./share-leg";

const REAL: readonly TransportMode[] = ["FLIGHT", "TRAIN", "BUS", "FERRY"];

const departure = (t: { depAt: Date | string | null }) => new Date(t.depAt!).getTime();

// The journey into the first Stop when there is one, else the trip's first timed Transport:
// within it the first flight, train, bus or ferry, else (a drive on its own) its first leg.
export function firstDeparture<T extends ShareTransportRow>(rows: readonly T[], firstStopId: string | null): T | null {
  const timed = rows.filter((t) => t.depAt).sort((a, b) => departure(a) - departure(b));
  const out = new Set(journeyOut(rows.map((t) => ({ ...t, reference: null })), firstStopId).map((t) => t.id));
  const pool = out.size > 0 ? timed.filter((t) => out.has(t.id)) : timed.slice(0, 1);
  return pool.find((t) => REAL.includes(t.mode)) ?? pool[0] ?? null;
}

export function departureTitle(t: { mode: string; arrPlace: string | null; arrIsHome: boolean | null }, stopName: string | null | undefined): string {
  const word = MODE_LABELS[t.mode] ?? "Transport";
  const to = shareArrivalName(t, stopName);
  return t.arrIsHome ? `${word} home` : to ? `${word} to ${to}` : word;
}
