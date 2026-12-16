/**
 * Trip itinerary projection — PURE, framework-free day-by-day planner.
 *
 * Takes raw trip data (stops, items, transports, accommodations) and
 * projects it onto a per-day timeline. No network calls, no Prisma, no
 * React — completely unit-testable.
 */

import { addDays, daysBetween, isDateWithin } from "@/lib/dates";
import { instantToZonedDateISO, instantToZonedTime } from "@/lib/tz";
import { resolveEndpointZones } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";
import { changeLabel, isConnection, waitMinutes } from "@/lib/connections";
import type { SurpriseView } from "@/lib/surprise";
import type { BookingState } from "@/lib/enum-values";
import type { OpeningHours } from "@/lib/opening-hours";
import type { TryList } from "@/lib/try-list";
import type { TransportDetails } from "@/lib/transport-details";

// ---------------------------------------------------------------------------
// Minimal input shapes
// (These intentionally mirror the Prisma shapes but without Prisma's runtime,
//  so the projection stays framework-free and fully testable in Vitest.)
// ---------------------------------------------------------------------------

export interface ItineraryStop {
  id: string;
  name: string;
  country?: string | null;
  timezone: string; // IANA timezone
  arriveDate: string; // YYYY-MM-DD
  departDate: string; // YYYY-MM-DD
  sortOrder: number;
}

export interface ItineraryItem {
  id: string;
  title: string;
  category: string;
  date?: string | null; // YYYY-MM-DD — null/undefined = unscheduled
  startTime?: string | null; // HH:MM
  endTime?: string | null; // HH:MM
  stopId?: string | null;
  address?: string | null;
  endAddress?: string | null;
  endLat?: number | null;
  endLng?: number | null;
  link?: string | null;
  booking?: string | null;
  /** CONTEXT.md "Booking state" — as stored (the effective state); the book-by date only while To book. */
  bookingState?: BookingState | null;
  /** True when the Traveller chose the state; absent on rows that don't read it (the Share page). */
  bookingStateSet?: boolean;
  nothingToAttach?: boolean;
  bookBy?: string | null;
  /** CONTEXT.md "Slot time" — the ticket's time, how early to be there, and whether it can be refunded. */
  slotTime?: string | null;
  arriveByMinutes?: number | null;
  refundable?: boolean | null;
  notes?: string | null;
  /** CONTEXT.md "Share link" — never leaves via a share link (ADR 0051 floor); still fully visible to every Traveller. */
  hiddenFromShares?: boolean;
  /** CONTEXT.md "Item photo" (spec §I) — resolved by the loader via `lib/item-photo.ts`'s `itemPhotoUrl`. Null/absent = no photo. */
  photoUrl?: string | null;
  /** CONTEXT.md "Surprise" — the live Surprise this Item is (planner's badge or a placeholder's shell); null/absent = none. */
  surprise?: SurpriseView | null;
  /** CONTEXT.md "Opening hours" — the place's hours; null/absent = not known. */
  openingHours?: OpeningHours | null;
  /** CONTEXT.md "Try list": things to try there, ticked on the day; null/absent = none. */
  tryList?: TryList | null;
  skipped?: boolean;
  unplanned?: boolean;
  addedById?: string | null;
}

export interface ItineraryTransport extends TransportDetails {
  id: string;
  mode: string;
  fromStopId?: string | null;
  toStopId?: string | null;
  depPlace?: string | null;
  arrPlace?: string | null;
  depAt?: Date | string | null; // DateTime instant
  arrAt?: Date | string | null; // DateTime instant
  reference?: string | null;
  /** CONTEXT.md "Booking state" — as stored (the effective state); the book-by date only while To book. */
  bookingState?: BookingState | null;
  /** True when the Traveller chose the state; absent on rows that don't read it (the Share page). */
  bookingStateSet?: boolean;
  nothingToAttach?: boolean;
  bookBy?: string | null;
  notes?: string | null;
  /** This end is the Trip's Home base, not a Stop — its zone is the Trip's `homeTimezone`. */
  depIsHome?: boolean | null;
  arrIsHome?: boolean | null;
  depTimezone?: string | null;
  arrTimezone?: string | null;
  depPlaceId?: string | null;
  arrPlaceId?: string | null;
}

