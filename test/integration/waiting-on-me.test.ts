import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));

import { db } from "@/lib/db";
import { loadWaitingOnMe } from "@/lib/waiting-on-me";

const A = "it-wom-a";
const B = "it-wom-b";
const TRIP_ID = "it-wom-trip";
const DAY1 = "2026-12-10";
const DAY2 = "2026-12-11";
const DAY3 = "2026-12-12";

async function entry(authorId: string, date: string) {
  const photo = await db.attachment.create({ data: { tripId: TRIP_ID, targetType: "JOURNAL", targetId: date, filename: "d.png", mime: "image/png", size: 1, url: "", uploadedById: authorId } });
  await db.journalEntry.create({ data: { tripId: TRIP_ID, date, authorId, body: "", photoId: photo.id } });
}

describe.skipIf(process.env.INTEGRATION !== "1")("what is waiting on a Traveller (real Postgres)", () => {
  beforeAll(async () => {
    for (const id of [A, B]) {
      await db.user.upsert({ where: { id }, update: {}, create: { id, email: `${id}@example.test`, name: id } });
    }
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Waiting", homeCurrency: "AUD", createdById: A,
        startDate: DAY1, endDate: "2026-12-20",
        members: { create: [{ userId: A, role: "owner" }, { userId: B, role: "member" }] },
      },
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${DAY3}T12:00:00Z`));
  });

  afterAll(async () => {
    vi.useRealTimers();
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.user.deleteMany({ where: { id: { in: [A, B] } } });
  });

  it("holds the Snacks with no Verdict from the Traveller and the Journal days they have not written", async () => {
    const snack = (id: string, name: string) => db.snack.create({ data: { id, tripId: TRIP_ID, date: DAY2, name, addedById: A } });
    await snack("it-wom-s1", "S1");
    await snack("it-wom-s2", "S2");
    await snack("it-wom-s3", "S3");
    await db.snackVerdict.create({ data: { snackId: "it-wom-s1", authorId: A, score: 4 } });
    await db.snackVerdict.create({ data: { snackId: "it-wom-s2", authorId: A, score: null } });
    await entry(B, DAY1);
    await entry(A, DAY2);

    const forA = await loadWaitingOnMe(TRIP_ID, A);
    expect(forA.snackIds).toEqual(["it-wom-s3"]);
    expect(forA.journalDates).toEqual([DAY1]);

    const forB = await loadWaitingOnMe(TRIP_ID, B);
    expect([...forB.snackIds].sort()).toEqual(["it-wom-s1", "it-wom-s2", "it-wom-s3"]);
    expect(forB.journalDates).toEqual([DAY2]);
  });
});
