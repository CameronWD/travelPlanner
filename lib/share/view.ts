/**
 * Pure helpers for the public share view and the settings share-links panel.
 *
 * A ShareScope is one link's three dials (ADR 0051). The floor beneath the
 * dials — money, notes, confirmations, booking refs never shared — is not
 * modelled here because no scope can express it: the public page simply
 * never queries those fields.
 */

import type { TripPhase } from "@/lib/trip-phase";
import { daysBetween, dayNumberInTrip, nightsBetween } from "@/lib/dates";
import type { StaticMapProgress } from "@/lib/map/static-map";
import { clusterStops } from "@/lib/geo-cluster";
import { pickMainCluster } from "@/lib/trips/route-sketch";
import type { ShareStop, ScheduledShareStop } from "@/lib/share/lookup";
import type { ShareWhere } from "./where";

export interface ShareScope {
  includeAccommodation: boolean;
  includeTransport: boolean;
  includeDailyPlans: boolean;
}

const DIAL_LABELS: Array<[keyof ShareScope, string]> = [
  ["includeAccommodation", "Accommodation"],
  ["includeTransport", "Transport"],
  ["includeDailyPlans", "Daily plans"],
];

/** Human caption for a link row in Settings. */
export function scopeCaption(scope: ShareScope): string {
  const on = DIAL_LABELS.filter(([key]) => scope[key]).map(([, label]) => label);
  if (on.length === DIAL_LABELS.length) return "Full itinerary";
  if (on.length === 0) return "Route & dates only";
  return ["Route & dates", ...on].join(" · ");
}

/**
 * The accommodation covering tonight: you sleep there on `todayISO` when
 * checkIn <= today < checkOut. On a changeover day two stays can both match
 * the calendar (you check out of one and into the other); the latest check-in
 * is where you actually sleep.
 */
export function tonightsStay<A extends { checkIn: string; checkOut: string }>(
  accommodations: A[],
  todayISO: string,
): A | null {
  const covering = accommodations.filter(
    (a) => a.checkIn <= todayISO && todayISO < a.checkOut,
  );
  if (covering.length === 0) return null;
  return covering.reduce((latest, a) => (a.checkIn > latest.checkIn ? a : latest));
}

export type ShareStage = "before" | "during" | "after";

/** SHARE.md §1: the public page's three stages, read off the Phase. */
export function shareStage(phase: TripPhase): ShareStage {
  if (phase === "travelling") return "during";
  if (phase === "past") return "after";
  return "before";
}

export interface DayIndex {
  day: number;
  total: number;
  fraction: number;
  nightsLeft: number;
}

/** Day N of M on the same inclusive base as describePhase (lib/trip-phase.ts). */
export function dayIndex({ startDate, endDate, today }: { startDate: string; endDate: string; today: string }): DayIndex {
  const total = daysBetween(startDate, endDate) + 1;
  const day = Math.min(total, Math.max(1, dayNumberInTrip(today, startDate)));
  return { day, total, fraction: day / total, nightsLeft: nightsBetween(today, endDate) };
}

/** The transport in progress: departed, not yet arrived. Both instants must be known. */
export function currentLeg<T extends { depAt: Date | string | null; arrAt: Date | string | null }>(
  transports: T[],
  now: Date,
): T | null {
  const t = now.getTime();
  for (const leg of transports) {
    if (!leg.depAt || !leg.arrAt) continue;
    if (new Date(leg.depAt).getTime() <= t && t < new Date(leg.arrAt).getTime()) return leg;
  }
  return null;
}

export type StopStatus = "past" | "current" | "future";

export function stopStatuses(
  stops: { id: string; arriveDate: string }[],
  where: ShareWhere,
  todayISO: string,
): Map<string, StopStatus> {
  const out = new Map<string, StopStatus>();
  const ids = stops.map((s) => s.id);
  const anchor = where.moving ? (where.moving.toId === null ? ids.length : Math.max(0, ids.indexOf(where.moving.toId))) : where.currentStopId !== null ? ids.indexOf(where.currentStopId) : -1;
  stops.forEach((s, i) => {
    if (where.finished) out.set(s.id, "past");
    else if (where.moving) out.set(s.id, i < anchor ? "past" : "future");
    else if (anchor >= 0) out.set(s.id, i === anchor ? "current" : i < anchor ? "past" : "future");
    else out.set(s.id, s.arriveDate >= todayISO ? "future" : "past");
  });
  return out;
}

export function nextStopAfter<S extends { id: string }>(stops: S[], id: string | null): S | null {
  if (!id) return null;
  const i = stops.findIndex((s) => s.id === id);
  return i >= 0 && i + 1 < stops.length ? stops[i + 1] : null;
}

/** ADR 0073: the dated sections (day-by-day, Right now, map pins) read only scheduled Stops. */
export function scheduledShareStops(stops: readonly ShareStop[]): ScheduledShareStop[] {
  return stops.filter((s): s is ScheduledShareStop => s.arriveDate !== null && s.departDate !== null);
}

