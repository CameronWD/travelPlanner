import type { FlagStop, FlagTransport, FlagItem, FlagAccommodation, DetectFlagsInput } from "@/lib/flags";
import type { ProjectionStop } from "@/lib/firm-up";
import type { HomeBase } from "@/lib/home-base";
import { orderPlanStops } from "@/lib/plan-order";
import { creationAnchor } from "@/lib/transport-anchor";
import { activeBookBy, bookingStateWrite, transportBookingSubject, type BookingSubject } from "@/lib/booking-state";
import type { BookingState } from "@/lib/enum-values";
import type { OpeningHours } from "@/lib/opening-hours";

export type Key = string;                 // stable cross-ref key, e.g. "eu:stop:paris"
export type Who = "you" | "partner";

interface DemoVote { user: Who; level: "MUST" | "KEEN" | "MEH"; }
// A paid cost always carries a paid amount — `paid: true` with no `paidMinor`
// would write a row violating that invariant, so the union makes it
// unrepresentable rather than relying on callers to remember the rule.
export type DemoInlineCost =
  | { costMinor: number; currency: string; category?: string | null; paid?: false; paidMinor?: number | null }
  | { costMinor: number; currency: string; category?: string | null; paid: true; paidMinor: number; paidAt?: string | null };
export type DemoCost = DemoInlineCost & { ownerType: "TRANSPORT" | "ACCOMMODATION" | "ITEM" | "OTHER"; ownerKey?: Key | null; label?: string | null; };

export interface DemoStop {
  key: Key; name: string; country?: string | null; countryCode?: string | null;
  lat?: number | null; lng?: number | null; timezone?: string | null;
  arriveDate?: string | null; departDate?: string | null; nights?: number | null;
  pinned?: boolean; chapterKey?: Key | null; chapterSortOrder?: number; notes?: string | null; sortOrder: number;
}
export interface DemoChapter { key: Key; name: string; colour: string; startDate?: string | null; endDate?: string | null; sortOrder: number; }
export interface DemoTransport {
  key: Key; mode: "FLIGHT" | "TRAIN" | "BUS" | "CAR" | "FERRY" | "OTHER";
  fromStopKey?: Key | null; toStopKey?: Key | null; depIsHome?: boolean; arrIsHome?: boolean;
  depPlace?: string | null; arrPlace?: string | null; depAt?: string | null; arrAt?: string | null;
  depLat?: number | null; depLng?: number | null; arrLat?: number | null; arrLng?: number | null;
  reference?: string | null; notes?: string | null; sortOrder: number; cost?: DemoInlineCost | null;
  bookingState?: BookingState; bookBy?: string | null;
}
export interface DemoAccommodation { key: Key; stopKey: Key; name: string; address?: string | null; checkIn: string; checkOut: string; confirmation?: string | null; notes?: string | null; lat?: number | null; lng?: number | null; cost?: DemoInlineCost | null; bookingState?: BookingState; bookBy?: string | null; }
export interface DemoItem {
  key: Key; title: string; category: string; stopKey?: Key | null; date?: string | null;
  startTime?: string | null; endTime?: string | null; lat?: number | null; lng?: number | null;
  address?: string | null; link?: string | null; booking?: string | null; notes?: string | null;
  sourceItemKey?: Key | null; sourceMarkerKey?: Key | null; votes?: DemoVote[]; cost?: DemoInlineCost | null; sortOrder?: number;
  bookingState?: BookingState; bookBy?: string | null; openingHours?: OpeningHours | null; slotTime?: string | null; arriveByMinutes?: number | null;
}
export interface DemoPlan { stops: DemoStop[]; chapters: DemoChapter[]; transports: DemoTransport[]; accommodations: DemoAccommodation[]; items: DemoItem[]; costs: DemoCost[]; }
export interface DemoFork extends DemoPlan { key: Key; name: string; sortOrder: number; createdBy: Who; }

