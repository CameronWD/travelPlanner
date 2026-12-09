/**
 * Tests for computePlanMetrics and diffMetrics.
 *
 * TDD: tests written first (RED), then implementation (GREEN).
 */

import { describe, expect, it, vi } from "vitest";

// Spy-wraps the real detectFlags so every existing flagCounts assertion keeps
// exercising the real engine; TB-02/LA-215's "Home base fields" test asserts
// on the call args of this same spy.
vi.mock("@/lib/flags", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/flags")>();
  return { ...actual, detectFlags: vi.fn(actual.detectFlags) };
});

import {
  computePlanMetrics,
  diffMetrics,
  diffRoute,
  type PlanMetricsInput,
  type PlanMetrics,
} from "./compare";
import { detectFlags } from "@/lib/flags";
import { stop as stopRow } from "@/test/builders";

// ---------------------------------------------------------------------------
// Minimal fixture builders
// ---------------------------------------------------------------------------

const makeStop = (
  id: string,
  overrides: Partial<{
    name: string;
    country: string | null;
    nights: number | null;
    sortOrder: number;
    arriveDate: string | null;
    departDate: string | null;
    pinned: boolean;
    lat: number | null;
    lng: number | null;
    timezone: string | null;
    localTravelMode: string | null;
  }> = {},
) => {
  const nights = "nights" in overrides ? overrides.nights as number | null : 2;
  return {
    id,
    name: overrides.name ?? id,
    country: overrides.country !== undefined ? overrides.country : null,
    nights,
    sortOrder: overrides.sortOrder ?? 0,
    arriveDate: overrides.arriveDate ?? null,
    departDate: overrides.departDate ?? null,
    pinned: overrides.pinned ?? false,
    lat: overrides.lat ?? null,
    lng: overrides.lng ?? null,
    timezone: overrides.timezone !== undefined ? overrides.timezone : "UTC",
    localTravelMode: overrides.localTravelMode ?? null,
  };
};

const makeTransport = (
  id: string,
  overrides: Partial<{
    mode: string;
    fromStopId: string | null;
    toStopId: string | null;
    depAt: string | null;
    arrAt: string | null;
    arrIsHome: boolean | null;
    depIsHome: boolean | null;
  }> = {},
) => ({
  id,
  mode: overrides.mode ?? "FLIGHT",
  fromStopId: overrides.fromStopId ?? null,
  toStopId: overrides.toStopId ?? null,
  depAt: overrides.depAt ?? null,
  arrAt: overrides.arrAt ?? null,
  arrIsHome: overrides.arrIsHome ?? false,
  depIsHome: overrides.depIsHome ?? false,
});

const makeCost = (
  id: string,
  overrides: Partial<{
    costMinor: number;
    paidMinor: number | null;
    currency: string;
    rateToHome: number | null;
    ownerType: "TRANSPORT" | "ACCOMMODATION" | "ITEM" | "OTHER";
    ownerId: string | null;
    label: string | null;
    category: string | null;
    paidAt: Date | string | null;
    refundMinor: number | null;
    refundedAt: Date | null;
  }> = {},
) => ({
  id,
  costMinor: overrides.costMinor ?? 10000,
  paidMinor: overrides.paidMinor ?? null,
  currency: overrides.currency ?? "USD",
  rateToHome: overrides.rateToHome ?? 1,
  ownerType: overrides.ownerType ?? ("OTHER" as const),
  ownerId: overrides.ownerId ?? null,
  label: overrides.label ?? null,
  category: overrides.category ?? null,
  paidAt: overrides.paidAt ?? null,
  refundMinor: overrides.refundMinor ?? null,
  refundedAt: overrides.refundedAt ?? null,
});

const makeTrip = (overrides: Partial<{
  startDate: string | null;
  hardEndDate: string | null;
  homeCurrency: string;
  drivingWindingFactor: number;
  drivingAvgSpeedKph: number;
  homeLat: number | null;
  homeLng: number | null;
}> = {}) => ({
  homeLat: overrides.homeLat ?? null,
  homeLng: overrides.homeLng ?? null,
  startDate: overrides.startDate ?? "2026-07-01",
  hardEndDate: overrides.hardEndDate ?? null,
  homeCurrency: overrides.homeCurrency ?? "USD",
  drivingWindingFactor: overrides.drivingWindingFactor ?? 1.4,
  drivingAvgSpeedKph: overrides.drivingAvgSpeedKph ?? 80,
});

