/**
 * The Travelling Home's ONE query path (spec D, Task 17): the phone Phase
 * (components/trip/home/phase-travelling.tsx, layout "phone") and the desktop
 * (lg+) 3-row grid (same component, layout "desktop") both render from this
 * model on the same request. Wrapped in React's `cache()` so the second call
 * — keyed on the primitive (tripId, userId) — is free.
 *
 * Deliberately NO auth import: the only caller is the trip Home page, which
 * has already run `requireTripAccess`.
 *
 * Its day is read by `readDayRows` (lib/day-reads.ts) and assembled by
 * `buildDayModel` (lib/day-view-model.ts) — the Day view's own read and
 * assembly — so Today and the Day view agree by construction (card 3.M).
 * Surprise (ADR 0051): readDayRows applies the viewer's fragments, masking
 * and placeholders; this loader's own Cost read is whole: money stays in
 * spend so far (CONTEXT.md Surprise). The planner's own
 * Surprises whose day has come (the Stop's arrive date or the Item's day on
 * or before the Trip's today) become `revealNudges`, the same nudge the
 * Planning Home's Next steps show.
 */
import { cache } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { tripTodayISO } from "@/lib/trip-today";
import { effectiveTodayISO, type TransportDepartureEntry } from "@/lib/itinerary";
import { buildDayModel, daySurprise, buildDayEntryEditor, buildEditorBase, nightOfStay } from "@/lib/day-view-model";
import { computeTripPhase } from "@/lib/trip-phase";
import { withDayMapHops } from "@/lib/day-map";
import { effectiveLocalMode, homePointOf, type LocalMode } from "@/lib/travel-times/hops";
import { loadHolidayLines } from "@/lib/holidays/trip-days";
import { loadHopModes } from "@/lib/hop-modes";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { buildDayHopsView } from "@/lib/day-hops-view";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { readDayRows } from "@/lib/day-reads";
import { buildSpendSoFar, type SpendCost } from "@/lib/money/spend-so-far";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import { zoneLabel } from "@/lib/time-display";
import type { TransportMode } from "@/lib/enum-values";
import { withPaidRates } from "@/lib/money/budget";
import { loadTodaysJournal } from "@/lib/journal-loader";
import { countSnacksWaiting, visibleSnackStopOptions } from "@/lib/snack-loader";
import { surprisesToReveal } from "@/lib/next-steps-builder";
import { revealSurpriseStep } from "@/lib/next-steps";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { readExchangeRates } from "@/lib/exchange-rate-reads";
import { tripPath } from "@/lib/trip-path";
import { nowNext, whereYouAre, type NowNextTimed } from "@/lib/now-next";
import { addDays } from "@/lib/dates";
import { directionsBackUrl } from "@/lib/map/maps";

export const TRIP_COST_SELECT = {
  id: true, costMinor: true, paidMinor: true, paidCurrency: true, currency: true, rateToHome: true, paidAt: true, refundMinor: true, refundedAt: true, dueDate: true,
  ownerType: true, ownerId: true, label: true, category: true, settlement: true,
} as const;

export function editorCosts<C extends { ownerId: string | null; ownerType: string }>(costs: C[], hiddenOwnerIds: readonly string[]) {
  const hidden = new Set(hiddenOwnerIds);
  return costs.filter((c) => c.ownerId && !hidden.has(c.ownerId) && (c.ownerType === "ITEM" || c.ownerType === "TRANSPORT" || c.ownerType === "ACCOMMODATION"));
}

export function earliestDeparture<E extends { transport: { depAt?: Date | string | null } }>(departures: E[], now: Date): E | null {
  return departures
    .filter((e) => e.transport.depAt != null && new Date(e.transport.depAt) > now)
    .sort((a, b) => new Date(a.transport.depAt!).getTime() - new Date(b.transport.depAt!).getTime())[0] ?? null;
}

export function departureZone(
  transport: { depIsHome?: boolean | null; fromStopId?: string | null; depTimezone?: string | null },
  stops: readonly { id: string; timezone: string | null }[],
  homeTimezone: string | null,
  date: string,
): string {
  // A Home departure has no fromStop of its own (CONTEXT.md "Home base"): its
  // zone is the Trip's own `homeTimezone` when set — otherwise unchanged (a
  // Stop's own zone, else no "→ UTC").
  return zoneLabel(
    (transport.depIsHome && homeTimezone) || stops.find((s) => s.id === transport.fromStopId)?.timezone || transport.depTimezone,
    date,
  );
}

