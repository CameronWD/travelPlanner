import { countsTowardDay } from "@/lib/itinerary";
import { resolvedPlanHops, resolvedStartHop } from "@/lib/day-map";
import { flagDisplayMessage, flagTightConnections, type Flag } from "@/lib/flags";
import { applyMarkedFine, type MarkedFineRow } from "@/lib/flag-dismissals";
import type { HopModeChoice, TravelLookup } from "@/lib/travel-times/hops";
import type { DayRows } from "@/lib/day-view-model";

export interface DayHopEntry {
  fromItemId: string;
  toItemId: string;
  fromTitle: string;
  toTitle: string;
  minutes: number;
  travel: "walk" | "drive" | "transit";
  estimated: boolean;
  mode: HopModeChoice;
  modeSetByHand: boolean;
  start?: true;
}

export interface DayHopWarning {
  fine: { flagId: string; fingerprint: string; between: { from: string; to: string } };
  severity: string;
  message: string;
  hop: Flag["hop"];
}

export interface DayMarkedFine {
  flagId: string;
  message: string;
  markedByName: string;
  between: { from: string; to: string };
}

export interface DayHopsView {
  hops: DayHopEntry[];
  feasibility: DayHopWarning[];
  markedFine: DayMarkedFine[];
}

export interface DayHopsViewInput {
  rows: Pick<DayRows, "trip" | "items" | "stops" | "transports" | "accommodations">;
  date: string;
  travel: TravelLookup;
  hopModes: Map<string, HopModeChoice>;
  markedFine: MarkedFineRow[];
  today?: string | null;
}

export function buildDayHopsView({ rows, date, travel, hopModes, markedFine: markedFineRows, today }: DayHopsViewInput): DayHopsView {
  const { trip, items, stops, transports, accommodations } = rows;
  const dayItems = items.filter((it) => it.date === date && countsTowardDay(it));

  const tight = applyMarkedFine(
    flagTightConnections(
      dayItems.map((it) => ({ id: it.id, title: it.title, stopId: it.stopId, date: it.date, startTime: it.startTime, endTime: it.endTime, sortOrder: it.sortOrder, lat: it.lat, lng: it.lng, endLat: it.endLat, endLng: it.endLng, unplanned: it.unplanned })),
      transports.map((t) => ({ id: t.id, fromStopId: t.fromStopId, toStopId: t.toStopId, mode: t.mode })),
      { windingFactor: trip.drivingWindingFactor, avgSpeedKph: trip.drivingAvgSpeedKph, lookup: travel, travelStops: stops, hopModes },
    ),
    markedFineRows,
  );
  const wholePast = !!today && date < today;
  const feasibility = wholePast ? [] : tight.shown.map((f) => ({
    fine: { flagId: f.id, fingerprint: f.fingerprint, between: f.between },
    severity: f.severity,
    message: flagDisplayMessage(f),
    hop: f.hop,
  }));
  const markedFine = wholePast ? [] : tight.markedFine.map((f) => ({ flagId: f.id, message: flagDisplayMessage(f), markedByName: f.markedByName, between: f.between }));

  const titleById = new Map(items.map((it) => [it.id, it.title]));
  const hopInput = {
    dayItems,
    stops,
    transports,
    lookup: travel,
    estimateOpts: { windingFactor: trip.drivingWindingFactor, avgSpeedKph: trip.drivingAvgSpeedKph },
    hopModes,
  };
  const startHop = resolvedStartHop({ ...hopInput, accommodations, date });
  const hops: DayHopEntry[] = [
    ...(startHop
      ? [{
          start: true as const,
          fromItemId: startHop.fromId,
          toItemId: startHop.toId,
          fromTitle: accommodations.find((a) => a.id === startHop.fromId)?.name ?? "",
          toTitle: titleById.get(startHop.toId) ?? "",
          minutes: Math.round(startHop.resolved.minutes),
          travel: startHop.resolved.mode,
          estimated: startHop.resolved.estimated,
          mode: startHop.localMode,
          modeSetByHand: false,
        }]
      : []),
    ...resolvedPlanHops(hopInput).map(({ fromId, toId, resolved, forced }) => ({
      fromItemId: fromId,
      toItemId: toId,
      fromTitle: titleById.get(fromId) ?? "",
      toTitle: titleById.get(toId) ?? "",
      minutes: Math.round(resolved.minutes),
      travel: resolved.mode,
      estimated: resolved.estimated,
      mode: forced ?? (resolved.mode === "walk" ? "WALK" : resolved.mode === "drive" ? "DRIVE" : "TRANSIT"),
      modeSetByHand: forced !== undefined,
    })),
  ];

  return { hops, feasibility, markedFine };
}
