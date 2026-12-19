import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { requestCache } from "@/test/helpers/request-cache";

// getDays() runs the Day view's reads (lib/day-reads.ts + its own Costs and
// Journal window) against per-model db mocks (mirrors
// app/(app)/trips/[tripId]/day/page.test.tsx). The itinerary, the
// Day view helpers, nearby and date arithmetic stay real — the assertions
// are about what the loader assembles from them.

const {
  tripFindUniqueMock,
  stopFindManyMock,
  itemFindManyMock,
  itemGroupByMock,
  transportFindManyMock,
  accommodationFindManyMock,
  journalEntryFindManyMock,
  snackFindManyMock,
  attachmentFindManyMock,
  costFindManyMock,
  dayTitleFindManyMock,
  todayISOInZoneMock,
  tripTodayISOMock,
  getDayWeatherMock,
  loadSurpriseVisibilityMock,
  loadHolidayLinesMock,
  travelTimeFindManyMock,
} = vi.hoisted(() => ({
  tripFindUniqueMock: vi.fn(),
  stopFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  itemGroupByMock: vi.fn(),
  transportFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  journalEntryFindManyMock: vi.fn(),
  snackFindManyMock: vi.fn(),
  attachmentFindManyMock: vi.fn(),
  costFindManyMock: vi.fn(),
  dayTitleFindManyMock: vi.fn(),
  todayISOInZoneMock: vi.fn(),
  tripTodayISOMock: vi.fn(),
  getDayWeatherMock: vi.fn(),
  loadSurpriseVisibilityMock: vi.fn(),
  loadHolidayLinesMock: vi.fn(),
  travelTimeFindManyMock: vi.fn(),
}));

// The memo is on only where a test turns it on: elsewhere a test may call getDays twice with changed mocks.
const memo = vi.hoisted(() => ({ on: false }));
vi.mock("react", async (orig) => {
  const { requestCache } = await import("@/test/helpers/request-cache");
  return {
    ...(await orig<typeof import("react")>()),
    cache: <F extends (...a: never[]) => unknown>(fn: F) => {
      const memoised = requestCache.cache(fn);
      return ((...a: never[]) => (memo.on ? memoised(...a) : fn(...a))) as F;
    },
  };
});
afterEach(() => {
  memo.on = false;
  requestCache.reset();
});

vi.mock("@/lib/db", () => ({
  db: {
    trip: { findUnique: tripFindUniqueMock },
    stop: { findMany: stopFindManyMock },
    item: { findMany: itemFindManyMock, groupBy: itemGroupByMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    journalEntry: { findMany: journalEntryFindManyMock },
    snack: { findMany: snackFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
    cost: { findMany: costFindManyMock },
    dayTitle: { findMany: dayTitleFindManyMock },
    travelTime: { findMany: travelTimeFindManyMock },
    flagDismissal: { findMany: flagDismissalFindManyMock },
  },
}));
vi.mock("@/lib/tz", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tz")>();
  return { ...actual, todayISOInZone: todayISOInZoneMock };
});
vi.mock("@/lib/holidays/trip-days", () => ({ loadHolidayLines: loadHolidayLinesMock }));
vi.mock("@/lib/trip-today", () => ({ tripTodayISO: tripTodayISOMock }));
vi.mock("@/lib/weather", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/weather")>();
  return { ...actual, getDayWeather: getDayWeatherMock };
});

vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});

import { getDays, getDayWeatherView } from "@/lib/day-view-loader";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, placeholderItem, MARKER_WHERE, SURPRISED_VIEW } from "@/test/helpers/surprise-visibility";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";
import { zoneLabel } from "@/lib/time-display";
import { routeKey } from "@/lib/travel-times/hops";

const { loadHopModesMock, flagDismissalFindManyMock } = vi.hoisted(() => ({ loadHopModesMock: vi.fn(), flagDismissalFindManyMock: vi.fn() }));
vi.mock("@/lib/hop-modes", () => ({ loadHopModes: loadHopModesMock }));

const { loadFlagRowsMock, getTripProjectionMock, detectFlagsSpy } = vi.hoisted(() => ({ loadFlagRowsMock: vi.fn(), getTripProjectionMock: vi.fn(), detectFlagsSpy: vi.fn() }));
vi.mock("@/lib/flags-loader", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/flags-loader")>()), loadFlagRows: loadFlagRowsMock }));
vi.mock("@/lib/trip-projection-reads", () => ({ getTripProjection: getTripProjectionMock }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: vi.fn() }));
vi.mock("@/lib/flags", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/flags")>();
  detectFlagsSpy.mockImplementation(actual.detectFlags);
  return { ...actual, detectFlags: detectFlagsSpy };
});

const TRIP_ID = "trip-xmas";
const VIEWER = "u-cam";
const CO = "u-sam";

const TRIP = {
  name: "Christmas in Europe",
  startDate: "2026-12-04",
  endDate: "2027-01-08",
  homeCurrency: "AUD",
  homeName: "Brisbane",
};

const stop = (o: { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number; lat: number; lng: number }) => ({
  country: "France",
  countryCode: "FR",
  timezone: "Europe/Paris",
  ...o,
});
const PARIS = stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-06", departDate: "2026-12-10", sortOrder: 0, lat: 48.8566, lng: 2.3522 });
const STRASBOURG = stop({ id: "s-stras", name: "Strasbourg", arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder: 1, lat: 48.5734, lng: 7.7521 });
const COLMAR = stop({ id: "s-colmar", name: "Colmar", arriveDate: "2026-12-13", departDate: "2026-12-16", sortOrder: 2, lat: 48.0794, lng: 7.3585 });

const HOTEL = {
  id: "a-corbeau",
  stopId: STRASBOURG.id,
  name: "Hôtel Cour du Corbeau",
  address: "6 Rue des Couples, Strasbourg",
  checkIn: "2026-12-10",
  checkOut: "2026-12-14",
  checkInTime: null,
  checkOutTime: null,
  confirmation: null,
  notes: null,
  lat: 48.5795,
  lng: 7.7498,
};

const datedItem = (id: string, date: string, startTime: string | null) => ({
  id,
  title: `Item ${id}`,
  category: "SIGHTSEEING",
  date,
  startTime,
  endTime: null,
  sortOrder: 0,
  stopId: STRASBOURG.id,
  lat: null,
  lng: null,
  address: null,
  link: null,
  booking: null,
  notes: null,
  hiddenFromShares: false,
  photoAttachmentId: null,
});
const DATED_ITEMS = [datedItem("i1", "2026-12-11", "09:00"), datedItem("i2", "2026-12-11", "12:00"), datedItem("i3", "2026-12-11", null)];

const THINGS_TO_DO = [
  { id: "t-cathedral", title: "Cathédrale Notre-Dame", category: "SIGHTSEEING", startTime: null, stopId: STRASBOURG.id },
  { id: "t-market", title: "Christkindelsmärik", category: "SHOPPING", startTime: "17:00", stopId: STRASBOURG.id },
];
const WISHLIST = [
  { id: "w-petite", title: "Petite France walk", category: "SIGHTSEEING", lat: 48.5809, lng: 7.7406, countryCode: "FR" },
  { id: "w-tarte", title: "Tarte flambée", category: "FOOD", lat: null, lng: null, countryCode: "FR" },
];

const TRAIN = {
  id: "tr-colmar",
  mode: "TRAIN",
  fromStopId: STRASBOURG.id,
  toStopId: COLMAR.id,
  depPlace: null,
  arrPlace: null,
  depAt: new Date("2026-12-13T09:00:00Z"),
  arrAt: new Date("2026-12-13T09:40:00Z"),
  depLat: null,
  depLng: null,
  arrLat: null,
  arrLng: null,
  reference: null,
  notes: null,
  sortOrder: 0,
  anchorStopId: null,
  depIsHome: false,
  arrIsHome: false,
};

const traveller = (id: string, name: string) => ({ id, name, image: null, displayName: null, photoKey: null, photoUpdatedAt: null });

type Where = Record<string, unknown>;

function setup(opts: { today?: string; transports?: unknown[]; thingsToDo?: unknown[]; journal?: unknown[]; snacks?: unknown[]; stayFiles?: unknown[]; items?: unknown[] } = {}) {
  tripTodayISOMock.mockReturnValue(opts.today ?? "2026-09-27");
  todayISOInZoneMock.mockReturnValue(opts.today ?? "2026-09-27");
  tripFindUniqueMock.mockResolvedValue(TRIP);
  stopFindManyMock.mockResolvedValue([PARIS, STRASBOURG, COLMAR]);
  itemFindManyMock.mockImplementation(async ({ where }: { where: Where }) => {
    if (where.date === null && where.stopId === null) return WISHLIST;
    if (where.date === null && typeof where.stopId === "object" && where.stopId !== null) return opts.thingsToDo ?? THINGS_TO_DO;
    return opts.items ?? DATED_ITEMS;
  });
  transportFindManyMock.mockResolvedValue(opts.transports ?? []);
  accommodationFindManyMock.mockResolvedValue([HOTEL]);
  journalEntryFindManyMock.mockResolvedValue(opts.journal ?? []);
  snackFindManyMock.mockResolvedValue(opts.snacks ?? []);
  attachmentFindManyMock.mockImplementation(async ({ where }: { where: Where }) =>
    where.targetType === "ACCOMMODATION" ? (opts.stayFiles ?? []) : [],
  );
  costFindManyMock.mockResolvedValue([]);
  dayTitleFindManyMock.mockResolvedValue([]);
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
}

