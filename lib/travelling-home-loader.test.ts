import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import type { DayReadContext } from "@/lib/day-reads";
import type { DayRows } from "@/lib/day-view-model";

const m = vi.hoisted(() => ({
  db: { cost: { findMany: vi.fn() }, exchangeRate: { findMany: vi.fn() } },
  readDayRows: vi.fn(),
  loadHopModes: vi.fn(),
  loadMarkedFineRows: vi.fn(),
  loadTravelLookupFor: vi.fn(),
  loadHolidayLines: vi.fn(),
  loadTodaysJournal: vi.fn(),
  countSnacksWaiting: vi.fn(),
  tripSlugFor: vi.fn(),
  cacheStores: [] as Map<string, unknown>[],
}));

// React's cache() is a no-op outside a server render; this stand-in memoises per wrapped function, as one request would.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    const store = new Map<string, unknown>();
    m.cacheStores.push(store);
    return (...args: A): R => {
      const key = JSON.stringify(args);
      if (!store.has(key)) store.set(key, fn(...args));
      return store.get(key) as R;
    };
  },
}));
vi.mock("@/lib/db", () => ({ db: m.db }));
vi.mock("@/lib/guards", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/day-reads", () => ({ readDayRows: m.readDayRows }));
vi.mock("@/lib/hop-modes", () => ({ loadHopModes: m.loadHopModes }));
vi.mock("@/lib/flag-dismissals-read", () => ({ loadMarkedFineRows: m.loadMarkedFineRows }));
vi.mock("@/lib/travel-times/read", () => ({ loadTravelLookupFor: m.loadTravelLookupFor }));
vi.mock("@/lib/holidays/trip-days", () => ({ loadHolidayLines: m.loadHolidayLines }));
vi.mock("@/lib/journal-loader", () => ({ loadTodaysJournal: m.loadTodaysJournal }));
vi.mock("@/lib/snack-loader", async (orig) => ({ ...(await orig<typeof import("@/lib/snack-loader")>()), countSnacksWaiting: m.countSnacksWaiting }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: m.tripSlugFor }));

import { routeKey } from "@/lib/travel-times/hops";
import { buildNextTransportCard, buildTonightCard, buildDayWeatherInput, loadTravellingHome, loadTravellingLead, loadTravellingExtras } from "./travelling-home-loader";

const NOW = new Date("2026-06-10T09:00:00Z");
const transport = { mode: "FLIGHT", serviceNumber: "QF1", fromStopName: "Sydney", toStopName: "Rome", depPlace: null, arrPlace: null, depIsHome: false, arrIsHome: false };
const base = { id: "t1", depTimeLabel: "14:30", depZone: "CEST", transport, effectiveDate: "2026-06-10", homeName: "Home", now: NOW };

