/**
 * Day view loader (spec 2026-09-27 §C "Data"; card 3.M, NAV-05).
 *
 * `getDays` reads the carousel window — the day shown and its neighbours —
 * once: the shared rows through `readDayRows` (lib/day-reads.ts), plus this
 * view's own Costs (the edit dialogs pre-fill from them) and every
 * Traveller's Journal for the window's dates, in the same wave. Each date is
 * assembled by `buildDayModel` (lib/day-view-model.ts, shared with the
 * Travelling Home) and dressed for the page by `projectDayView`.
 * `getDayWeatherView` is separate so the page can await it inside a Suspense
 * boundary (DAY_VIEW §4) — weather never blocks the day's plan.
 *
 * Policy (not a BND-2 spelling exemption): the dated Day view always shows the
 * real plan and ignores `?plan=` — see docs/archive/architecture-sitrep-2026-09-22.md.
 */

import { cache } from "react";
import { db } from "@/lib/db";
import { addDays, daysBetween, formatDayLabel } from "@/lib/dates";
import { instantToZonedTime } from "@/lib/tz";
import { tripTodayISO } from "@/lib/trip-today";
import { countsTowardDay, orderDayEntries, type DayPlan, type OrderedDay } from "@/lib/itinerary";
import { withDayMapHops, type DayMapModel, type ItemDirections } from "@/lib/day-map";
import type { NearbyResult } from "@/lib/nearby";
import { buildDayHopsView, type DayHopEntry, type DayHopWarning, type DayMarkedFine } from "@/lib/day-hops-view";
import { loadHopModes } from "@/lib/hop-modes";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { flagsForRows, loadFlagRows } from "@/lib/flags-loader";
import { getTripProjection } from "@/lib/trip-projection-reads";
import { flagDisplayMessage, isTightFlag, type Flag } from "@/lib/flags";
import { isWarningToCheck } from "@/lib/home-next-steps";
import type { MarkedFineRow } from "@/lib/flag-dismissals";
import { homePointOf, type HopModeChoice, type TravelLookup } from "@/lib/travel-times/hops";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { daylight, utcHmToZone, type DaylightView } from "@/lib/daylight";
import { getDayWeather, type DayWeather } from "@/lib/weather";
import { getWeatherTheme, type WeatherTheme } from "@/lib/weather/theme";
import { zoneLabel } from "@/lib/time-display";
import { computeTripPhase, type TripPhase } from "@/lib/trip-phase";
import { canWriteJournal } from "@/lib/journal-window";
import { groupJournalDayByAuthor, JOURNAL_PHOTO_SELECT } from "@/lib/journal-authors";
import { loadSnacks, visibleSnackStopOptions, type SnackStopContext } from "@/lib/snack-loader";
import type { SnackStopRef, SnackView } from "@/lib/snacks";
import { readDayRows, type DayReadContext } from "@/lib/day-reads";
import {
  buildDayModel,
  buildDayEntryEditor,
  buildEditorBase,
  dayHeading,
  dayEyebrow,
  daySubLine,
  nightOfStay,
  tripDays,
  stopLine,
  dayIdeasRows,
  daySurprise,
  forecastOpensOn as forecastOpensOnFor,
  type DayModel,
  type DayRows,
  type StopLine,
  type SubLineInput,
} from "@/lib/day-view-model";
import { REAL_PLAN } from "@/lib/plan-scope";
import { TRAVELLER_SELECT, type TravellerLike } from "@/lib/traveller";
import type { TransportMode } from "@/lib/enum-values";
import type { DayEntryEditor } from "@/lib/plan-entity-views";
import type { AttachmentView } from "@/lib/attachment-view";
import type { CostRow } from "@/lib/money/cost-row";
import { holidayMark } from "@/lib/holidays/day";
import { loadHolidayLines } from "@/lib/holidays/trip-days";

/** Links from nearby days still resolve within this many days of the trip's ends (clamped). */
const BUFFER_DAYS = 2;

export type { DayHopEntry };

/** One of the day's warnings as the Day plan shows it: the Flag's own message, written as the app writes days. */
export interface DayFlag {
  id: string;
  message: string;
}

