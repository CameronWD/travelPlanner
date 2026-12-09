/**
 * Pure compare-metrics engine for the Fork / What-If Plans feature.
 *
 * PURE — no Prisma, no React, no network calls. Fully unit-testable.
 *
 * Computes a summary of key metrics for one plan variant and diffs two
 * PlanMetrics objects to produce deltas for the Compare view.
 */

import { computeProjectedEnd, HARD_END_APPROACHING_NIGHTS, type ProjectionStop } from "@/lib/firm-up";
import {
  detectFlags,
  type FlagStop,
  type FlagTransport,
  type FlagAccommodation,
  type FlagItem,
} from "@/lib/flags";
import {
  applyFxRatesToCosts,
  buildBudget,
  type RawCostInput,
  type ExchangeRateInput,
  type BudgetStop,
  type BudgetItem,
  type BudgetAccommodation,
  type BudgetTransport,
} from "@/lib/money/budget";
import type { OpeningHours } from "@/lib/opening-hours";
import { daysBetween, nightsBetween } from "@/lib/dates";
import { resolveTripDeadline } from "@/lib/trip-deadline";
import { tripHomeBase } from "@/lib/home-base";
import { applyMarkedFine, type MarkedFineRow } from "@/lib/flag-dismissals";
import { routedLegs, hopStopsById, homePointOf, resolveLegTravel, toPlanTransport, type HopModeChoice, type TravelLookup } from "@/lib/travel-times/hops";
import { drivingMinutes as legDrivingMinutes } from "@/lib/travel-times/drive-fit";

// ---------------------------------------------------------------------------
// Input shapes
// ---------------------------------------------------------------------------

interface CompareStop {
  id: string;
  name: string;
  country: string | null;
  nights: number | null;
  sortOrder: number;
  arriveDate: string | null;
  departDate: string | null;
  pinned: boolean;
  lat: number | null;
  lng: number | null;
  timezone: string | null;
  localTravelMode?: string | null;
}

interface CompareTransport {
  id: string;
  mode: string;
  fromStopId: string | null;
  toStopId: string | null;
  depAt: string | null;
  arrAt: string | null;
  depIsHome?: boolean | null;
  arrIsHome?: boolean | null;
  depLat?: number | null;
  depLng?: number | null;
  arrLat?: number | null;
  arrLng?: number | null;
  depTimezone?: string | null;
  arrTimezone?: string | null;
  bookingState?: string | null;
  bookBy?: string | null;
}

interface CompareAccommodation {
  id: string;
  stopId: string;
  name: string;
  checkIn: string;
  checkOut: string;
  bookingState?: string | null;
  bookBy?: string | null;
}

interface CompareItem {
  id: string;
  stopId: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  sortOrder?: number;
  lat: number | null;
  lng: number | null;
  endLat?: number | null;
  endLng?: number | null;
  category: string;
  /** Spec 2026-10-17 R7: what the planning Flags read (Plan rows carry them; lib/plan-reads.ts). */
  title?: string | null;
  openingHours?: OpeningHours | null;
  slotTime?: string | null;
  arriveByMinutes?: number | null;
  bookingState?: string | null;
  bookBy?: string | null;
  businessStatus?: string | null;
  statusCheckedAt?: Date | string | null;
  skipped?: boolean | null;
}

interface CompareTrip {
  startDate: string | null;
  hardEndDate: string | null;
  homeCurrency: string;
  drivingWindingFactor: number;
  drivingAvgSpeedKph: number;
  /** Trip.roundTrip (default true) — threaded onto the deadline as `homeward` (ADR 0068, R8). */
  roundTrip?: boolean;
  /** The Trip's Home base (lib/home-base.ts `tripHomeBase`) — feeds `detectFlags`' home-connection flags (LA-215). */
  homeName?: string | null;
  homeLat?: number | null;
  homeLng?: number | null;
  homeAddressLat?: number | null;
  homeAddressLng?: number | null;
  homeCountryCode?: string | null;
  /** The Trip's Home base IANA timezone — a Home-flagged transport end reads its calendar date in this zone. */
  homeTimezone?: string | null;
}

