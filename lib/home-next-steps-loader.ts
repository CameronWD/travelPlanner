import { cache } from "react";
import { db } from "@/lib/db";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath, tripSubPath } from "@/lib/trip-path";
import type { TripPhase } from "@/lib/trip-phase";
import { loadHomePlanningData, type HomePlanningData } from "@/lib/desktop-home-loader";
import { listRemindersForTrip, type ReminderItem } from "@/lib/reminder-reads";
import type { NextStep } from "@/lib/next-steps";
import { buildHomeNextSteps, type HomeNextSteps } from "@/lib/home-next-steps";

const TRIP_SELECT = {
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
  homeCountryCode: true,
  homeTimezone: true,
  roundTrip: true,
  chaptersEnabled: true,
} as const;

export interface HomeNextStepsPreloaded {
  planning: HomePlanningData;
  reminders: ReminderItem[];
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

async function load(
  tripId: string,
  today: string,
  phase: TripPhase,
  viewerId: string,
  preloaded?: HomeNextStepsPreloaded,
): Promise<HomeNextSteps> {
  const [slug, { planning, reminders }] = await Promise.all([
    tripSlugFor(tripId),
    preloaded ??
      Promise.all([
        db.trip.findUniqueOrThrow({ where: { id: tripId }, select: TRIP_SELECT }),
        listRemindersForTrip(tripId, today),
      ]).then(async ([trip, reminders]) => ({
        planning: await loadHomePlanningData(tripId, today, phase, trip, viewerId),
        reminders,
      })),
  ]);
  const basePath = tripPath(slug);
  return buildHomeNextSteps({
    steps: planning.planStops.length === 0 && phase !== "past" ? [...planning.steps, firstStopStep(basePath)] : planning.steps,
    stillToBook: planning.stillToBook,
    reminders,
    payments: planning.upcomingPayments,
    confirmations: planning.confirmations,
    today,
    basePath,
  });
}

export const loadHomeNextSteps = cache(load);