async function one(date: string) {
  return (await getDays(TRIP_ID, [date], VIEWER))[0];
}
async function loadDay(date: string) {
  const out = await one(date);
  if (typeof out === "string") throw new Error(`expected DayViewData, got ${out}`);
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
  loadHopModesMock.mockResolvedValue(new Map());
  loadHolidayLinesMock.mockResolvedValue(new Map());
  flagDismissalFindManyMock.mockResolvedValue([]);
  travelTimeFindManyMock.mockResolvedValue([]);
  loadFlagRowsMock.mockResolvedValue(null);
  getTripProjectionMock.mockResolvedValue({ projectedEnd: null, hardEndDate: null, deadline: null });
  setup();
});

describe("getDays — one day", () => {
  it("returns 'invalid' for a malformed date and 'dateless' for a trip without dates", async () => {
    expect(await one("12-12-2026")).toBe("invalid");
    expect(await one("2026-12-1")).toBe("invalid");
    tripFindUniqueMock.mockResolvedValue({ ...TRIP, startDate: null, endDate: null });
    expect(await one("2026-12-12")).toBe("dateless");
  });

  it("tonight.attached is true when the bed has an Attachment, false when only another thing does", async () => {
    setup({ stayFiles: [{ targetId: HOTEL.id }] });
    expect((await loadDay("2026-12-12")).tonight?.attached).toBe(true);
    setup({ stayFiles: [{ targetId: "some-other-stay" }] });
    expect((await loadDay("2026-12-12")).tonight?.attached).toBe(false);
  });

  it("narrowing leaves attachmentsByTarget and attachmentsById unchanged for every entity on the day", async () => {
    const file = (id: string, targetType: string, targetId: string | null) => ({
      id, filename: `${id}.pdf`, title: null, mime: "application/pdf", size: 10, url: `/u/${id}`, uploadedById: VIEWER, createdAt: new Date("2026-12-01T00:00:00Z"), targetType, targetId,
    });
    const ALL = [
      file("ph1", "ITEM", "i1"),
      file("f-i2", "ITEM", "i2"),
      file("f-hotel", "ACCOMMODATION", HOTEL.id),
      file("f-stop", "STOP", STRASBOURG.id),
      file("f-train", "TRANSPORT", TRAIN.id),
      file("j1", "JOURNAL", "entry-1"),
      file("sn1", "SNACK", "snack-1"),
      file("tr1", "TRIP", null),
      file("d1", "DAY", "2026-12-11"),
    ];
    const items = DATED_ITEMS.map((i) => (i.id === "i1" ? { ...i, photoAttachmentId: "ph1" } : i));
    const serve = (narrow: boolean) => {
      setup({ items, transports: [TRAIN] });
      attachmentFindManyMock.mockImplementation(async ({ where }: { where: { targetType?: string | { in: string[] } } }) => {
        if (where.targetType === "ACCOMMODATION") return [];
        const kinds = narrow && typeof where.targetType === "object" ? where.targetType.in : null;
        return ALL.filter((a) => !kinds || kinds.includes(a.targetType));
      });
    };

    serve(false);
    const full = await loadDay("2026-12-11");
    serve(true);
    const narrowed = await loadDay("2026-12-11");

    const planRead = attachmentFindManyMock.mock.calls.map(([a]) => a.where).find((w: Where) => typeof w.targetType === "object");
    expect(planRead).toMatchObject({ tripId: TRIP_ID, targetType: { in: ["STOP", "ITEM", "TRANSPORT", "ACCOMMODATION"] } });
    expect(Object.keys(narrowed.attachmentsByTarget).sort()).toEqual(["a-corbeau", "i1", "i2", "s-stras", "tr-colmar"].sort());
    const entities = ["i1", "i2", "i3", "a-corbeau", "s-stras", "tr-colmar"];
    for (const id of entities) expect(narrowed.attachmentsByTarget[id] ?? []).toEqual(full.attachmentsByTarget[id] ?? []);
    expect({ ...narrowed, attachmentsByTarget: null }).toEqual({ ...full, attachmentsByTarget: null });
  });

  it("clamps a date inside the 2-day buffer to the trip range and returns 'out-of-range' beyond it", async () => {
    expect((await loadDay("2026-12-02")).date).toBe("2026-12-04");
    expect((await loadDay("2027-01-10")).date).toBe("2027-01-08");
    expect(await one("2026-12-01")).toBe("out-of-range");
    expect(await one("2027-01-11")).toBe("out-of-range");
  });

  it("Strasbourg 2026-12-12: heading, eyebrow, sub line with night 3 of 4, tonight card, strip of every day with counts from the dated Items", async () => {
    const d = await loadDay("2026-12-12");
    const cet = zoneLabel("Europe/Paris", "2026-12-12");

    expect(d.date).toBe("2026-12-12");
    expect(d.heading).toBe("Sat 12 Dec");
    expect(d.dayNumber).toBe(9);
    expect(d.totalDays).toBe(36);
    expect(d.eyebrow).toBe("DAY 9 OF 36 · FRANCE");
    expect(d.subLine).toBe(`Strasbourg, France · ${cet} · night 3 of 4`);
    expect(d.subLineCompact).toBe(`Strasbourg · ${cet} · night 3 of 4`);
    expect(d.travelDay).toBe(false);
    expect(d.stop).toMatchObject({ id: STRASBOURG.id, name: "Strasbourg", country: "France", timezone: "Europe/Paris" });
    expect(d.tonight).toEqual({
      id: HOTEL.id,
      name: "Hôtel Cour du Corbeau",
      nightOf: { night: 3, of: 4 },
      checkOut: "2026-12-14",
      address: "6 Rue des Couples, Strasbourg",
      confirmation: null,
      checkInTime: null,
      checkOutTime: null,
      notes: null,
      lat: 48.5795,
      lng: 7.7498,
      attached: false,
    });
    expect(d.weatherInput).toEqual({ lat: STRASBOURG.lat, lng: STRASBOURG.lng, timezone: "Europe/Paris" });

    expect(d.strip.dates).toHaveLength(36);
    expect(d.strip.dates[0].iso).toBe("2026-12-04");
    expect(d.strip.dates[35].iso).toBe("2027-01-08");
    expect(d.strip.dates.find((s) => s.iso === "2026-12-11")?.count).toBe(3);
    expect(d.strip.dates.find((s) => s.iso === "2026-12-12")).toEqual({ iso: "2026-12-12", count: 0, isCurrent: true, isToday: false, holiday: false });
    expect(d.strip.dates.filter((s) => s.isCurrent)).toHaveLength(1);
    // The dot counts come from the dated Items already read (card 3.M) — no second grouped query.
    expect(itemGroupByMock).not.toHaveBeenCalled();
    expect(d.strip.line.homeStart).toBe("Brisbane");
    expect(d.strip.line.homeEnd).toBe("Brisbane"); // TRIP has no roundTrip field → defaults to a round trip
    expect(d.strip.line.segments.map((s) => (s.kind === "stop" ? s.name : "gap"))).toEqual(["gap", "Paris", "Strasbourg", "Colmar", "gap"]);

    expect(d.isFirst).toBe(false);
    expect(d.isLast).toBe(false);
    expect(d.prevDate).toBe("2026-12-11");
    expect(d.nextDate).toBe("2026-12-13");
  });

  it("carries the day's public holiday lines and flags the strip chip", async () => {
    loadHolidayLinesMock.mockResolvedValue(new Map([["2026-12-12", ["Epiphany (Germany): public holiday, expect closures"]]]));
    const d = await one("2026-12-12");
    if (typeof d === "string") throw new Error(d);
    expect(d.holidays).toEqual(["Epiphany (Germany): public holiday, expect closures"]);
    expect(d.strip.dates.find((s) => s.iso === "2026-12-12")?.holiday).toBe("public");
    expect(d.strip.dates.find((s) => s.iso === "2026-12-11")?.holiday).toBe(false);
  });

  it("flags a day with only an Observance as early closing, not a public holiday", async () => {
    loadHolidayLinesMock.mockResolvedValue(new Map([["2026-12-12", ["Good Friday (Germany): many places close early"]]]));
    const d = await one("2026-12-12");
    if (typeof d === "string") throw new Error(d);
    expect(d.strip.dates.find((s) => s.iso === "2026-12-12")?.holiday).toBe("early");
  });

  it("strip dots count Transport legs and check-ins/outs as well as Items (what the plan card counts)", async () => {
    setup({ transports: [TRAIN] });
    const d = await loadDay("2026-12-12");
    if (typeof d === "string") throw new Error(d);
    const count = (iso: string) => d.strip.dates.find((s) => s.iso === iso)?.count;
    expect(count("2026-12-10")).toBe(1); // check-in
    expect(count("2026-12-11")).toBe(3); // grouped Items
    expect(count("2026-12-13")).toBe(1); // the train
    expect(count("2026-12-14")).toBe(1); // check-out
    expect(count("2026-12-12")).toBe(0);
  });

  it("uses the Stop's country in the eyebrow, and marks the first/last day", async () => {
    const d = await loadDay("2026-12-12");
    expect(d.eyebrow).toBe("DAY 9 OF 36 · FRANCE");

    const first = await loadDay("2026-12-04");
    expect(first.isFirst).toBe(true);
    expect(first.prevDate).toBeNull();
    const last = await loadDay("2027-01-08");
    expect(last.isLast).toBe(true);
    expect(last.nextDate).toBeNull();
    expect(last.heading).toBe("Fri 8 Jan 2027");
  });

  it("a travel day (transport departing that date) sets travelDay and the → sub line", async () => {
    setup({ transports: [TRAIN] });
    const d = await loadDay("2026-12-13");
    const cet = zoneLabel("Europe/Paris", "2026-12-13");
    expect(d.travelDay).toBe(true);
    expect(d.eyebrow).toBe("DAY 10 OF 36 · TRAVEL DAY");
    expect(d.subLine).toBe(`Strasbourg → Colmar · ${cet}`);
    expect(d.subLineCompact).toBe(`Strasbourg → Colmar · ${cet}`);
    // A changeover day belongs to the arriving Stop.
    expect(d.stop?.id).toBe(COLMAR.id);
    expect(d.hasEntries).toBe(true);
    expect(d.planCount).toBe(1);
  });

  it("a leg home (no toStop) names the trip's home and shows no zone arrow", async () => {
    const home = { ...TRAIN, id: "tr-home", toStopId: null, arrIsHome: true, depAt: new Date("2026-12-12T09:00:00Z"), arrAt: new Date("2026-12-13T09:00:00Z") };
    setup({ transports: [home] });
    const d = await loadDay("2026-12-12");
    const cet = zoneLabel("Europe/Paris", "2026-12-12");
    expect(d.travelDay).toBe(true);
    expect(d.subLine).toBe(`Strasbourg → ${TRIP.homeName} · ${cet}`);
    expect(d.subLine).not.toContain("UTC");
  });

  it("a Stop without a timezone shows no zone in the sub line but keeps UTC for weather", async () => {
    stopFindManyMock.mockResolvedValue([PARIS, { ...STRASBOURG, timezone: null }, COLMAR]);
    const d = await loadDay("2026-12-12");
    expect(d.subLine).toBe("Strasbourg, France · night 3 of 4");
    expect(d.stop?.timezone).toBe("UTC");
    expect(d.weatherInput?.timezone).toBe("UTC");
  });

  it("Day ideas in every phase: planning-phase free-form day fetches things to do and returns three rows (ADR 0044 amendment)", async () => {
    const d = await loadDay("2026-12-12");
    expect(d.phase).toBe("planning");
    expect(d.editor.readFirst).toBe(false);
    expect(d.freeForm).toBe(true);
    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: TRIP_ID, stopId: { not: null }, date: null }),
      }),
    );
    expect(d.ideas.rows.map((r) => r.id)).toEqual(["t-cathedral", "t-market", "w-petite"]);
    expect(d.ideas.more).toBe(1);
    expect(d.ideas.eyebrow).toBe("IDEAS FOR STRASBOURG");
  });

  it("a planned day (Items on it) shows no Day ideas, though its Stop has things to do and Wishlist ideas", async () => {
    const d = await loadDay("2026-12-11");
    expect(d.freeForm).toBe(false);
    expect(d.stop?.id).toBe(STRASBOURG.id);
    expect(d.ideas).toEqual({ rows: [], all: [], more: 0, eyebrow: null });
  });

  it("a gap day (no stop) has stop null, weatherInput null, ideas empty (review focus 2)", async () => {
    const d = await loadDay("2026-12-20");
    expect(d.stop).toBeNull();
    expect(d.weatherInput).toBeNull();
    expect(d.ideas).toEqual({ rows: [], all: [], more: 0, eyebrow: null });
    expect(d.tonight).toBeNull();
    expect(d.subLine).toBe("");
    expect(d.eyebrow).toBe("DAY 17 OF 36");
  });

  it("journal is closed on a future date and open on the day", async () => {
    const coPhoto = { id: "p-sam", filename: "a.jpg", mime: "image/jpeg", size: 1, url: "/a.jpg", uploadedById: CO, createdAt: new Date("2026-12-12T19:00:00Z") };
    const myPhoto = { ...coPhoto, id: "p-cam", filename: "b.jpg", url: "/b.jpg", uploadedById: VIEWER };
    const coEntry = {
      id: "j-sam",
      body: "Mulled wine by the cathedral.",
      date: "2026-12-12",
      authorId: CO,
      updatedAt: new Date("2026-12-12T20:00:00Z"),
      hiddenFromShares: false,
      author: traveller(CO, "Sam"),
      photo: coPhoto,
    };
    const myEntry = { id: "j-cam", body: "Snow!", date: "2026-12-12", authorId: VIEWER, updatedAt: new Date("2026-12-12T21:00:00Z"), hiddenFromShares: true, author: traveller(VIEWER, "Cam"), photo: myPhoto };

    setup({ today: "2026-09-27", journal: [coEntry, myEntry] });
    const future = await loadDay("2026-12-12");
    expect(future.journal.open).toBe(false);
    expect(future.journal.mine).toBeNull();

    setup({ today: "2026-12-12", journal: [coEntry, myEntry] });
    const onTheDay = await loadDay("2026-12-12");
    expect(onTheDay.isToday).toBe(true);
    expect(onTheDay.phase).toBe("travelling");
    expect(onTheDay.journal.open).toBe(true);
    expect(onTheDay.journal.mine).toEqual({ entryId: "j-cam", authorId: VIEWER, body: "Snow!", updatedAt: myEntry.updatedAt, photo: myPhoto, hiddenFromShares: true });
    expect(onTheDay.journal.others).toEqual([
      { authorId: CO, body: coEntry.body, updatedAt: coEntry.updatedAt, author: coEntry.author, photos: [coPhoto] },
    ]);
  });

  it("dayTitleStopId: the title's owner when one exists, else the day's Stop — the arriving one on a changeover day (spec 2026-09-28 D4)", async () => {
    // 2026-12-10 is Paris's depart date and Strasbourg's arrive date.
    expect((await loadDay("2026-12-10")).dayTitleStopId).toBe(STRASBOURG.id);
    // A title owned by Paris on that date reports Paris.
    dayTitleFindManyMock.mockResolvedValue([{ stopId: PARIS.id, dayIndex: 4, title: "Onward" }]);
    const titled = await loadDay("2026-12-10");
    expect(titled.dayTitle).toBe("Onward");
    expect(titled.dayTitleStopId).toBe(PARIS.id);
  });

  it("strip dots count a stay's check-in and check-out on their own days, whatever day is shown (TB-10)", async () => {
    const d = await loadDay("2026-12-04"); // the Hôtel's stay (12-10 → 12-14) does not touch this day
    const count = (iso: string) => d.strip.dates.find((s) => s.iso === iso)?.count;
    expect(count("2026-12-10")).toBe(1);
    expect(count("2026-12-14")).toBe(1);
  });
});