async function loadTravellingLeadUncached(tripId: string, userId: string | null) {
  // Reminders are NOT read here: the trip Home page reads them once for Next
  // steps in every Phase.
  const read = await readDayRows(tripId, userId, async (ctx) => {
    // Today's day for the Journal and Snacks alike: both open on day 1 and
    // never for a day still ahead (CONTEXT.md "Journal"), clamped to the Trip's
    // own range — the same day this Phase treats as "today".
    const openDay = ctx.stopRows.then((rows) => {
      const tripToday = tripTodayISO(rows, ctx.trip.homeTimezone);
      return userId && tripToday >= ctx.startDate
        ? { rows, viewerId: userId, date: effectiveTodayISO(tripToday, ctx.startDate, ctx.endDate) }
        : null;
    });
    const holidayLines = ctx.stopRows.then((rows) =>
      loadHolidayLines(tripId, [effectiveTodayISO(tripTodayISO(rows, ctx.trip.homeTimezone), ctx.startDate, ctx.endDate)]),
    );
    const [costs, slug, holidays, open] = await Promise.all([
      db.cost.findMany({ where: { tripId }, select: TRIP_COST_SELECT }),
      // For the reveal nudges' links; cache()d, so the Phase's own read is free.
      tripSlugFor(tripId),
      holidayLines,
      openDay,
    ]);
    return { costs, slug, holidayLines: holidays, openDay: open };
  }, (ctx) =>
    ctx.stopRows.then((rows) => {
      const today = effectiveTodayISO(tripTodayISO(rows, ctx.trip.homeTimezone), ctx.startDate, ctx.endDate);
      return [today, addDays(today, 1)];
    }),
  );
  if (read === "missing") notFound();
  // A date-less trip has no calendar to anchor "today" against — the Phase
  // renders its empty treatment.
  if (read === "dateless") return { kind: "no-dates" as const };

  const { rows, visibility: v, heavyIdsRead, alongside: { costs, slug, holidayLines, openDay } } = read;
  const { trip, startDate, endDate, stops, items, transports, accommodations } = rows;
  const base = tripPath(slug);

  // Trip's reference-timezone "today" (things-to-fix P0-2); every read above
  // is the Plan.
  const today = tripTodayISO(stops, trip.homeTimezone);
  const effectiveDate = effectiveTodayISO(today, startDate, endDate);
  const day = buildDayModel(rows, effectiveDate, { fromHere: effectiveDate === today });
  // Placeholders are hidden from this viewer, so never theirs to reveal.
  const revealNudges = userId
    ? surprisesToReveal({ views: v.views, viewerId: userId, today, stops, items }).map((s) => {
        const { id, title, href } = revealSurpriseStep(s, base);
        return { id, title, href };
      })
    : [];

  // The Day view's own editor for today, so Today's plan rows open the same details. Costs inside a Surprise hidden from the viewer are left out, as the Day view's read does.
  const editor = buildDayEntryEditor(
    rows,
    buildEditorBase(tripId, rows, editorCosts(costs, v.hiddenOwnerIds), heavyIdsRead),
    day,
    computeTripPhase({ startDate, endDate, today }),
  );

  const isBeforeTrip = today < startDate;
  const isAfterTrip = today > endDate;
  const isWithinTrip = today >= startDate && today <= endDate;

  // The next departure that hasn't left yet, from today's entries onward.
  const now = new Date();
  const nextTransportDeps =
    day.itinerary
      .filter((d) => d.dateISO >= effectiveDate)
      .flatMap((d) => d.transportEntries.map((e) => ({ e, dateISO: d.dateISO })))
      .filter((x): x is { e: TransportDepartureEntry; dateISO: string } => x.e.kind === "transport-departure")
      .map(({ e, dateISO }) => Object.assign({}, e, { dateISO }));
  const nextTransportDep = earliestDeparture(nextTransportDeps, now);

  // The next departure, resolved for display (TransportCountdown on the
  // phone, the desktop Today tile).
  const nextTransport =
    nextTransportDep && nextTransportDep.transport.depAt
      ? {
          id: nextTransportDep.transport.id,
          depAt: new Date(nextTransportDep.transport.depAt).toISOString(),
          depTimeLabel: nextTransportDep.depTimeLabel,
          depZone: departureZone(nextTransportDep.transport, stops, trip.homeTimezone, effectiveDate),
          label: buildTransportLabel(nextTransportDep.transport),
          mode: nextTransportDep.transport.mode,
        }
      : null;

  const nextTransportCard = buildNextTransportCard({
    id: nextTransportDep?.transport.id ?? null,
    depAt: nextTransportDep?.transport.depAt ? new Date(nextTransportDep.transport.depAt) : null,
    dateISO: nextTransportDep?.dateISO ?? null,
    depTimeLabel: nextTransport?.depTimeLabel ?? null,
    depZone: nextTransport?.depZone ?? null,
    transport: nextTransportDep ? (editor.transports[nextTransportDep.transport.id] ?? null) : null,
    effectiveDate,
    homeName: trip.homeName,
    now,
  });

  const hereId = whereYouAre(stops, transports, now)?.stopId;
  const here = stops.find((s) => s.id === hereId) ?? null;

  const daySurpriseView = daySurprise(stops, effectiveDate, day.dayStop?.id ?? null);
  const quickAddStop = daySurpriseView?.dayStopHidden ? null : day.dayStop;
  const unplannedAdd =
    effectiveDate !== today || daySurpriseView?.whole
      ? null
      : {
          date: effectiveDate,
          stopId: quickAddStop?.id ?? null,
          rankNear: quickAddStop?.lat != null && quickAddStop.lng != null ? { lat: quickAddStop.lat, lng: quickAddStop.lng } : undefined,
        };

  const itemById = new Map(items.map((i) => [i.id, i] as const));
  const accomById = new Map(accommodations.map((a) => [a.id, a] as const));
  const located = (p: { lat: number | null; lng: number | null } | undefined) =>
    p?.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null;
  const todays: NowNextTimed[] = [
    ...(day.dayPlan?.timedItems ?? []).flatMap(({ item }) => {
      if (item.skipped) return [];
      const row = itemById.get(item.id);
      return [{
        type: "item" as const, id: item.id, title: item.title, date: item.date!, time: item.startTime!,
        stopId: item.stopId ?? null, place: located(row), address: item.address ?? null, placeId: row?.placeId ?? null,
      }];
    }),
    ...(day.dayPlan?.accommodationEntries ?? []).flatMap(({ kind, accommodation: a }) => {
      const checkIn = kind === "accommodation-checkin";
      const time = checkIn ? a.checkInTime : a.checkOutTime;
      if (!time) return [];
      return [{
        type: "accommodation" as const, id: a.id, title: `${checkIn ? "Check-in" : "Check-out"}: ${a.name}`,
        date: checkIn ? a.checkIn : a.checkOut, time, stopId: a.stopId, place: located(accomById.get(a.id)), address: a.address ?? null, placeId: accomById.get(a.id)?.placeId ?? null,
      }];
    }),
  ];
  const tomorrowISO = addDays(effectiveDate, 1);
  const tomorrows: NowNextTimed[] = [
    ...items.flatMap((i) =>
      i.date === tomorrowISO && i.startTime && !i.skipped
        ? [{ type: "item" as const, id: i.id, title: i.title, date: i.date, time: i.startTime, stopId: i.stopId ?? null, place: located(i), address: i.address ?? null, placeId: i.placeId ?? null }]
        : [],
    ),
    ...accommodations.flatMap((a) =>
      [
        { date: a.checkIn, time: a.checkInTime, title: `Check-in: ${a.name}` },
        { date: a.checkOut, time: a.checkOutTime, title: `Check-out: ${a.name}` },
      ].flatMap(({ date, time, title }) =>
        date === tomorrowISO && time
          ? [{ type: "accommodation" as const, id: a.id, title, date, time, stopId: a.stopId, place: located(a), address: a.address ?? null, placeId: a.placeId ?? null }]
          : [],
      ),
    ),
  ];
  const nowNextCard = nowNext(
    {
      stops,
      transports: transports.map((t) => ({ ...t, mode: t.mode as TransportMode })),
      today: effectiveDate,
      todays,
      tomorrows,
      home: { name: trip.homeName, timezone: trip.homeTimezone },
    },
    now,
  );

  return {
    kind: "dated" as const,
    trip,
    // The desktop countdown tile's "at a glance" row (homeStats): the dated
    // Stops this Phase is built from.
    glance: { stops: stops.map((s) => ({ countryCode: s.countryCode })) },
    startDate,
    endDate,
    today,
    effectiveDate,
    isBeforeTrip,
    isAfterTrip,
    isWithinTrip,
    dayNum: day.dayNumber,
    totalDays: day.totalDays,
    // Today's Day title (CONTEXT.md "Day title"; the desktop Today tile's `dayTitle`).
    todaysDayTitle: day.dayTitle?.title ?? null,
    holidays: holidayLines.get(effectiveDate) ?? [],
    dayPlan: day.dayPlan,
    editor,
    hasEntries: day.hasEntries,
    attachmentsByTarget: day.attachmentsByTarget,
    tonightAccom: day.tonight,
    nextTransport,
    nextTransportCard,
    tonightCard: buildTonightCard({ accommodation: day.tonight, date: effectiveDate, localMode: here ? effectiveLocalMode(here, transports) : null }),
    dayWeatherInput: buildDayWeatherInput(day.dayStop),
    nowNext: nowNextCard,
    unplannedAdd,
    effectiveStop: here,
    stopLocated: here ?? undefined,
    localMode: here ? effectiveLocalMode(here, transports) : null,
    homeCurrency: trip.homeCurrency,
    itemDirections: day.itemDirections,
    freeForm: day.freeForm,
    thingsToDo: day.thingsToDo,
    wishlistIdeas: day.ideasWishlist,
    nearby: day.nearby,
    nearbyStarts: day.nearbyStarts,
    revealNudges,
    forExtras: { rows, day, costs, openDay, hiddenStopIds: v.hiddenStopIds },
  };
}