/** Minimal valid PlanMetricsInput with no stops, transports, etc. */
const emptyInput = (): PlanMetricsInput => ({
  stops: [],
  transports: [],
  accommodations: [],
  items: [],
  costs: [],
  trip: makeTrip(),
  exchangeRates: [],
  travel: new Map(),
  markedFine: [],
});

// ---------------------------------------------------------------------------
// stop/night totals
// ---------------------------------------------------------------------------

describe("stopCount and nightTotal", () => {
  it("returns 0 for empty stops", () => {
    const m = computePlanMetrics(emptyInput());
    expect(m.stopCount).toBe(0);
    expect(m.nightTotal).toBe(0);
  });

  it("sums nights from stops", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [
        makeStop("a", { nights: 3, sortOrder: 0 }),
        makeStop("b", { nights: 5, sortOrder: 1 }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.stopCount).toBe(2);
    expect(m.nightTotal).toBe(8);
  });

  it("treats null nights as 0", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [
        makeStop("a", { nights: null, sortOrder: 0 }),
        makeStop("b", { nights: 3, sortOrder: 1 }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.nightTotal).toBe(3);
  });

  it("TB-02: a dated real-plan Stop with nights null counts its nights from its dates", () => {
    const base = emptyInput();
    const m = computePlanMetrics({
      ...base,
      stops: [stopRow({ nights: null, arriveDate: "2026-11-01", departDate: "2026-11-04" }) as never],
    });
    expect(m.nightTotal).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// route and countries
// ---------------------------------------------------------------------------

describe("route and countries", () => {
  it("builds route in sortOrder", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [
        makeStop("b", { name: "Barcelona", country: "Spain", nights: 3, sortOrder: 2 }),
        makeStop("a", { name: "Amsterdam", country: "Netherlands", nights: 2, sortOrder: 1 }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.route).toEqual([
      { name: "Amsterdam", country: "Netherlands", nights: 2 },
      { name: "Barcelona", country: "Spain", nights: 3 },
    ]);
  });

  it("returns distinct countries in route order", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [
        makeStop("a", { country: "France", nights: 2, sortOrder: 0 }),
        makeStop("b", { country: "Spain", nights: 3, sortOrder: 1 }),
        makeStop("c", { country: "France", nights: 1, sortOrder: 2 }),
      ],
    };
    const m = computePlanMetrics(input);
    // Distinct, in order of first appearance
    expect(m.countries).toEqual(["France", "Spain"]);
  });

  it("excludes null countries from countries list", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [
        makeStop("a", { country: null, nights: 2, sortOrder: 0 }),
        makeStop("b", { country: "Germany", nights: 1, sortOrder: 1 }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.countries).toEqual(["Germany"]);
  });
});

// ---------------------------------------------------------------------------
// projectedEnd delegates to computeProjectedEnd
// ---------------------------------------------------------------------------

describe("projectedEnd", () => {
  it("returns null for empty stops with no startDate", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: null }),
    };
    const m = computePlanMetrics(input);
    expect(m.projectedEnd).toBeNull();
  });

  it("projects end from startDate + stop nights", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: "2026-07-01" }),
      stops: [
        makeStop("a", { nights: 3, sortOrder: 0 }),
        makeStop("b", { nights: 4, sortOrder: 1 }),
      ],
    };
    const m = computePlanMetrics(input);
    // 7 nights from 2026-07-01 → 2026-07-08
    expect(m.projectedEnd).toBe("2026-07-08");
  });
});

// ---------------------------------------------------------------------------
// hardEndState
// ---------------------------------------------------------------------------