export interface PlanMetricsInput {
  stops: CompareStop[];
  transports: CompareTransport[];
  accommodations: CompareAccommodation[];
  items: CompareItem[];
  costs: RawCostInput[];
  trip: CompareTrip;
  exchangeRates: ExchangeRateInput[];
  /**
   * The Trip's own today, the real plan's (lib/trip-today.ts), for every
   * plan alike, so a Fork's book-by Flags count like the real plan's.
   * Omitted: those Flags stay silent.
   */
  today?: string;
  /** Stored Travel times for this plan's rows (lib/travel-times/read.ts). Required; an empty Map estimates every hop. */
  travel: TravelLookup;
  /** Hop modes Travellers chose (lib/hop-modes.ts); they only match the real plan's Items. */
  hopModes?: ReadonlyMap<string, HopModeChoice>;
  /** The Trip's Marked fine rows (lib/flag-dismissals-read.ts); like Hop modes, they only match the real plan's Items. */
  markedFine: readonly MarkedFineRow[];
}

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------

export interface PlanMetrics {
  stopCount: number;
  nightTotal: number;
  countries: string[];
  projectedEnd: string | null;
  hardEndState: "ok" | "approaching" | "over" | "none";
  budgetHomeMinor: number | null;
  flagCounts: { warning: number; info: number };
  transitMinutes: number;
  drivingMinutes: number;
  flightCount: number;
  route: { name: string; country: string | null; nights: number | null }[];
  legs: { fromName: string; toName: string; mode: string }[];
}

export interface MetricDeltas {
  stopCount: number;
  nightTotal: number;
  budgetHomeMinor: number | null;
  flagWarnings: number;
  flagInfos: number;
  transitMinutes: number;
  drivingMinutes: number;
  flightCount: number;
  /** Day-delta of projectedEnd (variant minus base); null if either is null. */
  projectedEndDays: number | null;
}

// ---------------------------------------------------------------------------
// computePlanMetrics
// ---------------------------------------------------------------------------

/**
 * Compute key metrics for one plan variant. Delegates to the canonical pure
 * engines (computeProjectedEnd, detectFlags, buildBudget, haversineKm, etc.)
 * — no logic is duplicated here.
 */
