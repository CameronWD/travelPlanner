import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import type { DayReadContext } from "@/lib/day-reads";
import { buildDayModel, type DayRows } from "@/lib/day-view-model";

const m = vi.hoisted(() => ({
  db: { cost: { findMany: vi.fn() } },
  readDayRows: vi.fn(),
  loadHopModes: vi.fn(),
  loadMarkedFineRows: vi.fn(),
  loadTravelLookupFor: vi.fn(),
  loadHolidayLines: vi.fn(),
  cacheStores: [] as Map<string, unknown>[],
}));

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

import { loadTomorrowView } from "./tomorrow-view-loader";

const stopRow = (o: Partial<DayRows["stops"][number]> & { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number }) => ({
  country: "Germany", countryCode: "DE", timezone: "Europe/Berlin", localTravelMode: null, lat: 48.14, lng: 11.58, placeId: null, surprise: null, ...o,
});
const itemRow = (o: Partial<DayRows["items"][number]> & { id: string; date: string }) => ({
  title: `Item ${o.id}`, category: "SIGHTSEEING", startTime: null, endTime: null, sortOrder: 0, stopId: "s-munich",
  lat: null, lng: null, placeId: null, address: null, endAddress: null, endLat: null, endLng: null, endPlaceId: null, link: null, booking: null, bookingState: "NONE" as const, bookingStateSet: false,
  bookBy: null, slotTime: null, arriveByMinutes: null, refundable: null, openingHours: null, tryList: null, notes: null, hiddenFromShares: false, photoAttachmentId: null, surprise: null, skipped: false, ...o,
});
const transportRow = (o: Partial<DayRows["transports"][number]> & { id: string; depAt: Date }) => ({
  mode: "TRAIN", fromStopId: "s-munich", toStopId: "s-stras", depPlace: null, arrPlace: null,
  arrAt: new Date(o.depAt.getTime() + 4 * 3600_000), depLat: null, depLng: null, arrLat: null, arrLng: null,
  depPlaceId: null, arrPlaceId: null, reference: null, notes: null, sortOrder: 0, anchorStopId: null, depIsHome: false, arrIsHome: false,
  depTimezone: null, arrTimezone: null, bookingState: "BOOKED" as const, bookingStateSet: true, bookBy: null,
  carrier: null, serviceNumber: "ICE 9", seat: null, terminal: null, gate: null, coach: null, platform: null, ...o,
});
const accomRow = (o: Partial<DayRows["accommodations"][number]> & { id: string; stopId: string; name: string; checkIn: string; checkOut: string }) => ({
  address: null, checkInTime: null, checkOutTime: null, confirmation: null, notes: null, lat: null, lng: null, placeId: null,
  bookingState: "BOOKED" as const, bookingStateSet: false, bookBy: null, ...o,
});

// Day 12 of 35 is 2026-12-17; tomorrow, day 13, is an ordinary Munich day.
function dayRows(): DayRows {
  return {
    trip: { name: "Europe", startDate: "2026-12-06", endDate: "2027-01-09", homeCurrency: "AUD", homeName: "Brisbane", homeTimezone: null, whatsAroundEnabled: false, roundTrip: true, homeLat: null, homeLng: null, drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80 },
    startDate: "2026-12-06",
    endDate: "2027-01-09",
    stops: [
      stopRow({ id: "s-munich", name: "Munich", arriveDate: "2026-12-06", departDate: "2026-12-20", sortOrder: 0 }),
      stopRow({ id: "s-stras", name: "Strasbourg", arriveDate: "2026-12-20", departDate: "2027-01-09", sortOrder: 1, country: "France", countryCode: "FR", timezone: "Europe/Paris", lat: 48.57, lng: 7.75 }),
    ],
    items: [
      itemRow({ id: "i-museum", date: "2026-12-18", startTime: "11:00" }),
      itemRow({ id: "i-today", date: "2026-12-17", startTime: "08:00" }),
    ],
    transports: [transportRow({ id: "t-ice", depAt: new Date("2026-12-20T05:51:00Z") })],
    accommodations: [
      accomRow({ id: "a-munich", stopId: "s-munich", name: "Hotel Bayern", address: "1 Marienplatz", checkIn: "2026-12-06", checkOut: "2026-12-20", checkInTime: "15:00" }),
      accomRow({ id: "a-stras", stopId: "s-stras", name: "Hôtel Cour du Corbeau", address: "6 Rue des Couples", checkIn: "2026-12-20", checkOut: "2027-01-09", checkInTime: "14:00" }),
    ],
    wishlist: [],
    attachments: [],
    dayTitles: [],
    thingsToDo: [],
  };
}