export interface DayViewData {
  tripId: string;
  viewerId: string;
  trip: { name: string; startDate: string; endDate: string; homeCurrency: string; homeName: string | null; homeTimezone: string | null };
  /** The effective (clamped) date. */
  date: string;
  /** Today in the trip's zone. */
  today: string;
  isToday: boolean;
  phase: TripPhase;
  dayNumber: number;
  totalDays: number;
  heading: string;
  eyebrow: string;
  subLine: string;
  subLineCompact: string;
  isFirst: boolean;
  isLast: boolean;
  prevDate: string | null;
  nextDate: string | null;
  stop: {
    id: string;
    name: string;
    country: string | null;
    countryCode: string | null;
    timezone: string;
    lat: number | null;
    lng: number | null;
    arriveDate: string;
    departDate: string;
  } | null;
  travelDay: boolean;
  dayTitle: string | null;
  /** The Stop that owns the title, or — when there is none — the Stop the Day view treats as the day's (the arriving one on a Changeover day); null on a gap day. */
  dayTitleStopId: string | null;
  plan: DayPlan;
  ordered: OrderedDay;
  hasEntries: boolean;
  freeForm: boolean;
  planCount: number;
  editor: DayEntryEditor;
  itemDirections: Record<string, ItemDirections>;
  /** The Day map's model (CONTEXT.md "Day map"); the panel stays collapsed until opened. */
  dayMap: DayMapModel;
  attachmentsByTarget: Record<string, AttachmentView[]>;
  stopOptions: Array<{ id: string; name: string; arriveDate: string | null; departDate: string | null; timezone: string | null; sortOrder: number; lat?: number | null; lng?: number | null }>;
  /** Day ideas — every phase (ADR 0044 amendment). */
  ideas: ReturnType<typeof dayIdeasRows>;
  whatsAround: { enabled: boolean; starts: DayModel["nearbyStarts"] };
  /** Planned-day nearby rail (unchanged behaviour). */
  nearby: NearbyResult[];
  tonight: {
    id: string;
    name: string;
    nightOf: { night: number; of: number };
    checkOut: string;
    address: string | null;
    confirmation: string | null;
    checkInTime: string | null;
    checkOutTime: string | null;
    notes: string | null;
    lat: number | null;
    lng: number | null;
    placeId?: string | null;
    attached: boolean;
  } | null;
  strip: { dates: Array<{ iso: string; count: number; isCurrent: boolean; isToday: boolean; holiday: "public" | "early" | false }>; line: StopLine };
  /** Public holidays where the Trip is on this day (lib/holidays/trip-days.ts), one line each. */
  holidays: string[];
  journal: {
    open: boolean;
    mine: { entryId: string | null; authorId: string; body: string; updatedAt: Date | null; photo: AttachmentView | null; hiddenFromShares: boolean } | null;
    others: Array<{ authorId: string; body: string; updatedAt: Date; author: TravellerLike | null; photos: AttachmentView[] }>;
  };
  /** `open` is the Journal's `open`; `stopOptions` are the Stops a Snack may be moved between, Surprise-masked like each Snack's own. */
  snacks: { open: boolean; items: SnackView[]; stopOptions: SnackStopRef[] };
  feasibility: DayHopWarning[];
  /** The day's tight Flags a Traveller Marked fine (CONTEXT.md "Marked fine"), out of `feasibility`. */
  markedFine: DayMarkedFine[];
  /** The day's other Flags about one of its Items, keyed by Item id; tight Flags stay in `feasibility`. */
  itemFlags: Record<string, DayFlag[]>;
  /** The day's other Flags about anything else (the day itself, a Stop, a leg). */
  dayFlags: DayFlag[];
  /** Set only for a viewer a Surprise Stop on this day is for (ADR 0072): the planner's name, and whether it is the whole day. */
  surprise: { plannedByName: string; whole: boolean; dayStopHidden: boolean } | null;
  /** Every hop of the day the viewer can see, as the Day map and get_day resolve them. */
  hops: DayHopEntry[];
  /** For the weather Suspense island; null when the day has no located Stop. */
  weatherInput: { lat: number; lng: number; timezone: string } | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
type DayResult = DayViewData | "invalid" | "out-of-range" | "dateless";

/** A well-formed date clamped into the Trip, or "out-of-range" beyond the buffer. */
function clampDate(date: string, startDate: string, endDate: string): string | "out-of-range" {
  if (date < addDays(startDate, -BUFFER_DAYS) || date > addDays(endDate, BUFFER_DAYS)) return "out-of-range";
  return date < startDate ? startDate : date > endDate ? endDate : date;
}

/**
 * This view's own date-free reads, in readDayRows's wave: the Costs on the
 * day's editable entities (the edit dialogs pre-fill from them) and which
 * stays have files. Null when the Trip has no end: the Day view needs both.
 */
async function readUndatedExtras(ctx: DayReadContext) {
  if (ctx.trip.endDate === null) return null;
  const [costs, stayFiles] = await Promise.all([
    db.cost.findMany({
      where: { tripId: ctx.tripId, ...REAL_PLAN, ownerType: { in: ["ITEM", "TRANSPORT", "ACCOMMODATION"] }, ownerId: { not: null }, ...ctx.visibility.where.cost },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, costMinor: true, paidMinor: true, paidCurrency: true, currency: true, rateToHome: true, paidAt: true, refundMinor: true, refundedAt: true, dueDate: true,
        ownerType: true, ownerId: true, label: true, category: true, settlement: true,
      },
    }),
    db.attachment.findMany({
      where: { tripId: ctx.tripId, targetType: "ACCOMMODATION", targetId: { not: null }, ...ctx.visibility.where.attachment },
      select: { targetId: true },
    }),
  ]);
  return { costs, stayFilesTargets: new Set(stayFiles.map((a) => a.targetId)) };
}

