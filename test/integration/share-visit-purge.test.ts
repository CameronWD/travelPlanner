import { afterAll, beforeAll, describe, expect, it } from "vitest";

type DbModule = typeof import("@/lib/db");

const LINK_ID = "purge-share-link";
const TRIP_ID = "purge-share-trip";
const DAY_MS = 86_400_000;

describe.skipIf(process.env.INTEGRATION !== "1")("Share visit clean-up (real Postgres)", () => {
  let db: DbModule["db"];
  let purgeOldShareVisits: typeof import("@/lib/share-visits/purge").purgeOldShareVisits;
  let retentionDays: number;
  let cutoffDayCreated: string | null = null;

  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const dayOf = (d: Date) => d.toISOString().slice(0, 10);

  async function clean() {
    await db.shareVisit.deleteMany({ where: { shareLinkId: LINK_ID } });
    await db.shareVisitBackfill.deleteMany({ where: { country: "ZZ" } });
    await db.shareVisitBackfillDay.deleteMany({ where: { day: { startsWith: "19" } } });
    if (cutoffDayCreated) await db.shareVisitBackfillDay.deleteMany({ where: { day: cutoffDayCreated } });
  }

  const visit = (id: string, occurredAt: Date) => ({
    id,
    shareLinkId: LINK_ID,
    tripId: TRIP_ID,
    page: "share",
    startsVisit: true,
    visitorCode: "purge-code",
    device: "phone",
    occurredAt,
  });

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    ({ purgeOldShareVisits } = await import("@/lib/share-visits/purge"));
    ({ RETENTION_DAYS: retentionDays } = await import("@/lib/usage/lists"));
    await clean();
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("deletes old rows and old backfill days, and keeps fresh ones and the cutoff day", async () => {
    const cutoffDay = dayOf(ago(retentionDays));
    await db.shareVisit.createMany({
      data: [
        visit("purge-old", ago(retentionDays + 5)),
        visit("purge-fresh", ago(1)),
      ],
    });
    await db.shareVisitBackfill.createMany({
      data: [
        { id: "purge-bf-old", day: "1900-01-01", page: "share", country: "ZZ", device: "phone", opens: 1 },
        { id: "purge-bf-cutoff", day: cutoffDay, page: "share", country: "ZZ", device: "phone", opens: 1 },
        { id: "purge-bf-fresh", day: dayOf(ago(1)), page: "share", country: "ZZ", device: "phone", opens: 1 },
      ],
    });
    // day is the primary key: if a real row already sits on the cutoff day, it is kept either way, so only create one that is ours.
    const cutoffDayExisted = !!(await db.shareVisitBackfillDay.findUnique({ where: { day: cutoffDay } }));
    cutoffDayCreated = cutoffDayExisted ? null : cutoffDay;
    await db.shareVisitBackfillDay.createMany({
      data: [
        { day: "1900-01-01", visitors: 1 },
        { day: "1900-01-02", visitors: 1 },
        ...(cutoffDayExisted ? [] : [{ day: cutoffDay, visitors: 1 }]),
      ],
    });

    const deleted = await purgeOldShareVisits(now);

    expect(deleted).toBeGreaterThanOrEqual(1);
    const remaining = await db.shareVisit.findMany({ where: { shareLinkId: LINK_ID }, select: { id: true } });
    expect(remaining.map((r) => r.id)).toEqual(["purge-fresh"]);
    const backfill = await db.shareVisitBackfill.findMany({ where: { country: "ZZ" }, select: { id: true } });
    expect(backfill.map((r) => r.id).sort()).toEqual(["purge-bf-cutoff", "purge-bf-fresh"]);
    expect(await db.shareVisitBackfillDay.count({ where: { day: { startsWith: "19" } } })).toBe(0);
    expect(await db.shareVisitBackfillDay.findUnique({ where: { day: cutoffDay } })).not.toBeNull();
  });
});