const surpriseView = { plannerId: "u-2", plannerName: "Sam", forIds: ["u-1"], forNames: ["Cam"], youAreSurprised: true };

describe("loadTomorrowView", () => {
  let tweakRows: (rows: DayRows) => DayRows;
  beforeEach(() => {
    tweakRows = (rows) => rows;
    vi.clearAllMocks();
    for (const store of m.cacheStores) store.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T08:00:00Z"));
    m.readDayRows.mockImplementation(async (
      tripId: string, viewerId: string | null,
      alongside: (ctx: DayReadContext) => Promise<unknown>,
      heavyDates?: (ctx: DayReadContext) => readonly string[] | Promise<readonly string[]>,
    ) => {
      const rows = tweakRows(dayRows());
      const visibility = { ...NO_SURPRISES, viewerId };
      const ctx: DayReadContext = { tripId, trip: rows.trip, startDate: rows.startDate, endDate: rows.endDate, visibility, stopRows: Promise.resolve(rows.stops) };
      const heavy = heavyDates ? await heavyDates(ctx) : null;
      return { rows, visibility, alongside: await alongside(ctx), heavyIdsRead: heavy ? new Set(rows.items.filter((i) => heavy.includes(i.date!)).map((i) => i.id)) : null };
    });
    m.db.cost.findMany.mockResolvedValue([]);
    m.loadHopModes.mockResolvedValue(new Map());
    m.loadMarkedFineRows.mockResolvedValue([]);
    m.loadTravelLookupFor.mockResolvedValue(new Map());
    m.loadHolidayLines.mockImplementation(async (_tripId: string, dates: string[]) => new Map(dates.map((d) => [d, [`Holiday on ${d}`]])));
  });
  afterEach(() => vi.useRealTimers());

  it("is none before the Trip", async () => {
    vi.setSystemTime(new Date("2026-11-01T08:00:00Z"));
    expect(await loadTomorrowView("trip-1", "u-1")).toEqual({ kind: "none" });
  });

  it("is none on the Trip's last day", async () => {
    vi.setSystemTime(new Date("2027-01-09T08:00:00Z"));
    expect(await loadTomorrowView("trip-1", "u-1")).toEqual({ kind: "none" });
  });

  it("is none for a date-less Trip", async () => {
    m.readDayRows.mockResolvedValue("dateless");
    expect(await loadTomorrowView("trip-1", "u-1")).toEqual({ kind: "none" });
  });

  it("is the day after the Trip's today", async () => {
    const view = await loadTomorrowView("trip-1", "u-1");
    expect(view).toMatchObject({ kind: "tomorrow", date: "2026-12-18", endDate: "2027-01-09", today: "2026-12-17", dayNum: 13, totalDays: 35, stopName: "Munich", holidays: ["Holiday on 2026-12-18"] });
    expect(m.loadHolidayLines).toHaveBeenCalledWith("trip-1", ["2026-12-18"]);
  });

  it("builds tomorrow's plan and editor, with the details read first", async () => {
    const view = await loadTomorrowView("trip-1", "u-1");
    if (view.kind !== "tomorrow") throw new Error("expected tomorrow");
    expect(view.dayPlan?.dateISO).toBe("2026-12-18");
    expect(view.hasEntries).toBe(true);
    expect(Object.keys(view.editor.items)).toEqual(["i-museum"]);
    expect(view.editor.readFirst).toBe(true);
    expect(view.dayWeatherInput).toMatchObject({ placeName: "Munich", timezone: "Europe/Berlin" });
    expect(view.hopsView).toMatchObject({ hops: expect.any(Array) });
  });

  it("leads with the first timed Item", async () => {
    const view = await loadTomorrowView("trip-1", "u-1");
    expect(view).toMatchObject({ firstUp: { kind: "item", id: "i-museum", time: "11:00", title: "Item i-museum" } });
  });

  it("never leads with a Surprise hidden from the viewer (Review Focus 3)", async () => {
    tweakRows = (rows) => ({
      ...rows,
      items: [...rows.items, itemRow({ id: "i-secret", date: "2026-12-18", startTime: "09:00", title: "Surprise", category: "OTHER", surprise: surpriseView })],
    });
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ firstUp: { kind: "item", id: "i-museum", time: "11:00" } });
  });

  it("is Nothing timed when the only timed thing is a hidden Surprise", async () => {
    tweakRows = (rows) => ({
      ...rows,
      items: [itemRow({ id: "i-secret", date: "2026-12-18", startTime: "09:00", title: "Surprise", category: "OTHER", surprise: surpriseView })],
    });
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ firstUp: { kind: "none" } });
  });

  it("never leads with a Skipped Item", async () => {
    tweakRows = (rows) => ({ ...rows, items: rows.items.map((i) => (i.id === "i-museum" ? { ...i, skipped: true } : i)) });
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ firstUp: { kind: "none" } });
  });

  describe("a Changeover day tomorrow (Review Focus 5)", () => {
    const changeover = (rows: DayRows): DayRows => ({
      ...rows,
      stops: [
        { ...rows.stops[0], departDate: "2026-12-18" },
        { ...rows.stops[1], arriveDate: "2026-12-18" },
      ],
      transports: [transportRow({ id: "t-ice", depAt: new Date("2026-12-18T05:51:00Z") })],
      accommodations: [
        { ...rows.accommodations[0], checkOut: "2026-12-18" },
        { ...rows.accommodations[1], checkIn: "2026-12-18" },
      ],
    });

    it("names the Stop the Day view names, and shows the departure", async () => {
      tweakRows = changeover;
      const view = await loadTomorrowView("trip-1", "u-1");
      expect(view).toMatchObject({ stopName: buildDayModel(changeover(dayRows()), "2026-12-18").dayStop!.name });
      expect(view).toMatchObject({ stopName: "Strasbourg" });
      expect(view).toMatchObject({
        transportCard: { id: "t-ice", mode: "TRAIN", serviceNumber: "ICE 9", fromLabel: "Munich", toLabel: "Strasbourg", depTimeLabel: "06:51", isTomorrow: true },
      });
    });

    it("leads with a departure that leaves before the first Item", async () => {
      tweakRows = changeover;
      expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ firstUp: { kind: "departure", transportId: "t-ice", time: "06:51", label: "Munich → Strasbourg" } });
    });

    it("shows the new stay with its address and check-in time on its check-in day", async () => {
      tweakRows = changeover;
      expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({
        stayCard: { id: "a-stras", night: 1, isCheckInDay: true, address: "6 Rue des Couples", checkInTime: "14:00" },
      });
    });
  });

  it("has no Transport card when the next Transport leaves the day after tomorrow", async () => {
    tweakRows = (rows) => ({ ...rows, transports: [transportRow({ id: "t-ice", depAt: new Date("2026-12-19T05:51:00Z") })] });
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ transportCard: null });
  });

  it("has no Transport card for one that leaves today", async () => {
    tweakRows = (rows) => ({ ...rows, transports: [transportRow({ id: "t-ice", depAt: new Date("2026-12-17T15:00:00Z") })] });
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ transportCard: null, firstUp: { kind: "item" } });
  });

  describe("Add to tomorrow under Surprises (ADR 0072)", () => {
    it("preselects tomorrow's Stop when nothing is hidden", async () => {
      expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({
        addStop: { id: "s-munich", arriveDate: "2026-12-06", departDate: "2026-12-20" },
        addHidden: false,
      });
    });

    it("does not preselect a Surprise Stop hidden from the viewer that covers tomorrow", async () => {
      tweakRows = (rows) => ({
        ...rows,
        stops: [
          { ...rows.stops[0], departDate: "2026-12-18" },
          { ...rows.stops[1], arriveDate: "2026-12-18", surprise: surpriseView },
        ],
      });
      const view = await loadTomorrowView("trip-1", "u-1");
      expect(view).toMatchObject({ addHidden: false, addStop: null });
    });

    it("hides the add on a whole-Surprise day", async () => {
      tweakRows = (rows) => ({ ...rows, stops: [{ ...rows.stops[0], surprise: surpriseView }, rows.stops[1]] });
      expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ addHidden: true, addStop: null });
    });
  });

  it("is not the check-in day mid-stay", async () => {
    expect(await loadTomorrowView("trip-1", "u-1")).toMatchObject({ stayCard: { id: "a-munich", night: 13, isCheckInDay: false } });
  });
});