type WindowContext = "missing" | "dateless" | DayReadContext;

/**
 * Everything of a window that does not depend on its dates, memoised per
 * request so the page's ring reuses its near days' read. `context` settles as
 * soon as readDayRows hands its alongside the Trip and visibility, so the
 * dated reads join the wave; it is taken from this one read so that, with no
 * memo, one getDays still reads the Trip, visibility and Stops once.
 */
const readWindowBase = cache((tripId: string, viewerId: string) => {
  let settle!: (ctx: WindowContext) => void;
  let fail!: (error: unknown) => void;
  const context = new Promise<WindowContext>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  const base = (async () => {
    const read = await readDayRows(tripId, viewerId, (ctx) => {
      settle(ctx);
      return readUndatedExtras(ctx);
    });
    if (read === "missing") return read;
    if (read === "dateless" || read.alongside === null) return "dateless" as const;
    const { rows, alongside } = read;
    const hopModesRead = loadHopModes(tripId);
    const [hopModes, travel, holidayLines, markedFine] = await Promise.all([
      hopModesRead,
      hopModesRead.then((modes) =>
        loadTravelLookupFor({ items: rows.items, stops: rows.stops, transports: rows.transports, home: homePointOf(rows.trip), hopModes: modes, accommodations: rows.accommodations }),
      ),
      loadHolidayLines(tripId, tripDays(rows.startDate, rows.endDate)),
      loadMarkedFineRows(tripId),
    ]);
    return { rows, holidayLines, stayFilesTargets: alongside.stayFilesTargets, shared: shareAcrossDays(tripId, rows, alongside.costs, travel, hopModes, markedFine) };
  })();
  base.then((read) => {
    if (typeof read === "string") settle(read);
  }, fail);
  return { context, base };
});

/**
 * Every Traveller's Journal entry and photos (ARCH-DAT-6) and the Snacks for
 * the window's dates, one `in` list each. Null when the Trip has no end.
 */
