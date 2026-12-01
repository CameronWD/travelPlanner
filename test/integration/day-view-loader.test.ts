import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getDays } from "@/lib/day-view-loader";

// Real Postgres (npm run test:integration). The seed test for the loaders
// spec 2026-10-06 §B/§C reshaped: their unit tests mock the db and count
// queries, so only a real database proves every select and relation filter
// is one Postgres accepts.
const USER = "it-day-user";
const CO = "it-day-co";
const TRIP_ID = "it-day-trip";
const STOP_ID = "it-day-lisbon";
const one = async (d: string) => (await getDays(TRIP_ID, [d], USER))[0];

describe.skipIf(process.env.INTEGRATION !== "1")("getDays (real Postgres)", () => {
  beforeAll(async () => {
    await db.user.upsert({ where: { id: USER }, update: {}, create: { id: USER, email: "day@example.test", name: "Day IT" } });
  });

  beforeEach(async () => {
    await db.trip.deleteMany({ where: { id: TRIP_ID } }); // cascades stops, items, day titles
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Day", homeCurrency: "AUD", createdById: USER,
        startDate: "2027-05-01", endDate: "2027-05-04",
        members: { create: { userId: USER, role: "owner" } },
      },
    });
    await db.stop.create({
      data: {
        id: STOP_ID, tripId: TRIP_ID, name: "IT Lisbon", country: "Portugal", countryCode: "pt",
        timezone: "Europe/Lisbon", arriveDate: "2027-05-01", departDate: "2027-05-04", sortOrder: 0,
        lat: 38.72, lng: -9.14,
      },
    });
    await db.item.create({
      data: { tripId: TRIP_ID, stopId: STOP_ID, title: "IT Pastéis de Belém", category: "FOOD", date: "2027-05-02", sortOrder: 0 },
    });
    await db.dayTitle.create({ data: { stopId: STOP_ID, dayIndex: 1, title: "IT Belém day" } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await db.journalEntry.deleteMany({ where: { authorId: { in: [USER, CO] } } });
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
  });

  it("projects one day from the Trip's real rows", async () => {
    const day = await one("2027-05-02");
    if (typeof day === "string") throw new Error(`getDays returned ${day}`);
    expect(day.stop?.name).toBe("IT Lisbon");
    expect(day.dayNumber).toBe(2);
    expect(day.totalDays).toBe(4);
    expect(day.prevDate).toBe("2027-05-01");
    expect(day.nextDate).toBe("2027-05-03");
    expect(day.dayTitle).toBe("IT Belém day");
    expect(JSON.stringify(day.ordered)).toContain("IT Pastéis de Belém");
    expect(day.strip.dates.find((d) => d.iso === "2027-05-02")?.count).toBe(1);
  });

  it("serves the Day page's window from one read, each day with its own Journal", async () => {
    await db.user.upsert({ where: { id: CO }, update: {}, create: { id: CO, email: "day-co@example.test", name: "Day Co" } });
    await db.tripMember.create({ data: { tripId: TRIP_ID, userId: CO, role: "member" } });
    const photo = await db.attachment.create({ data: { tripId: TRIP_ID, targetType: "JOURNAL", targetId: "2027-05-02", filename: "tarts.png", mime: "image/png", size: 1, url: "", uploadedById: CO } });
    await db.journalEntry.create({ data: { tripId: TRIP_ID, date: "2027-05-02", authorId: CO, body: "IT Custard tarts", photoId: photo.id } });
    const days = await getDays(TRIP_ID, ["2027-05-02", "2027-05-01", "2027-05-03"], USER);
    expect(days.map((d) => (typeof d === "string" ? d : d.dayNumber))).toEqual([2, 1, 3]);
    const bodies = days.map((d) => (typeof d === "string" ? d : d.journal.others.map((o) => o.body)));
    expect(bodies).toEqual([["IT Custard tarts"], [], []]);
  });

  it("returns every Traveller's entry on a day, each with its own photo", async () => {
    // Only Date: Prisma's own timers stay real. Noon in Lisbon on the day, so it is writable.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-05-02T12:00:00Z"));
    await db.user.upsert({ where: { id: CO }, update: {}, create: { id: CO, email: "day-co@example.test", name: "Day Co" } });
    await db.tripMember.create({ data: { tripId: TRIP_ID, userId: CO, role: "member" } });
    const entryWithPhoto = async (authorId: string, filename: string, body: string) => {
      const photo = await db.attachment.create({ data: { tripId: TRIP_ID, targetType: "JOURNAL", targetId: "2027-05-02", filename, mime: "image/png", size: 1, url: "", uploadedById: authorId } });
      await db.journalEntry.create({ data: { tripId: TRIP_ID, date: "2027-05-02", authorId, body, photoId: photo.id } });
      return photo.id;
    };
    const coPhoto = await entryWithPhoto(CO, "tarts.png", "IT Custard tarts");
    const myPhoto = await entryWithPhoto(USER, "tram.png", "");
    const day = await one("2027-05-02");
    if (typeof day === "string") throw new Error(`getDays returned ${day}`);
    expect(day.journal.open).toBe(true);
    expect(day.journal.mine?.photo?.id).toBe(myPhoto);
    expect(day.journal.others.map((o) => ({ authorId: o.authorId, body: o.body, photos: o.photos.map((p) => p.id) }))).toEqual([
      { authorId: CO, body: "IT Custard tarts", photos: [coPhoto] },
    ]);
  });

  it("answers out-of-range far outside the Trip", async () => {
    expect(await one("2030-01-01")).toBe("out-of-range");
  });
});
