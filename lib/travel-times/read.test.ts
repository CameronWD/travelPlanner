import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockDb } from "@/test/helpers/db-mock";
import { driveKey, hopKeys, type Pt } from "@/lib/travel-times/hops";
import { requestCache } from "@/test/helpers/request-cache";
import { estimateRoadKm, haversineKm } from "@/lib/geo";

vi.mock("@/lib/db", async () => {
  const { mockDb } = await import("@/test/helpers/db-mock");
  return { db: mockDb(["trip", "stop", "item", "transport", "accommodation", "tripMember", "travelTime", "hopMode", "flagDismissal"]) };
});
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
vi.mock("@/lib/google-fetch", () => ({ hasServerKey: () => true }));
vi.mock("@/lib/routes", () => ({ computeRoute: vi.fn() }));
vi.mock("@/lib/google-usage", () => ({ takeGoogleQuota: vi.fn(async () => true) }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: vi.fn() }));
vi.mock("@/lib/trip-projection-reads", () => ({ getTripProjection: vi.fn() }));

const hidden = vi.hoisted(() => ({ byViewer: {} as Record<string, string[]> }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  const forViewer = (viewerId: string | null) => {
    const ids = hidden.byViewer[viewerId ?? "null"] ?? [];
    return {
      ...actual.NO_SURPRISES,
      hiddenItemIds: ids,
      placeholderItems: ids.map((id) => ({ id, forkId: null, stopId: "tokyo", date: DAY, startTime: "12:30", endTime: "13:30", sortOrder: 0, lat: null, lng: null })),
      where: { ...actual.NO_SURPRISES.where, item: ids.length ? { id: { notIn: ids } } : {} },
    };
  };
  return {
    ...actual,
    loadSurpriseVisibility: vi.fn(async (_tripId: string, viewerId: string | null) => forViewer(viewerId)),
    loadSurpriseVisibilities: vi.fn(async (_tripId: string, viewerIds: (string | null)[]) => viewerIds.map(forViewer)),
  };
});

import { db as realDb } from "@/lib/db";
import { driveTimeNow, refreshTripTravelTimes } from "./refresh";
import { loadDriveTimes } from "./read";
import { loadTravelTimes } from "./store";
import { loadFlagRows } from "@/lib/flags-loader";

const db = realDb as unknown as MockDb<"trip" | "stop" | "item" | "transport" | "accommodation" | "tripMember" | "travelTime" | "hopMode">;

const NOW = new Date("2026-11-01T00:00:00Z");
const DAY = "2026-11-10";
const HOME: Pt = { lat: -27.47, lng: 153.02 };
const TEMPLE: Pt = { lat: 35.71477, lng: 139.79666 };
const DINNER: Pt = { lat: 35.71, lng: 139.8 };
const BAR: Pt = { lat: 35.7056, lng: 139.7967 };
const SHRINE: Pt = { lat: 35.676, lng: 139.6993 };
const HAKONE: Pt = { lat: 35.2324, lng: 139.1069 };
const FUJI: Pt = { lat: 35.3606, lng: 138.7274 };