describe("getDays — hops", () => {
  const at = (id: string, startTime: string, lat: number) => ({ ...datedItem(id, "2026-12-11", startTime), lat, lng: 7.75 });
  const located = [at("h1", "09:00", 48.57), at("h2", "11:00", 48.572), at("h3", "14:00", 48.574)];
  const useItems = (items: unknown[]) =>
    itemFindManyMock.mockImplementation(async ({ where }: { where: Where }) => {
      if (where.date === null && where.stopId === null) return WISHLIST;
      if (where.date === null && typeof where.stopId === "object" && where.stopId !== null) return THINGS_TO_DO;
      return items;
    });

  it("lists every hop of the day with its title, resolved way of travel and mode", async () => {
    useItems(located);
    const d = await loadDay("2026-12-11");
    expect(d.hops).toEqual([
      expect.objectContaining({ start: true, fromItemId: HOTEL.id, toItemId: "h1", fromTitle: HOTEL.name, toTitle: "Item h1", modeSetByHand: false }),
      expect.objectContaining({ fromItemId: "h1", toItemId: "h2", fromTitle: "Item h1", toTitle: "Item h2", estimated: true, modeSetByHand: false }),
      expect.objectContaining({ fromItemId: "h2", toItemId: "h3", modeSetByHand: false }),
    ]);
  });

  it("a hand-set Hop mode is the hop's mode and marked set by hand", async () => {
    useItems(located);
    loadHopModesMock.mockResolvedValue(new Map([["h1|h2", "DRIVE"]]));
    const d = await loadDay("2026-12-11");
    expect(d.hops[1]).toMatchObject({ fromItemId: "h1", travel: "drive", mode: "DRIVE", modeSetByHand: true });
    expect(d.hops[2].modeSetByHand).toBe(false);
  });

  it("a hand-set pair that exists only in the Flags' order (an untimed-end Item between) still has a row", async () => {
    useItems([
      { ...at("ha", "09:00", 48.57), endTime: "10:00" },
      at("hm", "10:30", 48.572),
      { ...at("hb", "11:00", 48.574), endTime: "12:00" },
    ]);
    loadHopModesMock.mockResolvedValue(new Map([["ha|hb", "WALK"]]));
    const d = await loadDay("2026-12-11");
    expect(d.hops.map((h) => [h.fromItemId, h.toItemId])).toEqual(expect.arrayContaining([["ha", "hm"], ["hm", "hb"], ["ha", "hb"]]));
    expect(d.hops.find((h) => h.fromItemId === "ha" && h.toItemId === "hb")).toMatchObject({ mode: "WALK", modeSetByHand: true });
    expect(d.feasibility.filter((f) => f.hop?.fromItemId === "ha")).toEqual([]);
  });

  describe("Marked fine (spec 2026-11-18 T5)", () => {
    const tightPair = [
      { ...at("h1", "09:00", 48.57), endTime: "10:00" },
      { ...at("h2", "10:05", 48.58), endTime: "11:00" },
    ];
    const markedBy = (fingerprint: string) => [
      { flagId: "tight-h1-h2", fingerprint, createdAt: new Date("2026-12-01T09:00:00Z"), markedBy: { id: CO, name: "Xanthia Smith", image: null } },
    ];

    it("each tight row carries its Flag id", async () => {
      useItems(tightPair);
      const d = await loadDay("2026-12-11");
      expect(d.feasibility).toEqual([
        expect.objectContaining({ fine: { flagId: "tight-h1-h2", fingerprint: expect.any(String), between: { from: "Item h1", to: "Item h2" } } }),
      ]);
      expect(d.markedFine).toEqual([]);
    });

    it("a Marked fine hop leaves the warnings for the Marked fine list, with who marked it", async () => {
      useItems(tightPair);
      const before = await loadDay("2026-12-11");
      const { flagTightConnections } = await import("@/lib/flags");
      const fingerprint = flagTightConnections(tightPair, [], { windingFactor: 1.5, avgSpeedKph: 80 })[0].fingerprint!;
      flagDismissalFindManyMock.mockResolvedValue(markedBy(fingerprint));
      const d = await loadDay("2026-12-11");
      expect(flagDismissalFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: TRIP_ID } }));
      expect(d.feasibility).toEqual([]);
      expect(d.markedFine).toEqual([{ flagId: "tight-h1-h2", message: before.feasibility[0].message, markedByName: "Xanthia", between: before.feasibility[0].fine.between }]);
    });

    it("a stale row is ignored", async () => {
      useItems(tightPair);
      flagDismissalFindManyMock.mockResolvedValue(markedBy("an older fingerprint"));
      const d = await loadDay("2026-12-11");
      expect(d.feasibility).toHaveLength(1);
      expect(d.markedFine).toEqual([]);
    });
  });

  it("the day's hops begin with the start hop", async () => {
    const ROME = { ...stop({ id: "s-rome", name: "Rome", arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder: 0, lat: 41.9028, lng: 12.4964 }), country: "Italy", countryCode: "IT", timezone: "Europe/Rome" };
    const NAVONA = { ...HOTEL, id: "navona", stopId: ROME.id, name: "The Club Navona", address: null, checkIn: "2026-12-10", checkOut: "2026-12-13", lat: 41.8992, lng: 12.4731 };
    const pantheon = { ...datedItem("pantheon", "2026-12-11", "10:00"), title: "Pantheon", stopId: ROME.id, lat: 41.8986, lng: 12.4769 };
    stopFindManyMock.mockResolvedValue([ROME]);
    accommodationFindManyMock.mockResolvedValue([NAVONA]);
    useItems([pantheon]);
    const walk = routeKey("WALK", NAVONA, pantheon);
    travelTimeFindManyMock.mockImplementation(async ({ where }: { where: { key: { in: string[] } } }) =>
      where.key.in.includes(walk) ? [{ key: walk, status: "OK", minutes: 6, distanceM: 450, polyline: "abc" }] : [],
    );
    const d = await loadDay("2026-12-11");
    expect(d.hops).toEqual([
      { start: true, fromItemId: "navona", toItemId: "pantheon", fromTitle: "The Club Navona", toTitle: "Pantheon", minutes: 6, travel: "walk", estimated: false, mode: "TRANSIT", modeSetByHand: false },
    ]);
  });

  describe("route lines are read only for the days shown", () => {
    const onDay = (id: string, date: string, startTime: string, lat: number) => ({ ...datedItem(id, date, startTime), lat, lng: 7.75 });
    const pair = (date: string, a: string, b: string, lat: number) => [onDay(a, date, "09:00", lat), onDay(b, date, "11:00", lat + 0.002)];
    const walkOf = (lat: number) => routeKey("WALK", { lat, lng: 7.75 }, { lat: lat + 0.002, lng: 7.75 });
    const readsWithLines = () =>
      travelTimeFindManyMock.mock.calls.map(([a]) => a as { where: { key: { in: string[] } }; select: Record<string, boolean> }).filter((a) => a.select.polyline);
    const readsWithoutLines = () =>
      travelTimeFindManyMock.mock.calls.map(([a]) => a as { where: { key: { in: string[] } }; select: Record<string, boolean> }).filter((a) => !a.select.polyline);

    beforeEach(() => {
      itemFindManyMock.mockImplementation(async ({ where }: { where: Where }) => {
        if (where.date === null && where.stopId === null) return WISHLIST;
        if (where.date === null && typeof where.stopId === "object" && where.stopId !== null) return THINGS_TO_DO;
        return [...pair("2026-12-11", "a1", "a2", 48.57), ...pair("2026-12-12", "b1", "b2", 48.58)];
      });
      travelTimeFindManyMock.mockImplementation(async ({ where, select }: { where: { key: { in: string[] } }; select: Record<string, boolean> }) =>
        [[walkOf(48.57), "line-d11", 5], [walkOf(48.58), "line-d12", 7]].flatMap(([key, line, minutes]) =>
          where.key.in.includes(key as string) ? [{ key, status: "OK", minutes, distanceM: 300, ...(select.polyline ? { polyline: line } : {}) }] : [],
        ),
      );
    });

    it("the whole Trip is read for minutes only, and route lines only for the shown day's hops", async () => {
      await loadDay("2026-12-11");
      const [noLines] = readsWithoutLines();
      expect(noLines.where.key.in).toEqual(expect.arrayContaining([walkOf(48.57), walkOf(48.58)]));
      const lines = readsWithLines();
      expect(lines).toHaveLength(1);
      expect(lines[0].where.key.in).toContain(walkOf(48.57));
      expect(lines[0].where.key.in).not.toContain(walkOf(48.58));
    });

    it("the shown day's hops draw their route line and still carry their minutes", async () => {
      const d = await loadDay("2026-12-11");
      expect(d.dayMap.hops?.find((h) => h.fromId === "a1" && h.toId === "a2")).toMatchObject({ polyline: "line-d11", estimated: false, minutes: 5 });
    });

    it("a day not shown keeps its minutes and loses no hop, only its route line is left unread", async () => {
      const only11 = await loadDay("2026-12-11");
      expect(only11.dayMap.hops?.find((h) => h.fromId === "a1")).toMatchObject({ polyline: "line-d11", minutes: 5 });
      expect(readsWithLines().flatMap((a) => a.where.key.in)).not.toContain(walkOf(48.58));
      expect(readsWithoutLines().flatMap((a) => a.where.key.in)).toContain(walkOf(48.58));
      const only12 = await loadDay("2026-12-12");
      expect(only12.dayMap.hops?.find((h) => h.fromId === "b1")).toMatchObject({ polyline: "line-d12", minutes: 7 });
    });

    describe("with Transport legs", () => {
      const P = { ...STRASBOURG, lat: 48.57, lng: 7.75 };
      const Q = { ...COLMAR, lat: 48.572, lng: 7.75 };
      const walkTransport = (id: string, fromStopId: string, toStopId: string) => ({ ...TRAIN, id, mode: "WALK", fromStopId, toStopId, depAt: new Date("2026-12-14T09:00:00Z"), arrAt: new Date("2026-12-14T09:30:00Z") });
      const legOnly = routeKey("WALK", { lat: 48.572, lng: 7.75 }, { lat: 48.0794, lng: 7.3585 });

      beforeEach(() => {
        stopFindManyMock.mockResolvedValue([P, Q, { ...COLMAR, id: "s-far", lat: 48.0794, lng: 7.3585 }]);
        transportFindManyMock.mockResolvedValue([walkTransport("t-same", P.id, Q.id), walkTransport("t-only", Q.id, "s-far")]);
      });

      it("a leg's own route line is not read for the shown days, though its minutes still are", async () => {
        await loadDay("2026-12-11");
        expect(readsWithLines().flatMap((a) => a.where.key.in)).not.toContain(legOnly);
        expect(readsWithoutLines().flatMap((a) => a.where.key.in)).toContain(legOnly);
      });

      it("a shown hop whose key equals a leg's key keeps its route line", async () => {
        const d = await loadDay("2026-12-11");
        expect(readsWithLines().flatMap((a) => a.where.key.in)).toContain(walkOf(48.57));
        expect(d.dayMap.hops?.find((h) => h.fromId === "a1" && h.toId === "a2")).toMatchObject({ polyline: "line-d11", minutes: 5 });
      });
    });
  });

  it("a hop touching a hidden Surprise is not listed (the placeholder has no place)", async () => {
    useItems([located[0], { ...located[1], lat: null, lng: null, title: "Surprise" }, located[2]]);
    const d = await loadDay("2026-12-11");
    expect(d.hops.map((h) => [h.fromItemId, h.toItemId])).toEqual([[HOTEL.id, "h1"], ["h1", "h3"]]);
  });
});

