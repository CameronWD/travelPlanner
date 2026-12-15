import { db } from "@/lib/db";

/**
 * The Sketching Home's Route card rows (components/trip/home/phase-sketching.tsx).
 * The caller (the Trip Home page) has already checked Trip access.
 */
export async function readSketchingPlan(tripId: string) {
  const stops = await db.stop.findMany({
    where: { tripId },
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true, country: true, nights: true, arriveDate: true },
  });
  return { stops };
}