export const loadTravellingLead = cache(loadTravellingLeadUncached);

export type DatedTravellingLead = Extract<Awaited<ReturnType<typeof loadTravellingLeadUncached>>, { kind: "dated" }>;

async function loadTravellingExtrasUncached(tripId: string, userId: string | null) {
  const [lead, exchangeRates, hopModes, markedFine, snacksWaiting] = await Promise.all([
    loadTravellingLead(tripId, userId),
    readExchangeRates(tripId),
    loadHopModes(tripId),
    loadMarkedFineRows(tripId),
    userId ? countSnacksWaiting(tripId, userId) : null,
  ]);
  if (lead.kind === "no-dates") return null;

  const { rows, costs, openDay, hiddenStopIds } = lead.forExtras;
  const { trip, startDate, endDate, stops, items, transports, accommodations } = rows;
  const { effectiveDate } = lead;
  const travelInput = { stops, transports, home: homePointOf(trip), hopModes, accommodations };
  const [wholeTrip, todaysLines, todaysJournal] = await Promise.all([
    loadTravelLookupFor({ items, ...travelInput }, new Date(), { polyline: false }),
    loadTravelLookupFor({ items: items.filter((it) => it.date === effectiveDate), ...travelInput }, new Date(), { legs: false }),
    openDay ? loadTodaysJournal(tripId, openDay.date, openDay.viewerId) : null,
  ]);
  const travel = new Map([...wholeTrip, ...todaysLines]);
  const todaysSnacks =
    openDay && snacksWaiting !== null
      ? { waiting: snacksWaiting, stopOptions: visibleSnackStopOptions(openDay.date, { stops: openDay.rows, hiddenStopIds }) }
      : null;

  const homeCurrency = trip.homeCurrency;
  const spend = buildSpendSoFar({ costs: withPaidRates(costs, exchangeRates, homeCurrency).map((c) => ({ ...c, ownerType: c.ownerType as SpendCost["ownerType"] })), homeCurrency, tripStart: startDate, tripEnd: endDate, today: effectiveDate });

  return {
    spend,
    dayMapModel: withDayMapHops(lead.forExtras.day.dayMap, rows, effectiveDate, travel, hopModes),
    hopsView: buildDayHopsView({ rows, date: effectiveDate, travel, hopModes, markedFine, today: lead.today }),
    todaysJournal,
    todaysSnacks,
  };
}

