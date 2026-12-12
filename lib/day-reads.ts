/**
 * The one query set behind a dated day (card 3.M): the Day view's carousel
 * window (lib/day-view-loader.ts `getDays`) and the Travelling Home's today
 * (lib/travelling-home-loader.ts) read these rows and assemble them with
 * `buildDayModel` (lib/day-view-model.ts), so Day and Today agree by
 * construction.
 *
 * Real plan only — policy (not a BND-2 spelling exemption): dated views
 * ignore `?plan=` (docs/archive/architecture-sitrep-2026-09-22.md).
 *
 * Surprise (ADR 0051, CONTEXT.md "Surprise"): the visibility loader runs for
 * `viewerId` alongside the Trip read, before the wave, and its fragments go into every Item,
 * Accommodation, Attachment and Day title read, so nothing inside a Surprise
 * hidden from the viewer leaves the database. Stops keep their shell with
 * their Surprise view; a hidden dated real-plan Item joins as a placeholder
 * titled "Surprise". Done once per read, so every date assembled from these
 * rows is masked the same way.
 *
 * Heavy Item text (notes, opening hours, try list, booking, link, end
 * address) is most of the bytes of the dated Items. A caller that passes
 * `heavyDates` gets it only for Items on those dates, in a second Item read
 * of the same wave (`readHeavyItemText`) under the same Surprise fragments;
 * every other dated Item carries those six fields as null, and the ids whose
 * text was read come back as `heavyIdsRead`. A caller that reads the text later merges it
 * with `applyHeavyItemText`. Omitted, every dated Item carries them.
 *
 * `alongside` is the caller's own reads (the Day view's Costs and stay files;
 * Today's whole Costs, slug and holidays), run in the same wave. The Day
 * view's Journal entries and Snacks are read outside `readDayRows`.
 */
import { cache } from "react";
import { db } from "@/lib/db";
import { THINGS_TO_DO_WHERE, WISHLIST_IDEA_WHERE, REAL_PLAN } from "@/lib/plan-scope";
import { loadSurpriseVisibility, maskSurpriseStops, type SurpriseVisibility } from "@/lib/surprise-visibility";
import { withOpeningHours } from "@/lib/opening-hours-stored";
import { withTryList } from "@/lib/try-list-stored";
import type { DayRows } from "@/lib/day-view-model";
import type { BookingState } from "@/lib/enum-values";
import { ITEM_HOP_ORDER } from "@/lib/travel-times/hops";

export interface DayReadContext {
  tripId: string;
  trip: DayRows["trip"];
  startDate: string;
  /** `trip.endDate`, or the start when the Trip has none. */
  endDate: string;
  visibility: SurpriseVisibility;
  /** The dated real-plan Stops, unmasked, as soon as they land — for a read that needs the Trip's today. */
  stopRows: Promise<DayStopRow[]>;
}

type DayStopRow = Omit<DayRows["stops"][number], "surprise">;

// Per request, so the Day view's near days and its ring share one read; the visibility stays per viewer (ADR 0072).
export const readDayContext = cache(async (tripId: string, viewerId: string | null): Promise<"missing" | "dateless" | DayReadContext> => {
  // Known before the wave, so every query in it leaves the hidden inside in the database.
  const [trip, visibility] = await Promise.all([
    db.trip.findUnique({
      where: { id: tripId },
      select: {
        name: true, startDate: true, endDate: true, homeCurrency: true, homeName: true, homeTimezone: true, chaptersEnabled: true, whatsAroundEnabled: true, roundTrip: true,
        homeLat: true, homeLng: true, homeAddressLat: true, homeAddressLng: true, drivingWindingFactor: true, drivingAvgSpeedKph: true,
      },
    }),
    loadSurpriseVisibility(tripId, viewerId),
  ]);
  // The callers have already checked access; a missing row is a bad link.
  if (!trip) return "missing";
  if (!trip.startDate) return "dateless";
  return { tripId, trip, startDate: trip.startDate, endDate: trip.endDate ?? trip.startDate, visibility, stopRows: readDayStops(tripId) };
});

