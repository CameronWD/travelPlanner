import type { ReactNode } from "react";
import { tripPath } from "@/lib/trip-path";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { currentTripTimezone } from "@/lib/tz";
import { orderPlanStops } from "@/lib/plan-order";
import { tripTodayISO } from "@/lib/trip-today";
import { computeTripPhase, type TripPhase } from "@/lib/trip-phase";
import { readTripShell } from "@/lib/trip-shell-reads";
import { latestReviewOpenCount, runningReview } from "@/lib/review-reads";
import { homeReviewLine } from "@/lib/review/view";
import { loadHomeNextSteps, type HomeNextStepsPreloaded } from "@/lib/home-next-steps-loader";
import { loadHomePlanningData, type HomePlanningData } from "@/lib/desktop-home-loader";
import { ReviewHomeLine } from "@/components/trip/home/review-home-line";
import { NextStepsList } from "@/components/trip/home/next-steps-list";

export function homeNextSteps({
  page,
  tripId,
  userId,
  today,
  phase,
  slug,
  timeZone,
  latest,
  running,
  planning,
  reminders,
}: {
  page: string;
  tripId: string;
  userId: string;
  today: string;
  phase: TripPhase;
  slug: string;
  timeZone: string;
  latest: Parameters<typeof homeReviewLine>[0];
  running: Parameters<typeof homeReviewLine>[2];
  planning: Promise<HomePlanningData> | null;
  reminders?: HomeNextStepsPreloaded["reminders"];
}): Promise<ReactNode> {
  const reviewLine = homeReviewLine(latest, { base: tripPath(slug), timeZone, now: new Date() }, running);
  const reviewLineEl = reviewLine ? <ReviewHomeLine text={reviewLine.text} href={reviewLine.href} /> : null;
  return loadHomeNextSteps(tripId, today, phase, userId, { planning: planning ?? undefined, reminders }).then(
    (nextSteps) =>
      nextSteps.all.length > 0 || nextSteps.more.length > 0 || reviewLineEl ? <NextStepsList tripId={tripId} steps={nextSteps} reviewLine={reviewLineEl} /> : null,
    (err) => {
      console.error(`[${page}] failed to load Next steps:`, err);
      return reviewLineEl;
    },
  );
}

export async function loadTripNextSteps(page: string, tripId: string, userId: string): Promise<ReactNode> {
  let reads;
  try {
    reads = await Promise.all([readTripShell(tripId), tripSlugFor(tripId), latestReviewOpenCount(tripId), runningReview(tripId)]);
  } catch (err) {
    console.error(`[${page}] failed to load Next steps:`, err);
    return null;
  }
  const [trip, slug, latest, running] = reads;
  if (!trip) return null;
  const today = tripTodayISO(trip.stops, trip.homeTimezone);
  const phase = computeTripPhase({ startDate: trip.startDate, endDate: trip.endDate, today });
  return homeNextSteps({
    page,
    tripId,
    userId,
    today,
    phase,
    slug,
    timeZone: currentTripTimezone(orderPlanStops(trip.stops), trip.homeTimezone),
    latest,
    running,
    planning: phase === "past" ? null : loadHomePlanningData(tripId, today, phase, trip, userId),
  });
}