/** A Stop's nights: its dates when scheduled, else its rough nights, else 0. */
export function shareStopNights(s: Pick<ShareStop, "arriveDate" | "departDate" | "nights">): number {
  return s.arriveDate && s.departDate ? nightsBetween(s.arriveDate, s.departDate) : (s.nights ?? 0);
}

/** The route list's row model (spec 2026-10-13 D4): every Stop in plan order, a rough one with its nights and no dates. */
export type RouteListStopModel = {
  id: string;
  name: string;
  country: string | null;
  sortOrder: number;
  arriveDate: string | null;
  departDate: string | null;
  nights: number;
  status: StopStatus;
};

export function buildRouteListStops(
  stops: readonly ShareStop[],
  statuses: ReadonlyMap<string, StopStatus>,
): RouteListStopModel[] {
  return stops.map((s) => ({
    id: s.id,
    name: s.name,
    country: s.country,
    sortOrder: s.sortOrder,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    nights: shareStopNights(s),
    status: statuses.get(s.id) ?? "future",
  }));
}

/** SHARE.md §6 — nights, stops, countries. Never distance or spend. */
export function shareTally(stops: { country: string | null }[], totalNights: number) {
  const countries = new Set(stops.map((s) => s.country?.trim()).filter((c): c is string => Boolean(c)));
  return { nights: totalNights, stops: stops.length, countries: countries.size };
}

export function travellersLabel(names: string[], opts: { possessive?: boolean } = {}): string {
  if (names.length === 0) return "";
  const s = opts.possessive ? "'s trip" : "";
  if (names.length === 1) return `${names[0]}${s}`;
  if (names.length === 2) return `${names[0]} & ${names[1]}${s}`;
  const rest = names.length - 2;
  return `${names[0]}, ${names[1]} & ${rest} other${rest === 1 ? "" : "s"}`;
}

const TILTS = [-2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2];

/** Derived from the id, not Math.random(), so server and client agree. */
export function polaroidTilt(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return TILTS[Math.abs(h) % TILTS.length];
}

export function groupDaysByStop<D extends { stop: { id: string } | null }>(
  days: D[],
  stopIds: string[],
): Map<string, D[]> {
  const out = new Map<string, D[]>(stopIds.map((sid): [string, D[]] => [sid, []]));
  let last: string | null = stopIds[0] ?? null;
  for (const day of days) {
    const stopId: string | null = day.stop?.id ?? last;
    if (stopId && out.has(stopId)) {
      out.get(stopId)!.push(day);
      last = stopId;
    }
  }
  return out;
}

export type ShareSection = "hero" | "right-now" | "next" | "tally" | "journal" | "map" | "route" | "days" | "cta";

const ORDER: Record<ShareStage, ShareSection[]> = {
  before: ["hero", "map", "route", "days", "cta"],
  during: ["hero", "right-now", "next", "journal", "map", "route", "days", "cta"],
  after: ["hero", "tally", "journal", "route", "map", "days", "cta"],
};

/**
 * Mobile DOM order per stage (SHARE.md §1); desktop reorders with lg:order-*.
 * One route: the day-by-day section is the route when it shows, so the plain
 * route list stands in only when it does not.
 */
export function shareSections(
  stage: ShareStage,
  has: { journal: boolean; days: boolean; next: boolean; map: boolean },
): ShareSection[] {
  return ORDER[stage].filter(
    (s) => (s !== "journal" || has.journal) && (s !== "days" || has.days) && (s !== "route" || !has.days) && (s !== "next" || has.next) && (s !== "map" || has.map),
  );
}

export function staticMapProgress(i: { stage: ShareStage; stopIds: string[]; where: ShareWhere; travelledToId?: string | null }): StaticMapProgress | undefined {
  if (i.stage === "before") return undefined;
  const last = Math.max(0, i.stopIds.length - 1);
  if (i.stage === "after" || i.where.finished) return { travelled: last, hereId: null, moving: null };
  const { moving, currentStopId: here } = i.where;
  if (moving) {
    const travelled = moving.fromId === null ? 0 : Math.max(0, i.stopIds.indexOf(moving.fromId));
    return { travelled, hereId: null, moving };
  }
  const travelledTo = here ?? i.travelledToId ?? null;
  return { travelled: travelledTo === null ? 0 : Math.max(0, i.stopIds.indexOf(travelledTo)), hereId: here, moving: null };
}

export function shareMapFrame<T extends { id: string; name: string; lat: number; lng: number; nights: number; sortOrder: number }>(
  stops: readonly T[],
  focusId: string | null,
): { main: T[]; offFrame: T[] } {
  const split = (keep: Set<string>) => ({
    main: stops.filter((s) => keep.has(s.id)),
    offFrame: stops.filter((s) => !keep.has(s.id)),
  });
  if (focusId !== null) {
    const cluster = clusterStops([...stops]).find((c) => c.some((s) => s.id === focusId));
    if (cluster) return cluster.length >= 2 ? split(new Set(cluster.map((s) => s.id))) : { main: [...stops], offFrame: [] };
  }
  const picked = pickMainCluster([...stops]);
  if (picked) return split(new Set(picked.main.map((s) => s.id)));
  return { main: [...stops], offFrame: [] };
}
