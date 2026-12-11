/**
 * `get_flags`'s loader (spec 2026-10-09, Task 10), split in two so a caller
 * that already has its own rows never pays for a second set of queries:
 *
 * - `flagsFromRows` — PURE. The Summary page's own `detectFlags` input
 *   assembly (app/(app)/trips/[tripId]/summary/page.tsx), extracted verbatim
 *   so the page and `get_flags` can never drift apart. Takes rows (and a
 *   `TripProjection`) the caller already has; does no I/O of its own.
 * - `loadFlags` — does its own Prisma queries (real plan only) and its own
 *   `getTripProjection` round trip, then calls `flagsFromRows`. For a caller
 *   with no existing read to reuse (the Claude connection's `get_flags`
 *   tool).
 *
 * The Summary page does NOT call `loadFlags` — it computes the projection
 * from Stops/Transports it already fetched in one wave (spec 2026-10-06 §C,
 * pinned by its own "reads Stops once ... not with a second round of reads"
 * test) and passes that `TripProjection` straight to `flagsFromRows`, so
 * `getTripProjection` still never runs on that page. `loadFlags` is for a
 * caller that has no such existing read to reuse.
 *
 * A date-less trip has no day window that `detectFlags` can reason about, so
 * `loadFlags` returns `[]` for one — same as `loadHomePlanningData`'s
 * Sketching branch (lib/desktop-home-loader.ts).
 */
import { cache } from "react";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { planScope, type PlanId } from "@/lib/plan-scope";
import { getTripProjection } from "@/lib/trip-projection-reads";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import type { TripProjection } from "@/lib/trip-projection";
import { tripHomeBase } from "@/lib/home-base";
import { tripTodayISO } from "@/lib/trip-today";
import { withOpeningHours } from "@/lib/opening-hours-stored";
import { loadHopModes } from "@/lib/hop-modes";
import { ITEM_HOP_ORDER, homePointOf, type HopModeChoice, type TravelLookup } from "@/lib/travel-times/hops";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { applyMarkedFine, type MarkedFineRow, type MarkedFineSplit } from "@/lib/flag-dismissals";
import { loadReadyLegs } from "@/lib/home-journey-loader";
import { journeyLegs, type ReadyLegs } from "@/lib/home-journey";
import {
  detectFlags,
  type Flag,
  type FlagStop,
  type FlagTransport,
  type FlagAccommodation,
  type FlagItem,
} from "@/lib/flags";

// ---------------------------------------------------------------------------
// Pure assembler
// ---------------------------------------------------------------------------

interface RawAllStopRow {
  id: string;
  name: string;
  lat?: number | null;
  lng?: number | null;
  timezone?: string | null;
  countryCode?: string | null;
  arriveDate: string | null;
  departDate: string | null;
  sortOrder: number;
  /** Rough duration while dateless, or the dated Stop's own override (ADR 0038); optional — only `loadFlagRows`' own select guarantees it. */
  nights?: number | null;
  /** Dates fixed by a real booking/event; ripple never moves it; optional — see `nights` above. */
  pinned?: boolean;
  localTravelMode?: string | null;
}

export interface FlagsAssemblyInput {
  trip: {
    drivingWindingFactor: number;
    drivingAvgSpeedKph: number;
    homeName: string | null;
    homeLat: number | null;
    homeLng: number | null;
    homeAddressLat?: number | null;
    homeAddressLng?: number | null;
    homeCountryCode: string | null;
    /** The Trip's Home base IANA timezone (spec 2026-10-14) — a Home-flagged transport end reads its calendar date in this zone. */
    homeTimezone?: string | null;
    roundTrip: boolean | null;
  };
  /** ALL Stops of the plan — dated and rough together, any order. */
  allStops: RawAllStopRow[];
  transports: FlagTransport[];
  accommodations: FlagAccommodation[];
  items: FlagItem[];
  tripStart: string; // YYYY-MM-DD
  tripEnd: string; // YYYY-MM-DD
  projection: TripProjection;
  /** Surprise Stops hidden from the viewer: no Flag about their inside (lib/flags.ts). */
  hiddenStopIds?: readonly string[];
  /** Items hidden from the viewer by a Surprise (placeholders included): no planning Flag names them (spec 2026-10-17 R7). */
  hiddenItemIds?: readonly string[];
  /**
   * The Trip's own today (lib/trip-today.ts tripTodayISO): the book-by and
   * still-to-book Flags count from it. Required, so no caller can forget it
   * and silently drop those Flags (TB-01).
   */
  today: string;
  /** Stored Travel times for these rows (lib/travel-times/read.ts loadTravelLookupFor). Required; an empty Map estimates every hop. */
  travel: TravelLookup;
  /** Hop modes Travellers chose (lib/hop-modes.ts). Omitted: every hop resolves automatically. */
  hopModes?: ReadonlyMap<string, HopModeChoice>;
  /** The Trip's Marked fine rows (lib/flag-dismissals-read.ts). Required, so no surface counts a Flag another hides. */
  markedFine: readonly MarkedFineRow[];
  /** The missing legs out and home, filled in (readyLegsFor). Omitted: the missing-home Flags carry none. */
  readyLegs?: ReadyLegs;
}