export interface ItineraryAccommodation {
  id: string;
  stopId: string;
  name: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  checkInTime?: string | null; // HH:MM
  checkOutTime?: string | null; // HH:MM
  address?: string | null;
  confirmation?: string | null;
  /** CONTEXT.md "Booking state" — as stored (the effective state); the book-by date only while To book. */
  bookingState?: BookingState | null;
  /** True when the Traveller chose the state; absent on rows that don't read it (the Share page). */
  bookingStateSet?: boolean;
  nothingToAttach?: boolean;
  bookBy?: string | null;
  notes?: string | null;
}

// ---------------------------------------------------------------------------
// Day entry types
// ---------------------------------------------------------------------------

export type TransportDepartureEntry = {
  kind: "transport-departure";
  transport: ItineraryTransport;
  /** True when the arrival falls on the SAME calendar day as the departure. */
  arrivesSameDay: boolean;
  /**
   * The YYYY-MM-DD arrival date (in the toStop/fromStop timezone) when it
   * differs from the departure day. Undefined when arrivesSameDay is true or
   * when there is no arrAt.
   */
  arrivalDateISO?: string;
  /**
   * Precomputed departure time string (HH:MM) in the fromStop's local timezone.
   * Undefined when depAt is absent.
   */
  depTimeLabel?: string;
  /**
   * Precomputed arrival time string (HH:MM) in the toStop's local timezone.
   * Only set on departure entries when arrivesSameDay is true AND arrAt is present.
   */
  arrTimeLabel?: string;
  /** The Connection line, only when the arrival is on this same day (otherwise the arrival entry carries it). */
  connection?: string;
};

export type TransportArrivalEntry = {
  kind: "transport-arrival";
  transport: ItineraryTransport;
  connection?: string;
  /**
   * Precomputed arrival time string (HH:MM) in the toStop's local timezone.
   * Undefined when arrAt is absent.
   */
  arrTimeLabel?: string;
};

export type AccommodationCheckinEntry = {
  kind: "accommodation-checkin";
  accommodation: ItineraryAccommodation;
};

export type AccommodationCheckoutEntry = {
  kind: "accommodation-checkout";
  accommodation: ItineraryAccommodation;
};

export type ItemEntry = {
  kind: "item";
  item: ItineraryItem;
};

type DayEntry =
  | TransportDepartureEntry
  | TransportArrivalEntry
  | AccommodationCheckinEntry
  | AccommodationCheckoutEntry
  | ItemEntry;

// ---------------------------------------------------------------------------
// DayPlan
// ---------------------------------------------------------------------------

export interface DayPlan {
  /** YYYY-MM-DD */
  dateISO: string;
  /** Which stop you are based at on this day; null for gap days. */
  stop: ItineraryStop | null;
  /** Items that have a startTime — sorted ascending by startTime. */
  timedItems: ItemEntry[];
  /** Items without a startTime (date set, but no time). */
  untimedItems: ItemEntry[];
  /** Transport entries (departures + arrivals landing on this day). */
  transportEntries: (TransportDepartureEntry | TransportArrivalEntry)[];
  /** Accommodation check-in / check-out entries for this day. */
  accommodationEntries: (AccommodationCheckinEntry | AccommodationCheckoutEntry)[];
}

// ---------------------------------------------------------------------------
// Core helpers
// ---------------------------------------------------------------------------

/**
 * Returns an inclusive list of YYYY-MM-DD strings from startDate to endDate.
 */
export function enumerateTripDays(
  startDate: string,
  endDate: string,
): string[] {
  const count = daysBetween(startDate, endDate);
  const days: string[] = [];
  for (let i = 0; i <= count; i++) {
    days.push(addDays(startDate, i));
  }
  return days;
}

/**
 * Returns the stop that covers `dateISO` (arriveDate <= date <= departDate).
 *
 * When multiple stops match (rare edge-case overlap), the one with the latest
 * arriveDate <= date wins (most recent arrival). Returns null for gap days.
 *
 * Structurally typed on the two dates it actually reads, so callers that hold
 * something narrower than an `ItineraryStop` — `lib/payload-shift.ts`'s
 * `CoveringStop` (ADR 0055) — can ask the same question without widening.
 */
