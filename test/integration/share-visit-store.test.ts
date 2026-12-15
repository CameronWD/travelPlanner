import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { recordShareVisit } from "@/lib/share-visits/store";
import type { ShareVisitWire } from "@/lib/share-visits/validate";

const TRIP_ID = "it-trip-share-visit";
const MEMBER_ID = "it-share-visit-member";
const OUTSIDER_ID = "it-share-visit-outsider";
const OTHER_TRIP_ID = "it-trip-share-visit-other";

let link: { id: string; token: string };

const wire = (token: string): ShareVisitWire => ({ token, page: "share", visitorCode: "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d", startsVisit: true });
const seen = { country: "AU", device: "phone", userId: null } as const;

describe.skipIf(process.env.INTEGRATION !== "1")("recordShareVisit (real Postgres)", () => {
  beforeAll(async () => {
    await db.trip.deleteMany({ where: { id: { in: [TRIP_ID, OTHER_TRIP_ID] } } });
    for (const id of [MEMBER_ID, OUTSIDER_ID]) {
      await db.user.upsert({ where: { id }, update: {}, create: { id, email: `${id}@example.test`, name: id } });
    }
    await db.trip.create({
      data: {
        id: TRIP_ID,
        name: "Share visit IT",
        homeCurrency: "AUD",
        createdById: MEMBER_ID,
        members: { create: { userId: MEMBER_ID, role: "owner" } },
      },
    });
    await db.trip.create({
      data: {
        id: OTHER_TRIP_ID,
        name: "Share visit IT other",
        homeCurrency: "AUD",
        createdById: OUTSIDER_ID,
        members: { create: { userId: OUTSIDER_ID, role: "owner" } },
      },
    });
    link = await db.shareLink.create({
      data: { tripId: TRIP_ID, token: "it-share-visit-token", label: "IT" },
      select: { id: true, token: true },
    });
  });

  afterAll(async () => {
    await db.shareVisit.deleteMany({ where: { tripId: TRIP_ID } });
    await db.trip.deleteMany({ where: { id: { in: [TRIP_ID, OTHER_TRIP_ID] } } });
    await db.user.deleteMany({ where: { id: { in: [MEMBER_ID, OUTSIDER_ID] } } });
  });

  it("writes one row for a known token, with nothing but the allowed facts", async () => {
    expect(await recordShareVisit(wire(link.token), seen)).toBe(true);
    const rows = await db.shareVisit.findMany({ where: { shareLinkId: link.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tripId: TRIP_ID,
      page: "share",
      startsVisit: true,
      country: "AU",
      device: "phone",
      byTraveller: false,
    });
    expect(Object.keys(rows[0]).sort()).toEqual([
      "byTraveller",
      "country",
      "device",
      "id",
      "occurredAt",
      "page",
      "shareLinkId",
      "startsVisit",
      "tripId",
      "visitorCode",
    ]);
  });

  it("writes nothing for a token that matches no link", async () => {
    const before = await db.shareVisit.count();
    expect(await recordShareVisit(wire("no-such-token"), seen)).toBe(false);
    expect(await db.shareVisit.count()).toBe(before);
  });

  it("marks a Traveller of the link's Trip", async () => {
    await recordShareVisit(wire(link.token), { ...seen, userId: MEMBER_ID });
    const rows = await db.shareVisit.findMany({ where: { shareLinkId: link.id, byTraveller: true } });
    expect(rows).toHaveLength(1);
  });

  it("does not mark a signed-in Traveller of another Trip", async () => {
    await recordShareVisit(wire(link.token), { ...seen, userId: OUTSIDER_ID });
    expect(await db.shareVisit.count({ where: { shareLinkId: link.id, byTraveller: false } })).toBe(2);
  });
});
