import "server-only";
import { db } from "@/lib/db";
import { REAL_PLAN, WHAT_IF_PLANS_HIDDEN } from "@/lib/plan-scope";
import { dailyCap } from "@/lib/google-budget";
import { hasServerKey } from "@/lib/google-fetch";
import { takeGoogleQuota } from "@/lib/google-usage";
import { computeRoute, type RouteResult } from "@/lib/routes";
import { loadHopModes } from "@/lib/hop-modes";
import { loadSurpriseVisibilities, loadSurpriseVisibility } from "@/lib/surprise-visibility";
import {
  ITEM_HOP_ORDER, homePointOf, legKey, parseHopKey, planTravelKeys, resolveLegTravel,
  type HopItem, type LegRouteMode, type Pt, type ResolvedHop, type TravelLookup, type TravelMode,
} from "@/lib/travel-times/hops";
import { loadTravelTimesUncached, saveTravelTime, settledTravelKeys } from "@/lib/travel-times/store";

const MAX_CALLS_PER_RUN = 40;
const CONCURRENCY = 4;

export type RefreshCounts = { wanted: number; fetched: number; skippedQuota: number; failed: number };

type PlanItem = HopItem & { forkId: string | null };

function groupByFork<T extends { forkId: string | null }>(rows: T[]): Map<string | null, T[]> {
  const out = new Map<string | null, T[]>();
  for (const r of rows) out.set(r.forkId, [...(out.get(r.forkId) ?? []), r]);
  return out;
}

async function hiddenItemViews(tripId: string, now: Date): Promise<Set<string>[]> {
  const everyoneMasked = await loadSurpriseVisibility(tripId, null, { now });
  if (everyoneMasked.hiddenItemIds.length === 0) return [new Set()];
  const members = await db.tripMember.findMany({ where: { tripId }, select: { userId: true } });
  const perTraveller = await loadSurpriseVisibilities(tripId, members.map((mb) => mb.userId), { now });
  const views = new Map<string, Set<string>>([["", new Set()]]);
  for (const v of [everyoneMasked, ...perTraveller]) {
    const ids = [...v.hiddenItemIds].sort();
    views.set(ids.join("|"), new Set(ids));
  }
  return [...views.values()];
}

