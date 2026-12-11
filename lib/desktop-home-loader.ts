/**
 * The trip Home's ONE query path for its planning data — budget totals,
 * upcoming payments, Stops (dated + all) and the full ranked Next steps.
 *
 * Called once by the trip Home page (app/(app)/trips/[tripId]/(home)/page.tsx) for
 * the desktop tiles and the Next steps list both trees share, and again by the
 * phone Planning/Final-prep Phase (components/trip/home/phase-planning.tsx).
 * Wrapped in React's `cache()` so that second call is free when both pass the
 * same `trip` object (the page does).
 *
 * Deliberately NO auth import: every caller is a page that has already run
 * `requireTripAccess` (the projection is computed from the rows read here,
 * spec 2026-10-06 §C). Policy (not a BND-2 spelling exemption): Home is a
 * dated view and always reads the real plan, ignoring `?plan=` — never wire
 * a variable plan in here.
 *
 * Surprise (ADR 0051): `viewerId` is the Traveller reading Home. The
 * visibility loader runs before the wave and its fragments go into the Item
 * and Accommodation reads, so nothing inside a Surprise hidden from the
 * viewer leaves the database. Costs are read whole: money stays in the totals
 * (CONTEXT.md Surprise), and only the lines (upcoming payments) drop the
 * Costs owned by hidden Items and Accommodation. Their hidden real-plan Items
 * join as placeholders, so the slot still counts. Flags skip the hidden Stops. The planner's own Surprises
 * whose day has come become the reveal nudge (CONTEXT.md Surprise).
 */
import { cache } from "react";
import { packingMineOrSharedWhere } from "@/lib/packing-access";
import { db } from "@/lib/db";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { REAL_PLAN } from "@/lib/plan-scope";
import type { TripPhase } from "@/lib/trip-phase";
import type { FlagTransport, FlagAccommodation, FlagItem } from "@/lib/flags";
import { withOpeningHours } from "@/lib/opening-hours-stored";
import {
  buildBudget,
  applyFxRatesToCosts,
  type BudgetResult,
  type BudgetStopWithDates,
  type BudgetItem,
  type BudgetAccommodation,
  type BudgetTransport,
} from "@/lib/money/budget";
import { buildTripNextSteps, datedTripNudges, surprisesToReveal, type DatedTripNudgesInput } from "@/lib/next-steps-builder";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { buildNextSteps, type NextStep } from "@/lib/next-steps";
import { tripHomeBase } from "@/lib/home-base";
import { computeProjection } from "@/lib/trip-projection";
import { orderPlanStops } from "@/lib/plan-order";
import { buildCostLabelMap } from "@/lib/money/cost-labels";
import { buildUpcomingPayments, type UpcomingPayment } from "@/lib/money/upcoming-payments";
import { loadBookingConfirmationsToAdd, type BookingConfirmationToAdd } from "@/lib/booking-confirmations-loader";
import { countsTowardDay } from "@/lib/itinerary";
import { buildStillToBook, type StillToBookRow } from "@/lib/still-to-book";
import { resolveEndpointZones } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";
import { instantToZonedDateISO } from "@/lib/tz";
import { ITEM_HOP_ORDER, homePointOf } from "@/lib/travel-times/hops";
import { loadHopModes } from "@/lib/hop-modes";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { readExchangeRates } from "@/lib/exchange-rate-reads";

const COST_SELECT = {
  id: true,
  costMinor: true,
  paidMinor: true,
  paidCurrency: true,
  currency: true,
  rateToHome: true,
  paidAt: true,
  refundMinor: true,
  refundedAt: true,
  dueDate: true,
  ownerType: true,
  ownerId: true,
  label: true,
  category: true,
  settlement: true,
} as const;

