export function canStepNights(
  stop: { pinned: boolean; departDate: string | null; accommodations: { bookingState?: string | null }[] },
  today: string,
): boolean {
  if (stop.pinned) return false;
  if (stop.accommodations.some((a) => a.bookingState === "BOOKED")) return false;
  return stop.departDate === null || stop.departDate >= today;
}
