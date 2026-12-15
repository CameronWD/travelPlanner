import { db } from "@/lib/db";

/**
 * The Sketching Home's Route card rows (components/trip/home/phase-sketching.tsx).
 * The caller (the Trip Home page) has already checked Trip access.
 *
 * A disabled trip renders as if it had no chapters (Task 13), so the
 * chapters query is skipped entirely rather than fetch-then-discard.
 */
export async function readSketchingPlan(tripId: string, chaptersEnabled: boolean) {
  const [stops, chapters] = await Promise.all([
    db.stop.findMany({
      where: { tripId },
      orderBy: [{ chapterSortOrder: "asc" }, { sortOrder: "asc" }],
      select: { id: true, name: true, country: true, nights: true, chapterId: true, arriveDate: true },
    }),
    chaptersEnabled
      ? db.chapter.findMany({
          where: { tripId },
          orderBy: { name: "asc" },
          select: { id: true, name: true, colour: true },
        })
      : Promise.resolve([]),
  ]);
  return { stops, chapters };
}
