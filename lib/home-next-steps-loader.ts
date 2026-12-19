import { cache } from "react";
import { db } from "@/lib/db";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath, tripSubPath } from "@/lib/trip-path";
import type { TripPhase } from "@/lib/trip-phase";
import { loadHomePlanningData, type HomePlanningData, type HomeTripInput } from "@/lib/desktop-home-loader";
import { listRemindersForTrip, type ReminderItem } from "@/lib/reminder-reads";
import type { NextStep } from "@/lib/next-steps";
import { buildHomeNextSteps, isBookFlagId, type HomeNextSteps } from "@/lib/home-next-steps";

export const TRIP_SELECT = {
  id: true,
  startDate: true,
  endDate: true,
  hardEndDate: true,
  homeCurrency: true,
  drivingWindingFactor: true,
  drivingAvgSpeedKph: true,
  homeName: true,
  homeLat: true,
  homeLng: true,
  homeAddressLat: true,
  homeAddressLng: true,
  homeCountryCode: true,
  homeTimezone: true,
  roundTrip: true,
} as const;

export interface HomeNextStepsPreloaded {
  /** Unused, and needn't be loaded, while Past. */
  planning?: HomePlanningData | Promise<HomePlanningData>;
  trip?: HomeTripInput;
  reminders?: ReminderItem[];
}

function firstStopStep(basePath: string): NextStep {
  return {
    id: "nudge-first-stop",
    title: "Add your first stop",
    subtitle: "The route fills in as you go",
    href: tripSubPath(basePath, "/plan?add=stop"),
    severity: "info",
    source: "nudge",
  };
}

// While Travelling the list is what is due, not planning: no nudges (the
// reveal nudge has its own card there) and no info Flags. The book-by Flags
// stay because they mark which bookings are overdue.
function travellingStep(step: NextStep): boolean {
  return isBookFlagId(step.id) || (step.source === "flag" && step.severity === "warning");
}

function moreFlagsFor(phase: TripPhase, planning: HomePlanningData): NextStep[] {
  if (phase !== "travelling") return [];
  return planning.steps.filter((step) => step.source === "flag" && !travellingStep(step));
}

function stepsFor(phase: TripPhase, planning: HomePlanningData, basePath: string): NextStep[] {
  if (phase === "travelling") return planning.steps.filter(travellingStep);
  if ((phase === "planning" || phase === "final-prep") && planning.planStops.length === 0) {
    return [...planning.steps, firstStopStep(basePath)];
  }
  return planning.steps;
}

async function loadPlanning(tripId: string, today: string, phase: TripPhase, viewerId: string, known?: HomeTripInput): Promise<HomePlanningData> {
  const trip = known ?? (await db.trip.findUniqueOrThrow({ where: { id: tripId }, select: TRIP_SELECT }));
  return loadHomePlanningData(tripId, today, phase, trip, viewerId);
}

async function load(
  tripId: string,
  today: string,
  phase: TripPhase,
  viewerId: string,
  preloaded?: HomeNextStepsPreloaded,
): Promise<HomeNextSteps> {
  const [slug, reminders, planning] = await Promise.all([
    tripSlugFor(tripId),
    preloaded?.reminders ?? listRemindersForTrip(tripId, today),
    phase === "past" ? null : (preloaded?.planning ?? loadPlanning(tripId, today, phase, viewerId, preloaded?.trip)),
  ]);
  const basePath = tripPath(slug);
  return buildHomeNextSteps({
    steps: planning ? stepsFor(phase, planning, basePath) : [],
    moreFlags: planning ? moreFlagsFor(phase, planning) : [],
    stillToBook: planning?.stillToBook ?? [],
    reminders,
    payments: planning?.upcomingPayments ?? [],
    confirmations: planning?.confirmations ?? [],
    today,
    basePath,
  });
}

export const loadHomeNextSteps = cache(load);