describe("getDays — Surprise (CONTEXT.md \"Surprise\", ADR 0051)", () => {
  function surprised() {
    loadSurpriseVisibilityMock.mockResolvedValue(
      hiddenVisibility({
        viewerId: VIEWER,
        hiddenStopIds: [STRASBOURG.id],
        placeholders: [
          placeholderItem({ id: "i-dinner", stopId: COLMAR.id, date: "2026-12-14", startTime: "19:30" }),
        ],
      }),
    );
  }
  const whereOf = (m: { mock: { calls: unknown[][] } }) => m.mock.calls.map(([a]) => (a as { where: Record<string, unknown> }).where);

  it("asks the visibility loader for this viewer before any query it filters", async () => {
    surprised();
    await loadDay("2026-12-14");
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith(TRIP_ID, VIEWER);
    expectAccessCheckedBeforeWrite(loadSurpriseVisibilityMock, itemFindManyMock);
    expectAccessCheckedBeforeWrite(loadSurpriseVisibilityMock, stopFindManyMock);
  });

  it("spreads the fragments into every Item read, Accommodations, Attachments, Costs and Day titles", async () => {
    surprised();
    await loadDay("2026-12-14");
    expect(whereOf(itemFindManyMock)).toHaveLength(4);
    for (const w of whereOf(itemFindManyMock)) expect(w).toMatchObject(MARKER_WHERE.item);
    expect(itemGroupByMock).not.toHaveBeenCalled();
    expect(whereOf(accommodationFindManyMock)[0]).toMatchObject(MARKER_WHERE.accommodation);
    const tripWideAttachments = whereOf(attachmentFindManyMock).filter((w) => w.targetType !== "JOURNAL");
    expect(tripWideAttachments[0]).toMatchObject(MARKER_WHERE.attachment);
    expect(whereOf(costFindManyMock)[0]).toMatchObject(MARKER_WHERE.cost);
    expect(whereOf(dayTitleFindManyMock)[0]).toMatchObject(MARKER_WHERE.dayTitle);
  });

  it("the day plan count and the strip leave Skipped Items out, and a placeholder still counts", async () => {
    const day11 = (d: Awaited<ReturnType<typeof loadDay>>) => d.strip.dates.find((s) => s.iso === "2026-12-11")?.count;
    setup({ items: DATED_ITEMS.map((i, n) => ({ ...i, skipped: n === 0 })) });
    const some = await loadDay("2026-12-11");
    expect(some.planCount).toBe(2);
    expect(day11(some)).toBe(2);
    expect([...some.plan.timedItems, ...some.plan.untimedItems]).toHaveLength(3);
    setup({ items: DATED_ITEMS.map((i) => ({ ...i, skipped: true })) });
    const all = await loadDay("2026-12-11");
    expect(all.planCount).toBe(0);
    expect(day11(all)).toBe(0);
    expect(all.hasEntries).toBe(true);
  });

  it("a day whose only Item is a Surprise placeholder counts it once in the plan and the strip", async () => {
    setup({ items: [] });
    loadSurpriseVisibilityMock.mockResolvedValue(
      hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [], placeholders: [placeholderItem({ id: "i-only", stopId: STRASBOURG.id, date: "2026-12-12", startTime: "19:30" })] }),
    );
    const d = await loadDay("2026-12-12");
    expect(d.planCount).toBe(1);
    expect(d.strip.dates.find((s) => s.iso === "2026-12-12")?.count).toBe(1);
  });

  it("a placeholder shows on its day titled Surprise, counts in the strip, and real Items carry their badge", async () => {
    surprised();
    const d = await loadDay("2026-12-14");
    const items = [...d.plan.timedItems, ...d.plan.untimedItems].map((e) => e.item);
    expect(items.map((i) => i.id)).toEqual(["i-dinner"]);
    expect(items[0]).toMatchObject({ title: "Surprise", category: "OTHER", startTime: "19:30", surprise: SURPRISED_VIEW });
    expect(d.strip.dates.find((s) => s.iso === "2026-12-14")?.count).toBe(2); // the placeholder + the check-out

    const day11 = await loadDay("2026-12-11");
    expect([...day11.plan.timedItems, ...day11.plan.untimedItems].map((e) => e.item.surprise)).toEqual([null, null, null]);
  });
});