async function readDatedExtras(context: Promise<WindowContext>, dates: readonly string[], viewerId: string) {
  const ctx = await context;
  if (typeof ctx === "string" || ctx.trip.endDate === null) return null;
  const shown = [
    ...new Set(
      dates
        .filter((d) => ISO_DATE.test(d))
        .map((d) => clampDate(d, ctx.startDate, ctx.endDate))
        .filter((d) => d !== "out-of-range"),
    ),
  ];
  const [journalEntries, snackReads] = await Promise.all([
    db.journalEntry.findMany({
      where: { tripId: ctx.tripId, date: { in: shown } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, body: true, date: true, authorId: true, updatedAt: true, hiddenFromShares: true,
        author: { select: TRAVELLER_SELECT }, photo: { select: JOURNAL_PHOTO_SELECT },
      },
    }),
    // The unmasked Stops and the visibility readDayRows already read, so Snacks add no second read of either.
    ctx.stopRows.then(async (stops): Promise<{ snacks: SnackView[]; stopContext: SnackStopContext }> => {
      const stopContext = { stops, hiddenStopIds: ctx.visibility.hiddenStopIds };
      return { snacks: await loadSnacks(ctx.tripId, viewerId, { dates: shown, stopContext }), stopContext };
    }),
  ]);
  return { journalEntries, ...snackReads };
}
type DatedExtras = NonNullable<Awaited<ReturnType<typeof readDatedExtras>>>;

/**
 * The Day view for each of `dates`, in order (NAV-05): the carousel's day
 * shown and its neighbours from one read. A malformed date is "invalid", one
 * beyond the 2-day buffer "out-of-range"; a date just outside the Trip clamps
 * to its end (the page drops a neighbour that clamped onto the day shown).
 */
export async function getDays(tripId: string, dates: readonly string[], viewerId: string): Promise<DayResult[]> {
  const wellFormed = (d: string) => ISO_DATE.test(d);
  if (!dates.some(wellFormed)) return dates.map(() => "invalid" as const);

  const flagsRead = loadTripFlags(tripId, viewerId);
  const { context, base } = readWindowBase(tripId, viewerId);
  const [read, dated, flags] = await Promise.all([base, readDatedExtras(context, dates, viewerId), flagsRead]);
  if (read === "missing") return dates.map(() => "invalid" as const);
  if (read === "dateless" || dated === null) return dates.map((d) => (wellFormed(d) ? ("dateless" as const) : ("invalid" as const)));

  const { rows, holidayLines, stayFilesTargets } = read;
  const shared = { ...read.shared, flags };
  return dates.map((d): DayResult => {
    if (!wellFormed(d)) return "invalid";
    const date = clampDate(d, rows.startDate, rows.endDate);
    if (date === "out-of-range") return date;
    const model = buildDayModel(rows, date, { fromHere: date === shared.today });
    // Unreachable after the clamp; kept so a projection change can't crash the page.
    if (!model.dayPlan) return "out-of-range";
    return projectDayView(rows, { ...model, dayPlan: model.dayPlan }, shared, {
      viewerId,
      journalEntries: dated.journalEntries.filter((e) => e.date === date),
      snacks: dated.snacks.filter((k) => k.date === date),
      snackStops: dated.stopContext,
      holidayLines,
      stayFilesTargets,
    });
  });
}

/** What every day of one window shares, less its Flags — built once per request's window base. */
function shareAcrossDays(
  tripId: string,
  rows: DayRows,
  costs: CostRow[],
  travel: TravelLookup,
  hopModes: Map<string, HopModeChoice>,
  markedFine: MarkedFineRow[],
) {
  const { trip, stops, items, transports } = rows;
  const stopById = new Map(stops.map((s) => [s.id, s]));
  // The strip's dots count what the day shows: the dated Items already read, placeholders included.
  const itemsByDate = new Map<string, number>();
  for (const it of items) if (it.date && countsTowardDay(it)) itemsByDate.set(it.date, (itemsByDate.get(it.date) ?? 0) + 1);
  const windowDates = tripDays(rows.startDate, rows.endDate);
  const editorBase = buildEditorBase(tripId, rows, costs);
  return {
    today: tripTodayISO(stops, trip.homeTimezone),
    travel,
    hopModes,
    markedFine,
    stopById,
    itemsByDate,
    windowDates,
    editorBase,
    stopOptions: stops.map((s) => ({ id: s.id, name: s.name, arriveDate: s.arriveDate, departDate: s.departDate, timezone: s.timezone, sortOrder: s.sortOrder, lat: s.lat, lng: s.lng })),
    line: stopLine({
      days: windowDates,
      stops: stops.map((s) => ({ id: s.id, name: s.name, arriveDate: s.arriveDate!, departDate: s.departDate!, sortOrder: s.sortOrder })),
      transports: transports.map((t) => ({
        fromStopId: t.fromStopId, toStopId: t.toStopId, depPlace: t.depPlace, arrPlace: t.arrPlace,
        depIsHome: t.depIsHome, arrIsHome: t.arrIsHome, mode: t.mode as TransportMode,
      })),
      homeName: trip.homeName,
      roundTrip: trip.roundTrip ?? true,
    }),
  };
}
type SharedDays = ReturnType<typeof shareAcrossDays> & { flags: Flag[] };