export function computePlanMetrics(input: PlanMetricsInput): PlanMetrics {
  const { stops, transports, accommodations, items, costs, trip, exchangeRates, today } = input;

  // Sort stops by sortOrder for all ordered operations
  const sortedStops = [...stops].sort((a, b) => a.sortOrder - b.sortOrder);

  // ---------------------------------------------------------------------------
  // stop/night totals and route
  // ---------------------------------------------------------------------------

  const stopCount = stops.length;
  let nightTotal = 0;
  for (const s of stops) {
    // LA-215 / TB-02: a dated real-plan Stop can have `nights: null` (its
    // nights are its dates — ADR 0038); count those from the dates rather
    // than silently treating them as 0.
    nightTotal += s.nights ?? (s.arriveDate && s.departDate ? nightsBetween(s.arriveDate, s.departDate) : 0);
  }

  // Route in sortOrder, distinct countries in first-appearance order
  const route = sortedStops.map((s) => ({
    name: s.name,
    country: s.country,
    nights: s.nights,
  }));

  const seenCountries = new Set<string>();
  const countries: string[] = [];
  for (const s of sortedStops) {
    if (s.country !== null && !seenCountries.has(s.country)) {
      seenCountries.add(s.country);
      countries.push(s.country);
    }
  }

  // ---------------------------------------------------------------------------
  // projectedEnd — delegate to computeProjectedEnd
  // ---------------------------------------------------------------------------

  const projectionStops: ProjectionStop[] = sortedStops.map((s) => ({
    id: s.id,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    nights: s.nights,
    pinned: s.pinned,
    sortOrder: s.sortOrder,
  }));

  const projectedEnd = computeProjectedEnd(projectionStops, trip.startDate);

  // ---------------------------------------------------------------------------
  // hardEndState — against this plan's own deadline (ADR 0068): a dated return
  // leg's departure, else the trip's hard end date.
  // ---------------------------------------------------------------------------

  const deadline = resolveTripDeadline({ stops, transports, hardEndDate: trip.hardEndDate, roundTrip: trip.roundTrip ?? true });
  let hardEndState: PlanMetrics["hardEndState"] = "none";
  if (deadline && projectedEnd) {
    const slack = daysBetween(projectedEnd, deadline.date); // deadline - projectedEnd, positive = slack
    // R7: a dated return leg is never "approaching" — only the hard-end
    // deadline keeps the approaching window.
    if (slack < 0) {
      hardEndState = "over";
    } else if (deadline.kind === "hard-end" && slack <= HARD_END_APPROACHING_NIGHTS) {
      hardEndState = "approaching";
    } else {
      hardEndState = "ok";
    }
  }

  // ---------------------------------------------------------------------------
  // budgetHomeMinor — via applyFxRatesToCosts + buildBudget
  // ---------------------------------------------------------------------------

  const budgetCosts = applyFxRatesToCosts({
    costs,
    exchangeRates,
    homeCurrency: trip.homeCurrency,
  });

  // Determine trip date range for buildBudget.
  // Use projectedEnd if available, else fall back to startDate (single-day trip).
  const tripStart = trip.startDate ?? "1970-01-01";
  const tripEnd = projectedEnd ?? tripStart;

  const budgetStops: BudgetStop[] = stops.map((s) => ({
    id: s.id,
    name: s.name,
    timezone: s.timezone ?? "UTC",
  }));

  const budgetItems: BudgetItem[] = items.map((i) => ({
    id: i.id,
    stopId: i.stopId,
    category: i.category,
    date: i.date,
  }));

  const budgetAccoms: BudgetAccommodation[] = accommodations.map((a) => ({
    id: a.id,
    stopId: a.stopId,
    checkIn: a.checkIn,
    checkOut: a.checkOut,
  }));

  const budgetTransports: BudgetTransport[] = transports.map((t) => ({
    id: t.id,
    fromStopId: t.fromStopId,
    toStopId: t.toStopId,
    depAt: t.depAt,
    depTimezone: t.depTimezone ?? null,
  }));

  const budgetResult = buildBudget({
    homeCurrency: trip.homeCurrency,
    costs: budgetCosts,
    stops: budgetStops,
    items: budgetItems,
    accommodations: budgetAccoms,
    transports: budgetTransports,
    tripStart,
    tripEnd,
  });

  const budgetHomeMinor: number | null = budgetResult.grandTotal.costTotalMinor;

  // ---------------------------------------------------------------------------
  // flagCounts — delegate to detectFlags
  // ---------------------------------------------------------------------------

  // Only scheduled stops (with both dates) can be passed to detectFlags since
  // FlagStop requires arriveDate + departDate as strings.
  const scheduledStops: FlagStop[] = stops
    .filter((s): s is CompareStop & { arriveDate: string; departDate: string } =>
      s.arriveDate !== null && s.departDate !== null,
    )
    .map((s) => ({
      id: s.id,
      name: s.name,
      arriveDate: s.arriveDate,
      departDate: s.departDate,
      timezone: s.timezone ?? "UTC",
      lat: s.lat,
      lng: s.lng,
      sortOrder: s.sortOrder,
      localTravelMode: s.localTravelMode ?? null,
    }));

  const flagTransports: FlagTransport[] = transports.map((t) => ({
    id: t.id,
    mode: t.mode,
    fromStopId: t.fromStopId,
    toStopId: t.toStopId,
    depAt: t.depAt,
    arrAt: t.arrAt,
    arrIsHome: t.arrIsHome ?? false,
    depIsHome: t.depIsHome ?? false,
    depLat: t.depLat ?? null,
    depLng: t.depLng ?? null,
    arrLat: t.arrLat ?? null,
    arrLng: t.arrLng ?? null,
    depTimezone: t.depTimezone ?? null,
    arrTimezone: t.arrTimezone ?? null,
    bookingState: t.bookingState ?? null,
    bookBy: t.bookBy ?? null,
  }));

  const flagAccoms: FlagAccommodation[] = accommodations.map((a) => ({
    id: a.id,
    stopId: a.stopId,
    name: a.name,
    checkIn: a.checkIn,
    checkOut: a.checkOut,
    bookingState: a.bookingState ?? null,
    bookBy: a.bookBy ?? null,
  }));

  const flagItems: FlagItem[] = items.map((i) => ({
    id: i.id,
    stopId: i.stopId,
    date: i.date,
    startTime: i.startTime,
    endTime: i.endTime,
    sortOrder: i.sortOrder,
    lat: i.lat,
    lng: i.lng,
    endLat: i.endLat ?? null,
    endLng: i.endLng ?? null,
    title: i.title ?? null,
    openingHours: i.openingHours ?? null,
    slotTime: i.slotTime ?? null,
    arriveByMinutes: i.arriveByMinutes ?? null,
    bookingState: i.bookingState ?? null,
    bookBy: i.bookBy ?? null,
    businessStatus: i.businessStatus ?? null,
    statusCheckedAt: i.statusCheckedAt ?? null,
    skipped: i.skipped ?? null,
  }));

  // Determine tripStart and tripEnd for flag detection from scheduled stops.
  // Fall back to projectedEnd or startDate when no scheduled stops exist.
  let flagTripStart = trip.startDate ?? tripStart;
  let flagTripEnd = projectedEnd ?? tripStart;

  if (scheduledStops.length > 0) {
    const arriveDates = scheduledStops.map((s) => s.arriveDate);
    const departDates = scheduledStops.map((s) => s.departDate);
    const minArrive = arriveDates.reduce((a, b) => (a < b ? a : b));
    const maxDepart = departDates.reduce((a, b) => (a > b ? a : b));
    flagTripStart = trip.startDate ? (trip.startDate < minArrive ? trip.startDate : minArrive) : minArrive;
    flagTripEnd = maxDepart;
  }

  const roughStopCount = stops.filter((s) => s.arriveDate === null).length;

  // Only run flag detection when there is a meaningful trip window.
  // When there are no stops at all and projectedEnd is null, there is no
  // itinerary to check, so all flag counts are zero.
  let warningCount = 0;
  let infoCount = 0;

  if (stops.length > 0 || projectedEnd !== null) {
    // First/last stop by sortOrder across ALL stops (dated + rough) — the
    // home-connection flag needs this (lib/flags-loader.ts's flagsFromRows).
    const homeFirstStop = sortedStops[0] ? { id: sortedStops[0].id, name: sortedStops[0].name } : null;
    const homeLastStop = sortedStops[sortedStops.length - 1]
      ? { id: sortedStops[sortedStops.length - 1].id, name: sortedStops[sortedStops.length - 1].name }
      : null;

    const detected = detectFlags({
      stops: scheduledStops,
      transports: flagTransports,
      accommodations: flagAccoms,
      items: flagItems,
      tripStart: flagTripStart,
      tripEnd: flagTripEnd,
      roughStopCount,
      projectedEnd,
      hardEndDate: trip.hardEndDate,
      deadline,
      drivingWindingFactor: trip.drivingWindingFactor,
      drivingAvgSpeedKph: trip.drivingAvgSpeedKph,
      home: tripHomeBase({
        homeName: trip.homeName ?? null,
        homeLat: trip.homeLat ?? null,
        homeLng: trip.homeLng ?? null,
        homeCountryCode: trip.homeCountryCode ?? null,
      }),
      homeTimezone: trip.homeTimezone,
      roundTrip: trip.roundTrip ?? undefined,
      homeFirstStop,
      homeLastStop,
      today,
      stopNames: new Map(stops.map((s) => [s.id, s.name])),
      travel: input.travel,
      travelStops: stops,
      homePoint: homePointOf(trip),
      hopModes: input.hopModes,
    });

    for (const f of applyMarkedFine(detected, input.markedFine).shown) {
      if (f.severity === "warning") warningCount++;
      else if (f.severity === "info") infoCount++;
    }
  }

  // ---------------------------------------------------------------------------
  // flightCount — mode === "FLIGHT" (from lib/enums.ts: TRANSPORT_MODES)
  // ---------------------------------------------------------------------------

  const flightCount = transports.filter((t) => t.mode === "FLIGHT").length;

  // ---------------------------------------------------------------------------
  // transitMinutes — sum (arrAt - depAt) in minutes where both set
  // ---------------------------------------------------------------------------

  let transitMinutes = 0;
  for (const t of transports) {
    if (!t.depAt || !t.arrAt) continue;
    const dep = new Date(t.depAt).getTime();
    const arr = new Date(t.arrAt).getTime();
    if (!isNaN(dep) && !isNaN(arr) && arr > dep) {
      transitMinutes += (arr - dep) / 60000;
    }
  }

  // ---------------------------------------------------------------------------
  // drivingMinutes — CAR legs with both endpoint coords via haversine + estimate
  // ---------------------------------------------------------------------------

  const stopById = new Map(stops.map((s) => [s.id, s]));

  const legs: PlanMetrics["legs"] = [];
  for (const t of transports) {
    if (!t.fromStopId || !t.toStopId) continue;
    const from = stopById.get(t.fromStopId);
    const to = stopById.get(t.toStopId);
    if (!from || !to) continue;
    legs.push({ fromName: from.name, toName: to.name, mode: t.mode });
  }

  const estimateOpts = { windingFactor: trip.drivingWindingFactor, avgSpeedKph: trip.drivingAvgSpeedKph };
  const carTransports = new Map(transports.map((t) => [t.id, t]));
  let drivingMinutes = 0;
  for (const leg of routedLegs(transports.map(toPlanTransport), hopStopsById(stops), homePointOf(trip))) {
    if (leg.routeMode !== "DRIVE") continue;
    const t = carTransports.get(leg.transportId);
    const dep = t?.depAt ? new Date(t.depAt) : null;
    const arr = t?.arrAt ? new Date(t.arrAt) : null;
    drivingMinutes += legDrivingMinutes(resolveLegTravel("DRIVE", leg.from, leg.to, input.travel, estimateOpts), dep, arr).minutes;
  }

  return {
    stopCount,
    nightTotal,
    countries,
    projectedEnd,
    hardEndState,
    budgetHomeMinor,
    flagCounts: { warning: warningCount, info: infoCount },
    transitMinutes,
    drivingMinutes,
    flightCount,
    route,
    legs,
  };
}