export function stopForDate<T extends { arriveDate: string; departDate: string }>(
  stops: readonly T[],
  dateISO: string,
): T | null {
  const candidates = stops.filter(
    (s) => s.arriveDate <= dateISO && s.departDate >= dateISO,
  );
  if (candidates.length === 0) return null;

  // Pick the most-recently-arrived stop (latest arriveDate that is <= dateISO)
  return candidates.reduce((best, s) =>
    s.arriveDate > best.arriveDate ? s : best,
  );
}

/**
 * Which Stop owns an Item once it lands on `targetDateISO` (ADR 0049 rule 4).
 *
 * An Item keeps its owning Stop for as long as that Stop's stay covers the
 * date, and re-files only when moved beyond it. That matters on a
 * **Changeover day**, which two Stops both claim: `stopForDate` breaks the
 * tie in favour of the arriving Stop, so using it alone would silently move
 * an Item's Cost from one Stop's Budget line to the next every time something
 * was dragged onto a shared day.
 *
 * With no owner to preserve — a fresh placement, or an owner that is no
 * longer on this plan — it falls through to `stopForDate`, tie and all.
 * Returns null on a gap day no Stop covers.
 */
export function resolveOwningStop(
  currentStopId: string | null,
  targetDateISO: string,
  stops: ItineraryStop[],
): string | null {
  if (currentStopId) {
    const current = stops.find((s) => s.id === currentStopId);
    if (current && current.arriveDate <= targetDateISO && current.departDate >= targetDateISO) {
      return current.id;
    }
  }
  return stopForDate(stops, targetDateISO)?.id ?? null;
}

/**
 * Safely coerce a Date | string | null | undefined to a Date, or null.
 */
function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

type ZonedStop = { timezone?: string | null } | undefined | null;

// A Home end has no Stop of its own (CONTEXT.md "Home base"): its zone is
// the Trip's `homeTimezone` when set; a zone-less end takes the other end's.
export function transportEndZones(
  transport: { depIsHome?: boolean | null; arrIsHome?: boolean | null; depTimezone?: string | null; arrTimezone?: string | null },
  homeTimezone: string | null | undefined,
  fromStop: ZonedStop,
  toStop: ZonedStop,
): { depTz: string; arrTz: string } {
  const { fromTimezone, toTimezone } = endZones(
    { fromStopId: "from", toStopId: "to", depTimezone: transport.depTimezone, arrTimezone: transport.arrTimezone },
    (end) => (end === "from" ? fromStop : toStop)?.timezone,
  );
  return resolveEndpointZones(fromTimezone, toTimezone, {
    depIsHome: transport.depIsHome,
    arrIsHome: transport.arrIsHome,
    homeTimezone,
  });
}

// ---------------------------------------------------------------------------
// Main projection
// ---------------------------------------------------------------------------

export interface BuildItineraryInput {
  startDate: string;
  endDate: string;
  stops: ItineraryStop[];
  items: ItineraryItem[];
  transports: ItineraryTransport[];
  accommodations: ItineraryAccommodation[];
  /** The Trip's Home base timezone (Task: Home timezone departure points) — used for a Home-end transport. */
  homeTimezone?: string | null;
}

/**
 * Build one DayPlan per calendar day in [startDate, endDate] (inclusive).
 *
 * - Items: scheduled items (date != null) slotted on their date; split into
 *   timedItems (have startTime, sorted asc) and untimedItems.
 * - Transport: departure entry on depAt's calendar date (in fromStop tz);
 *   arrival entry on arrAt's calendar date (in toStop tz) when it differs.
 * - Accommodation: check-in entry on checkIn day, checkout on checkOut day
 *   (only when those days fall within [startDate, endDate]).
 */