/** Pure: the Day view for one date, from its model, the window's shared parts and its Journal rows. */
function projectDayView(
  rows: DayRows,
  model: DayModel & { dayPlan: DayPlan },
  shared: SharedDays,
  day: { viewerId: string; journalEntries: DatedExtras["journalEntries"]; snacks: SnackView[]; snackStops: SnackStopContext; holidayLines: Map<string, string[]>; stayFilesTargets: ReadonlySet<string | null> },
): DayViewData {
  const { trip, startDate, endDate } = rows;
  const { date, dayPlan, dayStop, freeForm, hasEntries, tonight: bed } = model;
  const { stopById, today } = shared;
  const { holidayLines } = day;

  const phase = computeTripPhase({ startDate, endDate, today });
  const editor = buildDayEntryEditor(rows, shared.editorBase, model, phase);

  const tonightNight = bed ? nightOfStay(date, bed.checkIn, bed.checkOut) : null;
  const tonight =
    bed && tonightNight
      ? {
          id: bed.id, name: bed.name, nightOf: tonightNight, checkOut: bed.checkOut, address: bed.address,
          confirmation: bed.confirmation, checkInTime: bed.checkInTime, checkOutTime: bed.checkOutTime,
          notes: bed.notes, lat: bed.lat, lng: bed.lng, placeId: bed.placeId, attached: day.stayFilesTargets.has(bed.id),
        }
      : null;

  // ── Phase and the Journal window ──
  const journalOpen = canWriteJournal({ startDate, endDate, today, date });
  const journalSlots = groupJournalDayByAuthor({
    entries: day.journalEntries,
    viewerId: day.viewerId,
    includeViewerSlot: journalOpen,
  });
  // The viewer's slot feeds the editor only when the day is writable; on a
  // day still ahead, any legacy entry of theirs shows read-only.
  const mySlot = journalOpen ? journalSlots.find((s) => s.isViewer) : undefined;
  const journal: DayViewData["journal"] = {
    open: journalOpen,
    mine: journalOpen
      ? {
          entryId: mySlot?.entry?.id ?? null,
          authorId: day.viewerId,
          body: mySlot?.entry?.body ?? "",
          updatedAt: mySlot?.entry?.updatedAt ?? null,
          photo: mySlot?.entry?.photo ?? null,
          hiddenFromShares: mySlot?.entry?.hiddenFromShares ?? false,
        }
      : null,
    others: journalSlots.flatMap(({ entry }) =>
      entry && entry !== mySlot?.entry
        ? [{ authorId: entry.authorId, body: entry.body, updatedAt: entry.updatedAt, author: entry.author, photos: [entry.photo] }]
        : [],
    ),
  };

  // ── The day's shape ──
  const ordered = orderDayEntries(dayPlan);
  const travelDay = dayPlan.transportEntries.length > 0;

  // ── Day ideas — every phase (ADR 0044 amendment) ──
  const ideas =
    freeForm && dayStop
      ? dayIdeasRows({ stopName: dayStop.name, thingsToDo: model.thingsToDo, wishlist: model.ideasWishlist })
      : { rows: [], all: [], more: 0, eyebrow: null };

  // ── Header: heading, eyebrow, sub line ──
  const eyebrow = dayEyebrow({
    dayNumber: model.dayNumber,
    totalDays: model.totalDays,
    chapterName: model.chapter?.name ?? null,
    country: dayStop?.country ?? null,
    travelDay,
  });
  const dep = dayPlan.transportEntries.find((e) => e.kind === "transport-departure");
  const home = trip.homeName ?? "Home";
  const travel: SubLineInput["travel"] = dep
    ? {
        from: stopById.get(dep.transport.fromStopId ?? "")?.name ?? dep.transport.depPlace ?? home,
        to: stopById.get(dep.transport.toStopId ?? "")?.name ?? dep.transport.arrPlace ?? home,
        // A Home arrival has no toStop of its own (CONTEXT.md "Home base"): its
        // zone is the Trip's own `homeTimezone` when set. Otherwise a leg home
        // has no toStop and so no known zone — no "→ UTC".
        toZone:
          dep.transport.arrIsHome && trip.homeTimezone
            ? zoneLabel(trip.homeTimezone, date)
            : dep.transport.toStopId
              ? zoneLabel(stopById.get(dep.transport.toStopId)?.timezone, date)
              : null,
      }
    : null;
  const subLineBase = {
    stopName: dayStop?.name ?? null,
    country: dayStop?.country ?? null,
    // Only a Stop with a zone set shows one (as the old page did).
    zone: dayStop?.timezone ? zoneLabel(dayStop.timezone, date) : null,
    nightOf: tonight?.nightOf ?? null,
    travel,
  };

  // ── Strip: every day of the Trip (spec 2026-09-28 D1) ──
  // Dots count what the day's plan card counts ("3 things"): the day's Items
  // plus its Transport legs and check-ins/outs from the whole-Trip itinerary.
  const itineraryByDate = new Map(model.itinerary.map((d) => [d.dateISO, d]));
  const nonItemCount = (iso: string) => {
    const d = itineraryByDate.get(iso);
    return d ? d.transportEntries.length + d.accommodationEntries.length : 0;
  };
  const strip: DayViewData["strip"] = {
    dates: shared.windowDates.map((iso) => ({
      iso,
      count: (shared.itemsByDate.get(iso) ?? 0) + nonItemCount(iso),
      isCurrent: iso === date,
      isToday: iso === today,
      holiday: holidayMark(holidayLines.get(iso)),
    })),
    line: shared.line,
  };

  const { hops, feasibility, markedFine } = buildDayHopsView({ rows, date, travel: shared.travel, hopModes: shared.hopModes, markedFine: shared.markedFine });

  const stopTimezone = dayStop?.timezone ?? "UTC";
  const isFirst = date === startDate;
  const isLast = date === endDate;

  const surprise = daySurprise(rows.stops, date, dayStop?.id ?? null);
  // A whole Surprise day carries no warnings: Flags about its Stop or legs are not all Surprise-masked.
  const { itemFlags, dayFlags } = surprise?.whole ? { itemFlags: {}, dayFlags: [] } : dayFlagLines(shared.flags, date, dayPlan);

  return {
    tripId: shared.editorBase.tripId,
    viewerId: day.viewerId,
    trip: { name: trip.name, startDate, endDate, homeCurrency: trip.homeCurrency, homeName: trip.homeName, homeTimezone: trip.homeTimezone },
    date,
    today,
    isToday: today === date,
    phase,
    dayNumber: model.dayNumber,
    totalDays: model.totalDays,
    heading: dayHeading(date, startDate, endDate),
    eyebrow,
    subLine: daySubLine({ ...subLineBase, compact: false }),
    subLineCompact: daySubLine({ ...subLineBase, compact: true }),
    isFirst,
    isLast,
    prevDate: isFirst ? null : addDays(date, -1),
    nextDate: isLast ? null : addDays(date, 1),
    stop: dayStop
      ? {
          id: dayStop.id, name: dayStop.name, country: dayStop.country, countryCode: dayStop.countryCode,
          timezone: stopTimezone, lat: dayStop.lat, lng: dayStop.lng,
          // The read keeps dated Stops only (lib/day-reads.ts).
          arriveDate: dayStop.arriveDate!, departDate: dayStop.departDate!,
        }
      : null,
    travelDay,
    dayTitle: model.dayTitle?.title ?? null,
    dayTitleStopId: model.dayTitle?.stopId ?? (surprise?.dayStopHidden ? null : dayStop?.id ?? null),
    plan: dayPlan,
    ordered,
    hasEntries,
    freeForm,
    planCount: [...ordered.entries, ...ordered.anytime].filter((e) => e.kind !== "item" || countsTowardDay(e.item)).length,
    editor,
    itemDirections: model.itemDirections,
    dayMap: withDayMapHops(model.dayMap, rows, date, shared.travel, shared.hopModes),
    attachmentsByTarget: model.attachmentsByTarget,
    stopOptions: shared.stopOptions,
    ideas,
    nearby: model.nearby,
    whatsAround: { enabled: trip.whatsAroundEnabled, starts: model.nearbyStarts },
    tonight,
    strip,
    holidays: holidayLines.get(date) ?? [],
    journal,
    snacks: { open: journalOpen, items: day.snacks, stopOptions: visibleSnackStopOptions(date, day.snackStops) },
    feasibility,
    markedFine,
    itemFlags,
    dayFlags,
    hops,
    surprise,
    weatherInput: dayStop?.lat != null && dayStop?.lng != null ? { lat: dayStop.lat, lng: dayStop.lng, timezone: stopTimezone } : null,
  };
}