describe("buildNextTransportCard", () => {
  it("a departure later today is not tomorrow", () => {
    const card = buildNextTransportCard({ ...base, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" });
    expect(card).toEqual({ id: "t1", mode: "FLIGHT", serviceNumber: "QF1", fromLabel: "Sydney", toLabel: "Rome", depTimeLabel: "14:30", depZone: "CEST", isTomorrow: false });
  });
  it("a departure tomorrow is tomorrow", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-11T08:00:00Z"), dateISO: "2026-06-11" })?.isTomorrow).toBe(true);
  });
  it("one that left an hour ago is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-10T08:00:00Z"), dateISO: "2026-06-10" })).toBeNull();
  });
  it("one in three days is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-13T08:00:00Z"), dateISO: "2026-06-13" })).toBeNull();
  });
  it("no departure is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: null, dateISO: null, transport: null })).toBeNull();
  });
  it("uses the service number, never the reference", () => {
    const t = { ...transport, serviceNumber: "QF1", reference: "ABC123" };
    expect(buildNextTransportCard({ ...base, transport: t, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" })?.serviceNumber).toBe("QF1");
  });
  it("falls back to place names, then Home", () => {
    const t = { ...transport, serviceNumber: null, fromStopName: null, toStopName: null, depIsHome: true, arrPlace: "Fiumicino" };
    const card = buildNextTransportCard({ ...base, transport: t, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" });
    expect(card).toMatchObject({ serviceNumber: null, fromLabel: "Home", toLabel: "Fiumicino" });
  });
});

const stay = { id: "a1", name: "Hotel Roma", address: "1 Via Roma", checkIn: "2026-06-10", checkOut: "2026-06-13", checkInTime: "15:00", confirmation: "XYZ", lat: null, lng: null, placeId: "pRoma" };

describe("buildTonightCard", () => {
  it("is the check-in day on night 1 only", () => {
    const first = buildTonightCard({ accommodation: stay, date: "2026-06-10", localMode: null });
    expect(first).toMatchObject({ id: "a1", name: "Hotel Roma", night: 1, of: 3, isCheckInDay: true, address: "1 Via Roma", checkInTime: "15:00", confirmation: "XYZ" });
    expect(first?.directionsHref).toContain("google");
    expect(new URL(first!.directionsHref!).searchParams.get("destination_place_id")).toBe("pRoma");
    const second = buildTonightCard({ accommodation: stay, date: "2026-06-11", localMode: null });
    expect(second).toMatchObject({ night: 2, of: 3, isCheckInDay: false });
  });
  it("is null with no stay", () => {
    expect(buildTonightCard({ accommodation: null, date: "2026-06-10", localMode: null })).toBeNull();
  });
  it("is null when tonight is not a night of the stay", () => {
    expect(buildTonightCard({ accommodation: stay, date: "2026-06-09", localMode: null })).toBeNull();
  });
});

describe("buildDayWeatherInput", () => {
  it("needs coordinates", () => {
    expect(buildDayWeatherInput({ name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome" })).toEqual({ lat: 41.9, lng: 12.5, timezone: "Europe/Rome", placeName: "Rome" });
    expect(buildDayWeatherInput({ name: "Rome", lat: null, lng: null, timezone: "Europe/Rome" })).toBeNull();
    expect(buildDayWeatherInput(null)).toBeNull();
  });
});

const stopRow = (o: Partial<DayRows["stops"][number]> & { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number }) => ({
  country: "France", countryCode: "FR", timezone: "Europe/Paris", localTravelMode: null, lat: 48.57, lng: 7.75, placeId: null, surprise: null, ...o,
});
const itemRow = (o: Partial<DayRows["items"][number]> & { id: string; date: string }) => ({
  title: `Item ${o.id}`, category: "SIGHTSEEING", startTime: null, endTime: null, sortOrder: 0, stopId: "s-stras",
  lat: null, lng: null, placeId: null, address: null, endAddress: null, endLat: null, endLng: null, endPlaceId: null, link: null, booking: null, bookingState: "NONE" as const, bookingStateSet: false,
  bookBy: null, slotTime: null, arriveByMinutes: null, refundable: null, openingHours: null, tryList: null, notes: null, hiddenFromShares: false, photoAttachmentId: null, surprise: null, skipped: false, ...o,
});

function dayRows(): DayRows {
  return {
    trip: { name: "Xmas", startDate: "2026-12-04", endDate: "2026-12-20", homeCurrency: "AUD", homeName: "Brisbane", homeTimezone: null, whatsAroundEnabled: false, roundTrip: true, homeLat: null, homeLng: null, drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80 },
    startDate: "2026-12-04",
    endDate: "2026-12-20",
    stops: [
      stopRow({ id: "s-paris", name: "Paris", arriveDate: "2026-12-06", departDate: "2026-12-10", sortOrder: 0, lat: 48.8566, lng: 2.3522 }),
      stopRow({ id: "s-stras", name: "Strasbourg", arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder: 1 }),
    ],
    items: [
      itemRow({ id: "i-photo", date: "2026-12-11", startTime: "11:00", lat: 48.58, lng: 7.75, photoAttachmentId: "att-1" }),
      itemRow({ id: "i-dinner", date: "2026-12-12", startTime: "19:00", category: "FOOD" }),
    ],
    transports: [{
      id: "t-colmar", mode: "TRAIN", fromStopId: "s-stras", toStopId: null, depPlace: "Strasbourg", arrPlace: "Colmar",
      depAt: new Date("2026-12-11T14:00:00Z"), arrAt: new Date("2026-12-11T14:30:00Z"), depLat: null, depLng: null, arrLat: null, arrLng: null,
      depPlaceId: null, arrPlaceId: null, reference: "TER 123", notes: null, sortOrder: 0, anchorStopId: null, depIsHome: false, arrIsHome: false,
      depTimezone: null, arrTimezone: null, bookingState: "BOOKED", bookingStateSet: true, bookBy: null,
      carrier: null, serviceNumber: "123", seat: null, terminal: null, gate: null, coach: null, platform: null,
    }],
    accommodations: [{
      id: "a-corbeau", stopId: "s-stras", name: "Hôtel Cour du Corbeau", address: "6 Rue des Couples", checkIn: "2026-12-10",
      checkOut: "2026-12-13", checkInTime: "15:00", checkOutTime: "11:00", confirmation: "XYZ", notes: null, lat: 48.5795, lng: 7.7498, placeId: null,
      bookingState: "BOOKED", bookingStateSet: false, bookBy: null,
    }],
    wishlist: [{ id: "w-near", title: "Petite France walk", category: "SIGHTSEEING", lat: 48.5809, lng: 7.7406, countryCode: "FR" }],
    attachments: [
      { id: "att-1", filename: "a.jpg", title: null, mime: "image/jpeg", size: 1, url: "/api/attachments/att-1", uploadedById: "u-1", createdAt: new Date("2026-11-01T00:00:00Z"), targetId: "i-photo" },
    ],
    dayTitles: [{ stopId: "s-stras", dayIndex: 1, title: "Market day" }],
    thingsToDo: [{ id: "t-market", title: "Christkindelsmärik", category: "SHOPPING", startTime: "17:00", endTime: null, stopId: "s-stras" }],
  };
}

const COST = {
  id: "c-1", costMinor: 5000, paidMinor: 5000, paidCurrency: "EUR", currency: "EUR", rateToHome: 1.6, paidAt: new Date("2026-12-11T07:00:00Z"),
  refundMinor: null, refundedAt: null, dueDate: null, ownerType: "ITEM", ownerId: "i-photo", label: "Tickets", category: "SIGHTSEEING", settlement: null,
};

describe("the travelling Home loader", () => {
  let wave: Promise<void>;
  let tweakRows: (rows: DayRows) => DayRows;
  beforeEach(() => {
    tweakRows = (rows) => rows;
    vi.clearAllMocks();
    for (const store of m.cacheStores) store.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T08:00:00Z"));
    wave = Promise.resolve();
    m.readDayRows.mockImplementation(async (tripId: string, viewerId: string | null, alongside: (ctx: DayReadContext) => Promise<unknown>) => {
      await wave;
      const rows = tweakRows(dayRows());
      const visibility = { ...NO_SURPRISES, viewerId };
      const ctx: DayReadContext = { tripId, trip: rows.trip, startDate: rows.startDate, endDate: rows.endDate, visibility, stopRows: Promise.resolve(rows.stops) };
      return { rows, visibility, alongside: await alongside(ctx) };
    });
    m.db.cost.findMany.mockResolvedValue([COST]);
    m.db.exchangeRate.findMany.mockResolvedValue([{ base: "EUR", quote: "AUD", rate: 1.6 }]);
    m.loadHopModes.mockResolvedValue(new Map());
    m.loadMarkedFineRows.mockResolvedValue([]);
    m.loadTravelLookupFor.mockResolvedValue(new Map());
    m.loadHolidayLines.mockImplementation(async (_tripId: string, dates: string[]) => new Map(dates.map((d) => [d, [`Holiday on ${d}`]])));
    m.loadTodaysJournal.mockResolvedValue({ entries: [], date: "2026-12-11" });
    m.countSnacksWaiting.mockResolvedValue(3);
    m.tripSlugFor.mockResolvedValue("xmas");
  });
  afterEach(() => vi.useRealTimers());

  it("loadTravellingHome keeps its whole model", async () => {
    expect(await loadTravellingHome("trip-1", "u-1")).toMatchSnapshot();
  });

  it("carries Coming up as plain days, with no rows inside", async () => {
    const lead = await loadTravellingLead("trip-1", "u-1");
    if (lead.kind !== "dated") throw new Error("expected a dated lead");
    expect(lead.comingUp.map((d) => [d.date, d.label])).toEqual([["2026-12-12", "Tomorrow"], ["2026-12-13", "Sun 13 Dec"]]);
    expect(JSON.parse(JSON.stringify(lead.comingUp))).toEqual(lead.comingUp);
    expect(Object.keys(lead.comingUp[0]).sort()).toEqual(["count", "date", "first", "label", "stops", "surprise", "title"]);
  });

  it("a Skipped Item is never Now / next (CONTEXT.md Skipped)", async () => {
    tweakRows = (rows) => ({
      ...rows,
      transports: [],
      items: rows.items.map((i) => (i.id === "i-photo" ? { ...i, startTime: "15:00", skipped: true } : i)),
    });
    const lead = await loadTravellingLead("trip-1", "u-1");
    expect(lead).toMatchObject({ kind: "dated", nowNext: expect.anything() });
    expect(JSON.stringify((lead as Extract<typeof lead, { kind: "dated" }>).nowNext)).not.toContain("i-photo");
  });

  it("is no-dates for a date-less Trip", async () => {
    m.readDayRows.mockResolvedValue("dateless");
    expect(await loadTravellingHome("trip-1", "u-1")).toEqual({ kind: "no-dates" });
    expect(await loadTravellingExtras("trip-1", "u-1")).toBeNull();
  });

  it("the lead reads its day, costs, slug and holidays, and none of the extras' reads", async () => {
    const lead = await loadTravellingLead("trip-1", "u-1");
    expect(lead).toMatchObject({ kind: "dated", effectiveDate: "2026-12-11", holidays: ["Holiday on 2026-12-11"] });
    expect(m.db.cost.findMany).toHaveBeenCalledTimes(1);
    expect(m.tripSlugFor).toHaveBeenCalledWith("trip-1");
    expect(m.loadHolidayLines).toHaveBeenCalledWith("trip-1", ["2026-12-11"]);
    expect(m.loadTravelLookupFor).not.toHaveBeenCalled();
    expect(m.loadHopModes).not.toHaveBeenCalled();
    expect(m.loadMarkedFineRows).not.toHaveBeenCalled();
    expect(m.db.exchangeRate.findMany).not.toHaveBeenCalled();
    expect(m.loadTodaysJournal).not.toHaveBeenCalled();
    expect(m.countSnacksWaiting).not.toHaveBeenCalled();
    for (const key of ["hopsView", "dayMapModel", "spend", "todaysJournal", "todaysSnacks"]) expect(lead).not.toHaveProperty(key);
  });

  it("the extras start their own reads before the lead's rows land", async () => {
    let land!: () => void;
    wave = new Promise((resolve) => (land = resolve));
    const extras = loadTravellingExtras("trip-1", "u-1");
    await Promise.resolve();
    expect(m.db.exchangeRate.findMany).toHaveBeenCalledTimes(1);
    expect(m.loadHopModes).toHaveBeenCalledTimes(1);
    expect(m.loadMarkedFineRows).toHaveBeenCalledTimes(1);
    expect(m.countSnacksWaiting).toHaveBeenCalledWith("trip-1", "u-1");
    expect(m.loadTravelLookupFor).not.toHaveBeenCalled();
    land();
    expect(await extras).toMatchObject({ todaysJournal: { date: "2026-12-11" }, todaysSnacks: { waiting: 3 } });
  });

  it("the Trip's minutes are read without route lines, and route lines only for today's Items", async () => {
    await loadTravellingExtras("trip-1", "u-1");
    const calls = m.loadTravelLookupFor.mock.calls as [{ items: { id: string }[] }, unknown, { polyline?: boolean; legs?: boolean } | undefined][];
    expect(calls).toHaveLength(2);
    const whole = calls.find(([, , opts]) => opts?.polyline === false)!;
    const lines = calls.find(([, , opts]) => opts?.polyline !== false)!;
    expect(whole[0].items.map((i) => i.id)).toEqual(["i-photo", "i-dinner"]);
    expect(lines[0].items.map((i) => i.id)).toEqual(["i-photo"]);
    expect(lines[2]).toMatchObject({ legs: false });
    expect(whole[2]).not.toMatchObject({ legs: false });
  });

  it("today's map hops draw the route line read for today, over the Trip's minutes-only read", async () => {
    const A = { lat: 48.57, lng: 7.75 };
    const B = { lat: 48.572, lng: 7.75 };
    tweakRows = (rows) => ({
      ...rows,
      items: rows.items.map((i) => (i.id === "i-photo" ? { ...i, ...A, startTime: "10:00" } : i.id === "i-dinner" ? { ...i, date: "2026-12-11", ...B, startTime: "12:00" } : i)),
    });
    const key = routeKey("WALK", A, B);
    m.loadTravelLookupFor.mockImplementation(async (_input: unknown, _now: unknown, opts?: { polyline?: boolean }) =>
      new Map([[key, { status: "OK", minutes: 3, distanceM: 200, polyline: opts?.polyline === false ? null : "today-line" }]]),
    );
    const extras = await loadTravellingExtras("trip-1", "u-1");
    expect(extras?.dayMapModel.hops?.find((h) => h.fromId === "i-photo")).toMatchObject({ polyline: "today-line", estimated: false, minutes: 3 });
    expect(extras?.hopsView.hops.find((h) => h.fromItemId === "i-photo")).toMatchObject({ minutes: 3, estimated: false });
  });

  it("lead and extras on one request read the day once", async () => {
    await Promise.all([loadTravellingLead("trip-1", "u-1"), loadTravellingExtras("trip-1", "u-1")]);
    expect(m.readDayRows).toHaveBeenCalledTimes(1);
    expect(m.db.cost.findMany).toHaveBeenCalledTimes(1);
    await loadTravellingHome("trip-1", "u-1");
    expect(m.readDayRows).toHaveBeenCalledTimes(1);
  });

  it("the whole model is the lead and the extras, without the lead's internals", async () => {
    const [lead, extras, home] = await Promise.all([loadTravellingLead("trip-1", "u-1"), loadTravellingExtras("trip-1", "u-1"), loadTravellingHome("trip-1", "u-1")]);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stripped as the composition strips it
    const { forExtras, ...shown } = lead as Extract<typeof lead, { kind: "dated" }>;
    expect(home).toEqual({ ...shown, ...extras });
    expect(home).not.toHaveProperty("forExtras");
  });
});