export function buildItinerary({
  startDate,
  endDate,
  stops,
  items,
  transports,
  accommodations,
  homeTimezone,
}: BuildItineraryInput): DayPlan[] {
  const days = enumerateTripDays(startDate, endDate);

  // Index stops by id for quick lookup
  const stopById = new Map<string, ItineraryStop>(stops.map((s) => [s.id, s]));

  // Build lookup maps keyed by YYYY-MM-DD for O(1) assignment
  const itemsByDate = new Map<string, ItineraryItem[]>();
  for (const item of items) {
    if (!item.date) continue; // unscheduled — excluded from projection
    const existing = itemsByDate.get(item.date) ?? [];
    existing.push(item);
    itemsByDate.set(item.date, existing);
  }

  // Transport: compute which day each departure / arrival lands on
  type TransportDateEntry = {
    dateISO: string;
    entry: TransportDepartureEntry | TransportArrivalEntry;
  };
  const transportDateEntries: TransportDateEntry[] = [];

  const legs = transports.map((t) => ({ ...t, depAt: toDate(t.depAt), arrAt: toDate(t.arrAt) }));
  const connectionLine = (index: number): string | undefined => {
    const a = legs[index];
    const next = legs
      .filter((b, i) => i !== index && b.depAt && isConnection(a, b) && waitMinutes(a, b) !== null)
      .sort((x, y) => x.depAt!.getTime() - y.depAt!.getTime())[0];
    return (next && changeLabel(a, next)) || undefined;
  };

  for (const [index, transport] of transports.entries()) {
    const depDate = toDate(transport.depAt);
    if (!depDate) continue; // no depAt → skip from day projection

    const fromStop = transport.fromStopId
      ? stopById.get(transport.fromStopId)
      : undefined;
    const toStop = transport.toStopId
      ? stopById.get(transport.toStopId)
      : undefined;

    const { depTz, arrTz } = transportEndZones(transport, homeTimezone, fromStop, toStop);
    const depDayISO = instantToZonedDateISO(depDate, depTz);

    let arrDayISO: string | undefined;
    const arrDate = toDate(transport.arrAt);
    if (arrDate) {
      arrDayISO = instantToZonedDateISO(arrDate, arrTz);
    }

    const arrivesSameDay = Boolean(arrDayISO && arrDayISO === depDayISO);
    const arrivalDateISO =
      arrDayISO && !arrivesSameDay ? arrDayISO : undefined;

    // Precompute time labels (HH:MM in local timezone)
    const depTimeLabel = instantToZonedTime(depDate, depTz);

    let depEntryArrTimeLabel: string | undefined;
    if (arrDate && arrivesSameDay) {
      depEntryArrTimeLabel = instantToZonedTime(arrDate, arrTz);
    }

    const connection = arrDate ? connectionLine(index) : undefined;

    // Departure entry
    transportDateEntries.push({
      dateISO: depDayISO,
      entry: {
        kind: "transport-departure",
        transport,
        arrivesSameDay,
        arrivalDateISO,
        depTimeLabel,
        arrTimeLabel: depEntryArrTimeLabel,
        connection: arrivesSameDay ? connection : undefined,
      },
    });

    // Arrival entry on a different day
    if (arrDate && arrDayISO && arrDayISO !== depDayISO) {
      const arrTimeLabel = instantToZonedTime(arrDate, arrTz);
      transportDateEntries.push({
        dateISO: arrDayISO,
        entry: {
          kind: "transport-arrival",
          transport,
          arrTimeLabel,
          connection,
        },
      });
    }
  }

  // Group transport entries by date
  const transportByDate = new Map<
    string,
    (TransportDepartureEntry | TransportArrivalEntry)[]
  >();
  for (const { dateISO, entry } of transportDateEntries) {
    const existing = transportByDate.get(dateISO) ?? [];
    existing.push(entry);
    transportByDate.set(dateISO, existing);
  }

  // Accommodation: index check-in / check-out by date
  type AccomDateEntry = {
    dateISO: string;
    entry: AccommodationCheckinEntry | AccommodationCheckoutEntry;
  };
  const accomDateEntries: AccomDateEntry[] = [];

  for (const acc of accommodations) {
    if (acc.checkIn >= startDate && acc.checkIn <= endDate) {
      accomDateEntries.push({
        dateISO: acc.checkIn,
        entry: { kind: "accommodation-checkin", accommodation: acc },
      });
    }
    if (acc.checkOut >= startDate && acc.checkOut <= endDate) {
      accomDateEntries.push({
        dateISO: acc.checkOut,
        entry: { kind: "accommodation-checkout", accommodation: acc },
      });
    }
  }

  const accomByDate = new Map<
    string,
    (AccommodationCheckinEntry | AccommodationCheckoutEntry)[]
  >();
  for (const { dateISO, entry } of accomDateEntries) {
    const existing = accomByDate.get(dateISO) ?? [];
    existing.push(entry);
    accomByDate.set(dateISO, existing);
  }

  // Build one DayPlan per day
  return days.map<DayPlan>((dateISO) => {
    const stop = stopForDate(stops, dateISO);

    // Items for this day
    const dayItems = itemsByDate.get(dateISO) ?? [];
    const timedItems: ItemEntry[] = dayItems
      .filter((item) => Boolean(item.startTime))
      .sort((a, b) => (a.startTime! < b.startTime! ? -1 : 1))
      .map((item) => ({ kind: "item" as const, item }));

    const untimedItems: ItemEntry[] = dayItems
      .filter((item) => !item.startTime)
      .map((item) => ({ kind: "item" as const, item }));

    return {
      dateISO,
      stop,
      timedItems,
      untimedItems,
      transportEntries: transportByDate.get(dateISO) ?? [],
      accommodationEntries: accomByDate.get(dateISO) ?? [],
    };
  });
}