export interface HomeTripInput {
  id: string;
  startDate: string | null;
  endDate: string | null;
  /** For the projection's deadline (ADR 0068); omitted → none. */
  hardEndDate?: string | null;
  homeCurrency: string;
  drivingWindingFactor: number;
  drivingAvgSpeedKph: number;
  homeName: string | null;
  homeLat: number | null;
  homeLng: number | null;
  homeAddressLat?: number | null;
  homeAddressLng?: number | null;
  homeCountryCode: string | null;
  /** The Trip's Home base IANA timezone (spec 2026-10-14, TB-01). Required so a caller that forgets to select it fails to type-check rather than silently dropping it from the Flags. */
  homeTimezone: string | null;
  roundTrip: boolean;
  chaptersEnabled: boolean;
}

interface HomeDatedStop {
  id: string;
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
  timezone: string | null;
  arriveDate: string;
  departDate: string;
  sortOrder: number;
}

interface HomePlanStop {
  id: string;
  name: string;
  sortOrder: number;
  lat: number | null;
  lng: number | null;
  countryCode: string | null;
  arriveDate: string | null;
  departDate: string | null;
  nights: number | null;
  pinned: boolean;
}

interface HomeChapter {
  id: string;
  name: string;
  colour: string;
  startDate: string;
  endDate: string;
}

export interface HomePlanningData {
  /** Dated Stops, canonical plan order (ADR 0038). */
  datedStops: HomeDatedStop[];
  /** Every real-plan Stop (dated + rough), canonical plan order. */
  planStops: HomePlanStop[];
  datedChapters: HomeChapter[];
  /** Rough (date-less) Chapters — 0 when Chapters are off, and while Travelling (not read). */
  undatedChapterCount: number;
  budget: Pick<BudgetResult, "grandTotal" | "costCount">;
  /** Unpaid costs with a due date, soonest first. */
  upcomingPayments: UpcomingPayment[];
  /** Every Flag and nudge, ranked; lib/home-next-steps.ts builds Home's list from them. */
  steps: NextStep[];
  /** CONTEXT.md "Booking state": everything still To book, soonest book-by first (lib/still-to-book.ts). Real plan; nothing hidden by a Surprise. */
  stillToBook: StillToBookRow[];
  confirmations: BookingConfirmationToAdd[];
}

