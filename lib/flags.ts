/**
 * Pure flag-detection engine for the Trip Planner.
 *
 * PURE — no Prisma, no React, no network calls. Fully unit-testable.
 *
 * Accepts plain typed inputs (mirroring Prisma shapes but framework-free)
 * and returns a list of Flag objects describing potential issues.
 */

import { countsTowardDay } from "@/lib/itinerary";
import { tightFlagId, tightFlagItems } from "@/lib/tight-flag-id";
import { nightsBetween, isDateWithin, addDays, daysBetween, formatLongDate, formatISODate, formatDayLabel, parseISODate } from "@/lib/dates";
import { uncoveredNightDates } from "@/lib/accommodation-coverage";
import { arrivalDayInZone, departureDayInZone, dropWhollyPast } from "@/lib/flags-past";
import { HARD_END_APPROACHING_NIGHTS } from "@/lib/firm-up"; // threshold lives alongside computeProjectedEnd
import { instantToZonedDateISO } from "@/lib/tz";
import { resolveEndpointZones } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";
import { haversineKm, type LatLng } from "@/lib/geo";
import {
  byHopOrder,
  hopInputs,
  hopStopsById,
  pointKey,
  legRouteMode,
  resolveLegTravel,
  forcedModeFor,
  samePoint,
  resolveHop,
  toHopItem,
  toPlanTransport,
  transportEnds,
  type HopModeChoice,
  type HopStopRow,
  type Pt,
  type ResolvedHop,
  type TravelLookup,
} from "@/lib/travel-times/hops";
import { hasOutboundLeg, hasReturnLeg, type HomeBase } from "@/lib/home-base";
import { journeyBetween, journeyHome } from "@/lib/connections";
import { journeyLegs, journeyShortfalls, pointShortName, type ReadyLeg, type ReadyLegs } from "@/lib/home-journey";
import { deadlineNoun, type TripDeadline } from "@/lib/trip-deadline";
import { hoursOn, type DayHours, type OpeningHours } from "@/lib/opening-hours";
import { defaultStartFromSlot } from "@/lib/slot-time";
import { activeBookBy } from "@/lib/booking-state";
import { driveFit, driveTimeOf, drivingMinutes, setArrivalLabel } from "@/lib/travel-times/drive-fit";
import { formatDuration } from "@/lib/transport";

// ---------------------------------------------------------------------------
// Flag shape
// ---------------------------------------------------------------------------

type FlagSeverity = "warning" | "info";
type FlagTargetType =
  | "STOP"
  | "TRANSPORT"
  | "ACCOMMODATION"
  | "ITEM"
  | "DAY"
  | "TRIP";

export interface Flag {
  id: string;
  severity: FlagSeverity;
  message: string;
  targetType: FlagTargetType;
  /** Id of the entity this flag points to, if applicable. */
  targetId?: string;
  /** For DAY flags: the ISO date string. For ITEM flags: the Item's day, when it has one. */
  date?: string;
  /** The Stop the plan editor opens to fix this (spec 2026-10-06 §F) — set where targetId isn't a Stop. */
  stopId?: string;
  /** A missing leg: the ends a new Transport would join; "home" is the Home base (spec 2026-10-06 §F). */
  connection?: { from: string; to: string };
  /** A tight connection's own fix (spec 2026-10-18 A3): move the later Item to here, keeping its length. */
  retime?: { itemId: string; startTime: string; endTime: string };
  /** A tight connection's hop: the Items it joins and how it is travelled (spec 2026-11-18 T3). */
  hop?: { fromItemId: string; toItemId: string; mode: HopModeChoice; modeSetByHand: boolean };
  /** Set only on a Flag that can be Marked fine (a tight connection, a drive that does not fit its times, a very short stay): what a Marked fine row must still match (spec 2026-11-18 T5, lib/flag-dismissals.ts). */
  fingerprint?: string;
  /** A tight connection's two things, or a drive's two ends, named as its message names them. */
  between?: { from: string; to: string };
  /** A journey out or home that stops short: which way, and the point it stops at, with or without a readyLeg (spec 2026-12-02 J2). */
  shortfall?: { direction: "out" | "home"; pointName: string };
  /** A journey out or home that stops short: its missing leg, filled in (spec 2026-12-02 J3). */
  readyLeg?: ReadyLeg;
  /** A drive or walk shorter than its Travel time: set its arrival to departure plus that time (spec 2026-12-02 A1). */
  rearrive?: { transportId: string; arrAt: string; label: string };
}

/** A stopped-short journey's missing leg: which way the Plan's form opens, and the action that names it (spec 2026-12-02 J4.1). */
export function flagMissingLeg(flag: Pick<Flag, "shortfall" | "readyLeg">): { direction: "out" | "home"; label: string } | null {
  const s = flag.shortfall ?? (flag.readyLeg && { direction: flag.readyLeg.direction, pointName: flag.readyLeg.point.name });
  if (!s) return null;
  return { direction: s.direction, label: s.direction === "home" ? "Add the leg home" : `Add the leg to ${pointShortName(s.pointName)}` };
}

/** Writes every ISO day in a message as the app writes days; the stored message stays ISO for MCP and Reviews. */
export function flagDisplayMessage(flag: { message: string }): string {
  return flag.message
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => (formatISODate(parseISODate(iso)) === iso ? formatDayLabel(iso) : iso))
    .replace(/\bonly 0 min\b/g, "no gap");
}

// ---------------------------------------------------------------------------
// Minimal input shapes (mirror Prisma; no Prisma import)
// ---------------------------------------------------------------------------

export interface FlagStop {
  id: string;
  name: string;
  arriveDate: string; // YYYY-MM-DD
  departDate: string; // YYYY-MM-DD
  timezone: string; // IANA
  lat?: number | null;
  lng?: number | null;
  sortOrder: number;
  localTravelMode?: string | null;
}

export interface FlagTransport {
  id: string;
  fromStopId?: string | null;
  toStopId?: string | null;
  depAt?: Date | string | null;
  arrAt?: Date | string | null;
  mode: string;
  depIsHome?: boolean | null;
  arrIsHome?: boolean | null;
  depPlace?: string | null;
  arrPlace?: string | null;
  depPlaceId?: string | null;
  arrPlaceId?: string | null;
  depLat?: number | null;
  depLng?: number | null;
  arrLat?: number | null;
  arrLng?: number | null;
  depTimezone?: string | null;
  arrTimezone?: string | null;
  depCountryCode?: string | null;
  arrCountryCode?: string | null;
  /** CONTEXT.md "Booking state" (the stored, effective state) and its book-by date, "YYYY-MM-DD" (spec 2026-10-17 R2). */
  bookingState?: string | null;
  bookBy?: string | null;
}

export interface FlagAccommodation {
  id: string;
  stopId: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  name: string;
  /** CONTEXT.md "Booking state" (the stored, effective state) and its book-by date, "YYYY-MM-DD" (spec 2026-10-17 R2). */
  bookingState?: string | null;
  bookBy?: string | null;
}

export interface FlagItem {
  id: string;
  stopId?: string | null;
  date?: string | null; // YYYY-MM-DD
  startTime?: string | null; // HH:MM
  endTime?: string | null; // HH:MM
  sortOrder?: number | null;
  lat?: number | null;
  lng?: number | null;
  endLat?: number | null;
  endLng?: number | null;
  /** The Item's title, for the planning Flags' wording (spec 2026-10-17 R7). */
  title?: string | null;
  /** CONTEXT.md "Opening hours", already parsed (lib/opening-hours-stored.ts withOpeningHours); read in the Stop's local time, like startTime. */
  openingHours?: OpeningHours | null;
  /** CONTEXT.md "Slot time": the ticket's time ("HH:mm") and how early to be there (minutes). */
  slotTime?: string | null;
  arriveByMinutes?: number | null;
  /** CONTEXT.md "Booking state" (the stored, effective state) and its book-by date, "YYYY-MM-DD" (spec 2026-10-17 R2). */
  bookingState?: string | null;
  bookBy?: string | null;
  businessStatus?: string | null;
  statusCheckedAt?: Date | string | null;
  /** CONTEXT.md "Skipped": a Skipped Item raises no Flag. */
  skipped?: boolean | null;
  /** CONTEXT.md "Unplanned": an Unplanned Item raises no Flag and is left out of every Flag about its day (it still counts for an empty day). */
  unplanned?: boolean | null;
}