describe("getDays — a day that is a Surprise for the viewer (ADR 0072)", () => {
  const hideStrasbourg = () =>
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [STRASBOURG.id] }));

  it("a day inside the hidden Stop is whole, and the field says only who is planning", async () => {
    hideStrasbourg();
    const d = await loadDay("2026-12-11");
    expect(d.surprise).toEqual({ plannedByName: "Pat", whole: true, dayStopHidden: true });
    expect(Object.keys(d.surprise!).sort()).toEqual(["dayStopHidden", "plannedByName", "whole"]);
  });

  it("a whole day keeps the Transport the viewer can see: the leg from Home into the hidden first Stop", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [PARIS.id] }));
    const fromHome = { ...TRAIN, id: "tr-home", fromStopId: null, toStopId: PARIS.id, depIsHome: true, depAt: new Date("2026-12-06T01:00:00Z"), arrAt: new Date("2026-12-06T09:00:00Z"), mode: "FLIGHT" };
    setup({ transports: [fromHome] });
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [PARIS.id] }));
    const d = await loadDay("2026-12-06");
    expect(d.surprise).toMatchObject({ whole: true });
    expect(d.hasEntries).toBe(true);
    expect(d.plan.transportEntries.map((e) => e.transport.id)).toEqual(["tr-home"]);
  });

  it("a Changeover day shared with a visible Stop is not whole", async () => {
    hideStrasbourg();
    expect((await loadDay("2026-12-10")).surprise).toEqual({ plannedByName: "Pat", whole: false, dayStopHidden: true });
    // The arriving Stop owns the day: here the visible one.
    expect((await loadDay("2026-12-13")).surprise).toEqual({ plannedByName: "Pat", whole: false, dayStopHidden: false });
  });

  it("a surprised Traveller gets no Day title owner on a Surprise day, hidden Stop or Changeover", async () => {
    hideStrasbourg();
    expect((await loadDay("2026-12-11")).dayTitleStopId).toBeNull();
    expect((await loadDay("2026-12-10")).dayTitleStopId).toBeNull();
    expect((await loadDay("2026-12-13")).dayTitleStopId).not.toBeNull();
  });

  it("a day outside the hidden Stop has none", async () => {
    hideStrasbourg();
    expect((await loadDay("2026-12-08")).surprise).toBeNull();
  });

  it("the planner viewing the same day gets none", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue({
      ...NO_SURPRISES,
      viewerId: VIEWER,
      views: { stops: new Map([[STRASBOURG.id, { ...SURPRISED_VIEW, youAreSurprised: false }]]), items: new Map() },
    });
    expect((await loadDay("2026-12-11")).surprise).toBeNull();
  });
});