export const loadTravellingExtras = cache(loadTravellingExtrasUncached);

export type TravellingExtras = NonNullable<Awaited<ReturnType<typeof loadTravellingExtrasUncached>>>;
export type TravellingLeadView = Omit<DatedTravellingLead, "forExtras">;
export type DatedTravellingHome = TravellingLeadView & TravellingExtras;

export function withoutInternals(lead: DatedTravellingLead): TravellingLeadView {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- forExtras holds unmasked Surprise rows; it never reaches the browser
  const { forExtras, ...shown } = lead;
  return shown;
}

export const loadTravellingHome = cache(async (tripId: string, userId: string | null): Promise<{ kind: "no-dates" } | DatedTravellingHome> => {
  const [lead, extras] = await Promise.all([loadTravellingLead(tripId, userId), loadTravellingExtras(tripId, userId)]);
  if (lead.kind === "no-dates" || !extras) return { kind: "no-dates" };
  return { ...withoutInternals(lead), ...extras };
});

function buildTransportLabel(transport: {
  mode: string;
  reference?: string | null;
  depPlace?: string | null;
  arrPlace?: string | null;
}): string {
  const meta = TRANSPORT_MODE_META[transport.mode as TransportMode];
  const modeLabel = meta?.label ?? transport.mode;
  const ref = transport.reference ? ` ${transport.reference}` : "";
  const route =
    transport.depPlace && transport.arrPlace
      ? ` · ${transport.depPlace} → ${transport.arrPlace}`
      : transport.depPlace
        ? ` · from ${transport.depPlace}`
        : transport.arrPlace
          ? ` · to ${transport.arrPlace}`
          : "";
  return `${modeLabel}${ref}${route}`;
}

