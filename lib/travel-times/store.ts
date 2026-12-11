import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import type { TravelLookup, TravelMode, TravelTimeStatus } from "@/lib/travel-times/hops";

export type TravelTimeRow = {
  mode: TravelMode;
  status: TravelTimeStatus;
  minutes: number | null;
  distanceM: number | null;
  polyline: string | null;
};

const ERROR_COOLDOWN_MS = 24 * 60 * 60_000;

async function readTravelTimesUncached(joinedSortedKeys: string, polyline: boolean): Promise<TravelLookup> {
  const rows = await db.travelTime.findMany({
    where: { key: { in: joinedSortedKeys.split("\n") } },
    select: { key: true, status: true, minutes: true, distanceM: true, ...(polyline ? { polyline: true } : {}) },
  });
  const lookup: TravelLookup = new Map();
  for (const r of rows) {
    lookup.set(r.key, {
      status: r.status as TravelTimeStatus,
      minutes: r.minutes,
      distanceM: r.distanceM,
      polyline: "polyline" in r ? r.polyline : null,
    });
  }
  return lookup;
}

// The polyline flag is part of the key: a caller that needs polylines is never handed a read made without them.
const readTravelTimes = cache(readTravelTimesUncached);

export async function loadTravelTimes(keys: string[], opts: { polyline?: boolean } = {}): Promise<TravelLookup> {
  if (keys.length === 0) return new Map();
  return readTravelTimes([...new Set(keys)].sort().join("\n"), opts.polyline ?? true);
}

// For a caller that may write the keys it reads in the same request.
export async function loadTravelTimesUncached(keys: string[], opts: { polyline?: boolean } = {}): Promise<TravelLookup> {
  if (keys.length === 0) return new Map();
  return readTravelTimesUncached([...new Set(keys)].sort().join("\n"), opts.polyline ?? true);
}

export async function settledTravelKeys(keys: string[], now: Date): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const rows = await db.travelTime.findMany({
    where: { key: { in: keys } },
    select: { key: true, status: true, fetchedAt: true },
  });
  return new Set(
    rows
      .filter((r) => r.status !== "ERROR" || now.getTime() - r.fetchedAt.getTime() < ERROR_COOLDOWN_MS)
      .map((r) => r.key),
  );
}

export async function saveTravelTime(key: string, row: TravelTimeRow): Promise<void> {
  await db.travelTime.upsert({
    where: { key },
    create: { key, ...row },
    update: { ...row, fetchedAt: new Date() },
  });
}