describe("getDays — the carousel window in one read (NAV-05)", () => {
  const dateOf = (d: Awaited<ReturnType<typeof one>>) => (typeof d === "string" ? d : d.date);

  it("reads every query once for three dates, the Journal with one `in` list", async () => {
    const days = await getDays(TRIP_ID, ["2026-12-12", "2026-12-11", "2026-12-13"], VIEWER);
    expect(days.map(dateOf)).toEqual(["2026-12-12", "2026-12-11", "2026-12-13"]);
    for (const m of [tripFindUniqueMock, loadSurpriseVisibilityMock, stopFindManyMock, transportFindManyMock, accommodationFindManyMock, costFindManyMock, dayTitleFindManyMock, journalEntryFindManyMock])
      expect(m).toHaveBeenCalledTimes(1);
    expect(itemFindManyMock).toHaveBeenCalledTimes(4); // dated, Wishlist ideas, things to do, then this call's heavy text
    expect(itemGroupByMock).not.toHaveBeenCalled();
    expect(journalEntryFindManyMock.mock.calls[0][0].where).toEqual({ tripId: TRIP_ID, date: { in: ["2026-12-12", "2026-12-11", "2026-12-13"] } });
    const photoReads = attachmentFindManyMock.mock.calls.map(([a]) => (a as { where: Where }).where).filter((w) => w.targetType === "JOURNAL");
    expect(photoReads).toEqual([]);
  });

  it("answers each date on its own: malformed, beyond the buffer, clamped; clamped twins read one Journal date", async () => {
    const days = await getDays(TRIP_ID, ["nope", "2026-12-01", "2026-12-02", "2026-12-04"], VIEWER);
    expect(days.map(dateOf)).toEqual(["invalid", "out-of-range", "2026-12-04", "2026-12-04"]);
    expect(journalEntryFindManyMock.mock.calls[0][0].where.date).toEqual({ in: ["2026-12-04"] });
  });

  it("reads nothing when no date is well-formed", async () => {
    expect(await getDays(TRIP_ID, ["nope", "2026-12-1"], VIEWER)).toEqual(["invalid", "invalid"]);
    expect(tripFindUniqueMock).not.toHaveBeenCalled();
  });

  it("a missing Trip is invalid; a Trip with no end, or no dates, is dateless", async () => {
    tripFindUniqueMock.mockResolvedValueOnce(null);
    expect(await getDays(TRIP_ID, ["2026-12-12"], VIEWER)).toEqual(["invalid"]);
    tripFindUniqueMock.mockResolvedValueOnce({ ...TRIP, endDate: null });
    expect(await getDays(TRIP_ID, ["2026-12-12", "x"], VIEWER)).toEqual(["dateless", "invalid"]);
    tripFindUniqueMock.mockResolvedValueOnce({ ...TRIP, startDate: null, endDate: null });
    expect(await getDays(TRIP_ID, ["2026-12-12"], VIEWER)).toEqual(["dateless"]);
  });

  it("each day keeps its own Journal", async () => {
    const entry = (id: string, date: string, body: string) => ({
      id, body, date, authorId: CO, updatedAt: new Date(`${date}T20:00:00Z`), hiddenFromShares: false, author: traveller(CO, "Sam"),
      photo: { id: `p-${id}`, filename: "a.jpg", mime: "image/jpeg", size: 1, url: "/a.jpg", uploadedById: CO, createdAt: new Date(`${date}T19:00:00Z`) },
    });
    setup({ today: "2026-12-12", journal: [entry("j-11", "2026-12-11", "Petite France"), entry("j-12", "2026-12-12", "Snow!")] });
    const [d11, d12, d13] = await getDays(TRIP_ID, ["2026-12-11", "2026-12-12", "2026-12-13"], VIEWER);
    if (typeof d11 === "string" || typeof d12 === "string" || typeof d13 === "string") throw new Error("expected three days");
    expect(d11.journal.others.map((o) => o.body)).toEqual(["Petite France"]);
    expect(d12.journal.others.map((o) => o.body)).toEqual(["Snow!"]);
    expect(d13.journal.others).toEqual([]);
  });

  it("Surprise holds on every day of the window: the placeholder on its own day only, counted on every strip", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(
      hiddenVisibility({
        viewerId: VIEWER,
        hiddenStopIds: [STRASBOURG.id],
        placeholders: [placeholderItem({ id: "i-dinner", stopId: COLMAR.id, date: "2026-12-14", startTime: "19:30" })],
      }),
    );
    const days = await getDays(TRIP_ID, ["2026-12-13", "2026-12-14", "2026-12-15"], VIEWER);
    const ids = days.map((d) => (typeof d === "string" ? d : [...d.plan.timedItems, ...d.plan.untimedItems].map((e) => e.item.id)));
    expect(ids).toEqual([[], ["i-dinner"], []]);
    const d14 = days[1];
    if (typeof d14 === "string") throw new Error(d14);
    expect(d14.plan.timedItems[0].item).toMatchObject({ title: "Surprise", surprise: SURPRISED_VIEW });
    expect(d14.editor.items["i-dinner"]).toMatchObject({ title: "Surprise", notes: null });
    for (const d of days) if (typeof d !== "string") expect(d.strip.dates.find((s) => s.iso === "2026-12-14")?.count).toBe(2); // placeholder + check-out
    // A day outside the window still counts the dated Items (three on 12-11).
    for (const d of days) if (typeof d !== "string") expect(d.strip.dates.find((s) => s.iso === "2026-12-11")?.count).toBe(3);
  });
});

describe("getDays — the ring reuses the near days' whole-trip reads (memoised per request)", () => {
  const NEAR = ["2026-12-12", "2026-12-11", "2026-12-13"];
  const RING = ["2026-12-10", "2026-12-14", "2026-12-09"];
  const entry = (id: string, date: string) => ({
    id, body: `Entry ${id}`, date, authorId: CO, updatedAt: new Date(`${date}T20:00:00Z`), hiddenFromShares: false, author: traveller(CO, "Sam"),
    photo: { id: `p-${id}`, filename: "a.jpg", mime: "image/jpeg", size: 1, url: "/a.jpg", uploadedById: CO, createdAt: new Date(`${date}T19:00:00Z`) },
  });
  const snack = (id: string, date: string) => ({
    id, date, name: `Snack ${id}`, where: "", stopId: STRASBOURG.id, createdAt: new Date(`${date}T10:00:00Z`), addedBy: traveller(CO, "Sam"), verdicts: [],
  });
  function window() {
    setup({ today: "2026-12-12" });
    journalEntryFindManyMock.mockImplementation(async ({ where }: { where: { date: { in: string[] } } }) =>
      ["2026-12-11", "2026-12-14"].filter((d) => where.date.in.includes(d)).map((d) => entry(`j-${d}`, d)));
    snackFindManyMock.mockImplementation(async ({ where }: { where: { date: { in: string[] } } }) =>
      ["2026-12-12", "2026-12-10"].filter((d) => where.date.in.includes(d)).map((d) => snack(`k-${d}`, d)));
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [COLMAR.id] }));
  }
  beforeEach(() => {
    memo.on = true;
    window();
  });

  it("two getDays calls with disjoint dates read the trip's rows once; each adds only its heavy-text query and its dated extras", async () => {
    await getDays(TRIP_ID, NEAR, VIEWER);
    const itemReadsForOne = itemFindManyMock.mock.calls.length;
    requestCache.reset();
    vi.clearAllMocks();
    loadHopModesMock.mockResolvedValue(new Map());
    loadHolidayLinesMock.mockResolvedValue(new Map());
    window();

    await getDays(TRIP_ID, NEAR, VIEWER);
    await getDays(TRIP_ID, RING, VIEWER);
    for (const m of [tripFindUniqueMock, loadSurpriseVisibilityMock, stopFindManyMock, loadHopModesMock, loadHolidayLinesMock, costFindManyMock, transportFindManyMock])
      expect(m).toHaveBeenCalledTimes(1);
    expect(journalEntryFindManyMock).toHaveBeenCalledTimes(2);
    expect(snackFindManyMock).toHaveBeenCalledTimes(2);
    expect(itemFindManyMock).toHaveBeenCalledTimes(itemReadsForOne + 1);
    expect(journalEntryFindManyMock.mock.calls[1][0].where.date).toEqual({ in: RING });
    const heavyWheres = itemFindManyMock.mock.calls.map(([a]) => (a as { where: Record<string, unknown> }).where).filter((w) => w.date && "in" in (w.date as object));
    expect(heavyWheres.map((w) => w.date)).toEqual([{ in: NEAR }, { in: RING }]);
  });

  it("each memoised result toEquals a lone getDays with a fresh cache", async () => {
    const near = await getDays(TRIP_ID, NEAR, VIEWER);
    const ring = await getDays(TRIP_ID, RING, VIEWER);
    requestCache.reset();
    const loneNear = await getDays(TRIP_ID, NEAR, VIEWER);
    requestCache.reset();
    const loneRing = await getDays(TRIP_ID, RING, VIEWER);
    expect(near).toEqual(loneNear);
    expect(ring).toEqual(loneRing);
    const shown = ring.filter((d) => typeof d !== "string");
    expect(shown.map((d) => [d.date, d.journal.others.length, d.snacks.items.length])).toEqual([
      ["2026-12-10", 0, 1], ["2026-12-14", 1, 0], ["2026-12-09", 0, 0],
    ]);
  });

  it("a shared base that is missing or dateless gives both calls today's outcome", async () => {
    tripFindUniqueMock.mockResolvedValue(null);
    expect(await getDays(TRIP_ID, NEAR, VIEWER)).toEqual(["invalid", "invalid", "invalid"]);
    expect(await getDays(TRIP_ID, RING, VIEWER)).toEqual(["invalid", "invalid", "invalid"]);
    requestCache.reset();
    tripFindUniqueMock.mockResolvedValue({ ...TRIP, endDate: null });
    expect(await getDays(TRIP_ID, ["2026-12-12", "x"], VIEWER)).toEqual(["dateless", "invalid"]);
    expect(await getDays(TRIP_ID, RING, VIEWER)).toEqual(["dateless", "dateless", "dateless"]);
    requestCache.reset();
    tripFindUniqueMock.mockResolvedValue({ ...TRIP, startDate: null, endDate: null });
    expect(await getDays(TRIP_ID, NEAR, VIEWER)).toEqual(["dateless", "dateless", "dateless"]);
    expect(await getDays(TRIP_ID, RING, VIEWER)).toEqual(["dateless", "dateless", "dateless"]);
    expect(tripFindUniqueMock).toHaveBeenCalledTimes(3);
    expect(journalEntryFindManyMock).not.toHaveBeenCalled();
  });
});

