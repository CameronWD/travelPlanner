import { cache } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { tripTodayISO } from "@/lib/trip-today";
import { addDays } from "@/lib/dates";
import { readDayRows, type DayReadContext } from "@/lib/day-reads";
import { buildDayModel, buildDayEntryEditor, buildEditorBase, dayAddTarget, daySurprise } from "@/lib/day-view-model";
import { computeTripPhase } from "@/lib/trip-phase";
import { loadHolidayLines } from "@/lib/holidays/trip-days";
import { loadHopModes } from "@/lib/hop-modes";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { buildDayHopsView } from "@/lib/day-hops-view";
import { effectiveLocalMode, homePointOf } from "@/lib/travel-times/hops";
import type { TransportDepartureEntry } from "@/lib/itinerary";
import type { NowNextTimed } from "@/lib/now-next";
import { firstUpTomorrow, type FirstUp } from "@/lib/tomorrow-first-up";
import {
  TRIP_COST_SELECT,
  editorCosts,
  earliestDeparture,
  departureZone,
  buildNextTransportCard,
  buildTonightCard,
  buildDayWeatherInput,
  type DatedTravellingLead,
  type TravellingExtras,
} from "@/lib/travelling-home-loader";

export type TomorrowView = {
  date: string;
  endDate: string;
  dayNum: number;
  totalDays: number;
  stopName: string | null;
  dayTitle: string | null;
  holidays: string[];
  dayWeatherInput: ReturnType<typeof buildDayWeatherInput>;
  firstUp: FirstUp;
  transportCard: ReturnType<typeof buildNextTransportCard>;
  stayCard: ReturnType<typeof buildTonightCard>;
  dayPlan: DatedTravellingLead["dayPlan"];
  hasEntries: boolean;
  hopsView: TravellingExtras["hopsView"];
  itemDirections: DatedTravellingLead["itemDirections"];
  attachmentsByTarget: DatedTravellingLead["attachmentsByTarget"];
  editor: DatedTravellingLead["editor"];
  today: string;
  freeForm: boolean;
  thingsToDo: DatedTravellingLead["thingsToDo"];
  wishlistIdeas: DatedTravellingLead["wishlistIdeas"];
  nearby: DatedTravellingLead["nearby"];
  addStop: ReturnType<typeof dayAddTarget>["addStop"];
  addHidden: boolean;
};

async function tomorrowOf(ctx: DayReadContext): Promise<{ today: string; date: string } | null> {
  const today = tripTodayISO(await ctx.stopRows, ctx.trip.homeTimezone);
  const date = addDays(today, 1);
  return computeTripPhase({ startDate: ctx.startDate, endDate: ctx.endDate, today }) === "travelling" && date <= ctx.endDate ? { today, date } : null;
}

async function loadTomorrowViewUncached(tripId: string, userId: string | null): Promise<{ kind: "none" } | ({ kind: "tomorrow" } & TomorrowView)> {
  const read = await readDayRows(
    tripId,
    userId,
    async (ctx) => {
      const days = await tomorrowOf(ctx);
      if (!days) return null;
      const [costs, holidayLines, hopModes, markedFine] = await Promise.all([
        db.cost.findMany({ where: { tripId }, select: TRIP_COST_SELECT }),
        loadHolidayLines(tripId, [days.date]),
        loadHopModes(tripId),
        loadMarkedFineRows(tripId),
      ]);
      return { ...days, costs, holidayLines, hopModes, markedFine };
    },
    async (ctx) => {
      const days = await tomorrowOf(ctx);
      return days ? [days.date] : [];
    },
  );
  if (read === "missing") notFound();
  if (read === "dateless" || !read.alongside) return { kind: "none" };

  const { rows, visibility: v, heavyIdsRead } = read;
  const { today, date, costs, holidayLines, hopModes, markedFine } = read.alongside;
  const { trip, startDate, endDate, stops, items, transports, accommodations } = rows;

  const day = buildDayModel(rows, date, { fromHere: false });
  const editor = buildDayEntryEditor(
    rows,
    buildEditorBase(tripId, rows, editorCosts(costs, v.hiddenOwnerIds), heavyIdsRead),
    day,
    computeTripPhase({ startDate, endDate, today }),
  );

  const now = new Date();
  const departure = earliestDeparture(
    (day.dayPlan?.transportEntries ?? []).filter((e): e is TransportDepartureEntry => e.kind === "transport-departure"),
    now,
  );
  const transportCard = departure
    ? buildNextTransportCard({
        id: departure.transport.id,
        depAt: new Date(departure.transport.depAt!),
        dateISO: date,
        depTimeLabel: departure.depTimeLabel,
        depZone: departureZone(departure.transport, stops, trip.homeTimezone, date),
        transport: editor.transports[departure.transport.id] ?? null,
        effectiveDate: today,
        homeName: trip.homeName,
        now,
      })
    : null;

  const itemById = new Map(items.map((i) => [i.id, i] as const));
  const timed: NowNextTimed[] = (day.dayPlan?.timedItems ?? []).flatMap(({ item }) => {
    const row = itemById.get(item.id);
    if (item.skipped || row?.surprise?.youAreSurprised) return [];
    return [{
      type: "item" as const, id: item.id, title: item.title, date, time: item.startTime!, stopId: item.stopId ?? null,
      place: row?.lat != null && row.lng != null ? { lat: row.lat, lng: row.lng } : null, address: item.address ?? null, placeId: row?.placeId ?? null,
    }];
  });
  const firstUp = firstUpTomorrow({
    timed,
    departure: transportCard?.depTimeLabel
      ? { transportId: transportCard.id, time: transportCard.depTimeLabel, label: `${transportCard.fromLabel} → ${transportCard.toLabel}` }
      : null,
  });

  const travel = await loadTravelLookupFor(
    { items, stops, transports, home: homePointOf(trip), hopModes, accommodations },
    now,
    { polyline: false },
  );

  return {
    kind: "tomorrow",
    date,
    endDate,
    dayNum: day.dayNumber,
    totalDays: day.totalDays,
    stopName: day.dayStop?.name ?? null,
    dayTitle: day.dayTitle?.title ?? null,
    holidays: holidayLines.get(date) ?? [],
    dayWeatherInput: buildDayWeatherInput(day.dayStop),
    firstUp,
    transportCard,
    stayCard: buildTonightCard({ accommodation: day.tonight, date, localMode: day.dayStop ? effectiveLocalMode(day.dayStop, transports) : null }),
    dayPlan: day.dayPlan,
    hasEntries: day.hasEntries,
    hopsView: buildDayHopsView({ rows, date, travel, hopModes, markedFine, today }),
    itemDirections: day.itemDirections,
    attachmentsByTarget: day.attachmentsByTarget,
    editor,
    today,
    freeForm: day.freeForm,
    thingsToDo: day.thingsToDo,
    wishlistIdeas: day.ideasWishlist,
    nearby: day.nearby,
    ...dayAddTarget(
      day.dayStop && { id: day.dayStop.id, arriveDate: day.dayStop.arriveDate!, departDate: day.dayStop.departDate! },
      daySurprise(stops, date, day.dayStop?.id ?? null),
    ),
  };
}

export const loadTomorrowView = cache(loadTomorrowViewUncached);