/**
 * The Trip's Flags for this viewer, from the reads every Flags surface shares
 * (lib/flags-loader.ts: Surprise-masked, Marked fine applied): only the ones
 * Home counts as "warnings to check", less the tight connections the hops
 * view already shows. Per-request memoised: the page's
 * two getDays calls share one read. A failure shows the day without them.
 */
const loadTripFlags = cache(async (tripId: string, viewerId: string): Promise<Flag[]> => {
  try {
    const [rows, projection] = await Promise.all([loadFlagRows(tripId, viewerId), getTripProjection(tripId)]);
    return rows ? flagsForRows(rows, projection).filter((f) => isWarningToCheck(f) && !isTightFlag(f)) : [];
  } catch (error) {
    console.error("Day view: Flags failed, the day shown without them", error);
    return [];
  }
});

function dayFlagLines(flags: Flag[], date: string, dayPlan: DayPlan): { itemFlags: Record<string, DayFlag[]>; dayFlags: DayFlag[] } {
  const planItemIds = new Set([...dayPlan.timedItems, ...dayPlan.untimedItems].map((e) => e.item.id));
  const itemFlags: Record<string, DayFlag[]> = {};
  const dayFlags: DayFlag[] = [];
  for (const f of flags) {
    if (f.date !== date) continue;
    const line = { id: f.id, message: flagDisplayMessage(f) };
    if (f.targetType === "ITEM" && f.targetId && planItemIds.has(f.targetId)) (itemFlags[f.targetId] ??= []).push(line);
    else dayFlags.push(line);
  }
  return { itemFlags, dayFlags };
}