interface DemoNote { author: Who; targetType: "TRIP" | "STOP" | "ITEM" | "TRANSPORT" | "ACCOMMODATION" | "JOURNAL" | "MARKER"; targetKey: Key | "TRIP"; body: string; }
export interface DemoChecklistItem { kind: "PRETRIP" | "PACKING"; text: string; done: boolean; dueDate?: string | null; assignedTo?: Who | null; }
export interface DemoReminder { title: string; date: string; }
// A photo is binary, so its body is base64 (a DemoAttachment body is text).
export interface DemoJournalEntry { date: string; author: Who; body: string; photo: { filename: string; mime: string; body: string }; }
interface DemoAttachment { targetType: "TRIP" | "STOP" | "ITEM" | "TRANSPORT" | "ACCOMMODATION" | "JOURNAL" | "MARKER"; targetKey?: Key | "TRIP" | null; filename: string; mime: string; body: string; }
interface DemoActivity { actor: Who; verb: "CREATED" | "UPDATED" | "DELETED" | "NOTED" | "PROMOTED"; entityType: string; entityKey?: Key | null; entityLabel: string; changes?: unknown; at?: string; daysAgo?: number; }
interface DemoInvite { email: string; role: "owner" | "member"; }

export interface DemoTrip extends DemoPlan {
  key: Key; name: string; createdBy: Who; startDate: string | null; endDate: string | null;
  hardEndDate?: string | null; homeCurrency: string; home?: HomeBase | null; roundTrip?: boolean;
  coverGradient?: [string, string] | null; drivingWindingFactor?: number; drivingAvgSpeedKph?: number;
  exchangeRates?: { base: string; quote: string; rate: number; manual: boolean; fetchedAt: string }[];
  forks?: DemoFork[]; notes?: DemoNote[]; checklist?: DemoChecklistItem[]; reminders?: DemoReminder[];
  journal?: DemoJournalEntry[]; attachments?: DemoAttachment[]; activities?: DemoActivity[]; invites?: DemoInvite[];
  shareLink?: boolean; calendarFeed?: { includeTransport?: boolean; includeAccommodation?: boolean; includeActivities?: boolean } | null;
  packingTemplates?: { name: string; items: string[]; owner: Who }[]; unreadFor?: Who | null;
}
export interface DemoMarker { key: Key; title: string; category: string; note?: string | null; link?: string | null; timing?: string | null; lat?: number | null; lng?: number | null; city?: string | null; country?: string | null; countryCode?: string | null; createdBy: Who; attachments?: DemoAttachment[]; }
export interface DemoGlobe { createdBy: Who; members: { user: Who; role: "owner" | "member" }[]; markers: DemoMarker[]; invites?: DemoInvite[]; }
export interface DemoDataset { globe: DemoGlobe; trips: DemoTrip[]; }

/**
 * A seeded row's Booking state columns (CONTEXT.md, spec 2026-10-17 R2):
 * the data's chosen state when it names one, else derived from its
 * reference, through the same rule every writer stores
 * (lib/booking-state.ts bookingStateWrite). The book-by date survives only
 * while To book (activeBookBy). The persister writes this; the Flag
 * adapters read it, so the seeded app and these tests agree.
 */
export function demoBookingColumns(
  subject: BookingSubject,
  row: { bookingState?: BookingState; bookBy?: string | null },
  reference: string | null | undefined,
): { bookingState: BookingState; bookingStateSet: boolean; bookBy: string | null } {
  const cols = bookingStateWrite(subject, null, row.bookingState, reference);
  return { ...cols, bookBy: activeBookBy(cols.bookingState, row.bookBy) };
}