describe("hardEndState", () => {
  it("returns 'none' when no hardEndDate", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ hardEndDate: null }),
    };
    expect(computePlanMetrics(input).hardEndState).toBe("none");
  });

  it("returns 'none' when projectedEnd is null", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: null, hardEndDate: "2026-08-01" }),
    };
    expect(computePlanMetrics(input).hardEndState).toBe("none");
  });

  it("returns 'over' when projected end passes the hard end date", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-05" }),
      stops: [
        makeStop("a", { nights: 10, sortOrder: 0 }), // projects to 2026-07-11 > 2026-07-05
      ],
    };
    expect(computePlanMetrics(input).hardEndState).toBe("over");
  });

  it("returns 'approaching' when within HARD_END_APPROACHING_NIGHTS (2)", () => {
    // start: 2026-07-01, 4 nights → projectedEnd = 2026-07-05
    // hardEndDate = 2026-07-06 → slack = 1 day → approaching
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-06" }),
      stops: [makeStop("a", { nights: 4, sortOrder: 0 })],
    };
    expect(computePlanMetrics(input).hardEndState).toBe("approaching");
  });

  it("returns 'ok' when plenty of slack", () => {
    // start: 2026-07-01, 2 nights → projectedEnd 2026-07-03
    // hardEndDate 2026-07-20 → slack 17 → ok
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-20" }),
      stops: [makeStop("a", { nights: 2, sortOrder: 0 })],
    };
    expect(computePlanMetrics(input).hardEndState).toBe("ok");
  });

  it("a dated return leg is the deadline, ahead of the hard end date (ADR 0068)", () => {
    // 4 rough nights from 07-01 → projected end 07-05. Hard end 07-20 alone would be "ok".
    const stops = [makeStop("a", { nights: 4, sortOrder: 0 })];
    const trip = makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-20" });
    const withLeg: PlanMetricsInput = {
      ...emptyInput(), trip, stops,
      transports: [makeTransport("ret", { fromStopId: "a", toStopId: null, arrIsHome: true, depAt: "2026-07-03T10:00:00Z" })],
    };
    const m = computePlanMetrics(withLeg);
    expect(m.hardEndState).toBe("over");
    expect(m.flagCounts.warning).toBeGreaterThanOrEqual(1);
  });

  it("each plan resolves its own: a Fork without the leg is measured against the hard end date", () => {
    const stops = [makeStop("a", { nights: 4, sortOrder: 0 })];
    const trip = makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-20" });
    expect(computePlanMetrics({ ...emptyInput(), trip, stops }).hardEndState).toBe("ok");
  });

  it("a return leg with no date leaves the hard end date in charge", () => {
    const stops = [makeStop("a", { nights: 4, sortOrder: 0 })];
    const trip = makeTrip({ startDate: "2026-07-01", hardEndDate: "2026-07-20" });
    const input: PlanMetricsInput = {
      ...emptyInput(), trip, stops,
      transports: [makeTransport("ret", { fromStopId: "a", toStopId: null, depAt: null })],
    };
    expect(computePlanMetrics(input).hardEndState).toBe("ok");
  });
});

// ---------------------------------------------------------------------------
// flagCounts
// ---------------------------------------------------------------------------

