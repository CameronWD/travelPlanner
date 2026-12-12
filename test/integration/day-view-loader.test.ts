import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getDays } from "@/lib/day-view-loader";
import { readDayRows } from "@/lib/day-reads";
import { buildDayModel } from "@/lib/day-view-model";
import { routeKey } from "@/lib/travel-times/hops";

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

  it("reads route lines for the shown day's hops only, and every hop's minutes for the Trip", async () => {
    const hopOn = (date: string, lat: number) => ({ date, a: { lat, lng: -9.14 }, b: { lat: lat + 0.002, lng: -9.14 } });
    const d2 = hopOn("2027-05-02", 38.72);
    const d3 = hopOn("2027-05-03", 38.73);
    for (const [n, h] of [["a", d2], ["b", d3]] as const) {
      await db.item.createMany({
        data: [
          { id: `it-day-${n}1`, tripId: TRIP_ID, stopId: STOP_ID, title: `IT ${n}1`, category: "SIGHTSEEING", date: h.date, startTime: "09:00", sortOrder: 1, lat: h.a.lat, lng: h.a.lng },
          { id: `it-day-${n}2`, tripId: TRIP_ID, stopId: STOP_ID, title: `IT ${n}2`, category: "SIGHTSEEING", date: h.date, startTime: "11:00", sortOrder: 2, lat: h.b.lat, lng: h.b.lng },
        ],
      });
    }
    const keys = [routeKey("WALK", d2.a, d2.b), routeKey("WALK", d3.a, d3.b)];
    await db.travelTime.deleteMany({ where: { key: { in: keys } } });
    await db.travelTime.createMany({
      data: [
        { key: keys[0], mode: "WALK", status: "OK", minutes: 4, distanceM: 250, polyline: "it-line-day-2" },
        { key: keys[1], mode: "WALK", status: "OK", minutes: 6, distanceM: 400, polyline: "it-line-day-3" },
      ],
    });
    try {
      const day = await one("2027-05-02");
      if (typeof day === "string") throw new Error(`getDays returned ${day}`);
      const json = JSON.stringify(day);
      expect(json).toContain("it-line-day-2");
      expect(json).not.toContain("it-line-day-3");
      expect(day.dayMap.hops?.find((h) => h.fromId === "it-day-a1")).toMatchObject({ polyline: "it-line-day-2", minutes: 4, estimated: false });

      const [shown2, shown3] = (await getDays(TRIP_ID, ["2027-05-02", "2027-05-03"], USER)).map((d) => {
        if (typeof d === "string") throw new Error(`getDays returned ${d}`);
        return d;
      });
      expect(shown2.hops.find((h) => h.fromItemId === "it-day-a1")).toMatchObject({ minutes: 4, estimated: false });
      expect(shown3.hops.find((h) => h.fromItemId === "it-day-b1")).toMatchObject({ minutes: 6, estimated: false });
      expect(shown3.dayMap.hops?.find((h) => h.fromId === "it-day-b1")).toMatchObject({ polyline: "it-line-day-3", minutes: 6 });
    } finally {
      await db.travelTime.deleteMany({ where: { key: { in: keys } } });
    }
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
  describe("heavy Item text is read only for the dates shown", () => {
    const span = [["09:30", "19:00"]];
    const DATES = ["2027-05-01", "2027-05-02", "2027-05-03", "2027-05-04"];

    beforeEach(async () => {
      await db.item.deleteMany({ where: { tripId: TRIP_ID } });
      for (const [n, date] of DATES.entries()) {
        await db.item.create({
          data: {
            id: `it-day-heavy-${n}`, tripId: TRIP_ID, stopId: STOP_ID, title: `IT Heavy ${n}`, category: "ACTIVITY", date, sortOrder: 0,
            notes: `SENTINEL-notes-${n}`, booking: `SENTINEL-booking-${n}`, link: `https://sentinel-link-${n}.example`, endAddress: `SENTINEL-end-${n}`,
            openingHours: JSON.stringify({ week: { sun: span, mon: span, tue: span, wed: span, thu: span, fri: span, sat: span }, seasons: [], closed: [], source: `https://sentinel-hours-${n}.example` }),
            tryList: JSON.stringify([{ id: `ithv${n}`, text: `SENTINEL-try-${n}`, tried: false }]),
          },
        });
      }
    });

    it("the day model of every shown date is the one the full read builds", async () => {
      const shown = [DATES[1], DATES[0], DATES[2]];
      const full = await readDayRows(TRIP_ID, USER, async () => null);
      const narrow = await readDayRows(TRIP_ID, USER, async () => null, () => shown);
      if (typeof full === "string" || typeof narrow === "string") throw new Error("read failed");
      // The whole-Trip itinerary also carries the other days' Items; the Day view reads only their counts and legs from it.
      const heavy = ["notes", "openingHours", "tryList", "booking", "link", "endAddress"];
      const nulled = <E extends { item: object }>(e: E): E => ({ ...e, item: { ...e.item, ...Object.fromEntries(heavy.map((k) => [k, null])) } });
      const offShown = (model: ReturnType<typeof buildDayModel>): ReturnType<typeof buildDayModel> => ({
        ...model,
        itinerary: model.itinerary.map((day) =>
          shown.includes(day.dateISO)
            ? day
            : { ...day, timedItems: day.timedItems.map(nulled), untimedItems: day.untimedItems.map(nulled) },
        ),
      });
      for (const date of shown) expect(buildDayModel(narrow.rows, date)).toEqual(offShown(buildDayModel(full.rows, date)));
    });

    it("getDays carries the shown day's text and none from a day outside the request", async () => {
      const [day] = await getDays(TRIP_ID, [DATES[1]], USER);
      const json = JSON.stringify(day);
      for (const key of ["notes", "booking", "try", "end"]) expect(json).toContain(`SENTINEL-${key}-1`);
      expect(json).toContain("sentinel-hours-1.example");
      expect(json).toContain("sentinel-link-1.example");
      expect(json).not.toMatch(/SENTINEL-\w+-[023]|sentinel-\w+-[023]\.example/);
    });

    it("the shown day's editor map holds its Items with their notes and no Item dated outside the request", async () => {
      const [day] = await getDays(TRIP_ID, [DATES[1]], USER);
      if (typeof day === "string") throw new Error(`getDays returned ${day}`);
      expect(Object.values(day.editor.items).map((i) => [i.id, i.date, i.notes])).toEqual([["it-day-heavy-1", DATES[1], "SENTINEL-notes-1"]]);
    });

    it("a date one day past the Trip's end shows the last day with its notes", async () => {
      const [day] = await getDays(TRIP_ID, ["2027-05-05"], USER);
      if (typeof day === "string") throw new Error(`getDays returned ${day}`);
      expect(day.dayNumber).toBe(4);
      expect(JSON.stringify(day)).toContain("SENTINEL-notes-3");
    });
  });
});