const TRIP = {
  id: "t1", startDate: "2026-11-08", endDate: "2026-11-14", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  homeName: null, homeLat: HOME.lat, homeLng: HOME.lng, homeCountryCode: null, homeTimezone: "Australia/Brisbane", roundTrip: true,
};
const stop = (id: string, at: Pt, timezone: string | null, localTravelMode: string | null, arriveDate: string | null) => ({
  id, forkId: null, name: id, lat: at.lat, lng: at.lng, timezone, localTravelMode, arriveDate, departDate: arriveDate,
  sortOrder: 0, nights: 2, pinned: false,
});
const STOPS = [
  stop("tokyo", TEMPLE, "Asia/Tokyo", null, "2026-11-08"),
  // Set to public transport although a Car leg leaves it; with no zone its hop has no departure, so no TRANSIT key.
  stop("hakone", HAKONE, null, "TRANSIT", "2026-11-12"),
  stop("fuji", FUJI, "Asia/Tokyo", "DRIVE", null),
];
const item = (id: string, stopId: string, at: Pt, start: string | null, end: string | null, sortOrder: number, date = DAY) => ({
  id, forkId: null, stopId, date, startTime: start, endTime: end, sortOrder, lat: at.lat, lng: at.lng,
  category: "SIGHTSEEING", title: id, openingHours: null, slotTime: null, arriveByMinutes: null, bookingState: "NONE", bookBy: null,
});
const ITEMS = [
  item("temple", "tokyo", TEMPLE, "10:00", "12:00", 0),
  item("dinner", "tokyo", DINNER, "12:30", "13:30", 0),
  // Tied start with dinner: sortOrder (2) puts "a-bar" after dinner although its id sorts first.
  item("a-bar", "tokyo", BAR, "12:30", "14:00", 2),
  item("shrine", "tokyo", SHRINE, null, null, 1),
  item("onsen", "hakone", HAKONE, "09:00", "10:00", 0, "2026-11-12"),
  item("ropeway", "hakone", { lat: 35.25, lng: 139.02 }, "10:30", "11:00", 0, "2026-11-12"),
  item("lake", "fuji", FUJI, "15:00", "16:00", 0, "2026-11-13"),
  item("cave", "fuji", { lat: 35.45, lng: 138.62 }, "16:30", "17:00", 0, "2026-11-13"),
  // Outside the refresh's TRANSIT window: one already past, one more than 90 days ahead.
  item("museum", "tokyo", TEMPLE, "09:00", "11:00", 0, "2026-10-20"),
  item("garden", "tokyo", SHRINE, "11:30", "12:30", 0, "2026-10-20"),
  item("market", "tokyo", TEMPLE, "09:00", "11:00", 0, "2027-03-01"),
  item("tower", "tokyo", SHRINE, "11:30", "12:30", 0, "2027-03-01"),
];
const transport = (id: string, t: Record<string, unknown>) => ({
  id, forkId: null, mode: "CAR", fromStopId: null, toStopId: null, depAt: null, arrAt: null,
  depLat: null, depLng: null, arrLat: null, arrLng: null, depIsHome: false, arrIsHome: false, bookingState: "NONE", bookBy: null, ...t,
});
const POINT: Pt = { lat: 35.24, lng: 139.1 };
const TRANSPORTS = [
  transport("to-hakone", { mode: "TRAIN", fromStopId: "tokyo", toStopId: "hakone" }),
  transport("to-fuji", { fromStopId: "hakone", toStopId: "fuji", depLat: POINT.lat, depLng: POINT.lng }),
  transport("home", { fromStopId: "fuji", arrIsHome: true }),
];

function project<T extends Record<string, unknown>>(rows: T[], args: { select?: Record<string, unknown>; where?: Record<string, unknown> } = {}) {
  const notIn = (args.where?.id as { notIn?: string[] } | undefined)?.notIn ?? [];
  return rows
    .filter((r) => !notIn.includes(r.id as string))
    .filter((r) => args.where?.forkId === undefined || r.forkId === args.where.forkId)
    .map((r) => (args.select ? Object.fromEntries(Object.keys(args.select).filter((k) => k in r).map((k) => [k, r[k]])) : r));
}

const keysAsked = () =>
  db.travelTime.findMany.mock.calls.map(([args]) => new Set((args as { where: { key: { in: string[] } } }).where.key.in));

beforeEach(() => {
  vi.clearAllMocks();
  hidden.byViewer = {};
  db.trip.findUnique.mockImplementation(async (args) => project([TRIP], args)[0]);
  db.stop.findMany.mockImplementation(async (args) => project(STOPS, args));
  db.item.findMany.mockImplementation(async (args) => project(ITEMS, args));
  db.transport.findMany.mockImplementation(async (args) => project(TRANSPORTS, args));
  db.tripMember.findMany.mockResolvedValue([{ userId: "viv" }, { userId: "pat" }]);
  db.travelTime.findMany.mockResolvedValue([]);
  db.hopMode.findMany.mockResolvedValue([]);
});

async function refreshKeys(): Promise<Set<string>> {
  await refreshTripTravelTimes("t1", { now: NOW, dryRun: true });
  const [keys] = keysAsked();
  db.travelTime.findMany.mockClear();
  return keys;
}

