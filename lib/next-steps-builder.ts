/**
 * Pure combiner for a Trip's "Next steps" (the Planning/Final-prep Home's
 * ranked to-do list — see lib/next-steps.ts and CONTEXT.md): detect Flags,
 * assemble the forward-looking nudges, hand both to `buildNextSteps`.
 *
 * Deliberately has NO Prisma/auth imports — lib/desktop-home-loader.ts (the
 * trip Home's planning read, which feeds Home's Next steps and the trips
 * list's featured card) calls this one function. Keeping it pure/DB-free also
 * means importing it never pulls in `@/lib/guards`' Better Auth dependency —
 * pulling that into a test that doesn't expect it breaks module resolution
 * (see phase-planning.test.tsx).
 */
import {
  detectFlags,
  type FlagStop,
  type FlagTransport,
  type FlagAccommodation,
  type FlagItem,
} from "@/lib/flags";
import { buildNextSteps, type NextStep, type NudgeInput, type SurpriseToReveal } from "@/lib/next-steps";
import { applyMarkedFine, type MarkedFineRow } from "@/lib/flag-dismissals";
import { hasOutboundLeg, hasReturnLeg, type HomeBase } from "@/lib/home-base";
import type { TripPhase } from "@/lib/trip-phase";
import type { TripDeadline } from "@/lib/trip-deadline";
import type { SurpriseView } from "@/lib/surprise";
import type { HopModeChoice, HopStopRow, Pt, TravelLookup } from "@/lib/travel-times/hops";

export interface BuildTripNextStepsInput {
  tripBasePath: string;
  phase: TripPhase;
  tripStart: string;
  tripEnd: string;
  roundTrip: boolean;
  home: HomeBase | null;
  /** Dated (scheduled) Stops, in canonical plan order — see ADR 0038. */
  datedStops: FlagStop[];
  roughStopCount: number;
  /** All Stops (dated + rough), in sortOrder — first/last drive the outbound/return-leg nudges. */
  allStops: { id: string; name: string }[];
  transports: FlagTransport[];
  accommodations: FlagAccommodation[];
  items: FlagItem[];
  projectedEnd: string | null;
  hardEndDate: string | null;
  /** The Trip's deadline from getTripProjection (ADR 0068); omitted → derived from hardEndDate. */
  deadline?: TripDeadline | null;
  drivingWindingFactor: number;
  drivingAvgSpeedKph: number;
  /** The Trip's Home base IANA timezone (spec 2026-10-14, TB-01) — a Home-flagged transport end reads its calendar date in this zone; omitted → UTC. */
  homeTimezone?: string | null;
  undatedChapterCount: number;
  hasPackingList: boolean;
  hasPretripList: boolean;
  /** Surprise Stops hidden from the viewer: no Flag about their inside (lib/flags.ts); omitted → none. */
  hiddenStopIds?: readonly string[];
  /** Items hidden from the viewer by a Surprise (placeholders included): no planning Flag names them; omitted → none. */
  hiddenItemIds?: readonly string[];
  /** The Trip's own today (lib/trip-today.ts): the book-by and still-to-book Flags count from it (spec 2026-10-17 R7). */
  today: string;
  /** The viewer's own Surprises whose day has come (lib/next-steps.ts); omitted → none. */
  surprisesToReveal?: SurpriseToReveal[];
  bookingConfirmationsToAdd?: number;
  /** Cap on the ranked list (buildNextSteps defaults to 4); pass Infinity for all. */
  limit?: number;
  /** Stored Travel times (required; an empty Map estimates), every plan Stop as keyed, and the Home point (lib/flags.ts DetectFlagsInput). */
  travel: TravelLookup;
  travelStops?: HopStopRow[];
  homePoint?: Pt | null;
  hopModes?: ReadonlyMap<string, HopModeChoice>;
  /** The Trip's Marked fine rows (lib/flag-dismissals-read.ts): a Marked fine Flag is no Next step. */
  markedFine: readonly MarkedFineRow[];
}