// ---------------------------------------------------------------------------
// Today-view selectors
// ---------------------------------------------------------------------------

/**
 * Return the date the "Today" view should focus on:
 *
 * - Today is within [tripStart, tripEnd] → use today.
 * - Today is before tripStart → use tripStart (trip hasn't started yet).
 * - Today is after tripEnd   → use tripEnd   (trip has ended).
 */
export function effectiveTodayISO(
  todayISO: string,
  tripStart: string,
  tripEnd: string,
): string {
  if (isDateWithin(todayISO, tripStart, tripEnd)) return todayISO;
  if (todayISO < tripStart) return tripStart;
  return tripEnd;
}

/**
 * Return the DayPlan whose dateISO matches `dateISO`, or null if not found.
 */
export function pickDayPlan(
  dayPlans: DayPlan[],
  dateISO: string,
): DayPlan | null {
  return dayPlans.find((d) => d.dateISO === dateISO) ?? null;
}

// ---------------------------------------------------------------------------
// Day entry ordering
// ---------------------------------------------------------------------------

export interface OrderedDay {
  /** Everything above the Anytime section, in reading order. */
  entries: DayEntry[];
  /** Untimed items, rendered under an "Anytime" header. */
  anytime: ItemEntry[];
}

/** Tie-break rank inside the timed merge: leave before go before do before arrive before settle. */
const TIMED_RANK: Record<string, number> = {
  "accommodation-checkout": 0,
  "transport-departure": 1,
  item: 2,
  "transport-arrival": 3,
  "accommodation-checkin": 4,
};

function timedKey(entry: DayEntry): string | null {
  switch (entry.kind) {
    case "item":
      return entry.item.startTime ?? null;
    case "accommodation-checkin":
      return entry.accommodation.checkInTime ?? null;
    case "accommodation-checkout":
      return entry.accommodation.checkOutTime ?? null;
    case "transport-departure":
      return entry.depTimeLabel ?? null;
    case "transport-arrival":
      return entry.arrTimeLabel ?? null;
    default:
      return null;
  }
}

const isTransport = (e: DayEntry) => e.kind === "transport-departure" || e.kind === "transport-arrival";

function arrivalTimesInto(day: DayPlan, stopId: string): string[] {
  return day.transportEntries.flatMap((e) => {
    if (e.transport.toStopId !== stopId) return [];
    if (e.kind === "transport-arrival") return e.arrTimeLabel ? [e.arrTimeLabel] : [];
    if (e.kind === "transport-departure" && e.arrivesSameDay) return e.arrTimeLabel ? [e.arrTimeLabel] : [];
    return [];
  });
}