const outOfWindowTransit = () =>
  [
    hopKeys(TEMPLE, SHRINE, "TRANSIT", new Date("2026-10-20T11:00:00+09:00"), NOW, "read"),
    hopKeys(TEMPLE, SHRINE, "TRANSIT", new Date("2027-03-01T11:00:00+09:00"), NOW, "read"),
  ].map((ks) => ks.find((k) => k.startsWith("TRANSIT|"))!);

describe("loadFlagRows's Travel-time keys", () => {
  it("are the refresh's keys plus the stored TRANSIT rows outside its fetch window", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const refreshed = await refreshKeys();
      await loadFlagRows("t1", "viv");
      const [read] = keysAsked();

      const outOfWindow = outOfWindowTransit();
      for (const k of outOfWindow) expect(refreshed).not.toContain(k);
      for (const k of refreshed) expect(read).toContain(k);
      expect(read).toEqual(new Set([...refreshed, ...outOfWindow]));
      const transitAt = (end: string) => new Date(`${DAY}T${end}:00+09:00`);
      for (const k of [
        ...hopKeys(TEMPLE, DINNER, "TRANSIT", transitAt("12:00"), NOW),
        ...hopKeys(DINNER, BAR, "TRANSIT", transitAt("13:30"), NOW),
        ...hopKeys(FUJI, { lat: 35.45, lng: 138.62 }, "DRIVE", null, NOW),
        driveKey(FUJI, HOME),
        driveKey(POINT, FUJI),
      ]) {
        expect(read).toContain(k);
      }
      expect(read).not.toContain(driveKey(HAKONE, { lat: 35.25, lng: 139.02 }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("a Hop mode changes the refresh's and the Flags' keys in the same way", async () => {
    db.hopMode.findMany.mockResolvedValue([{ fromItemId: "lake", toItemId: "cave", mode: "WALK" }]);
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const refreshed = await refreshKeys();
      await loadFlagRows("t1", "viv");
      const [read] = keysAsked();

      const [walk] = hopKeys(FUJI, { lat: 35.45, lng: 138.62 }, "DRIVE", null, NOW, "fetch", "WALK");
      expect(refreshed).toContain(walk);
      expect(refreshed).not.toContain(hopKeys(FUJI, { lat: 35.45, lng: 138.62 }, "DRIVE", null, NOW)[0]);
      expect(read).toEqual(new Set([...refreshed, ...outOfWindowTransit()]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("for a masked viewer, include the hop that steps over the hidden Surprise and no key beyond the refresh's plus stored out-of-window TRANSIT", async () => {
    hidden.byViewer = { null: ["dinner"], viv: ["dinner"] };
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const refreshed = await refreshKeys();
      await loadFlagRows("t1", "viv");
      const [read] = keysAsked();

      const stepOver = hopKeys(TEMPLE, BAR, "TRANSIT", new Date(`${DAY}T12:00:00+09:00`), NOW);
      for (const k of stepOver) expect(read).toContain(k);
      const known = new Set([...refreshed, ...outOfWindowTransit()]);
      for (const k of read) expect(known).toContain(k);
      expect([...read].some((k) => k.includes("35.71000,139.80000"))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("loadDriveTimes", () => {
  const BNE: Pt = { lat: -27.4698, lng: 153.0251 };
  const TWD: Pt = { lat: -28.1766, lng: 153.5414 };
  const drive = (id: string, t: Record<string, unknown> = {}) => transport(id, { fromStopId: "bne", toStopId: "twd", ...t });
  const serve = (transports: Record<string, unknown>[], rows: { key: string; status: string; minutes: number | null; distanceM: number | null }[] = []) => {
    db.trip.findUnique.mockResolvedValue(TRIP);
    db.stop.findMany.mockImplementation(async (args) =>
      project([{ id: "bne", forkId: null, lat: BNE.lat, lng: BNE.lng }, { id: "twd", forkId: null, lat: TWD.lat, lng: TWD.lng }], args),
    );
    db.transport.findMany.mockResolvedValue(transports);
    db.travelTime.findMany.mockResolvedValue(rows.map((r) => ({ polyline: null, ...r })));
  };

  it("gives each located drive its Travel time", async () => {
    serve([drive("t1")], [{ key: driveKey(BNE, TWD), status: "OK", minutes: 72, distanceM: 95_000 }]);
    expect(await loadDriveTimes("t1", [])).toEqual(new Map([["t1", { minutes: 72, roadKm: 95, estimated: false, mode: "drive" }]]));
  });

  it("an unlooked-up drive is estimated with the trip's winding factor", async () => {
    serve([drive("t1")]);
    const got = (await loadDriveTimes("t1", [])).get("t1")!;
    expect(got.estimated).toBe(true);
    expect(got.roadKm).toBe(Math.round(estimateRoadKm(haversineKm(BNE, TWD), 1.5)));
  });

  it("a same-point drive and a train get no entry", async () => {
    serve([drive("same", { toStopId: "bne" }), drive("train", { mode: "TRAIN" })]);
    expect((await loadDriveTimes("t1", [])).size).toBe(0);
  });

  it("a drive to a Stop the reader may not see has no entry", async () => {
    serve([drive("t1")]);
    expect((await loadDriveTimes("t1", ["twd"])).size).toBe(0);
  });
});

describe("loadTravelTimes", () => {
  const ROWS = [
    { key: "k1", status: "OK", minutes: 12, distanceM: 900, polyline: "xyz" },
    { key: "k2", status: "OK", minutes: 30, distanceM: 2500, polyline: "abc" },
  ];
  const serve = () =>
    db.travelTime.findMany.mockImplementation(async (args) => {
      const { select } = args as { select: Record<string, true> };
      return ROWS.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k in select)));
    });

  afterEach(() => {
    memo.on = false;
    requestCache.reset();
  });

  it("polyline: false omits polyline from the select and resolved minutes are identical", async () => {
    serve();
    const full = await loadTravelTimes(["k1", "k2"]);
    const lean = await loadTravelTimes(["k1", "k2"], { polyline: false });
    expect(db.travelTime.findMany.mock.calls[0][0]).toMatchObject({ select: { polyline: true } });
    expect((db.travelTime.findMany.mock.calls[1][0] as { select: object }).select).not.toHaveProperty("polyline");
    expect([...lean].map(([k, v]) => [k, v.minutes])).toEqual([...full].map(([k, v]) => [k, v.minutes]));
    expect(full.get("k1")?.polyline).toBe("xyz");
    expect(lean.get("k1")?.polyline).toBeNull();
  });

  it("the same keys and flag read the store once; a different flag reads again", async () => {
    memo.on = true;
    serve();
    await loadTravelTimes(["k2", "k1"]);
    await loadTravelTimes(["k1", "k2", "k1"]);
    expect(db.travelTime.findMany).toHaveBeenCalledTimes(1);
    await loadTravelTimes(["k1", "k2"], { polyline: false });
    expect(db.travelTime.findMany).toHaveBeenCalledTimes(2);
    await loadTravelTimes(["k1", "k2"], { polyline: false });
    expect(db.travelTime.findMany).toHaveBeenCalledTimes(2);
    expect((await loadTravelTimes(["k1", "k2"])).get("k1")?.polyline).toBe("xyz");
  });
});

describe("legTravelNow", () => {
  afterEach(() => {
    memo.on = false;
    requestCache.reset();
  });

  it("reads the store afresh on every call, even with the request memo on", async () => {
    memo.on = true;
    const key = driveKey(HOME, TEMPLE);
    db.travelTime.findMany.mockResolvedValue([{ key, status: "OK", minutes: 40, distanceM: 30_000, polyline: null }]);
    const opts = { windingFactor: 1.5, avgSpeedKph: 80 };
    await driveTimeNow(HOME, TEMPLE, opts, NOW);
    await driveTimeNow(HOME, TEMPLE, opts, NOW);
    expect(keysAsked()).toEqual([new Set([key]), new Set([key])]);
    await loadTravelTimes([key]);
    await loadTravelTimes([key]);
    expect(db.travelTime.findMany).toHaveBeenCalledTimes(3);
  });
});