// --- Adapters to the pure engines -----------------------------------------
export function toFlagStop(s: DemoStop): FlagStop | null {
  if (!s.arriveDate || !s.departDate || !s.timezone) return null; // rough stops are not flagged directly
  return { id: s.key, name: s.name, arriveDate: s.arriveDate, departDate: s.departDate, timezone: s.timezone, lat: s.lat ?? null, lng: s.lng ?? null, sortOrder: s.sortOrder };
}
function toFlagTransport(t: DemoTransport): FlagTransport {
  const b = demoBookingColumns(transportBookingSubject(t.mode), t, t.reference);
  return { id: t.key, fromStopId: t.fromStopKey ?? null, toStopId: t.toStopKey ?? null, depAt: t.depAt ?? null, arrAt: t.arrAt ?? null, mode: t.mode, depIsHome: t.depIsHome ?? false, arrIsHome: t.arrIsHome ?? false, bookingState: b.bookingState, bookBy: b.bookBy };
}
function toFlagItem(i: DemoItem): FlagItem {
  const b = demoBookingColumns("ITEM", i, i.booking);
  return {
    id: i.key, stopId: i.stopKey ?? null, date: i.date ?? null, startTime: i.startTime ?? null, endTime: i.endTime ?? null, lat: i.lat ?? null, lng: i.lng ?? null,
    title: i.title, openingHours: i.openingHours ?? null, slotTime: i.slotTime ?? null, arriveByMinutes: i.arriveByMinutes ?? null, bookingState: b.bookingState, bookBy: b.bookBy,
  };
}
function toFlagAccommodation(a: DemoAccommodation): FlagAccommodation {
  const b = demoBookingColumns("ACCOMMODATION", a, a.confirmation);
  return { id: a.key, stopId: a.stopKey, checkIn: a.checkIn, checkOut: a.checkOut, name: a.name, bookingState: b.bookingState, bookBy: b.bookBy };
}
export function toProjectionStop(s: DemoStop): ProjectionStop {
  return { id: s.key, arriveDate: s.arriveDate ?? null, departDate: s.departDate ?? null, nights: s.nights ?? null, pinned: s.pinned ?? false, sortOrder: s.sortOrder };
}

export interface PlanFlagOpts {
  tripStart: string; tripEnd: string; hardEndDate?: string | null; projectedEnd?: string | null;
  home?: HomeBase | null; roundTrip?: boolean; drivingWindingFactor?: number; drivingAvgSpeedKph?: number;
  today?: string;
}
export function planFlagInput(plan: DemoPlan, opts: PlanFlagOpts): DetectFlagsInput {
  const flagStops = plan.stops.map(toFlagStop).filter((s): s is FlagStop => s !== null);
  const roughStopCount = plan.stops.length - flagStops.length;
  // first/last from ALL stops (scheduled + rough) so home-connection flags align with phase-planning nudges
  const ordered = [...plan.stops].sort((a, b) => a.sortOrder - b.sortOrder);
  const first = ordered[0]; const last = ordered[ordered.length - 1];
  return {
    stops: flagStops,
    transports: plan.transports.map(toFlagTransport),
    accommodations: plan.accommodations.map(toFlagAccommodation),
    items: plan.items.map(toFlagItem),
    tripStart: opts.tripStart, tripEnd: opts.tripEnd,
    roughStopCount, projectedEnd: opts.projectedEnd ?? null, hardEndDate: opts.hardEndDate ?? null,
    drivingWindingFactor: opts.drivingWindingFactor, drivingAvgSpeedKph: opts.drivingAvgSpeedKph,
    home: opts.home ?? null, roundTrip: opts.roundTrip,
    homeFirstStop: first ? { id: first.key, name: first.name } : null,
    homeLastStop: last ? { id: last.key, name: last.name } : null,
    today: opts.today ?? null,
    stopNames: new Map(plan.stops.map((s) => [s.key, s.name])),
    // Demo plans are never stored, so no Travel time exists for them.
    travel: new Map(),
  };
}

/**
 * Each leg's creation anchor as a Stop key (spec 2026-10-04 §D): the slot the
 * timeline would resolve it to in this plan's canonical order (ADR 0038), the
 * head as null. The persisters map the key to the new Stop id.
 */
export function demoLegAnchorKeys(plan: Pick<DemoPlan, "stops" | "transports">): Map<Key, Key | null> {
  const ordered = orderPlanStops(
    [...plan.stops]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({ id: s.key, sortOrder: s.sortOrder, arriveDate: s.arriveDate ?? null, departDate: s.departDate ?? null })),
  );
  return new Map(
    plan.transports.map((t) => [t.key, creationAnchor({ fromStopId: t.fromStopKey, toStopId: t.toStopKey }, ordered)]),
  );
}

/**
 * TC-09: a demo trip that ships What-if plans or Chapters must have them
 * switched on, or the app hides data the seed went to the trouble of making.
 * Worked out from the data — there is no flag on DemoTrip.
 */
export function demoTripToggles(trip: Pick<DemoTrip, "chapters" | "forks">): {
  forksEnabled: boolean;
  chaptersEnabled: boolean;
} {
  const forks = trip.forks ?? [];
  return {
    forksEnabled: forks.length > 0,
    chaptersEnabled: trip.chapters.length > 0 || forks.some((f) => f.chapters.length > 0),
  };
}