describe("getDays — Snacks on the day", () => {
  const snackRow = (id: string, date: string, name: string, over: Record<string, unknown> = {}) => ({
    id, date, name, where: "", stopId: null, createdAt: new Date(`${date}T10:00:00Z`), addedBy: traveller(CO, "Sam"),
    verdicts: [{ score: 9, comment: "Perfect.", author: traveller(CO, "Sam") }],
    ...over,
  });

  it("puts each day's Snacks on its own day, masked for the viewer", async () => {
    setup({ today: "2026-12-12", snacks: [snackRow("k-11", "2026-12-11", "Bretzel"), snackRow("k-12", "2026-12-12", "Tarte flambée")] });
    const [d11, d12, d13] = await getDays(TRIP_ID, ["2026-12-11", "2026-12-12", "2026-12-13"], VIEWER);
    if (typeof d11 === "string" || typeof d12 === "string" || typeof d13 === "string") throw new Error("expected three days");
    expect(d11.snacks.items.map((k) => k.name)).toEqual(["Bretzel"]);
    expect(d12.snacks.items.map((k) => k.name)).toEqual(["Tarte flambée"]);
    expect(d13.snacks.items).toEqual([]);
    expect(snackFindManyMock.mock.calls[0][0].where).toEqual({ tripId: TRIP_ID, date: { in: ["2026-12-11", "2026-12-12", "2026-12-13"] } });
    expect(d12.snacks.items[0].verdicts).toEqual([{ author: expect.objectContaining({ id: CO }), mine: false, hidden: true }]);
    expect(JSON.stringify(d12.snacks)).not.toContain("Perfect.");
    expect(d12.snacks.items[0].waitingOnMe).toBe(true);
  });

  it("marks Snacks open exactly when the Journal is", async () => {
    setup({ today: "2026-09-27" });
    const future = await loadDay("2026-12-12");
    expect(future.snacks.open).toBe(false);
    expect(future.snacks.open).toBe(future.journal.open);
    setup({ today: "2026-12-12" });
    const onTheDay = await loadDay("2026-12-12");
    expect(onTheDay.snacks.open).toBe(true);
    expect(onTheDay.snacks.open).toBe(onTheDay.journal.open);
  });

  it("offers the Stops of a changeover day when it has no Snacks yet, and none when one is a Surprise", async () => {
    setup({ today: "2026-12-10" });
    const open = await loadDay("2026-12-10");
    expect(open.snacks.stopOptions).toEqual([{ id: PARIS.id, name: "Paris", isDefault: false }, { id: STRASBOURG.id, name: "Strasbourg", isDefault: true }]);
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [STRASBOURG.id], placeholders: [] }));
    const hidden = await loadDay("2026-12-10");
    expect(hidden.snacks.stopOptions).toEqual([]);
  });

  it("reads Snacks in the window's one wave, adding no second Stop or visibility read", async () => {
    await getDays(TRIP_ID, ["2026-12-12", "2026-12-11"], VIEWER);
    expect(snackFindManyMock).toHaveBeenCalledTimes(1);
    expect(stopFindManyMock).toHaveBeenCalledTimes(1);
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledTimes(1);
  });
});

describe("getDayWeatherView", () => {
  const base = { lat: STRASBOURG.lat, lng: STRASBOURG.lng, timezone: "Europe/Paris" };
  const snow = {
    source: "forecast" as const, highC: 1, lowC: -3, code: 73, label: "Snow", precipProbMax: 60, gustsKph: 20,
    uvMax: 1, snowfallCm: 4, current: { tempC: -2, isDay: true }, fetchedAt: Date.now(), stale: false,
  };

  it("today: asks for current conditions, themes the day and carries the local time and daylight", async () => {
    getDayWeatherMock.mockResolvedValue(snow);
    const v = await getDayWeatherView({ ...base, dateISO: "2026-12-12", today: "2026-12-12" });
    expect(getDayWeatherMock).toHaveBeenCalledWith(expect.objectContaining({ dateISO: "2026-12-12", today: "2026-12-12", withCurrent: true }));
    expect(v?.theme.key).toBe("snow");
    expect(v?.day).toBe(snow);
    expect(v?.nowLocal).toMatch(/^\d{2}:\d{2}$/);
    expect(v?.forecastOpensOn).toBeNull();
    expect(v?.daylight.sunrise).toMatch(/^0[78]:\d{2}$/);
    expect(v?.daylight.dayLengthMin).toBeGreaterThan(400);
  });

  it("beyond the forecast with no data: too-far with the opening date, no current request", async () => {
    getDayWeatherMock.mockResolvedValue(null);
    const v = await getDayWeatherView({ ...base, dateISO: "2026-12-12", today: "2026-09-27" });
    expect(getDayWeatherMock).toHaveBeenCalledWith(expect.objectContaining({ withCurrent: false }));
    expect(v?.theme.key).toBe("too-far");
    expect(v?.nowLocal).toBeNull();
    expect(v?.forecastOpensOn).toBe("Fri 27 Nov");
  });

  it("typical data uses the month from the date label in the chip", async () => {
    getDayWeatherMock.mockResolvedValue({ ...snow, source: "typical", code: 3, current: null });
    const v = await getDayWeatherView({ ...base, dateISO: "2026-12-12", today: "2026-09-27" });
    expect(v?.theme.chip).toBe("Typical for Dec");
  });

  it("a failed fetch inside the forecast window is a no-forecast card with daylight, not null", async () => {
    getDayWeatherMock.mockResolvedValue(null);
    const v = await getDayWeatherView({ ...base, dateISO: "2026-12-12", today: "2026-12-10" });
    expect(v?.theme).toMatchObject({ key: "no-forecast", condition: "No forecast right now" });
    expect(v?.day).toBeNull();
    expect(v?.forecastOpensOn).toBeNull();
    expect(v?.daylight.sunrise).toMatch(/^0[78]:\d{2}$/);
    expect(v?.daylight.dayLengthMin).toBeGreaterThan(400);
  });

  it("day 16 with no data is too-far and day 15 is not", async () => {
    getDayWeatherMock.mockResolvedValue(null);
    expect((await getDayWeatherView({ ...base, dateISO: "2026-12-26", today: "2026-12-10" }))?.theme.key).toBe("too-far");
    expect((await getDayWeatherView({ ...base, dateISO: "2026-12-25", today: "2026-12-10" }))?.theme.key).toBe("no-forecast");
  });
});

