import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { readShareLinkVisits } from "@/lib/share-visits/summary";

const TRIP_ID = "it-trip-share-visit-summary";
const USER_ID = "it-share-visit-summary-user";

let busy: { id: string };
let quiet: { id: string };

const visit = (shareLinkId: string, visitorCode: string, startsVisit: boolean, occurredAt: Date, byTraveller = false) => ({
  shareLinkId,
  tripId: TRIP_ID,
  page: startsVisit ? "share" : "journey",
  startsVisit,
  visitorCode,
  device: "phone",
  byTraveller,
  occurredAt,
});

describe.skipIf(process.env.INTEGRATION !== "1")("readShareLinkVisits (real Postgres)", () => {
  beforeAll(async () => {
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.user.upsert({ where: { id: USER_ID }, update: {}, create: { id: USER_ID, email: `${USER_ID}@example.test`, name: USER_ID } });
    await db.trip.create({
      data: {
        id: TRIP_ID,
        name: "Share visit summary IT",
        homeCurrency: "AUD",
        createdById: USER_ID,
        members: { create: { userId: USER_ID, role: "owner" } },
      },
    });
    busy = await db.shareLink.create({ data: { tripId: TRIP_ID, token: "it-sv-summary-busy", label: "Busy" }, select: { id: true } });
    quiet = await db.shareLink.create({ data: { tripId: TRIP_ID, token: "it-sv-summary-quiet", label: "Quiet" }, select: { id: true } });
  });

  afterAll(async () => {
    await db.shareVisit.deleteMany({ where: { tripId: TRIP_ID } });
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.user.deleteMany({ where: { id: USER_ID } });
  });

  it("counts opens, distinct visitors and the newest open, leaving out a Traveller's own", async () => {
    const secondStart = new Date("2026-12-11T09:00:00.000Z");
    await db.shareVisit.createMany({
      data: [
        visit(busy.id, "visitor-a-000000", true, new Date("2026-12-10T09:00:00.000Z")),
        visit(busy.id, "visitor-a-000000", false, new Date("2026-12-10T09:05:00.000Z")),
        visit(busy.id, "visitor-b-000000", true, new Date("2026-12-10T12:00:00.000Z")),
        visit(busy.id, "visitor-a-000000", true, secondStart),
        visit(busy.id, "visitor-t-000000", true, new Date("2026-12-12T09:00:00.000Z"), true),
      ],
    });

    const summary = await readShareLinkVisits([busy.id]);

    expect(summary[busy.id]).toEqual({ opens: 3, visitors: 2, lastOpenedAt: secondStart.toISOString() });
  });

  it("gives zeros and null for a link with no rows", async () => {
    const summary = await readShareLinkVisits([quiet.id]);

    expect(summary[quiet.id]).toEqual({ opens: 0, visitors: 0, lastOpenedAt: null });
  });

  it("answers every id asked for, and nothing for an empty list", async () => {
    const summary = await readShareLinkVisits([busy.id, quiet.id]);

    expect(Object.keys(summary).sort()).toEqual([busy.id, quiet.id].sort());
    expect(await readShareLinkVisits([])).toEqual({});
  });
});