// ---------------------------------------------------------------------------
// diffRoute — structural route diff (variant vs base/real plan)
// ---------------------------------------------------------------------------

type RouteChangeKind = "same" | "added" | "dropped" | "renighted" | "moved";

export interface RouteDiffStop {
  name: string;
  country: string | null;
  /** Variant's nights (for a dropped stop, the real plan's nights). */
  nights: number | null;
  /** Real plan's nights — set for "renighted" and "moved"; null otherwise. */
  baseNights: number | null;
  kind: RouteChangeKind;
}

interface LegModeChange {
  fromName: string;
  toName: string;
  fromMode: string;
  toMode: string;
}

export interface RouteDiff {
  /** Variant route in order, with dropped stops interleaved at their base position. */
  stops: RouteDiffStop[];
  legChanges: LegModeChange[];
  summary: string;
}

type RouteStop = PlanMetrics["route"][number];

function routeKey(name: string, country: string | null): string {
  return `${name.trim().toLowerCase()}|${(country ?? "").trim().toLowerCase()}`;
}

function legKey(fromName: string, toName: string): string {
  return `${fromName.trim().toLowerCase()}→${toName.trim().toLowerCase()}`;
}

/** Ordered LCS-diff ops over two key arrays. */
function diffOps(a: string[], b: string[]): Array<{ op: "eq" | "del" | "ins"; ai: number; bi: number }> {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops: Array<{ op: "eq" | "del" | "ins"; ai: number; bi: number }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ op: "eq", ai: i, bi: j }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ op: "del", ai: i, bi: -1 }); i++; }
    else { ops.push({ op: "ins", ai: -1, bi: j }); j++; }
  }
  while (i < n) { ops.push({ op: "del", ai: i, bi: -1 }); i++; }
  while (j < m) { ops.push({ op: "ins", ai: -1, bi: j }); j++; }
  return ops;
}