// The real plan first, then each Fork; WALK first within a plan, since the resolver tries the walk first.
function fetchOrder(keysByPlan: Set<string>[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const keys of keysByPlan) {
    const fresh = [...keys].filter((k) => !seen.has(k));
    const walk = fresh.filter((k) => k.startsWith("WALK|")).sort();
    const rest = fresh.filter((k) => !k.startsWith("WALK|")).sort();
    for (const k of [...walk, ...rest]) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

function forkFilter() {
  return WHAT_IF_PLANS_HIDDEN ? REAL_PLAN : {};
}

async function wantedKeys(tripId: string, now: Date): Promise<string[] | null> {
  const trip = await db.trip.findUnique({ where: { id: tripId, deletedAt: null }, select: { homeLat: true, homeLng: true, homeAddressLat: true, homeAddressLng: true } });
  if (!trip) return null;
  const [stops, items, transports, accommodations, views, hopModes] = await Promise.all([
    db.stop.findMany({
      where: { tripId, ...forkFilter() },
      select: { id: true, forkId: true, localTravelMode: true, lat: true, lng: true, timezone: true },
    }),
    db.item.findMany({
      where: { tripId, ...forkFilter(), date: { not: null }, lat: { not: null }, lng: { not: null } },
      select: { id: true, forkId: true, stopId: true, date: true, startTime: true, endTime: true, sortOrder: true, lat: true, lng: true, endLat: true, endLng: true },
      orderBy: [...ITEM_HOP_ORDER],
    }),
    db.transport.findMany({
      where: { tripId, ...forkFilter() },
      select: {
        id: true, forkId: true, mode: true, fromStopId: true, toStopId: true,
        depLat: true, depLng: true, arrLat: true, arrLng: true, depIsHome: true, arrIsHome: true,
      },
    }),
    db.accommodation.findMany({
      where: { tripId, ...forkFilter() },
      select: { id: true, forkId: true, stopId: true, checkIn: true, checkOut: true, lat: true, lng: true },
    }),
    hiddenItemViews(tripId, now),
    loadHopModes(tripId),
  ]);

  const home = homePointOf(trip);
  const itemsByPlan = groupByFork<PlanItem>(items);
  const transportsByPlan = groupByFork(transports);
  const accommodationsByPlan = groupByFork(accommodations);
  const forkIds = [...new Set([...itemsByPlan.keys(), ...transportsByPlan.keys()])].filter((f): f is string => f !== null).sort();

  const keysByPlan = [null, ...forkIds].map((plan) => {
    const planItems = itemsByPlan.get(plan) ?? [];
    const planTransports = transportsByPlan.get(plan) ?? [];
    const planAccommodations = accommodationsByPlan.get(plan) ?? [];
    const keys = new Set<string>();
    for (const hidden of views) {
      const viewItems = planItems.filter((i) => !hidden.has(i.id));
      for (const k of planTravelKeys({ items: viewItems, stops, transports: planTransports, home, hopModes, accommodations: planAccommodations }, now)) keys.add(k);
    }
    return keys;
  });
  return fetchOrder(keysByPlan);
}

async function fetchAndStore(key: string, mode: TravelMode, from: Pt, to: Pt, departure: Date | null): Promise<RouteResult> {
  const res = await computeRoute(from, to, mode, departure ?? undefined);
  if (res.status === "ok") {
    await saveTravelTime(key, { mode, status: "OK", minutes: res.minutes, distanceM: Math.round(res.distanceM), polyline: res.polyline || null });
  } else {
    await saveTravelTime(key, { mode, status: res.status === "none" ? "NONE" : "ERROR", minutes: null, distanceM: null, polyline: null });
  }
  return res;
}

export async function refreshTripTravelTimes(tripId: string, opts: { now?: Date; dryRun?: boolean; dailyCap?: number } = {}): Promise<RefreshCounts> {
  const now = opts.now ?? new Date();
  const counts: RefreshCounts = { wanted: 0, fetched: 0, skippedQuota: 0, failed: 0 };
  const keys = await wantedKeys(tripId, now);
  if (!keys || keys.length === 0) return counts;

  const settled = await settledTravelKeys(keys, now);
  const missing = keys.filter((k) => !settled.has(k));
  counts.wanted = missing.length;
  if (opts.dryRun || !hasServerKey()) return counts;

  const queue = missing.slice(0, MAX_CALLS_PER_RUN).flatMap((key) => {
    const req = parseHopKey(key);
    return req ? [{ key, ...req }] : [];
  });
  const batch = queue.length;
  let attempted = 0;
  let refused = false;

  async function fetchOne({ key, mode, from, to, departure }: (typeof queue)[number]): Promise<void> {
    try {
      const res = await fetchAndStore(key, mode, from, to, departure);
      if (res.status === "error") counts.failed++;
      else counts.fetched++;
    } catch {
      counts.failed++;
    }
  }

  async function worker(): Promise<void> {
    while (!refused) {
      const next = queue.shift();
      if (next === undefined) return;
      if (!(await takeGoogleQuota("routes", opts.dailyCap ?? dailyCap("routes")))) {
        refused = true;
        return;
      }
      attempted++;
      await fetchOne(next);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (refused) counts.skippedQuota = batch - attempted;
  return counts;
}

export async function legTravelNow(
  routeMode: LegRouteMode,
  from: Pt,
  to: Pt,
  estimateOpts: { windingFactor: number; avgSpeedKph: number },
  now: Date = new Date(),
): Promise<ResolvedHop> {
  const key = legKey(routeMode, from, to);
  const stored = resolveLegTravel(routeMode, from, to, await loadTravelTimesUncached([key]), estimateOpts);
  if (!stored.estimated || !hasServerKey()) return stored;
  if ((await settledTravelKeys([key], now)).has(key)) return stored;
  if (!(await takeGoogleQuota("routes", dailyCap("routes")))) return stored;
  try {
    const res = await fetchAndStore(key, routeMode, from, to, null);
    if (res.status !== "ok") return stored;
    const fetched: TravelLookup = new Map([[key, { status: "OK", minutes: res.minutes, distanceM: Math.round(res.distanceM), polyline: res.polyline || null }]]);
    return resolveLegTravel(routeMode, from, to, fetched, estimateOpts);
  } catch {
    return stored;
  }
}

export function driveTimeNow(
  from: Pt,
  to: Pt,
  estimateOpts: { windingFactor: number; avgSpeedKph: number },
  now: Date = new Date(),
): Promise<ResolvedHop> {
  return legTravelNow("DRIVE", from, to, estimateOpts, now);
}