// Viewer-independent: unmasked, so a Surprise Stop is masked per viewer afterwards.
const readDayStops = cache(
  (tripId: string): Promise<DayStopRow[]> =>
    db.stop
      .findMany({
        // Rough (date-less) Stops don't appear on a dated day.
        where: { tripId, ...REAL_PLAN, arriveDate: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, country: true, countryCode: true, timezone: true, localTravelMode: true, arriveDate: true, departDate: true, sortOrder: true, lat: true, lng: true, placeId: true },
      })
      // `.then((rows) => rows)`: one settled promise that both the wave and `alongside` consume.
      .then((rows) => rows),
);

const HEAVY_ITEM_SELECT = { notes: true, openingHours: true, tryList: true, booking: true, link: true, endAddress: true } as const;

const NO_HEAVY_TEXT = { notes: null, openingHours: null, tryList: null, booking: null, link: null, endAddress: null };

type HeavyItemText = Map<string, Pick<DayRows["items"][number], keyof typeof NO_HEAVY_TEXT>>;

// Same plan scope and Surprise fragments as the dated Items read, so a hidden Item's text never leaves the database.
export async function readHeavyItemText(ctx: DayReadContext, dates: readonly string[]): Promise<HeavyItemText> {
  if (dates.length === 0) return new Map();
  const rows = await db.item.findMany({
    where: { tripId: ctx.tripId, ...REAL_PLAN, date: { in: [...dates] }, ...ctx.visibility.where.item },
    select: { id: true, ...HEAVY_ITEM_SELECT },
  });
  return new Map(rows.map(({ id, ...text }) => [id, withTryList(withOpeningHours(text))]));
}

export function applyHeavyItemText(items: DayRows["items"], heavy: HeavyItemText): DayRows["items"] {
  return items.map((it) => {
    const text = heavy.get(it.id);
    return text ? { ...it, ...text } : it;
  });
}

