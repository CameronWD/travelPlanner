import type { ReactNode } from "react";
import { tripTodayISO } from "@/lib/trip-today";
import { computeTripPhase, type TripPhase } from "@/lib/trip-phase";
import { readTripShell } from "@/lib/trip-shell-reads";
import { loadHomeNextSteps, type HomeNextStepsPreloaded } from "@/lib/home-next-steps-loader";
import { loadHomePlanningData, type HomePlanningData } from "@/lib/desktop-home-loader";
import { NextStepsList } from "@/components/trip/home/next-steps-list";

export function homeNextSteps({
  page,
  tripId,
  userId,
  today,
  phase,
  planning,
  reminders,
}: {
  page: string;
  tripId: string;
  userId: string;
  today: string;
  phase: TripPhase;
  planning: Promise<HomePlanningData> | null;
  reminders?: HomeNextStepsPreloaded["reminders"];
}): Promise<ReactNode> {
  return loadHomeNextSteps(tripId, today, phase, userId, { planning: planning ?? undefined, reminders }).then(
    (nextSteps) =>
      nextSteps.all.length > 0 || nextSteps.more.length > 0 ? <NextStepsList tripId={tripId} steps={nextSteps} /> : null,
    (err) => {
      console.error(`[${page}] failed to load Next steps:`, err);
      return null;
    },
  );
}

export async function loadTripNextSteps(page: string, tripId: string, userId: string): Promise<ReactNode> {
  let trip;
  try {
    trip = await readTripShell(tripId);
  } catch (err) {
    console.error(`[${page}] failed to load Next steps:`, err);
    return null;
  }
  if (!trip) return null;
  const today = tripTodayISO(trip.stops, trip.homeTimezone);
  const phase = computeTripPhase({ startDate: trip.startDate, endDate: trip.endDate, today });
  return homeNextSteps({
    page,
    tripId,
    userId,
    today,
    phase,
    planning: phase === "past" ? null : loadHomePlanningData(tripId, today, phase, trip, userId),
  });
}
