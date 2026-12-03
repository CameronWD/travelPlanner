import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// A file uploaded at Trip level, then moved (Files tab, Move) onto the Stay
// inside a live Surprise Stop: its upload line must leave the surprised
// Traveller's feed. Only the Next/auth boundary is mocked; the Surprise
// lookup, the action, Activity and the feed read run against real Postgres.
const viewer = vi.hoisted(() => ({ id: "it-sfm-planner" }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/guards", async () => ({
  requireUser: vi.fn(async () => ({ id: viewer.id })),
  requireTripAccess: vi.fn(async () => ({ user: { id: viewer.id }, membership: { role: "owner", lastReadActivityAt: null } })),
  requireRowAccess: vi.fn(async (kind: "accommodation", id: string) => {
    const { db } = await import("@/lib/db");
    const { requireOutsideSurprise } = await import("@/lib/surprise-guard");
    if (kind !== "accommodation") throw new Error(`unexpected kind ${kind}`);
    const row = await db.accommodation.findUnique({ where: { id } });
    if (!row) throw new Error("NOT_FOUND");
    const surpriseOf = await requireOutsideSurprise(viewer.id, { accommodationId: id });
    return { row, user: { id: viewer.id }, membership: { role: "owner" }, surpriseOf };
  }),
}));

import { db } from "@/lib/db";
import { recordActivity } from "@/lib/activity-record";
import { getRecentActivity } from "@/lib/activity-reads";
import { moveAttachment } from "@/server/actions/attachments";

const PLANNER = "it-sfm-planner";
const SURPRISED = "it-sfm-surprised";
const TRIP_ID = "it-sfm-trip";

describe.skipIf(process.env.INTEGRATION !== "1")("a file moved into a Surprise takes its Activity with it (real Postgres)", () => {
  beforeAll(async () => {
    await db.user.upsert({ where: { id: PLANNER }, update: {}, create: { id: PLANNER, email: "sfm-planner@example.test", name: "SFM Planner" } });
    await db.user.upsert({ where: { id: SURPRISED }, update: {}, create: { id: SURPRISED, email: "sfm-surprised@example.test", name: "SFM Surprised" } });
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Surprise file move", homeCurrency: "AUD", createdById: PLANNER,
        startDate: "2099-06-01", endDate: "2099-06-07",
        members: { create: [{ userId: PLANNER, role: "owner" }, { userId: SURPRISED, role: "member" }] },
      },
    });
  });

  afterAll(async () => {
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
  });

  it("the Trip-level upload line no longer reaches the surprised Traveller once the file is on the Stay", async () => {
    const stop = await db.stop.create({
      data: {
        tripId: TRIP_ID, name: "IT Secret city", timezone: "Europe/Lisbon", sortOrder: 0,
        arriveDate: "2099-06-04", departDate: "2099-06-07", nights: 3,
        surprisePlannerId: PLANNER, surpriseForIds: JSON.stringify([SURPRISED]),
      },
    });
    const stay = await db.accommodation.create({ data: { tripId: TRIP_ID, stopId: stop.id, name: "IT Secret hotel", checkIn: "2099-06-04", checkOut: "2099-06-07" } });
    const file = await db.attachment.create({
      data: { tripId: TRIP_ID, targetType: "TRIP", targetId: null, filename: "IT_Hotel_confirmation.pdf", mime: "application/pdf", size: 10, url: "", uploadedById: PLANNER },
    });
    viewer.id = PLANNER;
    await recordActivity({ tripId: TRIP_ID, verb: "CREATED", entityType: "ATTACHMENT", entityId: file.id, entityLabel: file.filename });

    viewer.id = SURPRISED;
    expect((await getRecentActivity(TRIP_ID, 10)).map((a) => a.entityLabel)).toContain("IT_Hotel_confirmation.pdf");

    viewer.id = PLANNER;
    expect(await moveAttachment(file.id, { type: "ACCOMMODATION", id: stay.id })).toEqual({ success: true });

    viewer.id = SURPRISED;
    expect((await getRecentActivity(TRIP_ID, 10)).map((a) => a.entityLabel)).not.toContain("IT_Hotel_confirmation.pdf");
    viewer.id = PLANNER;
    expect((await getRecentActivity(TRIP_ID, 10)).map((a) => a.entityLabel)).toContain("IT_Hotel_confirmation.pdf");
  });
});