type CardTransport = {
  mode: string;
  serviceNumber?: string | null;
  fromStopName?: string | null;
  toStopName?: string | null;
  depPlace?: string | null;
  arrPlace?: string | null;
  depIsHome?: boolean | null;
  arrIsHome?: boolean | null;
};

export function buildNextTransportCard(i: {
  id: string | null;
  depAt: Date | null;
  dateISO: string | null;
  depTimeLabel: string | null | undefined;
  depZone: string | null;
  transport: CardTransport | null;
  effectiveDate: string;
  homeName: string | null;
  now: Date;
}) {
  if (!i.id || !i.depAt || !i.dateISO || !i.transport || i.depAt <= i.now) return null;
  const tomorrow = addDays(i.effectiveDate, 1);
  if (i.dateISO !== i.effectiveDate && i.dateISO !== tomorrow) return null;
  const t = i.transport;
  const home = i.homeName || "Home";
  return {
    id: i.id,
    mode: t.mode as TransportMode,
    serviceNumber: t.serviceNumber || null,
    fromLabel: t.fromStopName ?? t.depPlace ?? (t.depIsHome ? home : ""),
    toLabel: t.toStopName ?? t.arrPlace ?? (t.arrIsHome ? home : ""),
    depTimeLabel: i.depTimeLabel ?? null,
    depZone: i.depZone,
    isTomorrow: i.dateISO === tomorrow,
  };
}

export function buildTonightCard(i: {
  accommodation: {
    id: string; name: string; address: string | null; checkIn: string; checkOut: string; checkInTime: string | null;
    confirmation: string | null; lat: number | null; lng: number | null; placeId: string | null;
  } | null;
  date: string;
  localMode: LocalMode | null;
}) {
  const a = i.accommodation;
  if (!a) return null;
  const n = nightOfStay(i.date, a.checkIn, a.checkOut);
  if (!n) return null;
  return {
    id: a.id,
    name: a.name,
    night: n.night,
    of: n.of,
    isCheckInDay: n.night === 1,
    address: a.address,
    checkInTime: a.checkInTime,
    confirmation: a.confirmation,
    directionsHref: directionsBackUrl(a, i.localMode),
  };
}

export function buildDayWeatherInput(stop: { name: string; lat: number | null; lng: number | null; timezone: string | null } | null) {
  return stop?.lat != null && stop.lng != null ? { lat: stop.lat, lng: stop.lng, timezone: stop.timezone ?? "UTC", placeName: stop.name } : null;
}