async function load(
  tripId: string,
  today: string,
  phase: TripPhase,
  trip: HomeTripInput,
  viewerId: string,
): Promise<HomePlanningData> {
  const homeCurrency = trip.homeCurrency;
  const v = await loadSurpriseVisibility(tripId, viewerId);
  // While Travelling Home shows no nudges (lib/home-next-steps-loader.ts
  // stepsFor), so the reads that feed only nudges are skipped and stand in
  // as "nothing to nudge".
  const nudgesShown = phase !== "travelling";

  // One wave (spec 2026-10-06 §C): every real-plan Stop in ONE read — the
  // dated list, the rough count and plan order all come from it — and the
  // projection below reuses these rows instead of reading them again.
  const [
    allStopsRaw,
    transports,
    accommodations,
    itemRows,
    costs,
    exchangeRates,
    datedChaptersRaw,
    undatedChapterCount,
    packingCount,
    pretripCount,
    slug,
    markedFine,
    hopModes,
  ] = await Promise.all([
    db.stop.findMany({
      where: { tripId, ...REAL_PLAN },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, name: true, country: true, countryCode: true, lat: true, lng: true, timezone: true,
        arriveDate: true, departDate: true, sortOrder: true, nights: true, pinned: true, localTravelMode: true,
      },
    }),
    db.transport.findMany({
      where: { tripId, ...REAL_PLAN },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        mode: true,
        fromStopId: true,
        toStopId: true,
        depAt: true,
        arrAt: true,
        depIsHome: true,
        arrIsHome: true,
        depTimezone: true,
        arrTimezone: true,
        depPlace: true,
        arrPlace: true,
        depPlaceId: true,
        arrPlaceId: true,
        depLat: true,
        depLng: true,
        arrLat: true,
        arrLng: true,
        anchorStopId: true,
        bookingState: true,
        bookBy: true,
        nothingToAttach: true,
        reference: true,
      },
    }),
    db.accommodation.findMany({
      where: { tripId, ...REAL_PLAN, ...v.where.accommodation },
      select: { id: true, stopId: true, name: true, checkIn: true, checkOut: true, bookingState: true, bookBy: true, nothingToAttach: true },
    }),
    db.item.findMany({
      where: { tripId, ...REAL_PLAN, ...v.where.item },
      orderBy: [...ITEM_HOP_ORDER],
      select: {
        id: true,
        title: true,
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
        bookingState: true,
        bookBy: true,
        openingHours: true,
        slotTime: true,
        arriveByMinutes: true,
        businessStatus: true,
        statusCheckedAt: true,
        skipped: true,
        nothingToAttach: true,
        photoAttachmentId: true,
      },
    }),
    db.cost.findMany({
      where: { tripId, ...REAL_PLAN },
      orderBy: { createdAt: "asc" },
      select: COST_SELECT,
    }),
    readExchangeRates(tripId),
    // A disabled trip renders as if it had no chapters (Task 13) — skip both
    // chapter queries entirely rather than fetch-then-discard.
    trip.chaptersEnabled
      ? db.chapter.findMany({
          where: { tripId, ...REAL_PLAN, startDate: { not: null } },
          orderBy: { startDate: "asc" },
          select: { id: true, name: true, colour: true, startDate: true, endDate: true },
        })
      : Promise.resolve([]),
    trip.chaptersEnabled && nudgesShown
      ? db.chapter.count({ where: { tripId, ...REAL_PLAN, startDate: null } })
      : Promise.resolve(0),
    nudgesShown ? db.checklistItem.count({ where: { tripId, ...packingMineOrSharedWhere(viewerId) } }) : Promise.resolve(1),
    nudgesShown ? db.checklistItem.count({ where: { tripId, kind: "PRETRIP" } }) : Promise.resolve(1),
    tripSlugFor(tripId),
    loadMarkedFineRows(tripId),
    loadHopModes(tripId),
  ]);
  const bookingConfirmationsToAdd = await loadBookingConfirmationsToAdd(tripId, viewerId, {
    trip: { startDate: trip.startDate, endDate: trip.endDate, homeTimezone: trip.homeTimezone },
    stops: allStopsRaw,
    transports,
    accommodations: accommodations.filter((a) => a.bookingState === "BOOKED"),
    items: itemRows.filter((i) => i.bookingState === "BOOKED" && i.stopId !== null),
    visibility: v,
  });
  const base = tripPath(slug);
  // A hidden real-plan Item still holds its slot: a placeholder titled
  // "Surprise", with its date and times only.
  const items = [
    ...itemRows.map(withOpeningHours),
    ...v.placeholderItems
      .filter((p) => p.forkId === null && p.date !== null)
      .map((p) => ({
        id: p.id, title: p.title, stopId: p.stopId, category: p.category, date: p.date,
        startTime: p.startTime, endTime: p.endTime, sortOrder: p.sortOrder, lat: p.lat, lng: p.lng,
      })),
  ];
  const roughStopCount = allStopsRaw.filter((s) => s.arriveDate === null).length;

  const costsWithRates = applyFxRatesToCosts({ costs, exchangeRates, homeCurrency });

  // ADR 0038: a scheduled stop's position IS its dates — re-sort canonically;
  // the fetch's orderBy stays sortOrder.
  const datedStops: HomeDatedStop[] = orderPlanStops(
    allStopsRaw
      .filter((s) => s.arriveDate !== null)
      .map((s) => ({
        id: s.id, name: s.name, country: s.country, lat: s.lat, lng: s.lng, timezone: s.timezone,
        arriveDate: s.arriveDate!, departDate: s.departDate!, sortOrder: s.sortOrder,
      })),
  );
  const planStops: HomePlanStop[] = orderPlanStops(
    allStopsRaw.map((s) => ({
      id: s.id, name: s.name, sortOrder: s.sortOrder, lat: s.lat, lng: s.lng, countryCode: s.countryCode,
      arriveDate: s.arriveDate, departDate: s.departDate, nights: s.nights, pinned: s.pinned,
    })),
  );
  const datedChapters: HomeChapter[] = datedChaptersRaw.map((c) => ({
    ...c,
    startDate: c.startDate!,
    endDate: c.endDate!,
  }));

  // A date-less (Sketching) trip has no day window; the grand total counts
  // every cost regardless of the window (lib/money/budget.ts), so today stands in.
  const startDate = trip.startDate ?? today;
  const endDate = trip.endDate ?? startDate;

  const budgetStops: BudgetStopWithDates[] = datedStops.map((s) => ({
    id: s.id,
    name: s.name,
    timezone: s.timezone,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    sortOrder: s.sortOrder,
  }));
  const budget = buildBudget({
    homeCurrency,
    costs: costsWithRates,
    stops: budgetStops,
    items: items as BudgetItem[],
    accommodations: accommodations as BudgetAccommodation[],
    transports: transports as BudgetTransport[],
    tripStart: startDate,
    tripEnd: endDate,
    chapters: datedChapters,
    surpriseOwnerIds: v.hiddenOwnerIds,
  });

  // Upcoming payments — same owner-label map as the budget page, resolved
  // against every stop (dated or rough) so transport costs still label.
  const stopNameById = new Map(allStopsRaw.map((s) => [s.id, s.name] as const));
  const ownerNames = buildCostLabelMap({
    items: items.map((i) => ({ id: i.id, title: i.title })),
    accommodations: accommodations.map((a) => ({ id: a.id, name: a.name })),
    transports: transports.map((t) => ({
      id: t.id,
      mode: t.mode,
      depPlace: t.fromStopId ? (stopNameById.get(t.fromStopId) ?? null) : null,
      arrPlace: t.toStopId ? (stopNameById.get(t.toStopId) ?? null) : null,
    })),
  });
  // Surprise: the lines leave out money inside a Surprise hidden from the viewer.
  const rateById = new Map(costsWithRates.map((c) => [c.id, c.rateToHome] as const));
  const hiddenOwners = new Set(v.hiddenOwnerIds);
  const lineCosts = costs
    .filter((c) => !c.ownerId || !hiddenOwners.has(c.ownerId))
    .map((c) => ({ ...c, rateToHome: rateById.get(c.id) ?? null }));
  const upcomingPayments = buildUpcomingPayments({ costs: lineCosts, ownerNames, homeCurrency, today });

  // Still to book (spec 2026-10-17 R2): `itemRows`/`accommodations` already
  // carry the Surprise fragments; Wishlist ideas (no Stop, no date) are not in the plan.
  const tzById = new Map(allStopsRaw.map((s) => [s.id, s.timezone] as const));
  const stillToBook = buildStillToBook(
    [
      ...itemRows
        .filter((i) => i.bookingState === "TO_BOOK" && (i.stopId || i.date) && countsTowardDay(i))
        .map((i) => ({ kind: "ITEM" as const, id: i.id, label: i.title, bookingState: "TO_BOOK" as const, bookBy: i.bookBy, date: i.date, stopId: i.stopId })),
      ...transports
        .filter((t) => t.bookingState === "TO_BOOK")
        .map((t) => {
          const { fromTimezone, toTimezone } = endZones(t, (id) => (id ? tzById.get(id) : null));
          const { depTz } = resolveEndpointZones(fromTimezone, toTimezone, {
            depIsHome: t.depIsHome,
            arrIsHome: t.arrIsHome,
            homeTimezone: trip.homeTimezone,
          });
          return {
            kind: "TRANSPORT" as const, id: t.id, label: ownerNames.get(t.id) ?? "Transport", bookingState: "TO_BOOK" as const, bookBy: t.bookBy,
            date: t.depAt ? instantToZonedDateISO(t.depAt, depTz) : null, stopId: t.anchorStopId ?? t.fromStopId ?? t.toStopId,
          };
        }),
      ...accommodations
        .filter((a) => a.bookingState === "TO_BOOK")
        .map((a) => ({ kind: "ACCOMMODATION" as const, id: a.id, label: a.name, bookingState: "TO_BOOK" as const, bookBy: a.bookBy, date: a.checkIn, stopId: a.stopId })),
    ],
    base,
  );

  let steps: NextStep[];
  if (trip.startDate) {
    const nudgeInput: DatedTripNudgesInput = {
      allStops: allStopsRaw, // sortOrder asc — first/last drive the flight nudges
      transports: transports as FlagTransport[],
      home: tripHomeBase(trip),
      roundTrip: trip.roundTrip,
      undatedChapterCount,
      hasPackingList: packingCount > 0,
      hasPretripList: pretripCount > 0,
      bookingConfirmationsToAdd: bookingConfirmationsToAdd.length,
      surprisesToReveal: nudgesShown ? surprisesToReveal({ views: v.views, viewerId, today, stops: allStopsRaw, items: itemRows }) : [],
    };
    // D19: Flags are one part of Home; if their reads or detection fail, Home
    // still loads, with every Next step that needs no Flag.
    try {
      const projection = computeProjection({
        trip: { startDate: trip.startDate, hardEndDate: trip.hardEndDate ?? null, roundTrip: trip.roundTrip },
        stops: allStopsRaw,
        transports,
      });
      const travel = await loadTravelLookupFor({ items: itemRows, stops: allStopsRaw, transports, home: homePointOf(trip), hopModes }, new Date(), { polyline: false });
      steps = buildTripNextSteps({
        ...nudgeInput,
        tripBasePath: base,
        phase,
        tripStart: startDate,
        tripEnd: endDate,
        homeTimezone: trip.homeTimezone,
        datedStops: datedStops.map((s) => ({ ...s, timezone: s.timezone ?? "UTC" })),
        roughStopCount,
        accommodations: accommodations as FlagAccommodation[],
        items: items as FlagItem[],
        projectedEnd: projection.projectedEnd,
        hardEndDate: projection.hardEndDate,
        deadline: projection.deadline,
        drivingWindingFactor: trip.drivingWindingFactor,
        drivingAvgSpeedKph: trip.drivingAvgSpeedKph,
        hiddenStopIds: v.hiddenStopIds,
        hiddenItemIds: v.hiddenItemIds,
        today,
        limit: Number.POSITIVE_INFINITY,
        travel,
        hopModes,
        markedFine,
        travelStops: allStopsRaw,
        homePoint: homePointOf(trip),
      });
    } catch (error) {
      console.error("Home planning load: Flags failed, Next steps shown without them", error);
      steps = buildNextSteps({
        flags: [],
        phase,
        tripBasePath: base,
        limit: Number.POSITIVE_INFINITY,
        nudges: datedTripNudges(nudgeInput),
      });
    }
  } else {
    // Sketching: no dates, so no Flags (they need a day window) — only the
    // forward nudges, led by "Set your trip dates".
    steps = buildNextSteps({
      flags: [],
      phase,
      tripBasePath: base,
      limit: Number.POSITIVE_INFINITY,
      nudges: {
        hasDates: false,
        undatedChapterCount,
        hasPackingList: packingCount > 0,
        hasPretripList: pretripCount > 0,
        unbookedTransportCount: transports.filter((t) => !t.depAt).length,
        bookingConfirmationsToAdd: bookingConfirmationsToAdd.length,
        hasHomeBase: !!tripHomeBase(trip),
        hasOutboundLeg: true,
        hasReturnLeg: true,
        roundTrip: trip.roundTrip,
        homeName: trip.homeName,
        firstStopName: null,
        lastStopName: null,
      },
    });
  }
  return { datedStops, planStops, datedChapters, undatedChapterCount, budget, upcomingPayments, steps, stillToBook, confirmations: bookingConfirmationsToAdd };
}

/** Per-request memoised: the phone and desktop Home trees share one load. */
export const loadHomePlanningData = cache(load);