describe("flagCounts", () => {
  it("reads Travel times against the Stop's raw zone: a null zone has no departure, so no TRANSIT row is read", () => {
    const stop = makeStop("tokyo", { timezone: null, localTravelMode: "TRANSIT", arriveDate: "2026-07-01", departDate: "2026-07-03", lat: 35.71477, lng: 139.79666 });
    const at = (id: string, lat: number, start: string, end: string) => ({
      id, stopId: "tokyo", date: "2026-07-02", startTime: start, endTime: end, sortOrder: 0, lat, lng: 139.79666, category: "SIGHTSEEING",
    });
    const items = [at("a", 35.71477, "10:00", "12:00"), at("b", 35.74177, "12:30", "13:30")];
    // The key a "UTC"-defaulted zone would make; the refresh never stores it for a zoneless Stop.
    const utcKey = "TRANSIT|35.71477,139.79666|35.74177,139.79666|2026-07-02T12:00:00.000Z";
    const input = { ...emptyInput(), stops: [stop], items };
    const plain = computePlanMetrics(input);
    const withRow = computePlanMetrics({ ...input, travel: new Map([[utcKey, { status: "OK" as const, minutes: 45, distanceM: 3000, polyline: null }]]) });
    expect(withRow.flagCounts).toEqual(plain.flagCounts);
  });

  it("a Skipped Item raises no Flag: 7 timed Items with 1 Skipped is not a busy day", () => {
    const stop = makeStop("tokyo", { arriveDate: "2026-07-01", departDate: "2026-07-03" });
    const at = (n: number, skipped: boolean) => ({
      id: `i${n}`, stopId: "tokyo", date: "2026-07-02", startTime: `${String(8 + n).padStart(2, "0")}:00`, endTime: `${String(8 + n).padStart(2, "0")}:30`, sortOrder: n, lat: null, lng: null, category: "SIGHTSEEING", skipped,
    });
    const make = (skip: boolean) => computePlanMetrics({ ...emptyInput(), stops: [stop], items: Array.from({ length: 7 }, (_, n) => at(n, skip && n === 0)) }).flagCounts;
    expect(make(false).info).toBe(make(true).info + 1);
  });

  it("leaves a Marked fine Flag out of the counts (spec 2026-11-18 T5)", () => {
    const stop = makeStop("tokyo", { timezone: "Asia/Tokyo", arriveDate: "2026-07-01", departDate: "2026-07-03", lat: 35.71477, lng: 139.79666 });
    const at = (id: string, lat: number, start: string, end: string) => ({
      id, stopId: "tokyo", date: "2026-07-02", startTime: start, endTime: end, sortOrder: 0, lat, lng: 139.79666, category: "SIGHTSEEING",
    });
    const input = { ...emptyInput(), stops: [stop], items: [at("a", 35.71477, "10:00", "12:00"), at("b", 35.72287, "12:20", "13:30")] };
    computePlanMetrics(input);
    const tight = vi.mocked(detectFlags).mock.results.at(-1)!.value.find((f: { id: string }) => f.id === "tight-a-b");
    expect(tight).toBeDefined();
    const plain = computePlanMetrics(input);
    const marked = computePlanMetrics({ ...input, markedFine: [{ flagId: "tight-a-b", fingerprint: tight.fingerprint, markedByName: "Xanthia", createdAt: new Date() }] });
    expect(marked.flagCounts[tight.severity as "warning" | "info"]).toBe(plain.flagCounts[tight.severity as "warning" | "info"] - 1);
  });

  it("returns zero counts for clean input", () => {
    const m = computePlanMetrics(emptyInput());
    expect(m.flagCounts.warning).toBe(0);
    expect(m.flagCounts.info).toBe(0);
  });

  it("flags counts split by severity", () => {
    // Scheduled stop without accommodation → warning (rule 1)
    // Short stay (1 night) → info (rule 4)
    const stop = makeStop("a", {
      name: "Paris",
      timezone: "Europe/Paris",
      arriveDate: "2026-07-01",
      departDate: "2026-07-02",
      nights: 1,
      sortOrder: 0,
    });
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ startDate: "2026-07-01" }),
      stops: [stop],
      accommodations: [], // no accommodation → warning
    };
    const m = computePlanMetrics(input);
    // Rule 1: stop without accommodation → warning
    // Rule 4: 1-night stay → info
    expect(m.flagCounts.warning).toBeGreaterThanOrEqual(1);
    expect(m.flagCounts.info).toBeGreaterThanOrEqual(1);
  });

  it("Compare's Flags get the Home base fields", () => {
    const stopA = makeStop("a", {
      name: "Paris",
      timezone: "Europe/Paris",
      arriveDate: "2026-07-01",
      departDate: "2026-07-03",
      sortOrder: 0,
    });
    const stopB = makeStop("b", {
      name: "Lyon",
      timezone: "Europe/Paris",
      arriveDate: "2026-07-03",
      departDate: "2026-07-05",
      sortOrder: 1,
    });
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: {
        ...makeTrip({ startDate: "2026-07-01" }),
        homeName: "Sydney",
        homeLat: -33.87,
        homeLng: 151.21,
        homeCountryCode: "AU",
        homeTimezone: "Australia/Sydney",
        roundTrip: true,
      },
      stops: [stopA, stopB],
    };

    computePlanMetrics(input);

    expect(detectFlags).toHaveBeenCalledWith(
      expect.objectContaining({
        home: { name: "Sydney", lat: -33.87, lng: 151.21, countryCode: "AU" },
        homeTimezone: "Australia/Sydney",
        roundTrip: true,
        homeFirstStop: { id: "a", name: "Paris" },
        homeLastStop: { id: "b", name: "Lyon" },
      }),
    );
  });

  it("counts the planning Flags (spec 2026-10-17 R7), counting book-by dates from the given today", () => {
    const stops = [makeStop("nbg", { name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-09", timezone: "Europe/Berlin" })];
    const closedTue = { week: { tue: [] }, seasons: [], closed: [] };
    const items = [
      { id: "i1", stopId: "nbg", date: "2026-12-08", startTime: null, endTime: null, lat: null, lng: null, category: "SIGHTSEEING", title: "Memorium", openingHours: closedTue },
    ];
    const accommodations = [{ id: "a1", stopId: "nbg", name: "Hotel Victoria", checkIn: "2026-12-06", checkOut: "2026-12-09", bookingState: "TO_BOOK", bookBy: "2026-11-28" }];
    vi.mocked(detectFlags).mockClear();
    computePlanMetrics({ ...emptyInput(), stops, items, accommodations, today: "2026-12-01" });
    expect(vi.mocked(detectFlags)).toHaveBeenCalledWith(expect.objectContaining({
      today: "2026-12-01",
      stopNames: new Map([["nbg", "Nuremberg"]]),
      items: [expect.objectContaining({ title: "Memorium", openingHours: closedTue })],
      accommodations: [expect.objectContaining({ bookingState: "TO_BOOK", bookBy: "2026-11-28" })],
    }));
    const ids = vi.mocked(detectFlags).mock.results[0].value.map((f: { id: string }) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["item-closed-i1", "book-by-overdue-a1"]));
  });
});