/** Pure: Flags + nudges → the ranked Next steps list. */
export function buildTripNextSteps(input: BuildTripNextStepsInput): NextStep[] {
  // First/last Stop across ALL Stops (dated + rough), in sortOrder — both the
  // home-connection Flag below and the outbound/return-leg nudges read this
  // same pair (spec 2026-10-14, TB-01: matches lib/flags-loader.ts's
  // flagsFromRows, so the Home nudge and the Flags list never drift apart).
  const firstStop = input.allStops[0] ?? null;
  const lastStop = input.allStops[input.allStops.length - 1] ?? null;

  const detected = detectFlags({
    stops: input.datedStops,
    transports: input.transports,
    accommodations: input.accommodations,
    items: input.items,
    tripStart: input.tripStart,
    tripEnd: input.tripEnd,
    roughStopCount: input.roughStopCount,
    projectedEnd: input.projectedEnd,
    hardEndDate: input.hardEndDate,
    deadline: input.deadline,
    drivingWindingFactor: input.drivingWindingFactor,
    drivingAvgSpeedKph: input.drivingAvgSpeedKph,
    home: input.home,
    homeTimezone: input.homeTimezone,
    roundTrip: input.roundTrip,
    homeFirstStop: firstStop,
    homeLastStop: lastStop,
    hiddenStopIds: input.hiddenStopIds,
    hiddenItemIds: input.hiddenItemIds,
    today: input.today,
    stopNames: new Map(input.allStops.map((s) => [s.id, s.name])),
    travel: input.travel,
    travelStops: input.travelStops,
    homePoint: input.homePoint,
    hopModes: input.hopModes,
  });

  return buildNextSteps({
    flags: applyMarkedFine(detected, input.markedFine).shown,
    phase: input.phase,
    nudges: datedTripNudges(input),
    tripBasePath: input.tripBasePath,
    limit: input.limit,
  });
}

export type DatedTripNudgesInput = Pick<
  BuildTripNextStepsInput,
  | "allStops"
  | "transports"
  | "home"
  | "roundTrip"
  | "undatedChapterCount"
  | "hasPackingList"
  | "hasPretripList"
  | "bookingConfirmationsToAdd"
  | "surprisesToReveal"
>;

/** Pure: a dated Trip's forward nudges, the Next steps that need no Flag detection. */
export function datedTripNudges(input: DatedTripNudgesInput): NudgeInput {
  const firstStop = input.allStops[0] ?? null;
  const lastStop = input.allStops[input.allStops.length - 1] ?? null;
  return {
    hasDates: true,
    undatedChapterCount: input.undatedChapterCount,
    hasPackingList: input.hasPackingList,
    hasPretripList: input.hasPretripList,
    unbookedTransportCount: input.transports.filter((t) => !t.depAt).length,
    bookingConfirmationsToAdd: input.bookingConfirmationsToAdd ?? 0,
    hasHomeBase: !!input.home,
    hasOutboundLeg: hasOutboundLeg(input.transports, firstStop?.id ?? null),
    hasReturnLeg: hasReturnLeg(input.transports, lastStop?.id ?? null),
    roundTrip: input.roundTrip,
    homeName: input.home?.name ?? null,
    firstStopName: firstStop?.name ?? null,
    lastStopName: lastStop?.name ?? null,
    firstStopId: firstStop?.id ?? null,
    lastStopId: lastStop?.id ?? null,
    surprisesToReveal: input.surprisesToReveal,
  };
}

/**
 * Pure: the viewer's own live Surprises whose day has come, for the reveal
 * nudge (CONTEXT.md Surprise: "The planner's Home nudges them to reveal it on
 * the Stop's arrive date or the Item's day"). `views` holds only live
 * Surprises; a Stop with no arrive date or an Item with no day never comes
 * due. Only rows the caller read (`stops`, `items`) can come due, so a
 * Surprise in another plan is never nudged.
 */
export function surprisesToReveal(input: {
  views: { stops: Map<string, SurpriseView>; items: Map<string, SurpriseView> };
  viewerId: string;
  today: string;
  stops: ReadonlyArray<{ id: string; name: string; arriveDate: string | null }>;
  items: ReadonlyArray<{ id: string; title: string; date: string | null; stopId: string | null }>;
}): SurpriseToReveal[] {
  const mine = (view: SurpriseView | undefined) => view?.plannerId === input.viewerId;
  return [
    ...input.stops
      .filter((s) => mine(input.views.stops.get(s.id)) && s.arriveDate !== null && s.arriveDate <= input.today)
      .map((s) => ({ id: s.id, kind: "STOP" as const, label: s.name, stopId: s.id })),
    ...input.items
      .filter((i) => mine(input.views.items.get(i.id)) && i.date !== null && i.date <= input.today)
      .map((i) => ({ id: i.id, kind: "ITEM" as const, label: i.title, stopId: i.stopId })),
  ];
}
