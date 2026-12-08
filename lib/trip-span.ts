import { computeProjectedEnd, type ProjectionStop } from "@/lib/firm-up";

export interface TripSpan {
  start: string;
  end: string;
  rough: boolean;
}

export function tripSpan(
  trip: { startDate: string | null; endDate: string | null },
  stops: readonly ProjectionStop[],
): TripSpan | null {
  if (!trip.startDate) return null;
  if (trip.endDate) return { start: trip.startDate, end: trip.endDate, rough: false };
  const end = computeProjectedEnd(stops, trip.startDate);
  return end ? { start: trip.startDate, end, rough: true } : null;
}

export function formatTripSpan(span: TripSpan, format: (start: string, end: string) => string): string {
  const range = format(span.start, span.end);
  return span.rough ? `${range} · rough` : range;
}