export function diffRoute(base: PlanMetrics, variant: PlanMetrics): RouteDiff {
  const baseRoute: RouteStop[] = base.route;
  const variantRoute: RouteStop[] = variant.route;
  const baseKeys = baseRoute.map((s) => routeKey(s.name, s.country));
  const variantKeys = variantRoute.map((s) => routeKey(s.name, s.country));
  const baseSet = new Set(baseKeys);
  const variantSet = new Set(variantKeys);

  const baseNightsByKey = new Map<string, number | null>();
  baseRoute.forEach((s, i) => {
    if (!baseNightsByKey.has(baseKeys[i])) baseNightsByKey.set(baseKeys[i], s.nights);
  });

  const stops: RouteDiffStop[] = [];
  for (const o of diffOps(baseKeys, variantKeys)) {
    if (o.op === "eq") {
      const bs = baseRoute[o.ai];
      const vs = variantRoute[o.bi];
      if (vs.nights !== bs.nights) {
        stops.push({ name: vs.name, country: vs.country, nights: vs.nights, baseNights: bs.nights, kind: "renighted" });
      } else {
        stops.push({ name: vs.name, country: vs.country, nights: vs.nights, baseNights: null, kind: "same" });
      }
    } else if (o.op === "del") {
      // A base stop whose key still exists in the variant is a moved partner — it
      // is rendered once at its variant (ins) position; skip it here.
      if (variantSet.has(baseKeys[o.ai])) continue;
      const bs = baseRoute[o.ai];
      stops.push({ name: bs.name, country: bs.country, nights: bs.nights, baseNights: null, kind: "dropped" });
    } else {
      const vs = variantRoute[o.bi];
      const key = variantKeys[o.bi];
      if (baseSet.has(key)) {
        stops.push({ name: vs.name, country: vs.country, nights: vs.nights, baseNights: baseNightsByKey.get(key) ?? null, kind: "moved" });
      } else {
        stops.push({ name: vs.name, country: vs.country, nights: vs.nights, baseNights: null, kind: "added" });
      }
    }
  }

  // Transport-mode changes: legs present in both, differing mode.
  const baseLegMode = new Map<string, string>();
  for (const l of base.legs) baseLegMode.set(legKey(l.fromName, l.toName), l.mode);
  const legChanges: LegModeChange[] = [];
  for (const l of variant.legs) {
    const prev = baseLegMode.get(legKey(l.fromName, l.toName));
    if (prev !== undefined && prev !== l.mode) {
      legChanges.push({ fromName: l.fromName, toName: l.toName, fromMode: prev, toMode: l.mode });
    }
  }

  // Summary
  const added = stops.filter((s) => s.kind === "added").map((s) => `+${s.name}`);
  const dropped = stops.filter((s) => s.kind === "dropped").map((s) => `-${s.name}`);
  const renighted = stops
    .filter((s) => s.kind === "renighted")
    .map((s) => `${s.name} ${s.baseNights ?? "?"}→${s.nights ?? "?"}n`);
  const parts = [...added, ...dropped, ...renighted];
  const moved = stops.some((s) => s.kind === "moved");

  let summary: string;
  if (parts.length > 0) summary = parts.join(" · ");
  else if (moved && legChanges.length > 0) summary = "Reordered · transport changed";
  else if (moved) summary = "Reordered";
  else if (legChanges.length > 0) summary = "Transport changed";
  else summary = "Same route";

  return { stops, legChanges, summary };
}

