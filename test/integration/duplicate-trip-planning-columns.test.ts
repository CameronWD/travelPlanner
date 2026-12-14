import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// duplicateTrip drops references, dates and times: it carries only `openingHours`
// (it belongs to the place, like `address`); the rest fall to the column
// defaults. The Try list is kept with every tick reset. Object spreads aren't
// excess-property-checked, so a builder that silently dropped a field, or a
// Prisma `data` object that silently carried one it shouldn't, would
// type-check fine.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));
vi.mock("@/lib/geocode", () => ({ geocodePlaceDetailed: vi.fn(async () => null), locateVenue: vi.fn(async () => null) }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn(async () => undefined) }));
vi.mock("@/lib/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/guards")>("@/lib/guards");
  return {
    ...actual,
    requireUser: vi.fn(async () => ({ id: USER, email: "it-dtp@example.test" })),
    requireTripAccess: vi.fn(async () => ({ user: { id: USER, email: "it-dtp@example.test" }, membership: { role: "owner" } })),
  };
});

import { db } from "@/lib/db";
import { duplicateTrip } from "@/server/actions/trips";

const USER = "it-dtp-user";
const TRIP_ID = "it-dtp-trip";
const PORTO = "it-dtp-porto";
const HOURS = JSON.stringify({ week: { sun: [], mon: [["10:00", "18:00"]], tue: [], wed: [], thu: [], fri: [], sat: [] }, seasons: [], closed: [], source: null });
const TRY = JSON.stringify([{ id: "aaaa1111", text: "Drei im Weggla", tried: true }, { id: "bbbb2222", text: "Lebkuchen", tried: false }]);
const TRY_UNTICKED = JSON.stringify([{ id: "aaaa1111", text: "Drei im Weggla", tried: false }, { id: "bbbb2222", text: "Lebkuchen", tried: false }]);

// A To-book leg, a Traveller-chosen To-book stay, and a thing to do carrying
// every new column, none of them defaults — so a column that got dropped (or
// one that leaked through when it shouldn't) is visible either way.
const TRANSPORT_FIELDS = { bookingState: "TO_BOOK" as const, bookingStateSet: true, bookBy: "2027-05-01" };
const ACCOMMODATION_FIELDS = { bookingState: "TO_BOOK" as const, bookingStateSet: true, bookBy: "2027-05-02" };
const STOP_PLACE = { placeId: "it-porto-id", localTravelMode: "TRANSIT" };
const TRANSPORT_PLACE = { depPlaceId: "it-lisboa-id", arrPlaceId: "it-campanha-id" };
const ACCOMMODATION_PLACE = { placeId: "it-casa-id" };
const ITEM_PLACE = { placeId: "it-tour-id", businessStatus: "OPERATIONAL" };
const ITEM_FIELDS = {
  bookingState: "BOOKED" as const, bookingStateSet: true, bookBy: null,
  slotTime: "12:00", arriveByMinutes: 15, refundable: false, openingHours: HOURS, tryList: TRY,
};

describe.skipIf(process.env.INTEGRATION !== "1")("duplicateTrip carries/resets the planning columns (real Postgres)", () => {
  const copyIds: string[] = [];

  beforeAll(async () => {
    await db.user.upsert({ where: { id: USER }, update: {}, create: { id: USER, email: "it-dtp@example.test", name: "IT DTP" } });
  });

  beforeEach(async () => {
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Duplicate copies", homeCurrency: "AUD", createdById: USER,
        startDate: "2027-06-01", endDate: "2027-06-07", members: { create: { userId: USER, role: "owner" } },
      },
    });
    await db.stop.create({
      data: { id: PORTO, tripId: TRIP_ID, name: "IT Porto", timezone: "Europe/Lisbon", arriveDate: "2027-06-01", departDate: "2027-06-07", nights: 6, sortOrder: 0, ...STOP_PLACE },
    });
    await db.transport.create({
      data: { tripId: TRIP_ID, mode: "TRAIN", toStopId: PORTO, sortOrder: 0, ...TRANSPORT_FIELDS, ...TRANSPORT_PLACE },
    });
    await db.accommodation.create({
      data: { tripId: TRIP_ID, stopId: PORTO, name: "IT Casa", checkIn: "2027-06-01", checkOut: "2027-06-07", ...ACCOMMODATION_FIELDS, ...ACCOMMODATION_PLACE },
    });
    await db.item.create({
      data: { tripId: TRIP_ID, stopId: PORTO, title: "IT Tour", category: "ACTIVITY", date: "2027-06-02", sortOrder: 0, ...ITEM_FIELDS, ...ITEM_PLACE },
    });
  });

  afterEach(async () => {
    await db.trip.deleteMany({ where: { id: { in: copyIds.splice(0) } } });
  });

  afterAll(async () => {
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
  });

  it("Duplicate trip copies each Stop, Transport and Item exactly once, and drops Accommodation and Cost", async () => {
    await db.cost.create({ data: { tripId: TRIP_ID, costMinor: 1000, currency: "AUD", ownerType: "OTHER", label: "IT Cost" } });
    const result = await duplicateTrip(TRIP_ID, "IT Copy");
    if (!result.success) throw new Error("expected duplicateTrip to succeed");
    copyIds.push(result.tripId);
    expect(await db.stop.count({ where: { tripId: result.tripId } })).toBe(1);
    expect(await db.transport.count({ where: { tripId: result.tripId } })).toBe(1);
    expect(await db.item.count({ where: { tripId: result.tripId } })).toBe(1);
    expect(await db.accommodation.count({ where: { tripId: result.tripId } })).toBe(0);
    expect(await db.cost.count({ where: { tripId: result.tripId } })).toBe(0);
  });

  it("Duplicate trip keeps openingHours, the Try list (unticked) and the place IDs, and resets the rest to their column defaults", async () => {
    const result = await duplicateTrip(TRIP_ID, "IT Copy");
    if (!result.success) throw new Error("expected duplicateTrip to succeed");
    const copyTripId = result.tripId;
    copyIds.push(copyTripId);

    // Accommodations are dropped entirely by Duplicate (ADR-0018) — nothing
    // of ACCOMMODATION_FIELDS to check there.
    expect(await db.accommodation.count({ where: { tripId: copyTripId } })).toBe(0);

    expect(await db.stop.findFirstOrThrow({ where: { tripId: copyTripId } })).toMatchObject(STOP_PLACE);

    const transport = await db.transport.findFirstOrThrow({ where: { tripId: copyTripId } });
    expect(transport).toMatchObject({ bookingState: "TO_BOOK", bookingStateSet: false, bookBy: null, ...TRANSPORT_PLACE });

    const item = await db.item.findFirstOrThrow({ where: { tripId: copyTripId } });
    expect(item).toMatchObject({
      bookingState: "NONE", bookingStateSet: false, bookBy: null,
      slotTime: null, arriveByMinutes: null, refundable: null,
      openingHours: HOURS, tryList: TRY_UNTICKED, ...ITEM_PLACE,
    });
  });
});