describe("getDays — the day's Flags (not only its travel-time ones)", () => {
  const flagItem = (o: { id: string; date: string; startTime: string; endTime?: string | null; slotTime?: string | null; lat?: number | null }) => ({
    stopId: STRASBOURG.id,
    category: "SIGHTSEEING",
    sortOrder: 0,
    lat: o.lat ?? null,
    lng: o.lat != null ? 7.75 : null,
    endLat: null,
    endLng: null,
    title: `Item ${o.id}`,
    openingHours: null,
    slotTime: o.slotTime ?? null,
    arriveByMinutes: null,
    bookingState: "NONE",
    bookBy: null,
    businessStatus: null,
    statusCheckedAt: null,
    endTime: o.endTime ?? null,
    ...o,
  });
  const flagRows = (items: unknown[], extra: Record<string, unknown> = {}) => ({
    trip: {
      ...TRIP,
      drivingWindingFactor: 1.5,
      drivingAvgSpeedKph: 80,
      homeLat: null,
      homeLng: null,
      homeAddressLat: null,
      homeAddressLng: null,
      homeCountryCode: null,
      homeTimezone: null,
      roundTrip: false,
    },
    allStops: [PARIS, STRASBOURG, COLMAR].map((s) => ({ ...s, nights: null, pinned: false, localTravelMode: null })),
    transports: [],
    accommodations: [{ id: HOTEL.id, stopId: STRASBOURG.id, checkIn: HOTEL.checkIn, checkOut: HOTEL.checkOut, name: HOTEL.name, bookingState: "NONE", bookBy: null }],
    items,
    hiddenStopIds: [],
    hiddenItemIds: [],
    today: "2026-09-27",
    travel: new Map(),
    hopModes: new Map(),
    markedFine: [],
    ...extra,
  });
  const lateI1 = flagItem({ id: "i1", date: "2026-12-11", startTime: "09:00", slotTime: "08:30" });
  const lateMessage = "Item i1 starts 09:00, after its 08:30 slot.";

  it("reads the Flags for this viewer, from the same source as Home and the Summary", async () => {
    loadFlagRowsMock.mockResolvedValue(flagRows([lateI1]));
    await loadDay("2026-12-11");
    expect(loadFlagRowsMock).toHaveBeenCalledWith(TRIP_ID, VIEWER);
    expect(getTripProjectionMock).toHaveBeenCalledWith(TRIP_ID);
  });

  it("a late-for-slot Flag on an Item of this day is under that Item; one dated another day is not in the model", async () => {
    loadFlagRowsMock.mockResolvedValue(flagRows([lateI1, flagItem({ id: "i9", date: "2026-12-12", startTime: "11:00", slotTime: "10:00" })]));
    const d = await loadDay("2026-12-11");
    expect(d.itemFlags).toEqual({ i1: [{ id: "item-late-slot-i1", message: lateMessage }] });
    expect(d.dayFlags.filter((f) => f.id.includes("late-slot"))).toEqual([]);
    expect(JSON.stringify(d.itemFlags) + JSON.stringify(d.dayFlags)).not.toContain("i9");
  });

  it("a Flag about the day itself (two Items overlapping) is in the day's list, its ISO day written as the app writes days", async () => {
    loadFlagRowsMock.mockResolvedValue(
      flagRows([flagItem({ id: "i1", date: "2026-12-11", startTime: "09:00", endTime: "11:00" }), flagItem({ id: "i2", date: "2026-12-11", startTime: "10:00", endTime: "12:00" })]),
    );
    const d = await loadDay("2026-12-11");
    expect(d.dayFlags).toContainEqual({ id: "item-overlap-2026-12-11", message: expect.stringContaining("Fri 11 Dec") });
  });

  it("a travel-time (Hop) Flag for this day is not in the new lists: the hops view still has it", async () => {
    const tight = [
      { ...datedItem("h1", "2026-12-11", "09:00"), endTime: "10:00", lat: 48.57, lng: 7.75 },
      { ...datedItem("h2", "2026-12-11", "10:05"), endTime: "11:00", lat: 48.58, lng: 7.75 },
    ];
    itemFindManyMock.mockImplementation(async ({ where }: { where: Where }) => {
      if (where.date === null && where.stopId === null) return WISHLIST;
      if (where.date === null && typeof where.stopId === "object" && where.stopId !== null) return THINGS_TO_DO;
      return tight;
    });
    loadFlagRowsMock.mockResolvedValue(
      flagRows([
        flagItem({ id: "h1", date: "2026-12-11", startTime: "09:00", endTime: "10:00", lat: 48.57 }),
        flagItem({ id: "h2", date: "2026-12-11", startTime: "10:05", endTime: "11:00", lat: 48.58 }),
      ]),
    );
    const d = await loadDay("2026-12-11");
    expect(detectFlagsSpy.mock.results.at(-1)?.value.map((f: { id: string }) => f.id)).toContain("tight-h1-h2");
    expect(d.feasibility.map((f) => f.fine.flagId)).toEqual(["tight-h1-h2"]);
    expect([...d.dayFlags, ...Object.values(d.itemFlags).flat()].map((f) => f.id)).not.toContain("tight-h1-h2");
  });

  it("a Flag Marked fine is absent; a stale Marked fine row leaves it shown", async () => {
    const drive = { id: "drive-short-tr1", severity: "warning" as const, message: "Drive from Strasbourg to Colmar on 2026-12-11: too short.", targetType: "DAY" as const, date: "2026-12-11", fingerprint: "fp-1", between: { from: "Strasbourg", to: "Colmar" } };
    const marked = (fingerprint: string) => [{ flagId: drive.id, fingerprint, markedByName: "Xanthia", createdAt: new Date("2026-12-01T09:00:00Z") }];
    detectFlagsSpy.mockReturnValueOnce([drive]);
    loadFlagRowsMock.mockResolvedValue(flagRows([], { markedFine: marked("fp-1") }));
    expect((await loadDay("2026-12-11")).dayFlags).toEqual([]);

    detectFlagsSpy.mockReturnValueOnce([drive]);
    loadFlagRowsMock.mockResolvedValue(flagRows([], { markedFine: marked("an older fingerprint") }));
    expect((await loadDay("2026-12-11")).dayFlags.map((f) => f.id)).toEqual([drive.id]);
  });

  it("a drive shorter than its Travel time carries what Marking it fine needs; a packed day does not", async () => {
    const drive = {
      id: "drive-short-tr1",
      severity: "warning" as const,
      message: "Drive from Strasbourg to Colmar on 2026-12-11: too short.",
      targetType: "DAY" as const,
      date: "2026-12-11",
      fingerprint: "fp-1",
      between: { from: "Strasbourg", to: "Colmar" },
      rearrive: { transportId: "tr1", arrAt: "2026-12-11T10:10:00.000Z", label: "Set arrival to 10:10" },
    };
    const packed = { id: "packed-day-2026-12-11", severity: "warning" as const, message: "A packed day.", targetType: "DAY" as const, date: "2026-12-11" };
    detectFlagsSpy.mockReturnValueOnce([drive, packed]);
    loadFlagRowsMock.mockResolvedValue(flagRows([]));
    const lines = (await loadDay("2026-12-11")).dayFlags;
    const driveLine = lines.find((f) => f.id === drive.id);
    expect(driveLine?.fine).toEqual({ flagId: drive.id, fingerprint: "fp-1", between: drive.between });
    expect(driveLine?.rearrive).toEqual(drive.rearrive);
    const packedLine = lines.find((f) => f.id === packed.id);
    expect(packedLine).toBeDefined();
    expect(packedLine).not.toHaveProperty("fine");
    expect(packedLine).not.toHaveProperty("rearrive");
  });

  it("a Flag about an Item hidden from the viewer by a Surprise is absent", async () => {
    loadFlagRowsMock.mockResolvedValue(flagRows([lateI1], { hiddenItemIds: ["i1"] }));
    const d = await loadDay("2026-12-11");
    expect(d.itemFlags).toEqual({});
    expect(JSON.stringify(d.dayFlags)).not.toContain(lateMessage);
  });

  it("only the warnings Home counts: no info Flag (an empty day), no book-by Flag even when overdue", async () => {
    loadFlagRowsMock.mockResolvedValue(
      flagRows([{ ...flagItem({ id: "i1", date: "2026-12-11", startTime: "09:00" }), bookingState: "TO_BOOK", bookBy: "2026-09-01" }], { today: "2026-09-27" }),
    );
    const d = await loadDay("2026-12-12");
    const detected = detectFlagsSpy.mock.results.at(-1)?.value as { id: string; severity: string; date?: string }[];
    expect(detected).toContainEqual(expect.objectContaining({ id: "empty-day-2026-12-12", severity: "info", date: "2026-12-12" }));
    expect(d.dayFlags.map((f) => f.id)).not.toContain("empty-day-2026-12-12");

    const d11 = await loadDay("2026-12-11");
    const detected11 = detectFlagsSpy.mock.results.at(-1)?.value as { id: string; severity: string }[];
    expect(detected11).toContainEqual(expect.objectContaining({ id: "book-by-overdue-i1", severity: "warning" }));
    expect(d11.itemFlags).toEqual({});
    expect(d11.dayFlags.map((f) => f.id)).not.toContain("book-by-overdue-i1");
  });

  it("the Day view's filter is Home's \"warnings to check\" definition, less the Hop Flags", async () => {
    const { isWarningToCheck } = await import("@/lib/home-next-steps");
    const sample = [
      { id: "item-late-slot-i1", severity: "warning" as const, message: "late", targetType: "ITEM" as const, targetId: "i1", date: "2026-12-11" },
      { id: "item-overlap-2026-12-11", severity: "warning" as const, message: "overlap", targetType: "DAY" as const, date: "2026-12-11" },
      { id: "drive-short-tr1", severity: "warning" as const, message: "drive", targetType: "DAY" as const, date: "2026-12-11" },
      { id: "packed-day-2026-12-11", severity: "info" as const, message: "packed", targetType: "DAY" as const, date: "2026-12-11" },
      { id: "book-by-overdue-i2", severity: "warning" as const, message: "book", targetType: "DAY" as const, date: "2026-12-11" },
      { id: "book-by-soon-i3", severity: "info" as const, message: "soon", targetType: "DAY" as const, date: "2026-12-11" },
    ];
    detectFlagsSpy.mockReturnValueOnce(sample);
    loadFlagRowsMock.mockResolvedValue(flagRows([]));
    const d = await loadDay("2026-12-11");
    const shown = [...d.dayFlags, ...Object.values(d.itemFlags).flat()].map((f) => f.id).sort();
    expect(shown).toEqual(sample.filter(isWarningToCheck).map((f) => f.id).sort());
    expect(shown).toEqual(["drive-short-tr1", "item-late-slot-i1", "item-overlap-2026-12-11"]);
  });

  describe("a whole-day Surprise", () => {
    const legFlag = { id: "transport-dep-mismatch-tr1", severity: "warning" as const, message: "The train leaves on 2026-12-11, outside its Stop's dates.", targetType: "TRANSPORT" as const, targetId: "tr1", date: "2026-12-11" };
    const lateOnDay = { id: "item-late-slot-i1", severity: "warning" as const, message: "late", targetType: "ITEM" as const, targetId: "i1", date: "2026-12-11" };

    it("the surprised Traveller gets no day warnings, neither the list nor the Item lines", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [STRASBOURG.id] }));
      detectFlagsSpy.mockReturnValueOnce([legFlag, lateOnDay]);
      loadFlagRowsMock.mockResolvedValue(flagRows([]));
      const d = await loadDay("2026-12-11");
      expect(d.surprise).toMatchObject({ whole: true });
      expect(d.dayFlags).toEqual([]);
      expect(d.itemFlags).toEqual({});
    });

    it("the planner of that Surprise still sees them", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue({
        ...NO_SURPRISES,
        viewerId: VIEWER,
        views: { stops: new Map([[STRASBOURG.id, { ...SURPRISED_VIEW, youAreSurprised: false }]]), items: new Map() },
      });
      detectFlagsSpy.mockReturnValueOnce([legFlag]);
      loadFlagRowsMock.mockResolvedValue(flagRows([]));
      const d = await loadDay("2026-12-11");
      expect(d.surprise).toBeNull();
      expect(d.dayFlags.map((f) => f.id)).toEqual([legFlag.id]);
    });

    it("a Changeover day the hidden Stop shares with a visible one is not whole and keeps its warnings", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: VIEWER, hiddenStopIds: [STRASBOURG.id] }));
      detectFlagsSpy.mockReturnValueOnce([{ ...legFlag, date: "2026-12-13" }]);
      loadFlagRowsMock.mockResolvedValue(flagRows([]));
      const d = await loadDay("2026-12-13");
      expect(d.surprise).toMatchObject({ whole: false });
      expect(d.dayFlags.map((f) => f.id)).toEqual([legFlag.id]);
    });
  });

  it("a day with no such Flags has empty lists", async () => {
    const d = await loadDay("2026-12-11");
    expect(d.dayFlags).toEqual([]);
    expect(d.itemFlags).toEqual({});
  });

  it("a failed Flag read leaves the day without them instead of failing the page", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    loadFlagRowsMock.mockRejectedValue(new Error("db down"));
    const d = await loadDay("2026-12-11");
    expect(d.dayFlags).toEqual([]);
    expect(d.itemFlags).toEqual({});
    err.mockRestore();
  });
});