export async function readDayRows<X>(
  tripId: string,
  viewerId: string | null,
  alongside: (ctx: DayReadContext) => Promise<X>,
  heavyDates?: (ctx: DayReadContext) => readonly string[] | Promise<readonly string[]>,
): Promise<"missing" | "dateless" | { rows: DayRows; visibility: SurpriseVisibility; alongside: X; heavyIdsRead: ReadonlySet<string> | null }> {
  const ctx = await readDayContext(tripId, viewerId);
  if (typeof ctx === "string") return ctx;
  const { trip, startDate, endDate, visibility: v, stopRows } = ctx;

  const lightItemSelect = {
    id: true, title: true, category: true, date: true, startTime: true, endTime: true, sortOrder: true, stopId: true,
    lat: true, lng: true, placeId: true, endLat: true, endLng: true, endPlaceId: true, address: true, hiddenFromShares: true, photoAttachmentId: true,
    slotTime: true, arriveByMinutes: true, refundable: true,
    bookingState: true, bookingStateSet: true, nothingToAttach: true, bookBy: true, skipped: true,
  } as const;
  const datedItems = db.item.findMany({
    where: { tripId, ...REAL_PLAN, date: { not: null }, ...v.where.item },
    orderBy: [...ITEM_HOP_ORDER],
    select: heavyDates ? lightItemSelect : { ...lightItemSelect, ...HEAVY_ITEM_SELECT },
  });
  const heavyText = heavyDates
    ? Promise.resolve(heavyDates(ctx)).then((dates) => readHeavyItemText(ctx, dates))
    : null;

  const [stops, itemRows, heavy, transports, accommodations, wishlist, attachments, chapters, dayTitles, thingsToDo, extra] = await Promise.all([
    stopRows,
    datedItems,
    heavyText,
    db.transport.findMany({
      where: { tripId, ...REAL_PLAN },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, mode: true, fromStopId: true, toStopId: true, depPlace: true, arrPlace: true, depAt: true, arrAt: true,
        depLat: true, depLng: true, depPlaceId: true, arrLat: true, arrLng: true, arrPlaceId: true, reference: true, notes: true, sortOrder: true,
        carrier: true, serviceNumber: true, seat: true, terminal: true, gate: true, coach: true, platform: true,
        anchorStopId: true, depIsHome: true, arrIsHome: true, depTimezone: true, arrTimezone: true, bookingState: true, bookingStateSet: true, nothingToAttach: true, bookBy: true,
      },
    }),
    // Every stay of the Trip; buildDayModel keeps the ones that touch a day.
    db.accommodation.findMany({
      where: { tripId, ...REAL_PLAN, ...v.where.accommodation },
      orderBy: { checkIn: "asc" },
      select: {
        id: true, stopId: true, name: true, address: true, checkIn: true, checkOut: true,
        checkInTime: true, checkOutTime: true, confirmation: true, notes: true, lat: true, lng: true, placeId: true,
        bookingState: true, bookingStateSet: true, nothingToAttach: true, bookBy: true,
      },
    }),
    // Wishlist ideas (trip-wide, unscheduled — ADR 0022), located or not: the nearby rail and Day ideas.
    db.item.findMany({
      where: { tripId, ...REAL_PLAN, ...WISHLIST_IDEA_WHERE, ...v.where.item },
      select: { id: true, title: true, category: true, lat: true, lng: true, countryCode: true },
    }),
    db.attachment.findMany({
      where: { tripId, targetType: { in: ["STOP", "ITEM", "TRANSPORT", "ACCOMMODATION"] }, ...v.where.attachment },
      orderBy: { createdAt: "asc" },
      select: { id: true, filename: true, title: true, mime: true, size: true, url: true, uploadedById: true, createdAt: true, targetId: true },
    }),
    // A Trip with Chapters off renders as if it had none — skip the query.
    trip.chaptersEnabled
      ? db.chapter.findMany({
          where: { tripId, ...REAL_PLAN },
          orderBy: { startDate: "asc" },
          select: { id: true, name: true, colour: true, startDate: true, endDate: true, sortOrder: true },
        })
      : Promise.resolve([]),
    // Day titles through the Stop (spec 2026-10-06 §B), so they join this wave.
    db.dayTitle.findMany({
      where: { stop: { tripId, ...REAL_PLAN }, ...v.where.dayTitle },
      select: { stopId: true, dayIndex: true, title: true },
    }),
    // Every Stop's things to do (ADR 0044); buildDayModel picks the day's Stop.
    db.item.findMany({
      where: { tripId, ...REAL_PLAN, ...THINGS_TO_DO_WHERE, ...v.where.item },
      orderBy: { sortOrder: "asc" },
      select: { id: true, title: true, category: true, startTime: true, endTime: true, stopId: true },
    }),
    alongside(ctx),
  ]);

  const placeholders = v.placeholderItems.filter((p) => p.forkId === null && p.date !== null);
  const realItems = itemRows.map((it) => ({
    ...withTryList(withOpeningHours({ ...NO_HEAVY_TEXT, ...it })),
    bookingState: it.bookingState as BookingState,
    surprise: v.views.items.get(it.id) ?? null,
  }));
  const items: DayRows["items"] = [
    ...(heavy ? applyHeavyItemText(realItems, heavy) : realItems),
    ...placeholders.map((p) => ({
      id: p.id, title: p.title, category: p.category, date: p.date, startTime: p.startTime, endTime: p.endTime,
      sortOrder: p.sortOrder, stopId: p.stopId, lat: p.lat, lng: p.lng, placeId: p.placeId, address: p.address, endAddress: p.endAddress, endLat: p.endLat, endLng: p.endLng, endPlaceId: p.endPlaceId, link: p.link,
      booking: p.booking, notes: p.notes, hiddenFromShares: p.hiddenFromShares, photoAttachmentId: p.photoAttachmentId,
      slotTime: p.slotTime, arriveByMinutes: p.arriveByMinutes, refundable: p.refundable, openingHours: p.openingHours, tryList: p.tryList,
      bookingState: p.bookingState, bookingStateSet: p.bookingStateSet, nothingToAttach: p.nothingToAttach, bookBy: p.bookBy,
      surprise: p.surprise, skipped: false,
    })),
  ];

  return {
    rows: {
      trip, startDate, endDate,
      stops: maskSurpriseStops(stops, v, v.views.stops),
      items,
      // The String column holds a BOOKING_STATES value (every writer stores lib/booking-state.ts bookingStateWrite's result).
      transports: transports as DayRows["transports"],
      accommodations: accommodations as DayRows["accommodations"],
      wishlist, attachments, chapters, dayTitles, thingsToDo,
    },
    visibility: v,
    alongside: extra,
    // A placeholder is built whole, with no text left to read, so its dialog has nothing to wipe.
    heavyIdsRead: heavy ? new Set([...heavy.keys(), ...placeholders.map((p) => p.id)]) : null,
  };
}