export interface DetectFlagsInput {
  stops: FlagStop[];
  transports: FlagTransport[];
  accommodations: FlagAccommodation[];
  items: FlagItem[];
  tripStart: string; // YYYY-MM-DD
  tripEnd: string; // YYYY-MM-DD
  roughStopCount?: number;
  /** Projected end date (rough nights flowed forward); see computeProjectedEnd. */
  projectedEnd?: string | null;
  /** Optional traveller-set hard end date. */
  hardEndDate?: string | null;
  /**
   * The Trip's deadline (ADR 0068) from resolveTripDeadline — a dated return
   * leg's departure, else the Hard end date. Omitted (undefined): derived from
   * `hardEndDate`. Provided (even null): it wins.
   */
  deadline?: TripDeadline | null;
  /** Per-trip drive-estimate config; defaults suit mixed/winding roads. */
  drivingWindingFactor?: number;
  drivingAvgSpeedKph?: number;
  /** Home base for detecting missing home-connection legs. */
  home?: HomeBase | null;
  /** The Trip's Home base IANA timezone (spec 2026-10-14) — a Home-flagged transport end reads its calendar date in this zone. */
  homeTimezone?: string | null;
  /** Whether the trip is a round trip (return leg back to home expected). */
  roundTrip?: boolean;
  /**
   * First stop by sortOrder across ALL stops (dated + rough).
   * When provided, flagMissingHomeConnection uses this instead of deriving
   * first/last from its `stops` param — ensuring alignment with phase-planning
   * nudges which also use all stops.
   */
  homeFirstStop?: { id: string; name: string } | null;
  /**
   * Last stop by sortOrder across ALL stops (dated + rough).
   * See homeFirstStop above.
   */
  homeLastStop?: { id: string; name: string } | null;
  /**
   * Surprise (CONTEXT.md, ADR 0051): Stops the viewer may not see inside. The
   * caller has already left their Accommodation and Items out, so a Flag about
   * that inside would be false and would point at the Surprise: no
   * no-accommodation or coverage Flag for these Stops, and no empty, overlap,
   * packed or spread Flag on their days (arrive date to depart date). Their
   * outside (dates, Transport) still flags as normal.
   */
  hiddenStopIds?: readonly string[];
  /**
   * Surprise (ADR 0051): Items the viewer may not see (a hidden root Item's
   * placeholder, every Item inside a hidden Stop). The planning Flags
   * (spec 2026-10-17 R7) never name them.
   */
  hiddenItemIds?: readonly string[];
  /**
   * The Trip's own today (lib/trip-today.ts tripTodayISO), "YYYY-MM-DD". The
   * book-by and still-to-book Flags (spec 2026-10-17 R7) count from it;
   * omitted, they stay silent.
   */
  today?: string | null;
  /** Every Stop's name, rough ones included, so a leg to a rough Stop still names it. Omitted: the dated `stops`. */
  stopNames?: ReadonlyMap<string, string>;
  /** Stored Travel times (lib/travel-times/read.ts loadTravelLookupFor, from these same rows). Required, so no assembler forgets it; an empty Map estimates every hop. */
  travel: TravelLookup;
  /** Every Stop of the plan, rough ones included, with its raw zone and Local travel mode, so hops key as the refresh keys them. Omitted: `stops`. */
  travelStops?: HopStopRow[];
  /** The Trip's Home point (homeLat/homeLng), for a car leg with a Home end. */
  homePoint?: Pt | null;
  /** Hop modes Travellers chose (lib/hop-modes.ts loadHopModes). Omitted: every hop resolves automatically. */
  hopModes?: ReadonlyMap<string, HopModeChoice>;
  /** The missing legs out and home, filled in (lib/home-journey-loader.ts loadReadyLegs). Omitted: the Flags name the gap without one. */
  readyLegs?: ReadyLegs;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function tzOf(stop: FlagStop | undefined | null): string {
  return stop?.timezone ?? "UTC";
}

// ---------------------------------------------------------------------------
// Rule 1: Stop without accommodation (warning)
//
// A Stop that has at least 1 night but no Accommodation linked to it.
// Skipped for 0-night (same-day) stops.
// ---------------------------------------------------------------------------

export function flagStopsWithoutAccommodation(
  stops: FlagStop[],
  accommodations: FlagAccommodation[],
): Flag[] {
  const stopIdWithAccom = new Set(accommodations.map((a) => a.stopId));

  return stops
    .filter((stop) => {
      const nights = nightsBetween(stop.arriveDate, stop.departDate);
      return nights >= 1 && !stopIdWithAccom.has(stop.id);
    })
    .map((stop) => ({
      id: `stop-no-accom-${stop.id}`,
      severity: "warning" as const,
      message: `No accommodation found for ${stop.name}.`,
      targetType: "STOP" as const,
      targetId: stop.id,
    }));
}

// ---------------------------------------------------------------------------
// Rule 2: Empty day (info)
//
// A day in [tripStart, tripEnd] with NO items, NO transport departure/arrival,
// and NO accommodation check-in/check-out on that day.
// ---------------------------------------------------------------------------

export function flagEmptyDays(
  stops: FlagStop[],
  transports: FlagTransport[],
  accommodations: FlagAccommodation[],
  items: FlagItem[],
  tripStart: string,
  tripEnd: string,
  /** The Trip's Home base timezone (spec 2026-10-14) — a Home-flagged end lands on this zone's calendar date instead of its Stop fallback. */
  homeTimezone?: string | null,
  today?: string | null,
): Flag[] {
  // Collect all days that have at least one event.
  const activeDays = new Set<string>();

  // Items with a date
  for (const item of items) {
    if (item.date && item.date >= tripStart && item.date <= tripEnd) {
      activeDays.add(item.date);
    }
  }

  // Accommodation check-in / check-out days
  for (const acc of accommodations) {
    if (acc.checkIn >= tripStart && acc.checkIn <= tripEnd) {
      activeDays.add(acc.checkIn);
    }
    if (acc.checkOut >= tripStart && acc.checkOut <= tripEnd) {
      activeDays.add(acc.checkOut);
    }
  }

  // Transport: departure days (tz-aware) + arrival days
  const stopById = new Map(stops.map((s) => [s.id, s]));
  for (const t of transports) {
    const depDay = departureDayInZone(t, stopById, homeTimezone);
    if (depDay && depDay >= tripStart && depDay <= tripEnd) activeDays.add(depDay);
    const arrDay = arrivalDayInZone(t, stopById, homeTimezone);
    if (arrDay && arrDay >= tripStart && arrDay <= tripEnd) activeDays.add(arrDay);
  }

  // Walk every day in the trip and collect empty ones
  const flags: Flag[] = [];
  let current = today && today > tripStart ? today : tripStart;
  while (current <= tripEnd) {
    if (!activeDays.has(current)) {
      flags.push({
        id: `empty-day-${current}`,
        severity: "info",
        message: `Nothing scheduled on ${current}.`,
        targetType: "DAY",
        date: current,
      });
    }
    current = addDays(current, 1);
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Rule 3: Transport date mismatch (warning)
//
// Two sub-checks:
//   a) Transport departure day (tz-aware) falls OUTSIDE the fromStop's
//      [arriveDate, departDate].
//   b) Transport arrival day falls AFTER the toStop's departDate (i.e. you
//      arrive after you've already left that stop).
//
// Both are checked only when the relevant data is present.
// ---------------------------------------------------------------------------

export function flagTransportDateMismatches(
  stops: FlagStop[],
  transports: FlagTransport[],
): Flag[] {
  const stopById = new Map(stops.map((s) => [s.id, s]));
  const flags: Flag[] = [];

  for (const t of transports) {
    const depDate = toDate(t.depAt);
    if (!depDate) continue;

    const fromStop = t.fromStopId ? stopById.get(t.fromStopId) : undefined;
    if (fromStop) {
      const depDay = instantToZonedDateISO(depDate, tzOf(fromStop));
      if (!isDateWithin(depDay, fromStop.arriveDate, fromStop.departDate)) {
        flags.push({
          id: `transport-dep-mismatch-${t.id}`,
          severity: "warning",
          message: `Transport departure on ${depDay} is outside ${fromStop.name}'s stay (${fromStop.arriveDate} – ${fromStop.departDate}).`,
          targetType: "TRANSPORT",
          targetId: t.id,
          stopId: fromStop.id,
        });
      }
    }

    // Check arrival vs toStop
    const arrDate = toDate(t.arrAt);
    if (arrDate && t.toStopId) {
      const toStop = stopById.get(t.toStopId);
      if (toStop) {
        const arrDay = instantToZonedDateISO(arrDate, tzOf(toStop));
        // Flag if transport arrives AFTER the toStop has already departed
        if (arrDay > toStop.departDate) {
          flags.push({
            id: `transport-arr-mismatch-${t.id}`,
            severity: "warning",
            message: `Transport arrives on ${arrDay}, after ${toStop.name}'s stay ends on ${toStop.departDate}.`,
            targetType: "TRANSPORT",
            targetId: t.id,
            stopId: toStop.id,
          });
        }
      }
    }
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Rule 4: Very short stay (info)
//
// A Stop with 0 nights (same-day) or 1 night.
// ---------------------------------------------------------------------------

const SHORT_STAY_PREFIX = "short-stay-";

export function shortStayFlagStop(flagId: string): string | null {
  if (!flagId.startsWith(SHORT_STAY_PREFIX)) return null;
  return flagId.slice(SHORT_STAY_PREFIX.length) || null;
}

export function flagVeryShortStays(stops: FlagStop[]): Flag[] {
  return stops
    .filter((stop) => nightsBetween(stop.arriveDate, stop.departDate) <= 1)
    .map((stop) => {
      const nights = nightsBetween(stop.arriveDate, stop.departDate);
      const message =
        nights === 0
          ? `Same-day stop in ${stop.name}: no overnight stay.`
          : `Only 1 night in ${stop.name}.`;
      return {
        id: `${SHORT_STAY_PREFIX}${stop.id}`,
        severity: "info" as const,
        message,
        targetType: "STOP" as const,
        targetId: stop.id,
        fingerprint: `nights:${nights}`,
      };
    });
}

// ---------------------------------------------------------------------------
// Rule 5: Route backtracking (info)
//
// For three consecutive stops A → B → C (all with coords):
//   if haversine(A,C) < haversine(A,B) AND haversine(B,C) > haversine(A,C)
// then B is a detour back toward A — potential backtracking.
//
// Conservative: only fires when ALL THREE stops have coordinates, and only
// when B is clearly out-of-direction (the C→A distance is genuinely shorter
// than the A→B leg, indicating reversal).
// ---------------------------------------------------------------------------

function hasCoords(stop: FlagStop): stop is FlagStop & LatLng {
  return (
    typeof stop.lat === "number" &&
    typeof stop.lng === "number" &&
    !isNaN(stop.lat) &&
    !isNaN(stop.lng)
  );
}

export function flagRouteBacktracking(stops: FlagStop[]): Flag[] {
  if (stops.length < 3) return [];

  // Sort by sortOrder for sequential comparison
  const sorted = [...stops].sort((a, b) => a.sortOrder - b.sortOrder);
  const flags: Flag[] = [];

  for (let i = 0; i < sorted.length - 2; i++) {
    const A = sorted[i];
    const B = sorted[i + 1];
    const C = sorted[i + 2];

    if (!hasCoords(A) || !hasCoords(B) || !hasCoords(C)) continue;

    const dAB = haversineKm(A, B);
    const dAC = haversineKm(A, C);
    const dBC = haversineKm(B, C);

    // Backtracking heuristic: you went out to B and came back toward A.
    // Fire only when:
    //   1. B is further from A than C is (dAB > dAC) — B is a detour
    //   2. B-to-C is further than A-to-C — going C from B is longer than going C from A
    if (dAB > dAC && dBC > dAC) {
      flags.push({
        id: `backtrack-${B.id}`,
        severity: "info",
        message: `${B.name} may be a backtrack: it's further from ${A.name} than ${C.name} is, and you return toward ${A.name} for ${C.name}.`,
        targetType: "STOP",
        targetId: B.id,
      });
    }
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Rule 6: Item time overlap (warning)
//
// Two timed items on the same day whose [startTime, endTime] intervals overlap.
// Items without an endTime have no duration and are ignored. One flag per day.
// ---------------------------------------------------------------------------

export function flagItemTimeOverlaps(items: FlagItem[]): Flag[] {
  const byDate = new Map<string, { start: string; end: string }[]>();
  for (const item of items) {
    if (!item.date || !item.startTime || !item.endTime) continue;
    const list = byDate.get(item.date) ?? [];
    list.push({ start: item.startTime, end: item.endTime });
    byDate.set(item.date, list);
  }

  const flags: Flag[] = [];
  for (const [date, intervals] of byDate) {
    const sorted = [...intervals].sort((a, b) => (a.start < b.start ? -1 : 1));
    let overlaps = false;
    for (let i = 1; i < sorted.length; i++) {
      // Overlap when the next item starts strictly before the previous ends.
      if (sorted[i].start < sorted[i - 1].end) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) {
      flags.push({
        id: `item-overlap-${date}`,
        severity: "warning",
        message: `Two or more items overlap in time on ${date}.`,
        targetType: "DAY",
        date,
      });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 7: Packed day (info)
//
// More than PACKED_DAY_THRESHOLD timed items scheduled on one day.
// ---------------------------------------------------------------------------

export const PACKED_DAY_THRESHOLD = 6;

export const LONG_DRIVE_DAY_THRESHOLD_MIN = 300; // 5 hours

export function flagPackedDays(items: FlagItem[]): Flag[] {
  const countByDate = new Map<string, number>();
  for (const item of items) {
    if (!countsTowardDay(item)) continue;
    if (!item.date || !item.startTime) continue; // timed items only
    countByDate.set(item.date, (countByDate.get(item.date) ?? 0) + 1);
  }

  const flags: Flag[] = [];
  for (const [date, count] of countByDate) {
    if (count > PACKED_DAY_THRESHOLD) {
      flags.push({
        id: `packed-day-${date}`,
        severity: "info",
        message: `Busy day: ${count} items scheduled on ${date}.`,
        targetType: "DAY",
        date,
      });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 8: Rough stops (info)
//
// Stops without dates that haven't been placed on the itinerary yet.
// ---------------------------------------------------------------------------

export function flagRoughStops(count: number): Flag[] {
  if (count <= 0) return [];
  return [
    {
      id: "rough-stops",
      severity: "info" as const,
      message: `${count} stop${count === 1 ? "" : "s"} still rough. Set their dates to add them to the itinerary.`,
      targetType: "TRIP" as const,
    },
  ];
}

// ---------------------------------------------------------------------------
// Rule 9: Geographic spread day (info)
//
// A day on which the located items are farther apart than SPREAD_DAY_THRESHOLD_KM.
// Only items with both a date and finite lat/lng are considered.
// One flag per qualifying date, keyed on the MAX pairwise haversine distance.
// ---------------------------------------------------------------------------

export const SPREAD_DAY_THRESHOLD_KM = 25;

export function flagSpreadDays(items: FlagItem[]): Flag[] {
  // Collect located items (date + finite lat/lng required)
  const locatedByDate = new Map<string, LatLng[]>();

  for (const item of items) {
    if (
      !item.date ||
      item.lat == null ||
      item.lng == null ||
      !isFinite(item.lat) ||
      !isFinite(item.lng)
    ) {
      continue;
    }
    const pts = locatedByDate.get(item.date) ?? [];
    pts.push({ lat: item.lat, lng: item.lng });
    locatedByDate.set(item.date, pts);
  }

  const flags: Flag[] = [];

  for (const [date, pts] of locatedByDate) {
    if (pts.length < 2) continue;

    // Compute max pairwise distance
    let maxKm = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = haversineKm(pts[i], pts[j]);
        if (d > maxKm) maxKm = d;
      }
    }

    if (maxKm > SPREAD_DAY_THRESHOLD_KM) {
      flags.push({
        id: `spread-day-${date}`,
        severity: "info",
        message: `Your plans on ${date} are spread out (~${Math.round(maxKm)} km apart). Check it's doable.`,
        targetType: "DAY",
        date,
      });
    }
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Rule 10: Long driving day (warning)
//
// Accumulates total driving time per calendar day (in the destination's
// timezone). Uses real dep→arr times when both are present, unless a real
// Travel time is shorter (lib/travel-times/drive-fit.ts drivingMinutes);
// otherwise the stored DRIVE Travel time between the leg's ends
// (lib/travel-times/hops.ts transportEnds: a typed point, else the Stop, else
// Home), else the estimate. Only CAR legs are considered.
// ---------------------------------------------------------------------------

type TravelOpts = {
  windingFactor: number;
  avgSpeedKph: number;
  lookup?: TravelLookup;
  travelStops?: HopStopRow[];
  hopModes?: ReadonlyMap<string, HopModeChoice>;
};

function estimatedSuffix(estimated: boolean): string {
  return estimated ? " (estimated)" : "";
}

export function flagLongDrivingDays(
  stops: FlagStop[],
  transports: FlagTransport[],
  opts: TravelOpts & { home?: Pt | null; homeTimezone?: string | null },
): Flag[] {
  const byId = new Map(stops.map((s) => [s.id, s]));
  const pointsById = hopStopsById(opts.travelStops ?? stops);
  const lookup: TravelLookup = opts.lookup ?? new Map();
  const byDate = new Map<string, { mins: number; estimated: boolean }>();

  for (const t of transports) {
    if (t.mode !== "CAR") continue;
    const ends = transportEnds(toPlanTransport(t), pointsById, opts.home ?? null);
    if (!ends) continue;
    const from = t.fromStopId ? byId.get(t.fromStopId) : undefined;
    const to = t.toStopId ? byId.get(t.toStopId) : undefined;

    const dep = toDate(t.depAt ?? null);
    const arr = toDate(t.arrAt ?? null);
    const leg = drivingMinutes(resolveLegTravel("DRIVE", ends.from, ends.to, lookup, opts), dep, arr);

    const arrivalZone = (t.arrIsHome && opts.homeTimezone) || to?.timezone || t.arrTimezone || from?.timezone || t.depTimezone;
    const driveDate = dep
      ? instantToZonedDateISO(dep, arrivalZone ?? "UTC")
      : t.arrIsHome
        ? from?.departDate
        : to?.arriveDate;
    if (!driveDate) continue;

    const day = byDate.get(driveDate) ?? { mins: 0, estimated: false };
    byDate.set(driveDate, { mins: day.mins + leg.minutes, estimated: day.estimated || leg.estimated });
  }

  const flags: Flag[] = [];
  for (const [date, { mins, estimated }] of byDate) {
    if (mins > LONG_DRIVE_DAY_THRESHOLD_MIN) {
      const hrs = Math.round((mins / 60) * 10) / 10;
      flags.push({
        id: `long-drive-${date}`,
        severity: "warning",
        message: `Long driving day on ${date}: ~${hrs}h behind the wheel${estimatedSuffix(estimated)}. Check it's doable.`,
        targetType: "DAY",
        date,
      });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// A drive that does not fit its times (warning)
//
// A CAR or WALK leg with both times whose span is shorter than its real Travel time
// (never the estimate; lib/travel-times/drive-fit.ts driveFit). Dated by the
// departure's own day, in the zone the Plan card shows it in.
// ---------------------------------------------------------------------------

const DRIVE_SHORT_PREFIX = "drive-short-";

export function driveShortFlagTransport(flagId: string): string | null {
  if (!flagId.startsWith(DRIVE_SHORT_PREFIX)) return null;
  return flagId.slice(DRIVE_SHORT_PREFIX.length) || null;
}

export function flagDrivesShorterThanTimes(
  stops: FlagStop[],
  transports: FlagTransport[],
  opts: TravelOpts & { home?: HomeBase | null; homePoint?: Pt | null; homeTimezone?: string | null; stopNames?: ReadonlyMap<string, string> },
): Flag[] {
  const names = opts.stopNames ?? new Map(stops.map((s) => [s.id, s.name]));
  const pointsById = hopStopsById(opts.travelStops ?? stops);
  const lookup: TravelLookup = opts.lookup ?? new Map();
  const endName = (isHome: boolean | null | undefined, place: string | null | undefined, stopId: string | null | undefined) =>
    isHome ? (opts.home?.name ?? "Home") : place || (stopId ? names.get(stopId) : undefined) || "a place";

  const flags: Flag[] = [];
  for (const t of transports) {
    const dep = toDate(t.depAt);
    const arr = toDate(t.arrAt);
    const routeMode = legRouteMode(t.mode);
    if (!routeMode || !dep || !arr) continue;
    const ends = transportEnds(toPlanTransport(t), pointsById, opts.homePoint ?? null);
    if (!ends || samePoint(ends.from, ends.to)) continue;
    const fit = driveFit(driveTimeOf(resolveLegTravel(routeMode, ends.from, ends.to, lookup, opts), opts.windingFactor), dep, arr);
    if (!fit.tooShort || fit.allowedMinutes === null) continue;
    const { fromTimezone, toTimezone } = endZones(t, (id) => (id ? pointsById.get(id)?.timezone : null));
    const { depTz, arrTz } = resolveEndpointZones(fromTimezone, toTimezone, { depIsHome: t.depIsHome, arrIsHome: t.arrIsHome, homeTimezone: opts.homeTimezone });
    const date = instantToZonedDateISO(dep, depTz);
    const between = { from: endName(t.depIsHome, t.depPlace, t.fromStopId), to: endName(t.arrIsHome, t.arrPlace, t.toStopId) };
    flags.push({
      id: `drive-short-${t.id}`,
      severity: "warning",
      message: `${routeMode === "WALK" ? "Walk" : "Drive"} from ${between.from} to ${between.to} on ${date}: your times allow ${formatDuration(fit.allowedMinutes)} but the ${routeMode === "WALK" ? "walk" : "road"} takes about ${formatDuration(fit.minutes)}.`,
      targetType: "DAY",
      date,
      between,
      fingerprint: [dep.toISOString(), arr.toISOString(), pointKey(ends.from), pointKey(ends.to), Math.round(fit.minutes / 5) * 5].join("|"),
      rearrive: { transportId: t.id, arrAt: fit.arriveAt!.toISOString(), label: setArrivalLabel(fit.arriveAt!, arrTz, date) },
    });
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 12: Tight / impossible connections (warning / info)
//
// For consecutive same-day items that BOTH have startTime+endTime and lat+lng:
// the hop's Travel time (lib/travel-times/hops.ts resolveHop: a stored walk,
// drive or public transport time, else the estimate, said as "(estimated)");
// gap = nextStart − prevEnd minutes.
//   gap < travel                         → warning
//   travel ≤ gap < travel + BUFFER       → info "tight"
// One flag per offending pair, DAY-targeted.
// ---------------------------------------------------------------------------

export const TIGHT_CONNECTION_BUFFER_MIN = 15;

const HOP_LABEL: Record<ResolvedHop["mode"], string> = { walk: "walk", drive: "drive", transit: "trip by public transport" };

function hhmmToMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function minToHhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/**
 * The later Item's new slot: the earlier one's end, plus the travel, plus the
 * buffer, rounded up to 5 minutes, keeping its length. None for a Booked Item
 * (a booked slot never silently moves) or one that would run past 23:59.
 */
function tightRetime(
  prev: { endTime: string },
  next: FlagItem & { startTime: string; endTime: string },
  travel: number,
): Flag["retime"] {
  if (next.bookingState === "BOOKED") return undefined;
  const start = Math.ceil((hhmmToMin(prev.endTime) + Math.ceil(travel) + TIGHT_CONNECTION_BUFFER_MIN) / 5) * 5;
  const length = hhmmToMin(next.endTime) - hhmmToMin(next.startTime);
  if (length < 0 || start + length > 23 * 60 + 59) return undefined;
  return { itemId: next.id, startTime: minToHhmm(start), endTime: minToHhmm(start + length) };
}

const TIGHT_NAME_MAX = 40;

function tightName(item: FlagItem): string {
  const name = item.title?.trim() || "a thing to do";
  return name.length > TIGHT_NAME_MAX ? `${name.slice(0, TIGHT_NAME_MAX - 1).trimEnd()}…` : name;
}

export type TightFlag = Flag & Required<Pick<Flag, "hop" | "fingerprint" | "between">>;

export function isTightFlag(flag: Flag): flag is TightFlag {
  return flag.fingerprint !== undefined && flag.hop !== undefined;
}

export type MarkableFlag = Flag & Required<Pick<Flag, "fingerprint">>;

export function canMarkFine(flag: Flag): flag is MarkableFlag {
  return flag.fingerprint !== undefined;
}

export { tightFlagItems };

type FingerprintItem = Pick<FlagItem, "date" | "startTime" | "endTime" | "lat" | "lng" | "endLat" | "endLng">;

function tightFingerprint(
  prev: FingerprintItem,
  next: FingerprintItem,
  hop: Pick<ResolvedHop, "minutes" | "estimated" | "mode">,
  severity: FlagSeverity,
): string {
  const at = (i: FingerprintItem) => [i.date, i.startTime, i.endTime, i.lat, i.lng, i.endLat, i.endLng];
  return [...at(prev), ...at(next), hop.mode, hop.estimated ? "est" : "stored", Math.round(hop.minutes / 5) * 5, severity].join("|");
}

export function flagTightConnections(
  items: FlagItem[],
  transports: FlagTransport[],
  opts: TravelOpts,
): TightFlag[] {
  // Build a direction-agnostic set of stop pairs connected by a transport leg.
  const connectedStopPairs = new Set<string>();
  for (const t of transports) {
    if (t.fromStopId && t.toStopId && t.fromStopId !== t.toStopId) {
      connectedStopPairs.add(`${t.fromStopId}-${t.toStopId}`);
      connectedStopPairs.add(`${t.toStopId}-${t.fromStopId}`);
    }
  }
  const stopsById = hopStopsById(opts.travelStops ?? []);
  const planTransports = transports.map(toPlanTransport);
  const lookup: TravelLookup = opts.lookup ?? new Map();

  // Collect fully-timed, located items grouped by date
  const byDate = new Map<
    string,
    (FlagItem & { lat: number; lng: number; startTime: string; endTime: string })[]
  >();
  for (const it of items) {
    if (!countsTowardDay(it)) continue;
    if (!it.date || !it.startTime || !it.endTime || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) continue;
    const arr = byDate.get(it.date) ?? [];
    arr.push(
      it as FlagItem & { lat: number; lng: number; startTime: string; endTime: string },
    );
    byDate.set(it.date, arr);
  }

  const flags: TightFlag[] = [];
  for (const [date, dayItems] of byDate) {
    // Ties break as the refresh's hop order does, so each pair here is one it fetched.
    const sorted = [...dayItems].sort(
      (a, b) => hhmmToMin(a.startTime) - hhmmToMin(b.startTime) || byHopOrder(a, b),
    );
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const next = sorted[i];

      if (prev.unplanned || next.unplanned) continue;

      // Skip pairs that are at different stops connected by a transport leg —
      // changing location mid-day is the transport's job, not a walk-feasibility problem.
      if (
        prev.stopId &&
        next.stopId &&
        prev.stopId !== next.stopId &&
        connectedStopPairs.has(`${prev.stopId}-${next.stopId}`)
      ) {
        continue;
      }

      const hop = hopInputs({ from: toHopItem(prev), to: toHopItem(next) }, { stopsById, planTransports });
      if (!hop) continue;
      const forced = forcedModeFor(opts.hopModes, { from: prev, to: next });
      const resolved = resolveHop(hop.from, hop.to, hop.localMode, hop.departure, lookup, opts, forced);
      const travel = resolved.minutes;
      const label = resolved.estimated && resolved.mode === "transit" ? "trip" : HOP_LABEL[resolved.mode];
      const how = `a ~${Math.round(travel)} min ${label}${estimatedSuffix(resolved.estimated)}`;
      const gap = hhmmToMin(next.startTime) - hhmmToMin(prev.endTime);
      const names = { from: tightName(prev), to: tightName(next) };
      const between = `between ${names.from} and ${names.to}`;
      const retime = tightRetime(prev, next, travel);
      const hopInfo = {
        fromItemId: prev.id,
        toItemId: next.id,
        mode: forced ?? (resolved.mode === "walk" ? "WALK" : resolved.mode === "drive" ? "DRIVE" : "TRANSIT"),
        modeSetByHand: forced !== undefined,
      } as const;
      if (gap < travel) {
        flags.push({
          id: tightFlagId(prev.id, next.id),
          severity: "warning",
          message: `Tight on ${date} ${between}: only ${Math.max(0, Math.round(gap))} min, but it's ${how}.`,
          targetType: "DAY",
          date,
          ...(retime ? { retime } : {}),
          hop: hopInfo,
          fingerprint: tightFingerprint(prev, next, resolved, "warning"),
          between: names,
        });
      } else if (gap < travel + TIGHT_CONNECTION_BUFFER_MIN) {
        flags.push({
          id: tightFlagId(prev.id, next.id),
          severity: "info",
          message: `Cutting it close on ${date} ${between}: ${Math.round(gap)} min, and it's ${how}.`,
          targetType: "DAY",
          date,
          ...(retime ? { retime } : {}),
          hop: hopInfo,
          fingerprint: tightFingerprint(prev, next, resolved, "info"),
          between: names,
        });
      }
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 11: The Trip's deadline (warning when over, info when approaching)
//
// Compares the projected end against the Trip's deadline — a dated return
// leg's departure, else the traveller-set Hard end date (ADR 0013, 0068).
// A bare string is a Hard end date. Advisory only.
// ---------------------------------------------------------------------------

export function flagHardEndDate(
  projectedEnd: string | null | undefined,
  deadline: TripDeadline | string | null | undefined,
): Flag[] {
  const d: TripDeadline | null =
    typeof deadline === "string" ? { kind: "hard-end", date: deadline } : (deadline ?? null);
  if (!projectedEnd || !d) return [];
  // Hard end keeps its historic wording; the return leg reads as the trip home.
  const ref = d.kind === "hard-end" ? `hard end date (${d.date})` : `${deadlineNoun(d)} (${formatLongDate(d.date)})`;
  const slack = daysBetween(projectedEnd, d.date); // deadline - projectedEnd, in nights
  if (slack < 0) {
    const over = -slack;
    return [
      {
        id: "hard-end-over",
        severity: "warning" as const,
        message: `Your plan runs ${over} night${over === 1 ? "" : "s"} past your ${ref}.`,
        targetType: "TRIP" as const,
      },
    ];
  }
  // R7 (controller ruling, 2026-10-05): a dated return leg is never
  // "approaching" — ending on, or ahead of, the day you fly is the plan
  // working, not a warning sign. Only the hard-end deadline keeps the
  // approaching window; a return leg only ever fires "over", above.
  if (d.kind === "hard-end" && slack <= HARD_END_APPROACHING_NIGHTS) {
    const message =
      slack === 0
        ? `Your plan ends right on your ${ref}.`
        : `Your plan ends within ${slack} night${slack === 1 ? "" : "s"} of your ${ref}.`;
    return [{ id: "hard-end-approaching", severity: "info" as const, message, targetType: "TRIP" as const }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Rule 14: Accommodation coverage gap (warning)
//
// For each scheduled stop with >= 1 night that HAS at least one accommodation,
// count how many nights are not covered by any accommodation booking.
// (Zero-accommodation stops are handled by flagStopsWithoutAccommodation.)
// ---------------------------------------------------------------------------

export function flagAccommodationCoverageGaps(
  stops: FlagStop[],
  accommodations: FlagAccommodation[],
  today?: string | null,
): Flag[] {
  const byStop = new Map<string, FlagAccommodation[]>();
  for (const a of accommodations) {
    const arr = byStop.get(a.stopId) ?? [];
    arr.push(a);
    byStop.set(a.stopId, arr);
  }
  const flags: Flag[] = [];
  for (const stop of stops) {
    const nights = nightsBetween(stop.arriveDate, stop.departDate);
    if (nights < 1) continue;
    const accoms = byStop.get(stop.id) ?? [];
    if (accoms.length === 0) continue; // zero-accommodation handled elsewhere
    const uncovered = uncoveredNightDates(stop, accoms).filter((night) => !today || night >= today).length;
    if (uncovered > 0) {
      flags.push({
        id: `accom-gap-${stop.id}`,
        severity: "warning",
        message: `${stop.name} has ${uncovered} night${uncovered === 1 ? "" : "s"} without accommodation booked.`,
        targetType: "STOP",
        targetId: stop.id,
      });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 13: Missing connection between consecutive stops (info)
//
// For each pair of consecutive stops (by sortOrder) that have no transport, nor
// journey of Connections (lib/connections.ts), linking them in either
// direction, fire an info flag on the TRANSPORT target
// type to prompt the user to book a connection.
// ---------------------------------------------------------------------------

export function flagMissingConnections(stops: FlagStop[], transports: FlagTransport[]): Flag[] {
  const sorted = [...stops].sort((a, b) => a.sortOrder - b.sortOrder);
  const linked = new Set<string>();
  for (const t of transports) {
    if (t.fromStopId && t.toStopId) linked.add(`${t.fromStopId}|${t.toStopId}`);
  }
  const legs = transports.map((t) => ({ ...t, depAt: toDate(t.depAt), arrAt: toDate(t.arrAt) }));
  const flags: Flag[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (linked.has(`${a.id}|${b.id}`) || linked.has(`${b.id}|${a.id}`)) continue;
    if (journeyBetween(legs, a.id, b.id).length > 0 || journeyBetween(legs, b.id, a.id).length > 0) continue;
    flags.push({
      id: `missing-connection-${a.id}-${b.id}`,
      severity: "info",
      message: `No transport booked between ${a.name} and ${b.name}.`,
      targetType: "TRANSPORT",
      connection: { from: a.id, to: b.id },
    });
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 15: Missing home connection (info)
//
// Checks whether the trip has the outbound/return leg as lib/home-base.ts
// defines it (by shape, ADR 0032 amendment) — arriving at the first stop and,
// for round trips, departing the last stop, and whether that journey reaches
// the Home base or stops short at a point (lib/home-journey.ts, spec
// 2026-12-02 J2). Silent when no home base is set or no stops exist.
// ---------------------------------------------------------------------------

export function flagMissingHomeConnection(
  stops: { id: string; name: string; sortOrder: number }[],
  transports: FlagTransport[],
  home: HomeBase | null,
  roundTrip: boolean,
  overrides?: {
    firstStop?: { id: string; name: string } | null;
    lastStop?: { id: string; name: string } | null;
  },
  ready?: ReadyLegs,
): Flag[] {
  if (!home || stops.length === 0) return [];
  // Use caller-supplied first/last (all stops by sortOrder) when provided;
  // fall back to deriving from the supplied stops array.
  let first: { id: string; name: string };
  let last: { id: string; name: string };
  if (overrides?.firstStop && overrides?.lastStop) {
    first = overrides.firstStop;
    last = overrides.lastStop;
  } else {
    const sorted = [...stops].sort((a, b) => a.sortOrder - b.sortOrder);
    first = sorted[0];
    last = sorted[sorted.length - 1];
  }
  const short = journeyShortfalls(journeyLegs(transports), first.id, last.id, roundTrip);
  const withReady = (leg: ReadyLeg | null | undefined) => (leg ? { readyLeg: leg } : {});
  const flags: Flag[] = [];
  if (!hasOutboundLeg(transports, first.id)) {
    flags.push({
      id: "missing-home-outbound",
      severity: "info",
      message: `No transport booked from ${home.name} to ${first.name}.`,
      targetType: "TRANSPORT",
      connection: { from: "home", to: first.id },
    });
  } else if (short.out) {
    flags.push({
      id: "missing-home-outbound",
      severity: "info",
      message: `How are you getting to ${pointShortName(short.out.point.name)}?`,
      targetType: "TRANSPORT",
      connection: { from: "home", to: first.id },
      shortfall: { direction: "out", pointName: short.out.point.name },
      ...withReady(ready?.out),
    });
  }
  if (roundTrip && !hasReturnLeg(transports, last.id)) {
    flags.push({
      id: "missing-home-return",
      severity: "info",
      message: `No transport booked from ${last.name} back to ${home.name}.`,
      targetType: "TRANSPORT",
      connection: { from: last.id, to: "home" },
    });
  } else if (short.home) {
    flags.push({
      id: "missing-home-return",
      severity: "info",
      message: `How are you getting home from ${pointShortName(short.home.point.name)}?`,
      targetType: "TRANSPORT",
      connection: { from: last.id, to: "home" },
      shortfall: { direction: "home", pointName: short.home.point.name },
      ...withReady(ready?.home),
    });
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 16: Return leg after hard end date (warning)
//
// If the journey home (lib/connections.ts: the return leg as lib/home-base.ts
// defines it, plus any Connections after it) lands after the trip's hard end
// date, warn the traveller.
// ---------------------------------------------------------------------------

export function flagReturnLegAfterHardEnd(
  transports: FlagTransport[],
  hardEndDate: string | null | undefined,
  lastStopId: string | null,
  /** The Trip's Home base timezone (spec 2026-10-14) — an arrIsHome leg lands on this zone's calendar date instead of the raw UTC one. */
  homeTimezone?: string | null,
): Flag[] {
  if (!hardEndDate) return [];
  const legs = transports.map((t) => ({ ...t, depAt: toDate(t.depAt), arrAt: toDate(t.arrAt) }));
  const ret = journeyHome(legs, lastStopId).at(-1);
  if (!ret?.arrAt) return [];
  const landZone = (ret.arrIsHome && homeTimezone) || (!ret.arrIsHome && !ret.toStopId && ret.arrTimezone);
  const landISO = landZone ? instantToZonedDateISO(ret.arrAt, landZone) : formatISODate(ret.arrAt);
  if (landISO <= hardEndDate) return [];
  return [
    {
      id: "return-after-hard-end",
      severity: "warning",
      message: `Your return flight lands (${landISO}) after your hard end date (${hardEndDate}).`,
      targetType: "TRIP",
    },
  ];
}

// ---------------------------------------------------------------------------
// Planning Flags (spec 2026-10-17 R7): what they may look at
//
// Plan placements only (a Wishlist idea has neither a Stop nor a day) and
// nothing the viewer cannot see. Deliberately not `outsideHidden`: an Item of
// a visible Stop on the Changeover day it shares with a hidden Stop still
// flags. Placeholders are masked already (no hours, slot or booking), so the
// id filter is a second line of defence.
// ---------------------------------------------------------------------------

function planningSubjects(
  items: FlagItem[],
  accommodations: FlagAccommodation[],
  hiddenStops: ReadonlySet<string>,
  hiddenItemIds: readonly string[] | undefined,
): { items: FlagItem[]; accommodations: FlagAccommodation[] } {
  const hiddenItems = new Set(hiddenItemIds ?? []);
  return {
    items: items.filter(
      (i) => (i.stopId || i.date) && !hiddenItems.has(i.id) && !(i.stopId && hiddenStops.has(i.stopId)),
    ),
    accommodations: accommodations.filter((a) => !hiddenStops.has(a.stopId)),
  };
}

function itemTitle(item: FlagItem): string | null {
  return item.title?.trim() || null;
}

function itemTarget(item: FlagItem): Pick<Flag, "targetType" | "targetId" | "date" | "stopId"> {
  return {
    targetType: "ITEM",
    targetId: item.id,
    ...(item.date ? { date: item.date } : {}),
    ...(item.stopId ? { stopId: item.stopId } : {}),
  };
}

function itemFlag(item: FlagItem, id: string, severity: FlagSeverity, message: string): Flag {
  return { id, severity, message, ...itemTarget(item) };
}

// ---------------------------------------------------------------------------
// Rule 17: Closed that day (warning)
//
// The Item's day is closed by its Opening hours: a closed date, the governing
// season's weekday, or the usual week's. Silent when the hours, the weekday
// or the date is not known (hoursOn returns null).
// ---------------------------------------------------------------------------

const WEEKDAYS_PLURAL = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const;

function closedMessage(name: string, date: string, day: DayHours): string {
  if (day.by === "closed-date") return `${name} is closed on ${formatDayLabel(date)}.`;
  const weekdays = WEEKDAYS_PLURAL[parseISODate(date).getUTCDay()];
  if (day.by === "season") {
    return day.seasonLabel
      ? `${name} is closed on ${weekdays} (${day.seasonLabel}).`
      : `${name} is closed on ${weekdays} at that time of year.`;
  }
  return `${name} is closed on ${weekdays}.`;
}

export function flagClosedOnDay(items: FlagItem[]): Flag[] {
  const flags: Flag[] = [];
  for (const item of items) {
    if (!item.date || item.businessStatus === "CLOSED_PERMANENTLY") continue;
    const day = hoursOn(item.openingHours, item.date);
    if (!day?.closed) continue;
    const name = itemTitle(item) ?? "This thing to do";
    flags.push(itemFlag(item, `item-closed-${item.id}`, "warning", closedMessage(name, item.date, day)));
  }
  return flags;
}

export function flagClosedVenue(items: FlagItem[]): Flag[] {
  const flags: Flag[] = [];
  for (const item of items) {
    if (!item.date) continue;
    const name = itemTitle(item) ?? "This thing to do";
    if (item.businessStatus === "CLOSED_PERMANENTLY") {
      flags.push(itemFlag(item, `item-closed-for-good-${item.id}`, "warning", `${name} has closed for good. Find a replacement.`));
    } else if (item.businessStatus === "CLOSED_TEMPORARILY") {
      const checked = item.statusCheckedAt ? new Date(item.statusCheckedAt) : null;
      const when = checked ? `when last checked on ${formatDayLabel(formatISODate(checked))}` : "when last checked";
      flags.push(
        itemFlag(item, `item-closed-temporarily-${item.id}`, "info", `${name} was temporarily closed ${when}. Check it reopens before ${formatDayLabel(item.date)}.`),
      );
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rules 18–19: Before opening / After closing (warnings)
//
// Read in the Stop's local time on the Item's day. The governing span is the
// first that has not closed by the Item's start:
//   - start before it opens            → Before opening ("opens"/"reopens at")
//   - no span left (start ≥ last close) → After closing ("this starts …")
//   - an end after its close            → After closing ("this ends …")
//   - no end, start within CLOSING_SOON_MIN of its close → After closing
// An end at or before the start runs into the next day: no end check.
// A closed day is Closed that day's job; an unknown day stays silent.
// ---------------------------------------------------------------------------

export const CLOSING_SOON_MIN = 30;

const clock = (hhmm: string) => (hhmm === "24:00" ? "midnight" : hhmm);

export function flagOutsideOpeningHours(items: FlagItem[]): Flag[] {
  const flags: Flag[] = [];
  for (const item of items) {
    if (!item.date || !item.startTime || item.businessStatus === "CLOSED_PERMANENTLY") continue;
    const day = hoursOn(item.openingHours, item.date);
    if (!day || day.closed || day.spans.length === 0) continue;
    const name = itemTitle(item) ?? "This thing to do";
    const start = hhmmToMin(item.startTime);
    const end = item.endTime ? hhmmToMin(item.endTime) : null;
    const spans = day.spans.map(([open, close]) => ({ open, close, openMin: hhmmToMin(open), closeMin: hhmmToMin(close) }));
    const at = spans.findIndex((s) => s.closeMin > start);
    if (at === -1) {
      const last = spans[spans.length - 1];
      flags.push(itemFlag(item, `item-after-close-${item.id}`, "warning", `${name} closes at ${clock(last.close)}; this starts ${item.startTime}.`));
      continue;
    }
    const span = spans[at];
    if (start < span.openMin) {
      const verb = at === 0 ? "opens" : "reopens";
      flags.push(itemFlag(item, `item-before-open-${item.id}`, "warning", `${name} ${verb} at ${span.open}; this starts ${item.startTime}.`));
    }
    if (end !== null) {
      if (end > start && end > span.closeMin) {
        flags.push(itemFlag(item, `item-after-close-${item.id}`, "warning", `${name} closes at ${clock(span.close)}; this ends ${item.endTime}.`));
      }
    } else if (start >= span.openMin && span.closeMin - start <= CLOSING_SOON_MIN) {
      const left = span.closeMin - start;
      flags.push(itemFlag(item, `item-after-close-${item.id}`, "warning", `${name} closes at ${clock(span.close)}, ${left} minute${left === 1 ? "" : "s"} after this starts.`));
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 20: Late for the slot (warning)
//
// The Item starts after its slot less the arrive-by margin (the same
// "be there" time the Item form defaults the start to, clamped at 00:00).
// Covers a start the Traveller moved, or a slot changed after the start was
// defaulted (spec 2026-10-17, Branch 1 as built, C.2).
// ---------------------------------------------------------------------------

export function flagLateForSlot(items: FlagItem[]): Flag[] {
  const flags: Flag[] = [];
  for (const item of items) {
    if (!item.startTime || !item.slotTime) continue;
    const beThere = defaultStartFromSlot(item.slotTime, item.arriveByMinutes);
    if (!beThere || hhmmToMin(item.startTime) <= hhmmToMin(beThere)) continue;
    const name = itemTitle(item) ?? "This thing to do";
    const message = item.arriveByMinutes
      ? `${name} starts ${item.startTime}, but the ${item.slotTime} slot needs you there by ${beThere}.`
      : `${name} starts ${item.startTime}, after its ${item.slotTime} slot.`;
    flags.push(itemFlag(item, `item-late-slot-${item.id}`, "warning", message));
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 21: Book by soon (info) / Overdue (warning)
//
// An Item, leg or stay still To book with a book-by date: overdue once the
// date has passed (Trip-local today), soon within BOOK_BY_SOON_DAYS.
// Nothing once the thing itself has happened (its day is past).
// ---------------------------------------------------------------------------

export const BOOK_BY_SOON_DAYS = 7;

export interface BookingContext {
  today: string;
  stops: FlagStop[];
  stopNames?: ReadonlyMap<string, string>;
  home?: HomeBase | null;
  homeTimezone?: string | null;
}

interface BookingSubjectRow {
  id: string;
  /** Named mid-sentence: an Item's title, a stay's name, "the train from Paris to Rome". */
  label: string;
  bookingState?: string | null;
  bookBy?: string | null;
  /** When it happens: an Item's day, a leg's local departure day, a check-in. */
  when: string | null;
  target: Pick<Flag, "targetType" | "targetId" | "date" | "stopId">;
}

const MODE_NOUN: Record<string, string> = { FLIGHT: "flight", TRAIN: "train", BUS: "bus", CAR: "drive", FERRY: "ferry", WALK: "walk", OTHER: "transport" };

function legLabel(t: FlagTransport, names: ReadonlyMap<string, string>, home: HomeBase | null | undefined): string {
  const end = (isHome: boolean | null | undefined, stopId: string | null | undefined) =>
    isHome ? (home?.name ?? null) : stopId ? (names.get(stopId) ?? null) : null;
  const from = end(t.depIsHome, t.fromStopId);
  const to = end(t.arrIsHome, t.toStopId);
  return `the ${MODE_NOUN[t.mode] ?? "transport"}${from ? ` from ${from}` : ""}${to ? ` to ${to}` : ""}`;
}

/** A leg's departure day in its own zone: the Home base's for a Home end, else its Stop's (lib/desktop-home-loader.ts reads it the same way). */
function legDepartureDay(t: FlagTransport, stopById: Map<string, FlagStop>, homeTimezone: string | null | undefined): string | null {
  const dep = toDate(t.depAt);
  if (!dep) return null;
  const from = t.fromStopId ? stopById.get(t.fromStopId) : undefined;
  const to = t.toStopId ? stopById.get(t.toStopId) : undefined;
  return instantToZonedDateISO(dep, (t.depIsHome && homeTimezone) || from?.timezone || t.depTimezone || to?.timezone || t.arrTimezone || "UTC");
}

function bookingSubjects(
  items: FlagItem[],
  transports: FlagTransport[],
  accommodations: FlagAccommodation[],
  ctx: BookingContext,
): BookingSubjectRow[] {
  const stopById = new Map(ctx.stops.map((s) => [s.id, s]));
  const names = ctx.stopNames ?? new Map(ctx.stops.map((s) => [s.id, s.name]));
  return [
    ...items.map((i) => ({
      id: i.id, label: itemTitle(i) ?? "a thing to do", bookingState: i.bookingState, bookBy: i.bookBy,
      when: i.date ?? null, target: itemTarget(i),
    })),
    ...transports.map((t) => {
      const stopId = t.fromStopId ?? t.toStopId;
      return {
        id: t.id, label: legLabel(t, names, ctx.home), bookingState: t.bookingState, bookBy: t.bookBy,
        when: legDepartureDay(t, stopById, ctx.homeTimezone),
        target: { targetType: "TRANSPORT" as const, targetId: t.id, ...(stopId ? { stopId } : {}) },
      };
    }),
    ...accommodations.map((a) => ({
      id: a.id, label: a.name, bookingState: a.bookingState, bookBy: a.bookBy, when: a.checkIn,
      target: { targetType: "ACCOMMODATION" as const, targetId: a.id, stopId: a.stopId },
    })),
  ];
}

export function flagBookByDates(
  input: { items: FlagItem[]; transports: FlagTransport[]; accommodations: FlagAccommodation[] } & BookingContext,
): Flag[] {
  const flags: Flag[] = [];
  for (const s of bookingSubjects(input.items, input.transports, input.accommodations, input)) {
    const bookBy = activeBookBy(s.bookingState, s.bookBy);
    if (!bookBy) continue;
    if (s.when && s.when < input.today) continue; // it has happened: nothing left to book
    const day = formatDayLabel(bookBy);
    const n = daysBetween(input.today, bookBy);
    if (n < 0) {
      flags.push({ id: `book-by-overdue-${s.id}`, severity: "warning", message: `Book ${s.label} now: its book-by date (${day}) has passed.`, ...s.target });
    } else if (n <= BOOK_BY_SOON_DAYS) {
      const message =
        n === 0
          ? `Book ${s.label} today: it's the book-by date.`
          : `Book ${s.label} by ${n === 1 ? `tomorrow (${day})` : `${day}, in ${n} days`}.`;
      flags.push({ id: `book-by-soon-${s.id}`, severity: "info", message, ...s.target });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Rule 22: Still to book close to the day (info)
//
// A leg or stay still To book with no book-by date (a dated one is Rule 21's)
// whose own day (local departure, check-in) is within
// STILL_TO_BOOK_WITHIN_DAYS of today. Items are not included (spec R7: "a To
// book leg or stay"); a leg with no departure time stays silent (the
// unbooked-transport nudge covers it).
// ---------------------------------------------------------------------------

export const STILL_TO_BOOK_WITHIN_DAYS = 14;

const dayFromToday = (n: number, date: string) =>
  n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days (${formatDayLabel(date)})`;

export function flagStillToBookSoon(
  input: { transports: FlagTransport[]; accommodations: FlagAccommodation[] } & BookingContext,
): Flag[] {
  const flags: Flag[] = [];
  for (const s of bookingSubjects([], input.transports, input.accommodations, input)) {
    if (s.bookingState !== "TO_BOOK" || activeBookBy(s.bookingState, s.bookBy) || !s.when) continue;
    const n = daysBetween(input.today, s.when);
    if (n < 0 || n > STILL_TO_BOOK_WITHIN_DAYS) continue;
    const when = dayFromToday(n, s.when);
    const message =
      s.target.targetType === "TRANSPORT"
        ? `${s.label.charAt(0).toUpperCase()}${s.label.slice(1)} is still to book and leaves ${when}.`
        : `${s.label} is still to book and you check in ${when}.`;
    flags.push({ id: `still-to-book-${s.id}`, severity: "info", message, ...s.target });
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Main: detectFlags
// ---------------------------------------------------------------------------

/**
 * Run all flag rules against the given trip data and return all detected flags.
 *
 * Rules applied (in order):
 *   1. Stop without accommodation (warning)
 *   2. Empty day (info)
 *   3. Transport date mismatch (warning)
 *   4. Very short stay (info)
 *   5. Route backtracking (info)
 *   6. Item time overlap (warning)
 *   7. Packed day (info)
 *   8. Rough stops (info)
 *   9. Geographic spread day (info)
 *   10. Long driving day (warning)
 *   11. Trip deadline — return leg or hard end date (warning/info)
 *   12. Tight / impossible connections (warning/info)
 *   13. Missing connection between consecutive stops (info)
 *   17. Closed that day (warning)
 *   18–19. Before opening / After closing (warning)
 *   20. Late for the slot (warning)
 *   21. Book by soon (info) / Overdue (warning)
 *   22. Still to book close to the day (info)
 */
export function detectFlags({
  stops,
  transports,
  accommodations,
  items: allItems,
  tripStart,
  tripEnd,
  roughStopCount,
  projectedEnd,
  hardEndDate,
  deadline,
  drivingWindingFactor,
  drivingAvgSpeedKph,
  home,
  homeTimezone,
  roundTrip,
  homeFirstStop,
  homeLastStop,
  hiddenStopIds,
  hiddenItemIds,
  today,
  stopNames,
  travel,
  travelStops,
  homePoint,
  hopModes,
  readyLegs,
}: DetectFlagsInput): Flag[] {
  const items = allItems.filter(countsTowardDay);
  const planned = items.filter((i) => !i.unplanned);
  const hidden = new Set(hiddenStopIds ?? []);
  const hiddenStops = stops.filter((s) => hidden.has(s.id));
  const insideVisible = stops.filter((s) => !hidden.has(s.id));
  const onHiddenDay = (f: Flag) =>
    f.date !== undefined && hiddenStops.some((s) => s.arriveDate <= f.date! && f.date! <= s.departDate);
  const outsideHidden = (flags: Flag[]) => (hiddenStops.length === 0 ? flags : flags.filter((f) => !onHiddenDay(f)));
  const planning = planningSubjects(planned, accommodations, hidden, hiddenItemIds);
  // Same last-Stop derivation flagMissingHomeConnection uses: the caller-supplied
  // override (all stops, dated + rough) when given, else the last of the
  // supplied `stops` by sortOrder.
  const lastStopId =
    homeLastStop?.id ??
    (stops.length > 0 ? [...stops].sort((a, b) => a.sortOrder - b.sortOrder)[stops.length - 1].id : null);
  const effectiveDeadline: TripDeadline | null =
    deadline !== undefined ? deadline : hardEndDate ? { kind: "hard-end", date: hardEndDate } : null;
  const travelOpts: TravelOpts = {
    windingFactor: drivingWindingFactor ?? 1.5,
    avgSpeedKph: drivingAvgSpeedKph ?? 80,
    lookup: travel,
    travelStops: travelStops ?? stops,
    hopModes,
  };
  const flags = [
    ...flagStopsWithoutAccommodation(insideVisible, accommodations),
    ...outsideHidden(flagEmptyDays(stops, transports, accommodations, items, tripStart, tripEnd, homeTimezone, today)),
    ...flagTransportDateMismatches(stops, transports),
    ...flagVeryShortStays(stops),
    ...flagRouteBacktracking(stops),
    ...outsideHidden(flagItemTimeOverlaps(planned)),
    ...outsideHidden(flagPackedDays(planned)),
    ...flagRoughStops(roughStopCount ?? 0),
    ...outsideHidden(flagSpreadDays(planned)),
    ...outsideHidden(flagTightConnections(items, transports, travelOpts)),
    ...outsideHidden(flagDrivesShorterThanTimes(stops, transports, { ...travelOpts, home, homePoint: homePoint ?? null, homeTimezone, stopNames })),
    ...flagLongDrivingDays(stops, transports, { ...travelOpts, home: homePoint ?? null, homeTimezone }),
    ...flagHardEndDate(projectedEnd, effectiveDeadline),
    ...flagMissingConnections(stops, transports),
    ...flagAccommodationCoverageGaps(insideVisible, accommodations, today),
    ...flagMissingHomeConnection(stops, transports, home ?? null, roundTrip ?? true, {
      firstStop: homeFirstStop ?? null,
      lastStop: homeLastStop ?? null,
    }, readyLegs),
    // ADR 0068: while the return leg IS the deadline this would compare the leg with itself.
    ...(effectiveDeadline?.kind === "return-leg" ? [] : flagReturnLegAfterHardEnd(transports, hardEndDate, lastStopId, homeTimezone)),
    // Spec 2026-10-17 R7: the planning Flags, on what the viewer can see.
    ...flagClosedOnDay(planning.items),
    ...flagClosedVenue(planning.items),
    ...flagOutsideOpeningHours(planning.items),
    ...flagLateForSlot(planning.items),
    ...(today
      ? flagBookByDates({ items: planning.items, transports, accommodations: planning.accommodations, today, stops, stopNames, home, homeTimezone })
      : []),
    ...(today
      ? flagStillToBookSoon({ transports, accommodations: planning.accommodations, today, stops, stopNames, home, homeTimezone })
      : []),
    ];
  return dropWhollyPast(flags, { today, tripEnd, stops, transports, homeTimezone });
}