/** Did orderDayEntries seat this timed check-in later than its own time, after that day's arrival into its Stop? */
export function checkInWasMoved(day: DayPlan, entry: Extract<DayEntry, { kind: "accommodation-checkin" }>): boolean {
  const own = entry.accommodation.checkInTime;
  return Boolean(own) && arrivalTimesInto(day, entry.accommodation.stopId).some((t) => t > own!);
}

/**
 * Flatten a DayPlan into reading order (CONTEXT.md "Accommodation"):
 * untimed check-outs → transports with no time → the timed merge (timed
 * items, check-ins/outs and transports by HH:MM) → with untimed check-ins
 * placed right after the day's last transport entry (a check-in follows
 * that day's Transport whether or not the Transport has a time), or before
 * the timed merge when the day has no transport at all. Untimed items stay
 * a separate "Anytime" bucket.
 */
export function orderDayEntries(day: DayPlan): OrderedDay {
  const checkouts = day.accommodationEntries.filter((e) => e.kind === "accommodation-checkout");
  const checkins = day.accommodationEntries.filter((e) => e.kind === "accommodation-checkin");
  const untimedTransports = day.transportEntries.filter((e) => timedKey(e) === null);
  const timedTransports = day.transportEntries.filter((e) => timedKey(e) !== null);

  const arrivalTimes = (stopId: string) => arrivalTimesInto(day, stopId);
  const departureTimes = (stopId: string) =>
    day.transportEntries.flatMap((e) =>
      e.kind === "transport-departure" && e.transport.fromStopId === stopId && e.depTimeLabel
        ? [e.depTimeLabel]
        : [],
    );
  const placementKey = (e: DayEntry): string => {
    const own = timedKey(e)!;
    if (e.kind === "accommodation-checkin") {
      return [own, ...arrivalTimes(e.accommodation.stopId)].reduce((a, b) => (a > b ? a : b));
    }
    if (e.kind === "accommodation-checkout") {
      return [own, ...departureTimes(e.accommodation.stopId)].reduce((a, b) => (a < b ? a : b));
    }
    return own;
  };

  const timed: DayEntry[] = [
    ...checkouts.filter((e) => e.accommodation.checkOutTime),
    ...timedTransports,
    ...day.timedItems,
    ...checkins.filter((e) => e.accommodation.checkInTime),
  ].sort((a, b) => {
    const ta = placementKey(a);
    const tb = placementKey(b);
    if (ta !== tb) return ta < tb ? -1 : 1;
    return (TIMED_RANK[a.kind] ?? 2) - (TIMED_RANK[b.kind] ?? 2);
  });

  const untimedCheckins = checkins.filter((e) => !e.accommodation.checkInTime);
  const entries: DayEntry[] = [
    ...checkouts.filter((e) => !e.accommodation.checkOutTime),
    ...untimedTransports,
  ];
  const lastTimedTransport = timed.map(isTransport).lastIndexOf(true);
  if (lastTimedTransport === -1) {
    entries.push(...untimedCheckins, ...timed);
  } else {
    entries.push(
      ...timed.slice(0, lastTimedTransport + 1),
      ...untimedCheckins,
      ...timed.slice(lastTimedTransport + 1),
    );
  }
  return { entries, anytime: day.untimedItems };
}

/**
 * Does this day have anything for the Timeline to show (items, transport or
 * accommodation)? The one check shared by Timeline's empty branch and the
 * travelling-phase home "Today's plan" card. Re-exported from
 * components/trip/timeline.tsx.
 */
export function dayHasEntries(day: DayPlan): boolean {
  return (
    day.timedItems.length > 0 ||
    day.untimedItems.length > 0 ||
    day.transportEntries.length > 0 ||
    day.accommodationEntries.length > 0
  );
}

/** CONTEXT.md "Skipped": a Skipped Item stays in its day's list but is not counted, mapped or routed. */
export function countsTowardDay(item: { skipped?: boolean | null }): boolean {
  return !item.skipped;
}

/** No Items that count toward this day (a Skipped Item does not) — the Day ideas trigger (CONTEXT.md "free-form"). */
export function isFreeFormDay(day: DayPlan): boolean {
  return !day.timedItems.some((e) => countsTowardDay(e.item)) && !day.untimedItems.some((e) => countsTowardDay(e.item));
}