/** Separate, awaited inside a Suspense boundary (DAY_VIEW §4). */
export interface DayWeatherView {
  theme: WeatherTheme;
  day: DayWeather | null;
  daylight: DaylightView;
  nowLocal: string | null;
  forecastOpensOn: string | null;
  dateLabel: string;
  placeName: string;
}

export async function getDayWeatherView(i: {
  lat: number;
  lng: number;
  timezone: string;
  dateISO: string;
  today: string;
  placeName: string;
}): Promise<DayWeatherView> {
  const { lat, lng, timezone, dateISO, today, placeName } = i;
  const dateLabel = formatDayLabel(dateISO);
  const daysOut = daysBetween(today, dateISO);
  const isToday = daysOut === 0;

  const day = await getDayWeather({ lat, lng, dateISO, today, withCurrent: isToday });
  // formatDayLabel is "Sat 12 Dec" — the month is its third word.
  const theme = getWeatherTheme({ day, daysOut, isToday, monthShort: dateLabel.split(" ")[2] });

  // Sunrise/sunset come from lib/daylight.ts (NOAA, offline — ADR 0015), in the Stop's zone.
  const dl = daylight(lat, lng, dateISO);
  const daylightView: DaylightView = {
    sunrise: dl.sunriseUTC != null ? utcHmToZone(dateISO, dl.sunriseUTC, timezone) : null,
    sunset: dl.sunsetUTC != null ? utcHmToZone(dateISO, dl.sunsetUTC, timezone) : null,
    dayLengthMin: dl.dayLengthMin,
    polarDay: dl.polarDay,
    polarNight: dl.polarNight,
  };

  return {
    theme,
    day,
    daylight: daylightView,
    nowLocal: isToday ? instantToZonedTime(new Date(), timezone) : null,
    forecastOpensOn: theme.key === "too-far" ? forecastOpensOnFor(dateISO) : null,
    dateLabel,
    placeName,
  };
}