/**
 * Assemble `detectFlags`'s input from raw (Prisma-shaped) rows and an
 * already-computed `TripProjection`, and run it. No I/O — callers that
 * already hold these rows (the Summary page) call this directly; `loadFlags`
 * below is for a caller that doesn't. It reads no clock: the caller passes
 * the Trip's today.
 */
export function flagsFromRows(input: FlagsAssemblyInput): Flag[] {
  return splitFlagsFromRows(input).shown;
}

// First/last stop by sortOrder across ALL stops (dated + rough) — the
// home-connection flag needs this, matching phase-planning's nudges.
function homeEndStops(allStops: readonly RawAllStopRow[]) {
  const sorted = [...allStops.filter((s) => s.arriveDate !== null), ...allStops.filter((s) => s.arriveDate === null)]
    .map((s) => ({ id: s.id, name: s.name, sortOrder: s.sortOrder ?? 0 }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return { first: sorted[0] ?? null, last: sorted[sorted.length - 1] ?? null };
}

/** The ready legs for the same journey out and home the missing-home Flags check. Traveller-only: it routes to the Home address. */
export function readyLegsFor(
  trip: FlagsAssemblyInput["trip"],
  allStops: readonly RawAllStopRow[],
  transports: readonly FlagTransport[],
): Promise<ReadyLegs> {
  const { first, last } = homeEndStops(allStops);
  const stopCountry = new Map(allStops.map((s) => [s.id, s.countryCode ?? null]));
  const legs = journeyLegs(transports.map((t) => ({ ...t, arrCountryCode: t.arrCountryCode ?? (t.toStopId ? stopCountry.get(t.toStopId) : null) ?? null })));
  return loadReadyLegs({ trip, firstStopId: first?.id ?? null, lastStopId: last?.id ?? null, legs });
}

function splitFlagsFromRows({
  trip,
  allStops,
  transports,
  accommodations,
  items,
  tripStart,
  tripEnd,
  projection,
  hiddenStopIds,
  hiddenItemIds,
  today,
  travel,
  hopModes,
  markedFine,
  readyLegs,
}: FlagsAssemblyInput): MarkedFineSplit {
  const stops = allStops.filter((s) => s.arriveDate !== null);
  const roughStops = allStops.filter((s) => s.arriveDate === null);
  const { first: homeFirstStop, last: homeLastStop } = homeEndStops(allStops);

  const flags = detectFlags({
    stops: stops as FlagStop[],
    transports,
    accommodations,
    items,
    tripStart,
    tripEnd,
    roughStopCount: roughStops.length,
    projectedEnd: projection.projectedEnd,
    hardEndDate: projection.hardEndDate,
    deadline: projection.deadline,
    drivingWindingFactor: trip.drivingWindingFactor,
    drivingAvgSpeedKph: trip.drivingAvgSpeedKph,
    home: tripHomeBase(trip),
    homeTimezone: trip.homeTimezone,
    roundTrip: trip.roundTrip ?? undefined,
    homeFirstStop,
    homeLastStop,
    hiddenStopIds,
    hiddenItemIds,
    today,
    stopNames: new Map(allStops.map((s) => [s.id, s.name])),
    travel,
    travelStops: allStops,
    homePoint: homePointOf(trip),
    hopModes,
    readyLegs,
  });
  return applyMarkedFine(flags, markedFine);
}

// ---------------------------------------------------------------------------
// Row loader — one read of the Flag ingredients, shared by every caller
// ---------------------------------------------------------------------------

/** The Trip fields every `detectFlags` caller needs (TB-01: all ten, every time). */
const FLAG_TRIP_SELECT = {
  startDate: true,
  endDate: true,
  drivingWindingFactor: true,
  drivingAvgSpeedKph: true,
  homeName: true,
  homeLat: true,
  homeLng: true,
  homeAddressLat: true,
  homeAddressLng: true,
  homeCountryCode: true,
  homeTimezone: true,
  roundTrip: true,
} as const;

const FLAG_STOP_SELECT = {
  id: true,
  name: true,
  lat: true,
  lng: true,
  timezone: true,
  countryCode: true,
  arriveDate: true,
  departDate: true,
  sortOrder: true,
  nights: true,
  pinned: true,
  localTravelMode: true,
} as const;

const FLAG_TRANSPORT_SELECT = {
  id: true,
  fromStopId: true,
  toStopId: true,
  depAt: true,
  arrAt: true,
  mode: true,
  depIsHome: true,
  arrIsHome: true,
  depPlace: true,
  arrPlace: true,
  depPlaceId: true,
  arrPlaceId: true,
  depLat: true,
  depLng: true,
  arrLat: true,
  arrLng: true,
  depTimezone: true,
  arrTimezone: true,
  depCountryCode: true,
  arrCountryCode: true,
  bookingState: true,
  bookBy: true,
} as const;

const FLAG_ACCOMMODATION_SELECT = {
  id: true,
  stopId: true,
  checkIn: true,
  checkOut: true,
  name: true,
  bookingState: true,
  bookBy: true,
} as const;

const FLAG_ITEM_SELECT = {
  id: true,
  skipped: true,
  stopId: true,
  category: true,
  date: true,
  startTime: true,
  endTime: true,
  sortOrder: true,
  lat: true,
  lng: true,
  endLat: true,
  endLng: true,
  title: true,
  openingHours: true,
  slotTime: true,
  arriveByMinutes: true,
  bookingState: true,
  bookBy: true,
  businessStatus: true,
  statusCheckedAt: true,
} as const;

export type FlagRows = {
  trip: FlagsAssemblyInput["trip"] & { startDate: string | null; endDate: string | null };
  allStops: RawAllStopRow[];
  transports: FlagTransport[];
  accommodations: FlagAccommodation[];
  items: FlagItem[];
  /** Surprise Stops hidden from the viewer: no Flag about their inside (lib/flags.ts). */
  hiddenStopIds: readonly string[];
  /** Items hidden from the viewer by a Surprise (lib/surprise-visibility.ts hiddenItemIds). */
  hiddenItemIds: readonly string[];
  /** The Trip's own today, from this Plan's Stops (lib/trip-today.ts). */
  today: string;
  /** Stored Travel times for exactly the hops these rows make (lib/travel-times/read.ts). */
  travel: TravelLookup;
  hopModes?: ReadonlyMap<string, HopModeChoice>;
  markedFine: MarkedFineRow[];
};

/**
 * Read a Plan's Flag ingredients — the Trip's Home/driving fields and all
 * four plan collections — in one `Promise.all`, through the viewer's
 * Surprise visibility fragments. `null` when the trip has no dates yet
 * (same as `loadHomePlanningData`'s Sketching branch): there is no day
 * window for `detectFlags` to reason about, so there's nothing to read.
 *
 * Does NOT call `requireTripAccess` — every caller already has (or is) the
 * access check for its own page/action.
 * `viewerId` null reads as a Share link does (every live Surprise hidden):
 * the Review's restated Flags, as everyone on the Trip sees them (spec
 * 2026-10-17 R8/R9, lib/review/input.ts).
 */
export function loadFlagRows(tripId: string, viewerId: string | null, plan?: PlanId): Promise<FlagRows | null> {
  return readFlagRows(tripId, viewerId, plan ?? null);
}

const readFlagRows = cache(loadFlagRowsUncached);

async function loadFlagRowsUncached(tripId: string, viewerId: string | null, plan?: PlanId): Promise<FlagRows | null> {
  const trip = await db.trip.findUnique({ where: { id: tripId }, select: FLAG_TRIP_SELECT });
  if (!trip?.startDate || !trip.endDate) return null;

  const v = await loadSurpriseVisibility(tripId, viewerId);

  const [allStops, transports, accommodations, items, markedFine, hopModes] = await Promise.all([
    db.stop.findMany({
      where: { tripId, ...planScope(plan) },
      orderBy: { sortOrder: "asc" },
      select: FLAG_STOP_SELECT,
    }),
    db.transport.findMany({
      where: { tripId, ...planScope(plan) },
      orderBy: { sortOrder: "asc" },
      select: FLAG_TRANSPORT_SELECT,
    }),
    db.accommodation.findMany({
      where: { tripId, ...planScope(plan), ...v.where.accommodation },
      select: FLAG_ACCOMMODATION_SELECT,
    }),
    db.item.findMany({
      where: { tripId, ...planScope(plan), ...v.where.item },
      orderBy: [...ITEM_HOP_ORDER],
      select: FLAG_ITEM_SELECT,
    }),
    loadMarkedFineRows(tripId),
    loadHopModes(tripId),
  ]);

  // A hidden root Item still holds its slot (CONTEXT.md Surprise: the
  // surprised Traveller sees it from outside), so its placeholder counts here
  // exactly as readPlan's mergePlanItems counts it on Summary — masked to the
  // Flag fields, no title/category/location. Visibility spans every Fork, so
  // only this Plan's placeholders belong.
  const placeholders = v.placeholderItems
    .filter((p) => p.forkId === (plan ?? null))
    .map((p) => ({
      id: p.id,
      stopId: p.stopId,
      category: p.category,
      date: p.date,
      startTime: p.startTime,
      endTime: p.endTime,
      sortOrder: p.sortOrder,
      lat: null,
      lng: null,
      endLat: null,
      endLng: null,
    }));
  const travel = await loadTravelLookupFor({ items, stops: allStops, transports, home: homePointOf(trip), hopModes }, new Date(), { polyline: false });

  return {
    trip,
    allStops,
    transports: transports as FlagTransport[],
    accommodations: accommodations as FlagAccommodation[],
    // Opening hours are parsed once, here at the row edge (Branch 1 D.11),
    // and only for a placed row (a Stop or a date): no Flag reads a Wishlist
    // idea's hours, so the badge's hot path never parses them (M7).
    items: [...items.map((i) => (i.stopId || i.date ? withOpeningHours(i) : { ...i, openingHours: null })), ...placeholders] as FlagItem[],
    hiddenStopIds: v.hiddenStopIds,
    hiddenItemIds: v.hiddenItemIds,
    today: tripTodayISO(allStops, trip.homeTimezone),
    travel,
    hopModes,
    markedFine,
  };
}

/** `flagsFromRows`, fed straight from `loadFlagRows`'s rows and a `TripProjection`. */
export function flagsForRows(rows: FlagRows, projection: TripProjection, readyLegs?: ReadyLegs): Flag[] {
  return splitFlagsForRows(rows, projection, readyLegs).shown;
}

function splitFlagsForRows(rows: FlagRows, projection: TripProjection, readyLegs?: ReadyLegs): MarkedFineSplit {
  return splitFlagsFromRows({
    trip: rows.trip,
    allStops: rows.allStops,
    transports: rows.transports,
    accommodations: rows.accommodations,
    items: rows.items,
    tripStart: rows.trip.startDate!,
    tripEnd: rows.trip.endDate!,
    projection,
    hiddenStopIds: rows.hiddenStopIds,
    hiddenItemIds: rows.hiddenItemIds,
    today: rows.today,
    travel: rows.travel,
    hopModes: rows.hopModes,
    markedFine: rows.markedFine,
    readyLegs,
  });
}

// ---------------------------------------------------------------------------
// Thin, self-contained loader (get_flags)
// ---------------------------------------------------------------------------

/**
 * Load a Trip's Flags from just a `tripId`: its own access check, its own
 * `loadFlagRows` read, its own `getTripProjection` round trip, real plan
 * only. The Summary page does NOT call this — see the file doc comment
 * above.
 *
 * Surprise (ADR 0051): `viewerId` is the Traveller asking (the acting
 * Traveller, for a Claude connection). Accommodations and Items are read
 * through their visibility fragments, as the Summary page reads them, so
 * nothing inside a Surprise hidden from them is read or named.
 */
export async function loadFlags(tripId: string, viewerId: string): Promise<MarkedFineSplit> {
  await requireTripAccess(tripId);

  // One wave (spec 2026-10-06 §C): the row read and the projection don't
  // depend on each other, so they go out together; the projection is simply
  // discarded below when the trip turns out to have no dates.
  const [rows, projection] = await Promise.all([loadFlagRows(tripId, viewerId), getTripProjection(tripId)]);
  if (!rows) return { shown: [], markedFine: [] };

  return splitFlagsForRows(rows, projection, await readyLegsFor(rows.trip, rows.allStops, rows.transports));
}