// ---------------------------------------------------------------------------
// diffMetrics
// ---------------------------------------------------------------------------

/**
 * Compute numeric deltas of variant vs base.
 *
 * All deltas are variant minus base (positive = variant has more).
 */
export function diffMetrics(base: PlanMetrics, variant: PlanMetrics): MetricDeltas {
  // projectedEnd day delta — null if either is null
  let projectedEndDays: number | null = null;
  if (base.projectedEnd !== null && variant.projectedEnd !== null) {
    projectedEndDays = daysBetween(base.projectedEnd, variant.projectedEnd);
  }

  // budgetHomeMinor delta — null if either is null
  let budgetHomeMinorDelta: number | null = null;
  if (base.budgetHomeMinor !== null && variant.budgetHomeMinor !== null) {
    budgetHomeMinorDelta = variant.budgetHomeMinor - base.budgetHomeMinor;
  }

  return {
    stopCount: variant.stopCount - base.stopCount,
    nightTotal: variant.nightTotal - base.nightTotal,
    budgetHomeMinor: budgetHomeMinorDelta,
    flagWarnings: variant.flagCounts.warning - base.flagCounts.warning,
    flagInfos: variant.flagCounts.info - base.flagCounts.info,
    transitMinutes: variant.transitMinutes - base.transitMinutes,
    drivingMinutes: variant.drivingMinutes - base.drivingMinutes,
    flightCount: variant.flightCount - base.flightCount,
    projectedEndDays,
  };
}