describe("computePlanMetrics: a closed venue", () => {
  it("carries businessStatus and statusCheckedAt into the dated temporarily-closed Flag", () => {
    const stops = [makeStop("nbg", { name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-09", timezone: "Europe/Berlin" })];
    const items = [
      { id: "i1", stopId: "nbg", date: "2026-12-08", startTime: null, endTime: null, lat: null, lng: null, category: "FOOD", title: "Trattoria", businessStatus: "CLOSED_TEMPORARILY", statusCheckedAt: new Date("2026-11-02T10:00:00Z") },
    ];
    vi.mocked(detectFlags).mockClear();
    computePlanMetrics({ ...emptyInput(), stops, items, today: "2026-12-01" });
    const flags = vi.mocked(detectFlags).mock.results[0].value as { id: string; message: string }[];
    expect(flags.find((f) => f.id === "item-closed-temporarily-i1")?.message).toBe(
      "Trattoria was temporarily closed when last checked on Mon 2 Nov. Check it reopens before Tue 8 Dec.",
    );
  });
});

// ---------------------------------------------------------------------------
// flightCount
// ---------------------------------------------------------------------------

describe("flightCount", () => {
  it("counts FLIGHT mode transports", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      transports: [
        makeTransport("t1", { mode: "FLIGHT" }),
        makeTransport("t2", { mode: "FLIGHT" }),
        makeTransport("t3", { mode: "CAR" }),
        makeTransport("t4", { mode: "TRAIN" }),
      ],
    };
    expect(computePlanMetrics(input).flightCount).toBe(2);
  });

  it("returns 0 when no flights", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      transports: [
        makeTransport("t1", { mode: "CAR" }),
      ],
    };
    expect(computePlanMetrics(input).flightCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// transitMinutes
// ---------------------------------------------------------------------------

describe("transitMinutes", () => {
  it("sums dep→arr minutes for transports with both times set", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      transports: [
        // 2026-07-01T08:00Z → 2026-07-01T10:30Z = 150 minutes
        makeTransport("t1", {
          mode: "FLIGHT",
          depAt: "2026-07-01T08:00:00Z",
          arrAt: "2026-07-01T10:30:00Z",
        }),
        // 2026-07-02T09:00Z → 2026-07-02T09:45Z = 45 minutes
        makeTransport("t2", {
          mode: "TRAIN",
          depAt: "2026-07-02T09:00:00Z",
          arrAt: "2026-07-02T09:45:00Z",
        }),
        // missing arrAt → skip
        makeTransport("t3", {
          mode: "FLIGHT",
          depAt: "2026-07-03T10:00:00Z",
          arrAt: null,
        }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.transitMinutes).toBe(195);
  });

  it("returns 0 when no timed transports", () => {
    expect(computePlanMetrics(emptyInput()).transitMinutes).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// drivingMinutes
// ---------------------------------------------------------------------------

describe("drivingMinutes", () => {
  it("estimates driving time for CAR legs with coords", () => {
    // London (51.507,-0.127) → Paris (48.856, 2.352)
    // haversineKm ≈ 340 km; road km * 1.4 windingFactor ≈ 476; / 80 kph * 60 ≈ 357 min
    const stopA = makeStop("london", {
      lat: 51.507,
      lng: -0.127,
      sortOrder: 0,
      arriveDate: "2026-07-01",
      departDate: "2026-07-03",
    });
    const stopB = makeStop("paris", {
      lat: 48.856,
      lng: 2.352,
      sortOrder: 1,
      arriveDate: "2026-07-03",
      departDate: "2026-07-05",
    });
    const input: PlanMetricsInput = {
      ...emptyInput(),
      stops: [stopA, stopB],
      trip: makeTrip({ drivingWindingFactor: 1.4, drivingAvgSpeedKph: 80 }),
      transports: [
        makeTransport("t1", { mode: "CAR", fromStopId: "london", toStopId: "paris" }),
      ],
    };
    const m = computePlanMetrics(input);
    // Should be > 0 and in the right ballpark
    expect(m.drivingMinutes).toBeGreaterThan(200);
    expect(m.drivingMinutes).toBeLessThan(600);
  });

  const london = { lat: 51.507, lng: -0.127 };
  const paris = { lat: 48.856, lng: 2.352 };
  const carInput = (extra: Partial<PlanMetricsInput> = {}): PlanMetricsInput => ({
    ...emptyInput(),
    stops: [
      makeStop("london", { ...london, sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-03" }),
      makeStop("paris", { ...paris, sortOrder: 1, arriveDate: "2026-07-03", departDate: "2026-07-05" }),
    ],
    transports: [makeTransport("t1", { mode: "CAR", fromStopId: "london", toStopId: "paris" })],
    ...extra,
  });

  it("uses a stored DRIVE time for a CAR leg, else the estimate", () => {
    const key = `DRIVE|${london.lat.toFixed(5)},${london.lng.toFixed(5)}|${paris.lat.toFixed(5)},${paris.lng.toFixed(5)}`;
    const travel = new Map([[key, { status: "OK" as const, minutes: 333, distanceM: 460000, polyline: null }]]);
    expect(computePlanMetrics(carInput({ travel })).drivingMinutes).toBe(333);
    expect(computePlanMetrics(carInput()).drivingMinutes).toBeGreaterThan(200);
  });

  it("counts a CAR leg from the Home base", () => {
    const input = carInput({
      trip: makeTrip({ homeLat: 51.0, homeLng: 0.0 }),
      transports: [makeTransport("t1", { mode: "CAR", depIsHome: true, toStopId: "paris" })],
    });
    expect(computePlanMetrics(input).drivingMinutes).toBeGreaterThan(200);
  });

  it("a CAR leg with real dep and arr times counts that duration", () => {
    const input = carInput({
      transports: [
        makeTransport("t1", {
          mode: "CAR",
          fromStopId: "london",
          toStopId: "paris",
          depAt: "2026-07-03T08:00:00Z",
          arrAt: "2026-07-03T10:00:00Z",
        }),
      ],
    });
    expect(computePlanMetrics(input).drivingMinutes).toBe(120);
  });

  it("drivingMinutes counts a real Travel time shorter than a drive's typed span", () => {
    const key = `DRIVE|${london.lat.toFixed(5)},${london.lng.toFixed(5)}|${paris.lat.toFixed(5)},${paris.lng.toFixed(5)}`;
    const travel = new Map([[key, { status: "OK" as const, minutes: 290, distanceM: 460000, polyline: null }]]);
    const transports = [makeTransport("t1", { mode: "CAR", fromStopId: "london", toStopId: "paris", depAt: "2026-07-03T08:00:00Z", arrAt: "2026-07-03T14:00:00Z" })];
    expect(computePlanMetrics(carInput({ travel, transports })).drivingMinutes).toBe(290);
  });

  it("counts the span when only an estimate exists", () => {
    const transports = [makeTransport("t1", { mode: "CAR", fromStopId: "london", toStopId: "paris", depAt: "2026-07-03T08:00:00Z", arrAt: "2026-07-03T14:00:00Z" })];
    expect(computePlanMetrics(carInput({ transports })).drivingMinutes).toBe(360);
  });

  it("ignores a 3-hour WALK leg in driving minutes", () => {
    const transports = [makeTransport("t1", { mode: "WALK", fromStopId: "london", toStopId: "paris", depAt: "2026-07-03T08:00:00Z", arrAt: "2026-07-03T11:00:00Z" })];
    expect(computePlanMetrics(carInput({ transports })).drivingMinutes).toBe(0);
  });

  it("returns 0 for non-CAR transports or missing coords", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      transports: [
        makeTransport("t1", { mode: "FLIGHT" }),
        makeTransport("t2", { mode: "CAR" }), // no fromStopId/toStopId → no coords
      ],
    };
    expect(computePlanMetrics(input).drivingMinutes).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// budgetHomeMinor
// ---------------------------------------------------------------------------

describe("budgetHomeMinor", () => {
  it("sums estimated costs in home currency", () => {
    const input: PlanMetricsInput = {
      ...emptyInput(),
      trip: makeTrip({ homeCurrency: "USD", startDate: "2026-07-01" }),
      stops: [makeStop("a", { sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-03" })],
      costs: [
        makeCost("c1", { costMinor: 5000, currency: "USD", rateToHome: 1, ownerType: "OTHER" }),
        makeCost("c2", { costMinor: 3000, currency: "USD", rateToHome: 1, ownerType: "OTHER" }),
      ],
    };
    const m = computePlanMetrics(input);
    expect(m.budgetHomeMinor).toBe(8000);
  });

  it("a received Refund makes the budget lower by exactly the refund; an expected one changes nothing", () => {
    const paid = { costMinor: 20000, paidMinor: 20000, paidAt: "2026-06-01", currency: "USD", rateToHome: 1, ownerType: "OTHER" as const };
    const base = { ...emptyInput(), trip: makeTrip({ homeCurrency: "USD", startDate: "2026-07-01" }) };
    const budget = (refund: { refundMinor: number | null; refundedAt: Date | null }) =>
      computePlanMetrics({ ...base, costs: [makeCost("c1", { ...paid, ...refund })] }).budgetHomeMinor;
    const none = budget({ refundMinor: null, refundedAt: null });
    expect(none).toBe(20000);
    expect(budget({ refundMinor: 5000, refundedAt: new Date("2026-06-10") })).toBe(none! - 5000);
    expect(budget({ refundMinor: 5000, refundedAt: null })).toBe(none);
  });

  it("returns 0 (not null) for empty costs", () => {
    const m = computePlanMetrics(emptyInput());
    expect(m.budgetHomeMinor).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// diffMetrics
// ---------------------------------------------------------------------------

describe("diffMetrics", () => {
  const base: PlanMetrics = {
    stopCount: 3,
    nightTotal: 10,
    countries: ["France", "Spain"],
    projectedEnd: "2026-07-11",
    hardEndState: "ok",
    budgetHomeMinor: 50000,
    flagCounts: { warning: 1, info: 2 },
    transitMinutes: 120,
    drivingMinutes: 90,
    flightCount: 1,
    route: [],
    legs: [],
  };

  const variant: PlanMetrics = {
    stopCount: 4,
    nightTotal: 14,
    countries: ["France", "Spain", "Portugal"],
    projectedEnd: "2026-07-15",
    hardEndState: "ok",
    budgetHomeMinor: 70000,
    flagCounts: { warning: 0, info: 3 },
    transitMinutes: 180,
    drivingMinutes: 60,
    flightCount: 2,
    route: [],
    legs: [],
  };

  it("computes numeric deltas variant minus base", () => {
    const d = diffMetrics(base, variant);
    expect(d.stopCount).toBe(1);
    expect(d.nightTotal).toBe(4);
    expect(d.budgetHomeMinor).toBe(20000);
    expect(d.flagWarnings).toBe(-1);
    expect(d.flagInfos).toBe(1);
    expect(d.transitMinutes).toBe(60);
    expect(d.drivingMinutes).toBe(-30);
    expect(d.flightCount).toBe(1);
  });

  it("computes projectedEnd day delta", () => {
    const d = diffMetrics(base, variant);
    // 2026-07-15 - 2026-07-11 = 4 days
    expect(d.projectedEndDays).toBe(4);
  });

  it("handles null projectedEnd", () => {
    const variantNullEnd: PlanMetrics = { ...variant, projectedEnd: null };
    const d = diffMetrics(base, variantNullEnd);
    expect(d.projectedEndDays).toBeNull();
  });

  it("handles null budgetHomeMinor", () => {
    const variantNullBudget: PlanMetrics = { ...variant, budgetHomeMinor: null };
    const d = diffMetrics(base, variantNullBudget);
    expect(d.budgetHomeMinor).toBeNull();
  });
});

describe("computePlanMetrics — legs", () => {
  it("emits one leg per transport whose endpoints both resolve, with resolved stop names", () => {
    const metrics = computePlanMetrics({ travel: new Map(), markedFine: [],
      stops: [
        { id: "s1", name: "Rome", country: "IT", nights: 3, sortOrder: 0, arriveDate: null, departDate: null, pinned: false, lat: null, lng: null, timezone: "UTC" },
        { id: "s2", name: "Florence", country: "IT", nights: 2, sortOrder: 1, arriveDate: null, departDate: null, pinned: false, lat: null, lng: null, timezone: "UTC" },
      ],
      transports: [
        { id: "t1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depAt: null, arrAt: null },
        { id: "t2", mode: "FLIGHT", fromStopId: "s1", toStopId: "nope", depAt: null, arrAt: null },
      ],
      accommodations: [],
      items: [],
      costs: [],
      trip: { startDate: null, hardEndDate: null, homeCurrency: "AUD", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80 },
      exchangeRates: [],
    });
    expect(metrics.legs).toEqual([{ fromName: "Rome", toName: "Florence", mode: "TRAIN" }]);
  });
});

// Minimal PlanMetrics builder — only route + legs matter to diffRoute.
function pm(
  route: PlanMetrics["route"],
  legs: PlanMetrics["legs"] = [],
): PlanMetrics {
  return {
    stopCount: route.length, nightTotal: 0, countries: [], projectedEnd: null,
    hardEndState: "none", budgetHomeMinor: null, flagCounts: { warning: 0, info: 0 },
    transitMinutes: 0, drivingMinutes: 0, flightCount: 0, route, legs,
  };
}
const R = (name: string, nights: number | null, country: string | null = "IT") => ({ name, country, nights });

describe("diffRoute", () => {
  it("reports an identical route as 'Same route' with all stops 'same'", () => {
    const base = pm([R("Rome", 3), R("Florence", 2)]);
    const d = diffRoute(base, pm([R("Rome", 3), R("Florence", 2)]));
    expect(d.summary).toBe("Same route");
    expect(d.stops.map((s) => s.kind)).toEqual(["same", "same"]);
  });

  it("marks an added stop and lists it in the summary", () => {
    const base = pm([R("Rome", 3), R("Florence", 2)]);
    const d = diffRoute(base, pm([R("Rome", 3), R("Lucerne", 3, "CH"), R("Florence", 2)]));
    const lucerne = d.stops.find((s) => s.name === "Lucerne");
    expect(lucerne?.kind).toBe("added");
    // interleaved at its variant position (between Rome and Florence)
    expect(d.stops.map((s) => s.name)).toEqual(["Rome", "Lucerne", "Florence"]);
    expect(d.summary).toBe("+Lucerne");
  });

  it("marks a dropped stop as a ghost at its real-plan position", () => {
    const base = pm([R("Rome", 3), R("Venice", 3), R("Florence", 2)]);
    const d = diffRoute(base, pm([R("Rome", 3), R("Florence", 2)]));
    const venice = d.stops.find((s) => s.name === "Venice");
    expect(venice?.kind).toBe("dropped");
    expect(d.stops.map((s) => s.name)).toEqual(["Rome", "Venice", "Florence"]);
    expect(d.summary).toBe("-Venice");
  });

  it("marks a re-nighted stop with base + new nights", () => {
    const base = pm([R("Rome", 4)]);
    const d = diffRoute(base, pm([R("Rome", 2)]));
    expect(d.stops[0]).toMatchObject({ name: "Rome", kind: "renighted", nights: 2, baseNights: 4 });
    expect(d.summary).toBe("Rome 4→2n");
  });

  it("detects a reordered common stop as 'moved', not drop+add", () => {
    const base = pm([R("A", 1), R("B", 1), R("C", 1)]);
    const d = diffRoute(base, pm([R("A", 1), R("C", 1), R("B", 1)]));
    const kinds = new Set(d.stops.map((s) => s.kind));
    expect(kinds.has("moved")).toBe(true);
    expect(kinds.has("dropped")).toBe(false);
    expect(kinds.has("added")).toBe(false);
    expect(d.summary).toBe("Reordered");
  });

  it("matches stops case-insensitively by name+country", () => {
    const base = pm([R("Rome", 3)]);
    const d = diffRoute(base, pm([R("rome", 3)]));
    expect(d.stops[0].kind).toBe("same");
  });

  it("reports a transport-mode change between two common stops", () => {
    const base = pm([R("Rome", 3), R("Florence", 2)], [{ fromName: "Rome", toName: "Florence", mode: "TRAIN" }]);
    const variant = pm([R("Rome", 3), R("Florence", 2)], [{ fromName: "Rome", toName: "Florence", mode: "FLIGHT" }]);
    const d = diffRoute(base, variant);
    expect(d.legChanges).toEqual([{ fromName: "Rome", toName: "Florence", fromMode: "TRAIN", toMode: "FLIGHT" }]);
    expect(d.summary).toBe("Transport changed");
  });

  it("combines added + dropped + renighted in the summary, in that order", () => {
    const base = pm([R("Rome", 4), R("Venice", 3)]);
    const variant = pm([R("Rome", 2), R("Lucerne", 3, "CH")]);
    const d = diffRoute(base, variant);
    expect(d.summary).toBe("+Lucerne · -Venice · Rome 4→2n");
  });
});
