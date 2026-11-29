import { cache } from "react";
import { db } from "@/lib/db";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import type { TripPhase } from "@/lib/trip-phase";
import { loadHomePlanningData } from "@/lib/desktop-home-loader";
import { loadBookingConfirmationsToAdd } from "@/lib/booking-confirmations-loader";
import { listRemindersForTrip } from "@/lib/reminder-reads";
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

async function load(tripId: string, today: string, phase: TripPhase, viewerId: string): Promise<HomeNextSteps> {
  const sketching = phase === "sketching";
  const [trip, slug, reminders, confirmations] = await Promise.all([
    db.trip.findUniqueOrThrow({ where: { id: tripId }, select: TRIP_SELECT }),
    tripSlugFor(tripId),
    listRemindersForTrip(tripId, today),
    sketching ? Promise.resolve([]) : loadBookingConfirmationsToAdd(tripId, viewerId),
  ]);
  const planning = await loadHomePlanningData(tripId, today, phase, trip, viewerId);
  return buildHomeNextSteps({
    steps: planning.steps,
    stillToBook: sketching ? [] : planning.stillToBook,
    reminders,
    payments: sketching ? [] : planning.upcomingPayments,
    confirmations,
    today,
    basePath: tripPath(slug),
  });
}

export const loadHomeNextSteps = cache(load);
