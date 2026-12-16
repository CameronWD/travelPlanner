import { describe, expect, it } from "vitest";
import {
  detectFlags,
  flagDisplayMessage,
  flagStopsWithoutAccommodation,
  flagEmptyDays,
  flagTransportDateMismatches,
  flagVeryShortStays,
  flagRouteBacktracking,
  flagItemTimeOverlaps,
  flagPackedDays,
  flagRoughStops,
  flagSpreadDays,
  flagLongDrivingDays,
  flagHardEndDate,
  flagTightConnections,
  flagMissingConnections,
  flagAccommodationCoverageGaps,
  flagMissingHomeConnection,
  flagReturnLegAfterHardEnd,
  flagClosedVenue,
  flagDrivesShorterThanTimes,
  canMarkFine,
  isTightFlag,
  driveShortFlagTransport,
  shortStayFlagStop,
  SPREAD_DAY_THRESHOLD_KM,
  LONG_DRIVE_DAY_THRESHOLD_MIN,
  TIGHT_CONNECTION_BUFFER_MIN,
  type FlagStop,
  type FlagTransport,
  type FlagAccommodation,
  type FlagItem,
} from "./flags";
import { formatDayLabel } from "@/lib/dates";
import type { HomeBase } from "@/lib/home-base";
import type { ReadyLeg } from "@/lib/home-journey";
import { driveKey, hopKeys, planTravelKeys, pointKey, routeKey, type TravelLookup } from "@/lib/travel-times/hops";
import { flagsToFindings } from "@/lib/review/from-flags";
import { offeredFix } from "@/lib/review/fixed";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const makeStop = (
  overrides: Partial<FlagStop> & Pick<FlagStop, "id" | "arriveDate" | "departDate">,
): FlagStop => ({
  name: overrides.id,
  timezone: "Europe/London",
  sortOrder: 0,
  lat: null,
  lng: null,
  ...overrides,
});

const makeTransport = (
  overrides: Partial<FlagTransport> & Pick<FlagTransport, "id">,
): FlagTransport => ({
  mode: "FLIGHT",
  fromStopId: null,
  toStopId: null,
  depAt: null,
  arrAt: null,
  ...overrides,
});

const makeAccom = (
  overrides: Partial<FlagAccommodation> & Pick<FlagAccommodation, "id" | "stopId">,
): FlagAccommodation => ({
  name: "Hotel",
  checkIn: "2026-07-01",
  checkOut: "2026-07-05",
  ...overrides,
});

const makeItem = (
  overrides: Partial<FlagItem> & Pick<FlagItem, "id">,
): FlagItem => ({
  stopId: null,
  date: null,
  startTime: null,
  endTime: null,
  lat: null,
  lng: null,
  ...overrides,
});

// Well-known stops with coords
const LONDON: FlagStop = makeStop({
  id: "london",
  name: "London",
  arriveDate: "2026-07-01",
  departDate: "2026-07-05",
  timezone: "Europe/London",
  lat: 51.5074,
  lng: -0.1278,
  sortOrder: 0,
});

const PARIS: FlagStop = makeStop({
  id: "paris",
  name: "Paris",
  arriveDate: "2026-07-06",
  departDate: "2026-07-10",
  timezone: "Europe/Paris",
  lat: 48.8566,
  lng: 2.3522,
  sortOrder: 1,
});

const ROME: FlagStop = makeStop({
  id: "rome",
  name: "Rome",
  arriveDate: "2026-07-11",
  departDate: "2026-07-15",
  timezone: "Europe/Rome",
  lat: 41.9028,
  lng: 12.4964,
  sortOrder: 2,
});


// ---------------------------------------------------------------------------
// Rule 1: Stop without accommodation
// ---------------------------------------------------------------------------

describe("flagDisplayMessage", () => {
  it("writes the flag's ISO day as the app writes days, leaving the stored message alone", () => {
    const flag = { message: "Long driving day on 2026-12-09: ~5h behind the wheel.", date: "2026-12-09" };
    expect(flagDisplayMessage(flag)).toBe("Long driving day on Wed 9 Dec: ~5h behind the wheel.");
    expect(flag.message).toContain("2026-12-09");
  });
  it("says no gap for a zero-minute connection and leaves other gaps alone", () => {
    expect(flagDisplayMessage({ message: "Tight on 2026-03-02 A to B: only 0 min, but it's a ~13 min walk." })).toBe(
      `Tight on ${formatDayLabel("2026-03-02")} A to B: no gap, but it's a ~13 min walk.`,
    );
    expect(flagDisplayMessage({ message: "Tight: only 10 min, but it's a walk." })).toBe("Tight: only 10 min, but it's a walk.");
    expect(flagDisplayMessage({ message: "Tight: only 100 min." })).toBe("Tight: only 100 min.");
  });
  it("returns a message with no date as it is", () => {
    expect(flagDisplayMessage({ message: "Add a stay." })).toBe("Add a stay.");
  });
  it("writes every date in a message, with or without flag.date", () => {
    const msg = "Transport departure on 2026-07-20 is outside Rome's stay (2026-07-11 – 2026-07-15).";
    expect(flagDisplayMessage({ message: msg })).toBe(
      `Transport departure on ${formatDayLabel("2026-07-20")} is outside Rome's stay (${formatDayLabel("2026-07-11")} – ${formatDayLabel("2026-07-15")}).`,
    );
  });
  it("writes a date that appears twice both times", () => {
    const out = flagDisplayMessage({ message: "On 2026-07-20 and again 2026-07-20." });
    expect(out).toBe(`On ${formatDayLabel("2026-07-20")} and again ${formatDayLabel("2026-07-20")}.`);
  });
  it("also rewrites a real ISO date inside a Stop name (known and accepted)", () => {
    expect(flagDisplayMessage({ message: "Nothing planned at Camp 2026-07-20." })).toBe(
      `Nothing planned at Camp ${formatDayLabel("2026-07-20")}.`,
    );
  });
  it("leaves digits that are not a real calendar date alone", () => {
    expect(flagDisplayMessage({ message: "Room 2026-13-45 is full." })).toBe("Room 2026-13-45 is full.");
  });
  it("leaves no ISO date in the three stored transport and hard end messages", () => {
    const stop = makeStop({ id: "s1", name: "Rome", arriveDate: "2026-07-11", departDate: "2026-07-15", timezone: "UTC" });
    const dep = makeTransport({ id: "t1", fromStopId: "s1", depAt: new Date("2026-07-20T10:00:00Z") });
    const arr = makeTransport({ id: "t2", toStopId: "s1", depAt: new Date("2026-07-12T10:00:00Z"), arrAt: new Date("2026-07-20T10:00:00Z") });
    const hardEnd = flagReturnLegAfterHardEnd(
      [{ id: "ret", mode: "FLIGHT", arrIsHome: true, fromStopId: "s2", toStopId: null, arrAt: new Date("2026-07-13T06:00:00Z") }],
      "2026-07-12",
      "s2",
    );
    const flags = [...flagTransportDateMismatches([stop], [dep, arr]), ...hardEnd];
    expect(flags).toHaveLength(3);
    for (const f of flags) expect(flagDisplayMessage(f)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe("flagStopsWithoutAccommodation", () => {
  it("fires a warning when a multi-night stop has no accommodation", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-05" });
    const flags = flagStopsWithoutAccommodation([stop], []);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
    expect(flags[0].targetId).toBe("s1");
    expect(flags[0].targetType).toBe("STOP");
  });

  it("does NOT fire when the stop has an accommodation", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-05" });
    const accom = makeAccom({ id: "a1", stopId: "s1" });
    const flags = flagStopsWithoutAccommodation([stop], [accom]);
    expect(flags).toHaveLength(0);
  });

  it("does NOT fire for a 0-night (same-day) stop", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-01" });
    const flags = flagStopsWithoutAccommodation([stop], []);
    expect(flags).toHaveLength(0);
  });

  it("fires for multiple stops that each lack accommodation", () => {
    const s1 = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-03" });
    const s2 = makeStop({ id: "s2", arriveDate: "2026-07-04", departDate: "2026-07-06" });
    const flags = flagStopsWithoutAccommodation([s1, s2], []);
    expect(flags).toHaveLength(2);
  });

  it("does NOT fire for the stop that has accommodation, but fires for the one that doesn't", () => {
    const s1 = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-03" });
    const s2 = makeStop({ id: "s2", arriveDate: "2026-07-04", departDate: "2026-07-06" });
    const accom = makeAccom({ id: "a1", stopId: "s1" });
    const flags = flagStopsWithoutAccommodation([s1, s2], [accom]);
    expect(flags).toHaveLength(1);
    expect(flags[0].targetId).toBe("s2");
  });
});

// ---------------------------------------------------------------------------
// Rule 2: Empty day
// ---------------------------------------------------------------------------

describe("flagEmptyDays", () => {
  const tripStart = "2026-07-01";
  const tripEnd = "2026-07-03";

  it("flagEmptyDays raises nothing for a day before today", () => {
    const flags = flagEmptyDays([], [], [], [], "2026-01-01", "2026-01-03", null, "2026-01-02");
    expect(flags.map((f) => f.date)).toEqual(["2026-01-02", "2026-01-03"]);
  });

  it("flagEmptyDays still flags an empty today", () => {
    const flags = flagEmptyDays([], [], [], [], "2026-01-01", "2026-01-03", null, "2026-01-03");
    expect(flags.map((f) => f.date)).toEqual(["2026-01-03"]);
  });

  it("flagEmptyDays with no today flags every empty day", () => {
    const flags = flagEmptyDays([], [], [], [], "2026-01-01", "2026-01-03", null, null);
    expect(flags).toHaveLength(3);
  });

  it("fires an info flag for each day with nothing scheduled", () => {
    const flags = flagEmptyDays([], [], [], [], tripStart, tripEnd);
    expect(flags).toHaveLength(3);
    expect(flags.every((f) => f.severity === "info")).toBe(true);
    expect(flags.map((f) => f.date)).toEqual(["2026-07-01", "2026-07-02", "2026-07-03"]);
  });

  it("does NOT fire for a day that has an item", () => {
    const item = makeItem({ id: "i1", date: "2026-07-02" });
    const flags = flagEmptyDays([], [], [], [item], tripStart, tripEnd);
    // day 1 and day 3 still empty
    expect(flags.map((f) => f.date)).toEqual(["2026-07-01", "2026-07-03"]);
  });

  it("does NOT fire for a day that has an accommodation check-in", () => {
    const accom = makeAccom({ id: "a1", stopId: "s1", checkIn: "2026-07-01", checkOut: "2026-07-04" });
    const flags = flagEmptyDays([], [], [accom], [], tripStart, tripEnd);
    // check-in on Jul 1, check-out on Jul 4 (outside range), so Jul 1 is active
    expect(flags.map((f) => f.date)).not.toContain("2026-07-01");
    expect(flags.map((f) => f.date)).toContain("2026-07-02");
  });

  it("does NOT fire for a day that has a transport departure", () => {
    const stop = makeStop({ id: "s1", arriveDate: tripStart, departDate: tripEnd, timezone: "UTC" });
    const transport = makeTransport({
      id: "t1",
      fromStopId: "s1",
      depAt: new Date("2026-07-01T10:00:00Z"),
    });
    const flags = flagEmptyDays([stop], [transport], [], [], tripStart, tripEnd);
    expect(flags.map((f) => f.date)).not.toContain("2026-07-01");
  });

  it("lands a departure from a place with its own zone on that zone's calendar date", () => {
    // 2026-07-01T20:00:00Z is 2026-07-02 05:00 in Asia/Tokyo.
    const transport = makeTransport({ id: "t-place", fromStopId: null, depTimezone: "Asia/Tokyo", depAt: new Date("2026-07-01T20:00:00Z") });
    const flags = flagEmptyDays([], [transport], [], [], tripStart, tripEnd);
    expect(flags.map((f) => f.date)).toEqual(["2026-07-01", "2026-07-03"]);
  });

  it("lands an arrival at a place with its own zone on that zone's calendar date, not the departure Stop's", () => {
    const stop = makeStop({ id: "s1", arriveDate: tripStart, departDate: tripEnd, timezone: "UTC" });
    // 2026-07-02T20:00:00Z is 2026-07-03 05:00 in Asia/Tokyo.
    const transport = makeTransport({ id: "t-place", fromStopId: "s1", toStopId: null, arrTimezone: "Asia/Tokyo", arrAt: new Date("2026-07-02T20:00:00Z") });
    const flags = flagEmptyDays([stop], [transport], [], [], tripStart, tripEnd);
    expect(flags.map((f) => f.date)).toEqual(["2026-07-01", "2026-07-02"]);
  });

  it("returns empty array when all days have activity", () => {
    const items = [
      makeItem({ id: "i1", date: "2026-07-01" }),
      makeItem({ id: "i2", date: "2026-07-02" }),
      makeItem({ id: "i3", date: "2026-07-03" }),
    ];
    const flags = flagEmptyDays([], [], [], items, tripStart, tripEnd);
    expect(flags).toHaveLength(0);
  });

  it("lands a Home departure on its homeTimezone calendar date, not the UTC one (spec 2026-10-14)", () => {
    // 2027-01-07T22:30:00Z is 2027-01-08 08:30 in Australia/Brisbane.
    const transport = makeTransport({
      id: "t-home",
      depIsHome: true,
      depAt: new Date("2027-01-07T22:30:00Z"),
    });
    const flags = flagEmptyDays([], [transport], [], [], "2027-01-07", "2027-01-08", "Australia/Brisbane");
    expect(flags.map((f) => f.date)).toEqual(["2027-01-07"]);
  });

  it("without a homeTimezone, a Home departure falls back to the UTC date (unchanged behaviour)", () => {
    const transport = makeTransport({
      id: "t-home",
      depIsHome: true,
      depAt: new Date("2027-01-07T22:30:00Z"),
    });
    const flags = flagEmptyDays([], [transport], [], [], "2027-01-07", "2027-01-08");
    expect(flags.map((f) => f.date)).toEqual(["2027-01-08"]);
  });
});

// ---------------------------------------------------------------------------
// Rule 3: Transport date mismatch
// ---------------------------------------------------------------------------

describe("flagTransportDateMismatches", () => {
  it("fires a warning when departure day is outside the fromStop date range", () => {
    const stop = makeStop({
      id: "s1",
      arriveDate: "2026-07-01",
      departDate: "2026-07-05",
      timezone: "UTC",
    });
    const transport = makeTransport({
      id: "t1",
      fromStopId: "s1",
      // depAt is AFTER the stop ends
      depAt: new Date("2026-07-10T10:00:00Z"),
    });
    const flags = flagTransportDateMismatches([stop], [transport]);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
    expect(flags[0].targetId).toBe("t1");
    expect(flags[0].targetType).toBe("TRANSPORT");
    expect(flags[0].stopId).toBe("s1");
  });

  it("does NOT fire when departure day is within the fromStop date range", () => {
    const stop = makeStop({
      id: "s1",
      arriveDate: "2026-07-01",
      departDate: "2026-07-05",
      timezone: "UTC",
    });
    const transport = makeTransport({
      id: "t1",
      fromStopId: "s1",
      depAt: new Date("2026-07-03T10:00:00Z"),
    });
    const flags = flagTransportDateMismatches([stop], [transport]);
    expect(flags).toHaveLength(0);
  });

  it("fires a warning when transport arrives after toStop's end date", () => {
    const toStop = makeStop({
      id: "s2",
      arriveDate: "2026-07-06",
      departDate: "2026-07-10",
      timezone: "UTC",
    });
    const transport = makeTransport({
      id: "t1",
      toStopId: "s2",
      depAt: new Date("2026-07-05T10:00:00Z"),
      // arrives AFTER the toStop ends
      arrAt: new Date("2026-07-11T08:00:00Z"),
    });
    const flags = flagTransportDateMismatches([toStop], [transport]);
    expect(flags).toHaveLength(1);
    expect(flags[0].id).toBe("transport-arr-mismatch-t1");
    expect(flags[0].stopId).toBe("s2");
  });

  it("does NOT fire when transport arrives before toStop's end date", () => {
    const toStop = makeStop({
      id: "s2",
      arriveDate: "2026-07-06",
      departDate: "2026-07-10",
      timezone: "UTC",
    });
    const transport = makeTransport({
      id: "t1",
      toStopId: "s2",
      depAt: new Date("2026-07-05T10:00:00Z"),
      arrAt: new Date("2026-07-06T08:00:00Z"),
    });
    const flags = flagTransportDateMismatches([toStop], [transport]);
    expect(flags).toHaveLength(0);
  });

  it("skips transports with no depAt", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-05" });
    const transport = makeTransport({ id: "t1", fromStopId: "s1", depAt: null });
    const flags = flagTransportDateMismatches([stop], [transport]);
    expect(flags).toHaveLength(0);
  });

  it("skips transports with no fromStopId or toStopId", () => {
    const transport = makeTransport({
      id: "t1",
      depAt: new Date("2026-07-10T10:00:00Z"),
      fromStopId: null,
      toStopId: null,
    });
    const flags = flagTransportDateMismatches([], [transport]);
    expect(flags).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Rule 4: Very short stay
// ---------------------------------------------------------------------------

describe("flagVeryShortStays", () => {
  it("fires for a 0-night (same-day) stop", () => {
    const stop = makeStop({ id: "s1", name: "Transit City", arriveDate: "2026-07-01", departDate: "2026-07-01" });
    const flags = flagVeryShortStays([stop]);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("info");
    expect(flags[0].message).toContain("Same-day");
    expect(flags[0].targetId).toBe("s1");
  });

  it("fires for a 1-night stop", () => {
    const stop = makeStop({ id: "s1", name: "Quick Stop", arriveDate: "2026-07-01", departDate: "2026-07-02" });
    const flags = flagVeryShortStays([stop]);
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toContain("1 night");
  });

  it("does NOT fire for a 2-night stop", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-03" });
    const flags = flagVeryShortStays([stop]);
    expect(flags).toHaveLength(0);
  });

  it("does NOT fire for a long stay", () => {
    const stop = makeStop({ id: "s1", arriveDate: "2026-07-01", departDate: "2026-07-14" });
    const flags = flagVeryShortStays([stop]);
    expect(flags).toHaveLength(0);
  });

  it("includes the stop name in the message", () => {
    const stop = makeStop({ id: "s1", name: "Lisbon", arriveDate: "2026-07-01", departDate: "2026-07-02" });
    const flags = flagVeryShortStays([stop]);
    expect(flags[0].message).toContain("Lisbon");
  });

  it("can be Marked fine, fingerprinted by its number of nights only", () => {
    const one = flagVeryShortStays([makeStop({ id: "s1", name: "Lisbon", arriveDate: "2026-07-01", departDate: "2026-07-02" })])[0];
    const none = flagVeryShortStays([makeStop({ id: "s1", name: "Lisbon", arriveDate: "2026-07-01", departDate: "2026-07-01" })])[0];
    expect(one.fingerprint).toBe("nights:1");
    expect(none.fingerprint).toBe("nights:0");
    expect(canMarkFine(one)).toBe(true);
    expect(canMarkFine(none)).toBe(true);
    expect(shortStayFlagStop(one.id)).toBe("s1");
    expect(shortStayFlagStop("drive-short-t1")).toBeNull();
  });

  it("keeps its fingerprint when the Stop is renamed or both its dates shift by a day", () => {
    const before = flagVeryShortStays([makeStop({ id: "s1", name: "Lisbon", arriveDate: "2026-07-01", departDate: "2026-07-02" })])[0];
    const renamed = flagVeryShortStays([makeStop({ id: "s1", name: "Porto", arriveDate: "2026-07-01", departDate: "2026-07-02" })])[0];
    const shifted = flagVeryShortStays([makeStop({ id: "s1", name: "Lisbon", arriveDate: "2026-07-02", departDate: "2026-07-03" })])[0];
    expect(renamed.id).toBe(before.id);
    expect(renamed.fingerprint).toBe(before.fingerprint);
    expect(shifted.id).toBe(before.id);
    expect(shifted.fingerprint).toBe(before.fingerprint);
  });
});

// ---------------------------------------------------------------------------
// Rule 5: Route backtracking
// ---------------------------------------------------------------------------

describe("flagRouteBacktracking", () => {
  it("does NOT fire for a straightforward A→B→C progression", () => {
    // London → Paris → Rome — going southeast then further southeast = no backtrack
    const flags = flagRouteBacktracking([LONDON, PARIS, ROME]);
    expect(flags).toHaveLength(0);
  });

  it("fires when B is a clear detour that reverses toward A", () => {
    // London (sort:0) → Amsterdam (sort:1) → Rome (sort:2)
    // Amsterdam is close to London; Rome is far southeast.
    // This is NOT a backtrack (LHR→AMS→FCO is a normal routing).
    // We need a true backtrack: going London → Frankfurt → Paris → Rome
    // (Frankfurt is NE of Paris, and you then go SW back to Paris before SE to Rome)
    const FRANKFURT: FlagStop = makeStop({
      id: "frankfurt",
      name: "Frankfurt",
      arriveDate: "2026-07-06",
      departDate: "2026-07-08",
      timezone: "Europe/Berlin",
      lat: 50.1109,
      lng: 8.6821,
      sortOrder: 1,
    });
    // A=London, B=Frankfurt, C=Paris
    // Haversine: London→Frankfurt ≈ 650km, London→Paris ≈ 340km, Frankfurt→Paris ≈ 480km
    // dAB (650) > dAC (340) AND dBC (480) > dAC (340) → backtrack fires
    const flagsLFP = flagRouteBacktracking([LONDON, FRANKFURT, { ...PARIS, sortOrder: 2 }]);
    expect(flagsLFP.length).toBeGreaterThan(0);
    expect(flagsLFP[0].targetId).toBe("frankfurt");
    expect(flagsLFP[0].severity).toBe("info");
  });

  it("does NOT fire when fewer than 3 stops", () => {
    const flags = flagRouteBacktracking([LONDON, PARIS]);
    expect(flags).toHaveLength(0);
  });

  it("does NOT fire when stops are missing coords", () => {
    const stopNoCoords = makeStop({
      id: "nowhere",
      arriveDate: "2026-07-06",
      departDate: "2026-07-10",
      sortOrder: 1,
    });
    const flags = flagRouteBacktracking([LONDON, stopNoCoords, ROME]);
    expect(flags).toHaveLength(0);
  });

  it("does NOT fire for empty stops list", () => {
    const flags = flagRouteBacktracking([]);
    expect(flags).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// detectFlags: integration
// ---------------------------------------------------------------------------

describe("detectFlags", () => {
  it("returns no flags for a clean, well-planned trip", () => {
    const stops = [
      { ...LONDON, sortOrder: 0 },
      { ...PARIS, sortOrder: 1 },
    ];
    const accommodations = [
      makeAccom({ id: "a1", stopId: "london", checkIn: "2026-07-01", checkOut: "2026-07-05" }),
      makeAccom({ id: "a2", stopId: "paris", checkIn: "2026-07-06", checkOut: "2026-07-10" }),
    ];
    const items = [
      makeItem({ id: "i1", date: "2026-07-01" }),
      makeItem({ id: "i2", date: "2026-07-02" }),
      makeItem({ id: "i3", date: "2026-07-03" }),
      makeItem({ id: "i4", date: "2026-07-04" }),
      makeItem({ id: "i5", date: "2026-07-06" }),
      makeItem({ id: "i6", date: "2026-07-07" }),
      makeItem({ id: "i7", date: "2026-07-08" }),
      makeItem({ id: "i8", date: "2026-07-09" }),
    ];
    const transports = [
      makeTransport({
        id: "t1",
        fromStopId: "london",
        toStopId: "paris",
        depAt: new Date("2026-07-05T10:00:00Z"),
        arrAt: new Date("2026-07-05T12:30:00Z"),
      }),
    ];

    const flags = detectFlags({ travel: new Map(),
      stops,
      transports,
      accommodations,
      items,
      tripStart: "2026-07-01",
      tripEnd: "2026-07-10",
    });

    // Transport departure is on Jul 5 which is LONDON's departDate — within range
    // Jul 5 has transport departure so not empty
    // Both stops have accommodation
    // Both stops have more than 1 night
    // No backtracking
    const warnings = flags.filter((f) => f.severity === "warning");
    expect(warnings).toHaveLength(0);
  });

  it("returns multiple flags for a poorly-planned trip", () => {
    // Single 1-night stop with no accommodation and no items
    const stop = makeStop({
      id: "s1",
      name: "Chaos City",
      arriveDate: "2026-07-01",
      departDate: "2026-07-02",
    });

    const flags = detectFlags({ travel: new Map(),
      stops: [stop],
      transports: [],
      accommodations: [],
      items: [],
      tripStart: "2026-07-01",
      tripEnd: "2026-07-02",
    });

    expect(flags.length).toBeGreaterThan(0);
    // Should have: no-accommodation warning, short-stay info, and empty-day infos
    const ids = flags.map((f) => f.id);
    expect(ids.some((id) => id.startsWith("stop-no-accom"))).toBe(true);
    expect(ids.some((id) => id.startsWith("short-stay"))).toBe(true);
    expect(ids.some((id) => id.startsWith("empty-day"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rule 6: Item time overlap
// ---------------------------------------------------------------------------

describe("flagItemTimeOverlaps", () => {
  it("fires a warning when two timed items overlap on the same day", () => {
    const items: FlagItem[] = [
      makeItem({ id: "i1", date: "2026-07-02", startTime: "10:00", endTime: "12:00" }),
      makeItem({ id: "i2", date: "2026-07-02", startTime: "11:00", endTime: "13:00" }),
    ];
    const flags = flagItemTimeOverlaps(items);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
    expect(flags[0].targetType).toBe("DAY");
    expect(flags[0].date).toBe("2026-07-02");
  });

  it("does NOT fire for back-to-back items that merely touch", () => {
    const items: FlagItem[] = [
      makeItem({ id: "i1", date: "2026-07-02", startTime: "10:00", endTime: "11:00" }),
      makeItem({ id: "i2", date: "2026-07-02", startTime: "11:00", endTime: "12:00" }),
    ];
    expect(flagItemTimeOverlaps(items)).toHaveLength(0);
  });

  it("ignores items without an endTime (no duration to overlap)", () => {
    const items: FlagItem[] = [
      makeItem({ id: "i1", date: "2026-07-02", startTime: "10:00" }),
      makeItem({ id: "i2", date: "2026-07-02", startTime: "10:30" }),
    ];
    expect(flagItemTimeOverlaps(items)).toHaveLength(0);
  });

  it("does not fire across different days", () => {
    const items: FlagItem[] = [
      makeItem({ id: "i1", date: "2026-07-02", startTime: "10:00", endTime: "12:00" }),
      makeItem({ id: "i2", date: "2026-07-03", startTime: "11:00", endTime: "13:00" }),
    ];
    expect(flagItemTimeOverlaps(items)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Rule 7: Packed day
// ---------------------------------------------------------------------------

describe("flagPackedDays", () => {
  it("fires an info flag when a day has more than 6 timed items", () => {
    const items: FlagItem[] = Array.from({ length: 7 }, (_, i) =>
      makeItem({ id: `i${i}`, date: "2026-07-02", startTime: "09:00" }),
    );
    const flags = flagPackedDays(items);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("info");
    expect(flags[0].date).toBe("2026-07-02");
  });

  it("does NOT fire at exactly 6 timed items", () => {
    const items: FlagItem[] = Array.from({ length: 6 }, (_, i) =>
      makeItem({ id: `i${i}`, date: "2026-07-02", startTime: "09:00" }),
    );
    expect(flagPackedDays(items)).toHaveLength(0);
  });

  it("counts only timed items toward the threshold", () => {
    const items: FlagItem[] = [
      ...Array.from({ length: 6 }, (_, i) => makeItem({ id: `t${i}`, date: "2026-07-02", startTime: "09:00" })),
      ...Array.from({ length: 5 }, (_, i) => makeItem({ id: `u${i}`, date: "2026-07-02" })),
    ];
    expect(flagPackedDays(items)).toHaveLength(0); // only 6 timed → not packed
  });

  it("does not count a Skipped Item: 7 timed with 1 Skipped is not packed", () => {
    const items: FlagItem[] = Array.from({ length: 7 }, (_, i) =>
      makeItem({ id: `i${i}`, date: "2026-07-02", startTime: "09:00", skipped: i === 0 }),
    );
    expect(flagPackedDays(items)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Rule 8: Rough stops
// ---------------------------------------------------------------------------

describe("flagRoughStops", () => {
  it("returns nothing when there are no rough stops", () => {
    expect(flagRoughStops(0)).toEqual([]);
  });
  it("flags when the trip still has rough stops", () => {
    const flags = flagRoughStops(3);
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toMatch(/still rough/i);
  });
});

// ---------------------------------------------------------------------------
// Rule 9: Geographic spread day
// ---------------------------------------------------------------------------

describe("flagSpreadDays", () => {
  // Far pair: Paris city centre (48.86, 2.35) vs CDG area (49.00, 2.80)
  // haversine ≈ 43 km — well above the 25 km threshold
  const FAR_A: FlagItem = makeItem({ id: "far-a", date: "2026-07-02", lat: 48.86, lng: 2.35 });
  const FAR_B: FlagItem = makeItem({ id: "far-b", date: "2026-07-02", lat: 49.00, lng: 2.80 });

  // Compact pair: two points ~3 km apart near Paris
  // (48.860, 2.337) vs (48.858, 2.294) — haversine ≈ 3.2 km
  const CLOSE_A: FlagItem = makeItem({ id: "close-a", date: "2026-07-03", lat: 48.860, lng: 2.337 });
  const CLOSE_B: FlagItem = makeItem({ id: "close-b", date: "2026-07-03", lat: 48.858, lng: 2.294 });

  it("exports SPREAD_DAY_THRESHOLD_KM = 25", () => {
    expect(SPREAD_DAY_THRESHOLD_KM).toBe(25);
  });

  it("fires an info flag when 2 located items on the same day are > 25 km apart", () => {
    const flags = flagSpreadDays([FAR_A, FAR_B]);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("info");
    expect(flags[0].targetType).toBe("DAY");
    expect(flags[0].date).toBe("2026-07-02");
    expect(flags[0].id).toBe("spread-day-2026-07-02");
  });

  it("does NOT fire for a compact day (items < 25 km apart)", () => {
    const flags = flagSpreadDays([CLOSE_A, CLOSE_B]);
    expect(flags).toHaveLength(0);
  });

  it("does NOT fire when a date has fewer than 2 located items", () => {
    const singleItem: FlagItem = makeItem({ id: "solo", date: "2026-07-02", lat: 48.86, lng: 2.35 });
    expect(flagSpreadDays([singleItem])).toHaveLength(0);
  });

  it("ignores items that lack lat/lng", () => {
    const noCoords: FlagItem = makeItem({ id: "nc", date: "2026-07-02" });
    const oneCoord: FlagItem = makeItem({ id: "oc", date: "2026-07-02", lat: 48.86, lng: 2.35 });
    expect(flagSpreadDays([noCoords, oneCoord])).toHaveLength(0);
  });

  it("ignores items that lack a date", () => {
    const noDate: FlagItem = makeItem({ id: "nd", lat: 48.86, lng: 2.35 });
    const withDate: FlagItem = makeItem({ id: "wd", date: "2026-07-02", lat: 48.86, lng: 2.35 });
    expect(flagSpreadDays([noDate, withDate])).toHaveLength(0);
  });

  it("produces two flags for two different spread dates", () => {
    const dayOneA: FlagItem = makeItem({ id: "d1a", date: "2026-07-02", lat: 48.86, lng: 2.35 });
    const dayOneB: FlagItem = makeItem({ id: "d1b", date: "2026-07-02", lat: 49.00, lng: 2.80 });
    const dayTwoA: FlagItem = makeItem({ id: "d2a", date: "2026-07-04", lat: 48.86, lng: 2.35 });
    const dayTwoB: FlagItem = makeItem({ id: "d2b", date: "2026-07-04", lat: 49.00, lng: 2.80 });
    const flags = flagSpreadDays([dayOneA, dayOneB, dayTwoA, dayTwoB]);
    expect(flags).toHaveLength(2);
    const dates = flags.map((f) => f.date).sort();
    expect(dates).toEqual(["2026-07-02", "2026-07-04"]);
  });
});

// ---------------------------------------------------------------------------
// Rule 10: Long driving days
// ---------------------------------------------------------------------------

describe("flagLongDrivingDays", () => {
  const stop = (id: string, lat: number, lng: number, arriveDate: string) => ({
    id, name: id, arriveDate, departDate: arriveDate, timezone: "Pacific/Auckland",
    lat, lng, sortOrder: 0,
  });
  const stops = [stop("a", -43.53, 172.63, "2026-07-02"), stop("b", -45.03, 168.66, "2026-07-03")];

  it("flags a day whose Car driving exceeds the threshold (estimate, no times)", () => {
    const flags = flagLongDrivingDays(stops, [
      { id: "t1", fromStopId: "a", toStopId: "b", mode: "CAR", depAt: null, arrAt: null },
    ], { windingFactor: 1.5, avgSpeedKph: 80 });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ targetType: "DAY", date: "2026-07-03", severity: "warning" });
  });

  it("does not flag a short Car hop", () => {
    const near = [stop("a", -45.03, 168.66, "2026-07-02"), stop("b", -45.04, 168.67, "2026-07-03")];
    expect(flagLongDrivingDays(near, [
      { id: "t1", fromStopId: "a", toStopId: "b", mode: "CAR", depAt: null, arrAt: null },
    ], { windingFactor: 1.5, avgSpeedKph: 80 })).toEqual([]);
  });

  it("ignores a 3-hour Walk leg on a day that already has a 3-hour drive", () => {
    expect(flagLongDrivingDays(stops, [
      { id: "c1", fromStopId: "a", toStopId: "b", mode: "CAR", depAt: "2026-07-02T21:00:00Z", arrAt: "2026-07-03T00:00:00Z" },
      { id: "w1", fromStopId: "a", toStopId: "b", mode: "WALK", depAt: "2026-07-02T21:00:00Z", arrAt: "2026-07-03T00:00:00Z" },
    ], { windingFactor: 1.5, avgSpeedKph: 80 })).toEqual([]);
  });

  it("ignores non-Car legs", () => {
    expect(flagLongDrivingDays(stops, [
      { id: "t1", fromStopId: "a", toStopId: "b", mode: "FLIGHT", depAt: null, arrAt: null },
    ], { windingFactor: 1.5, avgSpeedKph: 80 })).toEqual([]);
  });

  it("uses real dep/arr times when both are present", () => {
    const flags = flagLongDrivingDays(stops, [
      { id: "t1", fromStopId: "a", toStopId: "b", mode: "CAR",
        depAt: "2026-07-03T09:00:00Z", arrAt: "2026-07-03T09:30:00Z" },
    ], { windingFactor: 1.5, avgSpeedKph: 80 });
    expect(flags).toEqual([]);
  });

  it("threshold is 5 hours", () => {
    expect(LONG_DRIVE_DAY_THRESHOLD_MIN).toBe(300);
  });
});

// ---------------------------------------------------------------------------
// Rule 12: Tight connections
// ---------------------------------------------------------------------------

describe("flagTightConnections", () => {
  const OPTS = { windingFactor: 1.5, avgSpeedKph: 80 };

  // Coordinates chosen so haversine gives the intended distances.
  // All near Paris (48.86°N, 2.337°E) — lat degree ≈ 111.32 km.
  //
  // ~0.2 km: A=(48.860,2.337), B=(48.8618,2.337)  → 0.200 km  → walk ≈ 2.67 min
  // ~0.9 km: A=(48.860,2.337), B=(48.8681,2.337)  → 0.901 km  → walk ≈ 12.01 min
  // ~2.0 km: A=(48.860,2.337), B=(48.8780,2.337)  → 2.002 km  → walk ≈ 26.69 min
  // ~50 km:  A=(48.860,2.337), B=(49.309,2.337)   → 49.927 km → walk ≫ 30 min → drive

  it("no flag when gap (20 min) comfortably covers the walk (~2.67 min for 0.2 km) and the buffer", () => {
    // prev ends 12:00, next starts 12:20 → gap = 20 min; walk ≈ 2.67 min; travel+15 ≈ 17.67
    // 20 > 17.67 → neither warning nor info → no flag
    const items: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:20", endTime: "13:00", lat: 48.8618, lng: 2.337 }),
    ];
    expect(flagTightConnections(items, [], OPTS)).toHaveLength(0);
  });

  it("no flag when the only tight pair involves a Skipped Item", () => {
    const items: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:10", endTime: "13:00", lat: 48.8780, lng: 2.337, skipped: true }),
    ];
    expect(flagTightConnections(items, [], OPTS)).toHaveLength(0);
  });

  it("warning when gap (10 min) < walk time (~26.69 min for 2 km apart)", () => {
    // prev ends 12:00, next starts 12:10 → gap = 10; walk ≈ 26.69 → 10 < 26.69 → warning
    const items: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:10", endTime: "13:00", lat: 48.8780, lng: 2.337 }),
    ];
    const flags = flagTightConnections(items, [], OPTS);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
    expect(flags[0].targetType).toBe("DAY");
    expect(flags[0].date).toBe("2026-07-02");
  });

  it("info when gap (20 min) is travel (~12 min) ≤ gap < travel + 15", () => {
    // prev ends 12:00, next starts 12:20 → gap = 20; walk ≈ 12.01 → 12 ≤ 20 < 27 → info
    const items: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:20", endTime: "13:00", lat: 48.8681, lng: 2.337 }),
    ];
    const flags = flagTightConnections(items, [], OPTS);
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("info");
    expect(flags[0].targetType).toBe("DAY");
  });

  it("uses drive estimate (not walk) for items > 30-min walk apart (~50 km)", () => {
    // 50 km: walk would be ~666 min (>>30) → uses drive ≈ 56 min
    // gap = 30 min → 30 < 56 → warning, confirming drive branch was used
    const items: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "08:00", endTime: "09:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "09:30", endTime: "11:00", lat: 49.309, lng: 2.337 }),
    ];
    const flags = flagTightConnections(items, [], OPTS);
    // Drive ≈ 56 min; gap = 30 min → gap < drive → warning
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
  });

  it("skips pairs where either item lacks times or coords, and skips items on different days", () => {
    // Three scenarios combined — all should produce 0 flags
    const noTimes: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", lat: 48.860, lng: 2.337 }), // no startTime/endTime
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:05", endTime: "13:00", lat: 48.8780, lng: 2.337 }),
    ];
    expect(flagTightConnections(noTimes, [], OPTS)).toHaveLength(0);

    const noCoords: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00" }), // no lat/lng
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:10", endTime: "13:00", lat: 48.8780, lng: 2.337 }),
    ];
    expect(flagTightConnections(noCoords, [], OPTS)).toHaveLength(0);

    const diffDays: FlagItem[] = [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 }),
      makeItem({ id: "b", date: "2026-07-03", startTime: "12:10", endTime: "13:00", lat: 48.8780, lng: 2.337 }),
    ];
    expect(flagTightConnections(diffDays, [], OPTS)).toHaveLength(0);
  });

  describe("with a Hop mode", () => {
    const a = { lat: 48.86, lng: 2.337 };
    const b = { lat: 48.878, lng: 2.337 };
    const pair = (): FlagItem[] => [
      makeItem({ id: "a", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: a.lat, lng: a.lng }),
      makeItem({ id: "b", date: "2026-07-02", startTime: "12:30", endTime: "13:30", lat: b.lat, lng: b.lng }),
    ];
    const walkRow = new Map([[`WALK|${pointKey(a)}|${pointKey(b)}`, { status: "OK" as const, minutes: 118, distanceM: 9000, polyline: null }]]);

    it("a forced WALK of 118 min with a 30 min gap raises a warning quoting the walk", () => {
      const flags = flagTightConnections(pair(), [], { ...OPTS, lookup: walkRow, hopModes: new Map([["a|b", "WALK"]]) });
      expect(flags).toHaveLength(1);
      expect(flags[0]).toMatchObject({ severity: "warning", hop: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: true } });
      expect(flags[0].message).toContain("a ~118 min walk");
    });

    it("marks an automatic hop as not set by hand", () => {
      const flags = flagTightConnections(pair(), [], { ...OPTS, lookup: new Map() });
      expect(flags[0].hop).toMatchObject({ fromItemId: "a", toItemId: "b", modeSetByHand: false });
    });

    it("a Hop mode on a pair that is no longer consecutive changes nothing", () => {
      const items = [
        ...pair(),
        makeItem({ id: "c", date: "2026-07-02", startTime: "14:00", endTime: "15:00", lat: a.lat, lng: a.lng }),
      ];
      const stale = { ...OPTS, lookup: walkRow, hopModes: new Map([["a|c", "WALK" as const]]) };
      expect(flagTightConnections(items, [], stale)).toEqual(flagTightConnections(items, [], { ...OPTS, lookup: walkRow }));
    });
  });

  it("exports TIGHT_CONNECTION_BUFFER_MIN = 15", () => {
    expect(TIGHT_CONNECTION_BUFFER_MIN).toBe(15);
  });

  it("skips a far-apart same-day pair when a transport connects their stops (no flag)", () => {
    // Two items ~50 km apart on the same day, at different stops — would normally fire a warning.
    // A transport connects stopA → stopB, so the pair must be skipped.
    const items: FlagItem[] = [
      makeItem({
        id: "a",
        stopId: "stopA",
        date: "2026-07-02",
        startTime: "08:00",
        endTime: "09:00",
        lat: 48.860,
        lng: 2.337,
      }),
      makeItem({
        id: "b",
        stopId: "stopB",
        date: "2026-07-02",
        startTime: "09:30",
        endTime: "11:00",
        lat: 49.309,
        lng: 2.337,
      }),
    ];
    const connectingTransport: FlagTransport = makeTransport({
      id: "t1",
      fromStopId: "stopA",
      toStopId: "stopB",
      mode: "FLIGHT",
    });

    // With the connecting transport → no flag (transport handles the location change)
    expect(flagTightConnections(items, [connectingTransport], OPTS)).toHaveLength(0);

    // Without a connecting transport → warning (50 km apart, 30-min gap)
    expect(flagTightConnections(items, [], OPTS)).toHaveLength(1);
  });

  // ~1.5 km: A=(48.860,2.337), B=(48.8735,2.337) → 1.501 km → walk ≈ 20.02 min
  // ~30 km:  A=(48.860,2.337), B=(49.130,2.337)  → 30.02 km → walk ≫ 30 min → drive ≈ 33.78 min

  it("names the mode and offers to move the later Item, keeping its length", () => {
    // prev ends 12:00, next starts 12:10 → gap = 10 min; walk ≈ 20.02 min → 10 < 20.02 → warning
    const prev = makeItem({ id: "prev", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 });
    const next = makeItem({ id: "next", date: "2026-07-02", startTime: "12:10", endTime: "13:10", lat: 48.8735, lng: 2.337 });
    const flags = flagTightConnections([prev, next], [], OPTS);
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toMatch(/min walk/);
    // Computed from the fixture's haversine distance (~1.5011 km → walk ≈ 20.015 min) via
    // the helper's own formula: ceil((prevEnd + ceil(travel) + buffer) / 5) * 5.
    // prevEnd=720, ceil(travel)=21, buffer=15 → ceil(756/5)*5=760 → "12:40"; length=60 → "13:40".
    expect(flags[0].retime).toEqual({ itemId: "next", startTime: "12:40", endTime: "13:40" });
  });

  it("says drive when the distance is beyond walking at a Drive Stop, and trip where the hop's mode is public transport", () => {
    // ~30 km apart → walk ≫ 30 min → drive ≈ 33.78 min; gap = 30 min < 33.78 → warning
    const prev = makeItem({ id: "prev", stopId: "paris", date: "2026-07-02", startTime: "11:00", endTime: "12:00", lat: 48.860, lng: 2.337 });
    const next = makeItem({ id: "next", stopId: "paris", date: "2026-07-02", startTime: "12:30", endTime: "13:30", lat: 49.130, lng: 2.337 });
    const paris = makeStop({ id: "paris", arriveDate: "2026-07-01", departDate: "2026-07-03", localTravelMode: "DRIVE" });
    const flags = flagTightConnections([prev, next], [], { ...OPTS, travelStops: [paris] });
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toMatch(/~34 min drive \(estimated\)\.$/);
    // No Stop: the local mode is inferred as public transport, so the drive-speed estimate is only "a trip".
    expect(flagTightConnections([prev, next].map((i) => ({ ...i, stopId: null })), [], OPTS)[0].message).toMatch(/~34 min trip \(estimated\)\.$/);
  });

  it("offers no retime when the later Item is Booked", () => {
    const prev = makeItem({ id: "prev", date: "2026-07-02", startTime: "10:00", endTime: "12:00", lat: 48.860, lng: 2.337 });
    const next = makeItem({ id: "next", date: "2026-07-02", startTime: "12:10", endTime: "13:10", lat: 48.8735, lng: 2.337, bookingState: "BOOKED" });
    const flags = flagTightConnections([prev, next], [], OPTS);
    expect(flags).toHaveLength(1);
    expect(flags[0].retime).toBeUndefined();
  });

  it("offers no retime when the move would run past midnight", () => {
    // prev ends 22:50, next 23:00-23:45 → gap=10 < travel≈20.02 → warning;
    // new start would be 23:30, length 45 min → end 24:15 → past 23:59 → no retime
    const prev = makeItem({ id: "prev", date: "2026-07-02", startTime: "21:00", endTime: "22:50", lat: 48.860, lng: 2.337 });
    const next = makeItem({ id: "next", date: "2026-07-02", startTime: "23:00", endTime: "23:45", lat: 48.8735, lng: 2.337 });
    const flags = flagTightConnections([prev, next], [], OPTS);
    expect(flags).toHaveLength(1);
    expect(flags[0].retime).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Rules 10 and 12 read stored Travel times (Branch 3 Task 6)
// ---------------------------------------------------------------------------

describe("Travel times in the Flags", () => {
  const NOW = new Date("2026-11-01T00:00:00Z");
  const DAY = "2026-11-10";
  const OPTS = { windingFactor: 1.5, avgSpeedKph: 80 };
  const TEMPLE = { lat: 35.71477, lng: 139.79666 };
  const BAR = { lat: 35.7056, lng: 139.7967 };
  const SHRINE = { lat: 35.676, lng: 139.6993 };
  const ok = (minutes: number) => ({ status: "OK" as const, minutes, distanceM: 1000, polyline: null });
  const none = { status: "NONE" as const, minutes: null, distanceM: null, polyline: null };
  const tokyo = (mode: string | null) =>
    makeStop({ id: "tokyo", arriveDate: "2026-11-08", departDate: "2026-11-12", timezone: "Asia/Tokyo", lat: TEMPLE.lat, lng: TEMPLE.lng, localTravelMode: mode });
  const pair = (to: { lat: number; lng: number }, nextStart = "12:10") => [
    makeItem({ id: "a", title: "A", stopId: "tokyo", date: DAY, startTime: "10:00", endTime: "12:00", lat: TEMPLE.lat, lng: TEMPLE.lng }),
    makeItem({ id: "b", title: "B", stopId: "tokyo", date: DAY, startTime: nextStart, endTime: "13:10", lat: to.lat, lng: to.lng }),
  ];
  const keyOf = (mode: "WALK" | "DRIVE" | "TRANSIT", to: { lat: number; lng: number }, departure: Date | null = null) =>
    hopKeys(TEMPLE, to, mode === "WALK" ? "TRANSIT" : mode, departure, NOW).find((k) => k.startsWith(mode))!;
  const tight = (items: FlagItem[], stop: FlagStop, lookup: TravelLookup) =>
    flagTightConnections(items, [], { ...OPTS, lookup, travelStops: [stop] });

  describe("Rule 12", () => {
    it("uses a stored walk, unmarked, and retimes from it", () => {
      const lookup: TravelLookup = new Map([[keyOf("WALK", BAR), ok(18)]]);
      const [flag] = tight(pair(BAR), tokyo(null), lookup);
      expect(flag.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~18 min walk.`);
      expect(flag.retime).toEqual({ itemId: "b", startTime: "12:35", endTime: "13:35" });
    });

    it("uses a stored drive at a Stop whose Local travel mode is Drive", () => {
      const lookup: TravelLookup = new Map([[keyOf("DRIVE", SHRINE), ok(25)]]);
      const [flag] = tight(pair(SHRINE), tokyo("DRIVE"), lookup);
      expect(flag.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~25 min drive.`);
    });

    it("uses stored public transport, keyed on the earlier Item's end in the Stop's zone", () => {
      const departure = new Date(`${DAY}T12:00:00+09:00`);
      const lookup: TravelLookup = new Map([[keyOf("TRANSIT", SHRINE, departure), ok(31)]]);
      const [flag] = tight(pair(SHRINE), tokyo("TRANSIT"), lookup);
      expect(flag.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~31 min trip by public transport.`);
    });

    it("skips an Item whose coordinate is not a finite number, pairing its neighbours instead", () => {
      const items = [
        ...pair(BAR),
        makeItem({ id: "nan", stopId: "tokyo", date: DAY, startTime: "12:05", endTime: "12:08", lat: Number.NaN, lng: 139.79 }),
      ];
      const flags = tight(items, tokyo(null), new Map([[keyOf("WALK", BAR), ok(18)]]));
      expect(flags.map((f) => f.id)).toEqual(["tight-a-b"]);
    });

    it("keeps reading a stored public transport time after its departure has passed", () => {
      const departure = new Date(`${DAY}T12:00:00+09:00`);
      const afterwards = new Date("2026-11-11T00:00:00Z");
      const stop = tokyo("TRANSIT");
      const keys = planTravelKeys({ items: pair(SHRINE), stops: [stop], transports: [], home: null }, afterwards, { purpose: "read" });
      const transit = hopKeys(TEMPLE, SHRINE, "TRANSIT", departure, afterwards, "read")[0];
      expect(keys).toContain(transit);
      const [flag] = tight(pair(SHRINE), stop, new Map([[transit, ok(31)]]));
      expect(flag.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~31 min trip by public transport.`);
    });

    it("truncates long titles and names an untitled Item generically", () => {
      const long = "The Grand Tour of the Whole Imperial Palace Grounds";
      const items = pair(BAR).map((i, n) => (n === 0 ? { ...i, title: long } : { ...i, title: null }));
      const [flag] = tight(items, tokyo(null), new Map([[keyOf("WALK", BAR), ok(18)]]));
      expect(flag.message).toBe(`Tight on ${DAY} between The Grand Tour of the Whole Imperial Pa… and a thing to do: only 10 min, but it's a ~18 min walk.`);
    });

    it("names a Surprise by its masked title", () => {
      const items = pair(BAR).map((i, n) => (n === 1 ? { ...i, title: "Surprise" } : i));
      const [flag] = tight(items, tokyo(null), new Map([[keyOf("WALK", BAR), ok(18)]]));
      expect(flag.message).toContain("between A and Surprise:");
    });

    it("falls back to the estimate, marked, when the stored row is NONE", () => {
      const lookup: TravelLookup = new Map([[keyOf("DRIVE", SHRINE), none]]);
      const [flag] = tight(pair(SHRINE), tokyo("DRIVE"), lookup);
      expect(flag.message).toMatch(/but it's a ~\d+ min drive \(estimated\)\.$/);
    });

    it("calls an estimate at a Public-transport Stop a trip, not a drive, keeping its minutes", () => {
      const [flag] = tight(pair(SHRINE), tokyo("TRANSIT"), new Map());
      const [atDrive] = tight(pair(SHRINE), tokyo("DRIVE"), new Map());
      const minutes = atDrive.message.match(/~(\d+) min drive \(estimated\)\.$/)![1];
      expect(flag.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~${minutes} min trip (estimated).`);
    });

    it("falls back to the estimate, marked, when nothing is stored", () => {
      const [flag] = tight(pair(BAR), tokyo(null), new Map());
      expect(flag.message).toMatch(/but it's a ~\d+ min walk \(estimated\)\.$/);
      const close = tight(pair(BAR, "12:25"), tokyo(null), new Map());
      expect(close[0].message).toMatch(/^Cutting it close on \S+ between A and B: 25 min, and it's a ~\d+ min walk \(estimated\)\.$/);
    });

    it("a masked viewer's flag resolves the hop that steps over the hidden Surprise", () => {
      const items = [
        makeItem({ id: "temple", title: "A", stopId: "tokyo", date: DAY, startTime: "10:00", endTime: "12:00", lat: TEMPLE.lat, lng: TEMPLE.lng }),
        makeItem({ id: "surprise", stopId: "tokyo", date: DAY, startTime: "12:05", endTime: "12:08" }),
        makeItem({ id: "bar", title: "B", stopId: "tokyo", date: DAY, startTime: "12:10", endTime: "13:10", lat: BAR.lat, lng: BAR.lng }),
      ];
      const stop = tokyo(null);
      const keys = planTravelKeys({ items, stops: [stop], transports: [], home: null }, NOW);
      expect(keys).toContain(keyOf("WALK", BAR));
      const lookup: TravelLookup = new Map([...keys].map((k) => [k, ok(18)]));
      const flags = detectFlags({
        stops: [stop], transports: [], accommodations: [], items, tripStart: "2026-11-08", tripEnd: "2026-11-12",
        hiddenItemIds: ["surprise"], travel: lookup,
      });
      const flag = flags.find((f) => f.id === "tight-temple-bar");
      expect(flag?.message).toBe(`Tight on ${DAY} between A and B: only 10 min, but it's a ~18 min walk.`);
    });

    it("a Review's stored retime still matches the live Flag computed from the same lookup", () => {
      const lookup: TravelLookup = new Map([[keyOf("WALK", BAR), ok(18)]]);
      const [finding] = flagsToFindings(tight(pair(BAR), tokyo(null), lookup));
      const fix = finding.suggestedFix ?? null;
      expect(fix).toMatchObject({ kind: "item.times", itemId: "b", startTime: "12:35" });
      expect(offeredFix(fix, tight(pair(BAR), tokyo(null), lookup)[0])).toBe(fix);
      expect(offeredFix(fix, tight(pair(BAR), tokyo(null), new Map())[0])).toBeNull();
    });
  });

  describe("Rule 10", () => {
    const CHCH = { lat: -43.53, lng: 172.63 };
    const QT = { lat: -45.03, lng: 168.66 };
    const stop = (id: string, at: { lat: number; lng: number }, arriveDate: string) =>
      makeStop({ id, arriveDate, departDate: arriveDate, timezone: "Pacific/Auckland", lat: at.lat, lng: at.lng });
    const stops = [stop("a", CHCH, "2026-07-02"), stop("b", QT, "2026-07-03")];
    const leg = makeTransport({ id: "t1", mode: "CAR", fromStopId: "a", toStopId: "b" });
    const long = (lookup: TravelLookup, extra: Partial<Parameters<typeof flagLongDrivingDays>[2]> = {}, s = stops, t = [leg]) =>
      flagLongDrivingDays(s, t, { ...OPTS, lookup, ...extra });

    it("sums a stored drive, unmarked", () => {
      const flags = long(new Map([[driveKey(CHCH, QT), ok(420)]]));
      expect(flags).toHaveLength(1);
      expect(flags[0].message).toBe("Long driving day on 2026-07-03: ~7h behind the wheel. Check it's doable.");
      expect(long(new Map([[driveKey(CHCH, QT), ok(200)]]))).toEqual([]);
    });

    it("falls back to the estimate, marked, when the row is NONE or missing", () => {
      for (const lookup of [new Map([[driveKey(CHCH, QT), none]]), new Map()] as TravelLookup[]) {
        const [flag] = long(lookup);
        expect(flag.message).toMatch(/behind the wheel \(estimated\)\. Check it's doable\.$/);
      }
    });

    it("drives a Home-end leg from the Home point, on the destination's arrive date", () => {
      const fromHome = makeTransport({ id: "t0", mode: "CAR", depIsHome: true, toStopId: "b" });
      const lookup: TravelLookup = new Map([[driveKey(CHCH, QT), ok(360)]]);
      const flags = long(lookup, { home: CHCH }, [stops[1]], [fromHome]);
      expect(flags.map((f) => [f.date, f.message])).toEqual([
        ["2026-07-03", "Long driving day on 2026-07-03: ~6h behind the wheel. Check it's doable."],
      ]);
      expect(long(lookup, { home: null }, [stops[1]], [fromHome])).toEqual([]);
    });

    it("drives from a typed departure point, not the Stop", () => {
      const typed = { ...leg, depLat: -44, depLng: 170 };
      expect(long(new Map([[driveKey({ lat: -44, lng: 170 }, QT), ok(400)]]), {}, stops, [typed])[0].message).toBe(
        "Long driving day on 2026-07-03: ~6.7h behind the wheel. Check it's doable.",
      );
    });

    it("a long driving day counts a real Travel time shorter than the typed span", () => {
      const timed = { ...leg, depAt: "2026-12-09T19:00:00Z", arrAt: "2026-12-10T01:00:00Z" };
      expect(long(new Map([[driveKey(CHCH, QT), ok(290)]]), {}, stops, [timed]).filter((f) => f.id.startsWith("long-drive-"))).toEqual([]);
      expect(long(new Map(), {}, stops, [timed]).map((f) => [f.id, f.message])).toEqual([
        ["long-drive-2026-12-10", "Long driving day on 2026-12-10: ~6h behind the wheel. Check it's doable."],
      ]);
    });

    it("a long driving day still skips a timed drive with an unlocated end", () => {
      const unlocated = [stops[0], makeStop({ id: "b", arriveDate: "2026-07-03", departDate: "2026-07-03", timezone: "Pacific/Auckland" })];
      const timed = { ...leg, depAt: "2026-12-09T19:00:00Z", arrAt: "2026-12-10T01:00:00Z" };
      expect(long(new Map(), {}, unlocated, [timed])).toEqual([]);
    });
  });
});

describe("flagDrivesShorterThanTimes", () => {
  const BNE = { lat: -27.4698, lng: 153.0251 };
  const TWD = { lat: -28.1766, lng: 153.5414 };
  const STOPS: FlagStop[] = [
    makeStop({ id: "bne", name: "Brisbane", timezone: "Australia/Brisbane", ...BNE, arriveDate: "2026-12-01", departDate: "2026-12-05", sortOrder: 0 }),
    makeStop({ id: "twd", name: "Tweed Heads", timezone: "Australia/Sydney", ...TWD, arriveDate: "2026-12-05", departDate: "2026-12-08", sortOrder: 1 }),
  ];
  const OPTS = { windingFactor: 1.5, avgSpeedKph: 80 };
  const ok = (minutes: number) => ({ status: "OK" as const, minutes, distanceM: 95_000, polyline: null });
  const travel: TravelLookup = new Map([[driveKey(BNE, TWD), ok(72)]]);
  const drive = makeTransport({ id: "t1", mode: "CAR", fromStopId: "bne", toStopId: "twd", depAt: "2026-12-04T23:00:00Z", arrAt: "2026-12-05T00:00:00Z" });
  const flagsFor = (t: FlagTransport[], lookup: TravelLookup = travel) => flagDrivesShorterThanTimes(STOPS, t, { ...OPTS, lookup });

  it("flags a cross-zone drive whose times allow 60 minutes for a 72 minute road", () => {
    const flags = flagDrivesShorterThanTimes(STOPS, [drive], { windingFactor: 1.5, avgSpeedKph: 80, lookup: travel });
    expect(flags).toEqual([expect.objectContaining({
      id: "drive-short-t1", severity: "warning", targetType: "DAY", date: "2026-12-05",
      message: "Drive from Brisbane to Tweed Heads on 2026-12-05: your times allow 1h but the road takes about 1h 12m.",
      between: { from: "Brisbane", to: "Tweed Heads" },
    })]);
    expect(canMarkFine(flags[0])).toBe(true);
    expect(isTightFlag(flags[0])).toBe(false);
    expect(driveShortFlagTransport(flags[0].id)).toBe("t1");
    expect(driveShortFlagTransport("tight-a-b")).toBeNull();
  });

  it("flags a Walk whose times allow 10 minutes against a stored 20 minute walk", () => {
    const walk = makeTransport({ id: "w1", mode: "WALK", fromStopId: "bne", toStopId: "twd", depAt: "2026-12-04T23:00:00Z", arrAt: "2026-12-04T23:10:00Z" });
    const lookup: TravelLookup = new Map([[routeKey("WALK", BNE, TWD), { status: "OK" as const, minutes: 20, distanceM: 1500, polyline: null }]]);
    const flags = flagsFor([walk], lookup);
    expect(flags).toHaveLength(1);
    expect(flags[0].id).toBe("drive-short-w1");
    expect(flags[0].message).toMatch(/^Walk from Brisbane to Tweed Heads on /);
    expect(flags[0].message).toContain("the walk takes about 20m");
  });

  it("offers to set the arrival to departure plus the Travel time, labelled in the arrival zone", () => {
    expect(flagsFor([drive])[0].rearrive).toEqual({ transportId: "t1", arrAt: "2026-12-05T00:12:00.000Z", label: "Set arrival to 11:12" });
  });

  it("offers the same for a Walk", () => {
    const walk = makeTransport({ id: "w1", mode: "WALK", fromStopId: "bne", toStopId: "twd", depAt: "2026-12-04T23:00:00Z", arrAt: "2026-12-04T23:10:00Z" });
    const lookup: TravelLookup = new Map([[routeKey("WALK", BNE, TWD), { status: "OK" as const, minutes: 20, distanceM: 1500, polyline: null }]]);
    expect(flagsFor([walk], lookup)[0].rearrive).toEqual({ transportId: "w1", arrAt: "2026-12-04T23:20:00.000Z", label: "Set arrival to 10:20" });
  });

  it("never flags from the estimate", () => {
    expect(flagsFor([drive], new Map())).toEqual([]);
  });

  it("does not flag times that allow the road", () => {
    expect(flagsFor([{ ...drive, arrAt: "2026-12-05T00:15:00Z" }])).toEqual([]);
  });

  it("does not flag a drive with one time, a same-point drive, or a timed TRAIN", () => {
    expect(flagsFor([{ ...drive, arrAt: null }])).toEqual([]);
    expect(flagsFor([{ ...drive, depAt: null }])).toEqual([]);
    expect(flagsFor([{ ...drive, toStopId: "bne" }], new Map([[driveKey(BNE, BNE), ok(72)]]))).toEqual([]);
    expect(flagsFor([{ ...drive, mode: "TRAIN" }])).toEqual([]);
  });

  it("names a Home end and a place end", () => {
    const AIRPORT = { lat: -27.3842, lng: 153.1175 };
    const MULL = { lat: -28.5513, lng: 153.4995 };
    const home: HomeBase = { name: "Mullumbimby", ...MULL, countryCode: "AU" };
    const fromAirport = makeTransport({
      id: "t2", mode: "CAR", depPlace: "Brisbane Airport", depLat: AIRPORT.lat, depLng: AIRPORT.lng, depTimezone: "Australia/Brisbane",
      arrIsHome: true, depAt: "2026-12-04T23:00:00Z", arrAt: "2026-12-05T00:00:00Z",
    });
    const flags = flagDrivesShorterThanTimes(STOPS, [fromAirport], {
      ...OPTS, lookup: new Map([[driveKey(AIRPORT, MULL), ok(100)]]), home, homePoint: MULL, homeTimezone: "Australia/Sydney",
    });
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toMatch(/^Drive from Brisbane Airport to Mullumbimby on /);
    expect(flags[0].between).toEqual({ from: "Brisbane Airport", to: "Mullumbimby" });
  });

  it("dates a drive from a zoneless place to Home by Home's zone, as the Plan card does", () => {
    const PLACE = { lat: -27.3842, lng: 153.1175 };
    const MULL = { lat: -28.5513, lng: 153.4995 };
    const home: HomeBase = { name: "Mullumbimby", ...MULL, countryCode: "AU" };
    const toHome = makeTransport({
      id: "t3", mode: "CAR", depPlace: "Brisbane Airport", depLat: PLACE.lat, depLng: PLACE.lng,
      arrIsHome: true, depAt: "2026-12-20T20:30:00Z", arrAt: "2026-12-20T21:30:00Z",
    });
    const flags = flagDrivesShorterThanTimes(STOPS, [toHome], {
      ...OPTS, lookup: new Map([[driveKey(PLACE, MULL), ok(100)]]), home, homePoint: MULL, homeTimezone: "Australia/Brisbane",
    });
    expect(flags.map((f) => f.date)).toEqual(["2026-12-21"]);
  });

  it("dates a 23:30 departure in the departure Stop's zone, not the arrival's", () => {
    const late = { ...drive, depAt: "2026-12-05T13:30:00Z", arrAt: "2026-12-05T14:30:00Z" };
    expect(flagsFor([late]).map((f) => f.date)).toEqual(["2026-12-05"]);
  });

  it("does not flag times exactly the road time", () => {
    expect(flagsFor([{ ...drive, arrAt: "2026-12-05T00:12:00Z" }])).toEqual([]);
  });

  it("the fingerprint changes with either time and with a Travel time about 5 minutes longer, not with 1 minute", () => {
    const fp = (t: FlagTransport, minutes = 72) => flagsFor([t], new Map([[driveKey(BNE, TWD), ok(minutes)]]))[0].fingerprint;
    const base = fp(drive);
    expect(base).toBeDefined();
    expect(fp({ ...drive, depAt: "2026-12-04T22:59:00Z" })).not.toBe(base);
    expect(fp({ ...drive, arrAt: "2026-12-05T00:01:00Z" })).not.toBe(base);
    expect(fp(drive, 77)).not.toBe(base);
    expect(fp(drive, 71)).toBe(fp(drive, 72));
  });

  it("detectFlags hides the drive Flag from a viewer the Surprise Stop is hidden from", () => {
    const input = { stops: STOPS, transports: [drive], accommodations: [], items: [], tripStart: "2026-12-01", tripEnd: "2026-12-08", travel };
    const driveIds = (hiddenStopIds: string[]) =>
      detectFlags({ ...input, hiddenStopIds }).map((f) => f.id).filter((id) => id.startsWith("drive-short-"));
    expect(driveIds(["twd"])).toEqual([]);
    expect(driveIds([])).toEqual(["drive-short-t1"]);
  });
});

// ---------------------------------------------------------------------------
// Rule 11: Hard end date
// ---------------------------------------------------------------------------

describe("flagHardEndDate", () => {
  it("returns nothing when either date is missing", () => {
    expect(flagHardEndDate(null, "2026-07-10")).toEqual([]);
    expect(flagHardEndDate("2026-07-10", null)).toEqual([]);
  });

  it("warns when the projected end is past the hard end date", () => {
    const flags = flagHardEndDate("2026-07-17", "2026-07-15");
    expect(flags).toHaveLength(1);
    expect(flags[0].severity).toBe("warning");
    expect(flags[0].targetType).toBe("TRIP");
    expect(flags[0].id).toBe("hard-end-over");
    expect(flags[0].message).toContain("2 nights past");
  });

  it("info when within the approaching window (slack 0..2)", () => {
    expect(flagHardEndDate("2026-07-15", "2026-07-17")[0].severity).toBe("info");
    expect(flagHardEndDate("2026-07-15", "2026-07-15")[0].message).toContain("right on");
  });

  it("returns nothing with comfortable slack (> 2 nights)", () => {
    expect(flagHardEndDate("2026-07-15", "2026-07-25")).toEqual([]);
  });

  it("words the warning against the trip home when the return leg is the deadline (ADR 0068)", () => {
    const flags = flagHardEndDate("2026-07-11", { kind: "return-leg", date: "2026-07-09", mode: "FLIGHT", homeward: true });
    expect(flags).toHaveLength(1);
    expect(flags[0].id).toBe("hard-end-over");
    expect(flags[0].message).toBe("Your plan runs 2 nights past your flight home (Thu 9 Jul 2026).");
  });

  it("R7: a dated return leg is never 'approaching' — ending on or ahead of it is silent, only running past it warns", () => {
    expect(flagHardEndDate("2026-07-09", { kind: "return-leg", date: "2026-07-09", mode: "CAR", homeward: true })).toEqual([]);
    expect(flagHardEndDate("2026-07-08", { kind: "return-leg", date: "2026-07-09", mode: "TRAIN", homeward: true })).toEqual([]);
  });

  it("a hard-end deadline keeps the mode-free approaching wording (unchanged)", () => {
    expect(flagHardEndDate("2026-07-09", { kind: "hard-end", date: "2026-07-09" })[0].message)
      .toBe("Your plan ends right on your hard end date (2026-07-09).");
  });

  it("a hard-end deadline object reads exactly like the bare date", () => {
    expect(flagHardEndDate("2026-07-17", { kind: "hard-end", date: "2026-07-15" })).toEqual(flagHardEndDate("2026-07-17", "2026-07-15"));
  });
});

// ---------------------------------------------------------------------------
// Rule 13: Missing connection between consecutive stops
// ---------------------------------------------------------------------------

describe("flagMissingConnections", () => {
  it("flags consecutive scheduled stops with no transport between them", () => {
    const flags = flagMissingConnections([LONDON, PARIS], []); // LONDON sortOrder 0, PARIS 1
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ severity: "info", targetType: "TRANSPORT" });
    expect(flags[0].message).toMatch(/London.*Paris|Paris.*London/);
  });
  it("does not flag when a transport links them (either direction)", () => {
    const t = makeTransport({ id: "t1", fromStopId: "london", toStopId: "paris" });
    expect(flagMissingConnections([LONDON, PARIS], [t])).toHaveLength(0);
  });
  it("a journey between two Stops split by a layover is not a missing connection", () => {
    const legs = [
      makeTransport({ id: "t1", fromStopId: "london", depPlace: "London Heathrow (LHR)", arrPlace: "Bangkok (BKK)", depAt: "2026-07-01T08:00:00.000Z", arrAt: "2026-07-01T20:00:00.000Z", depIsHome: false, arrIsHome: false }),
      makeTransport({ id: "t2", toStopId: "paris", depPlace: "Bangkok (BKK)", arrPlace: "Paris CDG (CDG)", depAt: new Date("2026-07-01T22:35:00Z"), arrAt: new Date("2026-07-02T06:00:00Z"), depIsHome: false, arrIsHome: false }),
    ];
    expect(flagMissingConnections([LONDON, PARIS], legs)).toEqual([]);
  });
  it("a single Transport to a place with nothing onward still leaves the Stops unlinked", () => {
    const t = makeTransport({ id: "t1", fromStopId: "london", depPlace: "London Heathrow (LHR)", arrPlace: "Bangkok (BKK)", depAt: new Date("2026-07-01T08:00:00Z"), arrAt: new Date("2026-07-01T20:00:00Z") });
    expect(flagMissingConnections([LONDON, PARIS], [t]).map((f) => f.id)).toEqual(["missing-connection-london-paris"]);
  });
});

// ---------------------------------------------------------------------------
// Rule 15: Missing home connections
// ---------------------------------------------------------------------------

const home = { name: "Sydney", lat: -33.8, lng: 151.2, countryCode: "au" };
const homelessStops = [
  { id: "s1", name: "Paris", sortOrder: 0 },
  { id: "s2", name: "Rome", sortOrder: 1 },
];

describe("flagMissingHomeConnection", () => {
  it("flags a missing outbound and (round trip) return leg", () => {
    const flags = flagMissingHomeConnection(homelessStops, [], home, true);
    expect(flags.map((f) => f.id)).toEqual(["missing-home-outbound", "missing-home-return"]);
    expect(flags[0].message).toContain("Sydney");
    expect(flags[0].message).toContain("Paris");
  });
  it("omits the return flag when not a round trip", () => {
    const flags = flagMissingHomeConnection(homelessStops, [], home, false);
    expect(flags.map((f) => f.id)).toEqual(["missing-home-outbound"]);
  });
  it("is silent when both legs exist", () => {
    const transports = [
      { id: "t1", mode: "FLIGHT", depIsHome: true, toStopId: "s1", arrIsHome: false, fromStopId: null },
      { id: "t2", mode: "FLIGHT", arrIsHome: true, fromStopId: "s2", depIsHome: false, toStopId: null },
    ];
    expect(flagMissingHomeConnection(homelessStops, transports, home, true)).toEqual([]);
  });
  it("is silent with no home base or no stops", () => {
    expect(flagMissingHomeConnection(homelessStops, [], null, true)).toEqual([]);
    expect(flagMissingHomeConnection([], [], home, true)).toEqual([]);
  });
  it("uses override first/last stop when provided, ignoring the stops array order", () => {
    // The stops array has Paris (sortOrder 0) as first and Rome (sortOrder 1) as last.
    // We override with a rough stop that is actually the global first/last —
    // simulating a trip where a rough stop precedes/follows the dated stops.
    const roughFirst = { id: "rough-first", name: "Zurich" };
    const roughLast = { id: "rough-last", name: "Amsterdam" };
    const flags = flagMissingHomeConnection(
      homelessStops, // dated stops only: Paris, Rome
      [],
      home,
      true,
      { firstStop: roughFirst, lastStop: roughLast },
    );
    expect(flags.map((f) => f.id)).toEqual(["missing-home-outbound", "missing-home-return"]);
    expect(flags[0].message).toContain("Zurich");
    expect(flags[1].message).toContain("Amsterdam");
  });
  it("a return leg landing at a free-text place (not the Home base's name) still counts — no missing-return Flag", () => {
    const last = homelessStops[homelessStops.length - 1];
    const first = homelessStops[0];
    const transports = [
      { id: "t1", mode: "FLIGHT", depIsHome: false, arrIsHome: false, fromStopId: null, toStopId: first.id },
      { id: "t2", mode: "FLIGHT", depIsHome: false, arrIsHome: false, fromStopId: last.id, toStopId: null },
    ];
    expect(flagMissingHomeConnection(homelessStops, transports, home, true)).toEqual([]);
  });
  it("a journey home in two legs (to a place, then Home) is a return leg like a one-leg return — no missing-return Flag", () => {
    const transports = [
      { id: "t1", mode: "FLIGHT", depIsHome: true, arrIsHome: false, fromStopId: null, toStopId: "s1" },
      { id: "t2", mode: "FLIGHT", depIsHome: false, arrIsHome: false, fromStopId: "s2", toStopId: null, arrPlace: "Doha (DOH)" },
      { id: "t3", mode: "FLIGHT", depIsHome: false, arrIsHome: true, fromStopId: null, toStopId: null, depPlace: "Doha (DOH)" },
    ];
    expect(flagMissingHomeConnection(homelessStops, transports, home, true)).toEqual([]);
  });
  it("detectFlags passes homeFirstStop/homeLastStop through to flagMissingHomeConnection", () => {
    // A trip with one dated stop (Paris) but homeFirstStop/homeLastStop pointing
    // to a rough stop (Zurich / Amsterdam). The flag messages must name the overrides.
    const datedStop: FlagStop = makeStop({
      id: "paris",
      name: "Paris",
      arriveDate: "2026-07-06",
      departDate: "2026-07-10",
      sortOrder: 1, // sortOrder 1 — NOT the global first
    });
    const flags = detectFlags({ travel: new Map(),
      stops: [datedStop],
      transports: [],
      accommodations: [makeAccom({ id: "a1", stopId: "paris", checkIn: "2026-07-06", checkOut: "2026-07-10" })],
      items: [
        makeItem({ id: "i1", date: "2026-07-06" }),
        makeItem({ id: "i2", date: "2026-07-07" }),
        makeItem({ id: "i3", date: "2026-07-08" }),
        makeItem({ id: "i4", date: "2026-07-09" }),
      ],
      tripStart: "2026-07-06",
      tripEnd: "2026-07-10",
      home,
      roundTrip: true,
      homeFirstStop: { id: "rough-1", name: "Zurich" },
      homeLastStop: { id: "rough-2", name: "Amsterdam" },
    });
    const outbound = flags.find((f) => f.id === "missing-home-outbound");
    const ret = flags.find((f) => f.id === "missing-home-return");
    expect(outbound?.message).toContain("Zurich");
    expect(ret?.message).toContain("Amsterdam");
  });
});

describe("missing-home Flag where the journey stops short (spec 2026-12-02 J2)", () => {
  const OOL = "Gold Coast Airport (OOL)";
  const BNE = "Brisbane Airport (BNE)";
  const point = (name: string) => ({ name, placeId: null, lat: -28.16, lng: 153.5, countryCode: "au", timezone: "Australia/Brisbane" });
  const readyOut: ReadyLeg = {
    direction: "out", mode: "CAR", point: point(OOL), depAt: "2026-12-04T05:19:00.000Z", arrAt: "2026-12-04T05:50:00.000Z", minutes: 31, estimated: false,
  };
  const readyHome: ReadyLeg = {
    direction: "home", mode: "CAR", point: point(BNE), depAt: "2026-12-29T05:55:00.000Z", arrAt: "2026-12-29T06:35:00.000Z", minutes: 40, estimated: false,
  };
  const oolFlight: FlagTransport = {
    id: "va83", mode: "FLIGHT", depPlace: OOL, toStopId: "s1", depAt: new Date("2026-12-04T07:50:00Z"), depCountryCode: "au", arrCountryCode: "id",
  };
  const driveToOol: FlagTransport = { id: "drive", mode: "CAR", depIsHome: true, arrPlace: OOL, arrAt: new Date("2026-12-04T05:00:00Z") };
  const toDoha: FlagTransport = { id: "r", mode: "FLIGHT", fromStopId: "s2", arrPlace: "Doha", arrAt: new Date("2026-12-28T20:00:00Z") };
  const toBne: FlagTransport = {
    id: "q", mode: "FLIGHT", depPlace: "Doha", arrPlace: BNE, depAt: "2026-12-28T23:00:00Z", arrAt: "2026-12-29T05:10:00Z",
  };

  it("names the airport the journey out stops at and carries its ready leg", () => {
    const flags = flagMissingHomeConnection(homelessStops, [oolFlight], home, false, undefined, { out: readyOut, home: null });
    expect(flags).toEqual([{
      id: "missing-home-outbound", severity: "info", message: "How are you getting to OOL?", targetType: "TRANSPORT",
      connection: { from: "home", to: "s1" }, shortfall: { direction: "out", pointName: OOL }, readyLeg: readyOut,
    }]);
  });

  it("is silent when a drive from Home reaches the flight's airport", () => {
    expect(flagMissingHomeConnection(homelessStops, [driveToOol, oolFlight], home, false, undefined, { out: readyOut, home: null })).toEqual([]);
  });

  it("still names the gap with no ready leg when none could be built", () => {
    const [flag] = flagMissingHomeConnection(homelessStops, [oolFlight], home, false);
    expect(flag.message).toBe("How are you getting to OOL?");
    expect(flag.readyLeg).toBeUndefined();
    expect(flag.shortfall).toEqual({ direction: "out", pointName: OOL });
    expect(flag.connection).toEqual({ from: "home", to: "s1" });
  });

  it("names the airport the journey home stops at, keeping the return Flag's id", () => {
    const flags = flagMissingHomeConnection(homelessStops, [driveToOol, oolFlight, toDoha, toBne], home, true, undefined, { out: null, home: readyHome });
    expect(flags).toEqual([{
      id: "missing-home-return", severity: "info", message: "How are you getting home from BNE?", targetType: "TRANSPORT",
      connection: { from: "s2", to: "home" }, shortfall: { direction: "home", pointName: BNE }, readyLeg: readyHome,
    }]);
  });

  it("keeps today's wording, and no ready leg, when there is no leg at all", () => {
    const flags = flagMissingHomeConnection(homelessStops, [], home, true, undefined, { out: readyOut, home: readyHome });
    expect(flags.map((f) => f.message)).toEqual(["No transport booked from Sydney to Paris.", "No transport booked from Rome back to Sydney."]);
    expect(flags.every((f) => f.readyLeg === undefined && f.shortfall === undefined)).toBe(true);
  });

  it("detectFlags passes the ready legs through", () => {
    const flags = detectFlags({
      travel: new Map(), stops: [makeStop({ id: "s1", name: "Paris", arriveDate: "2026-12-04", departDate: "2026-12-10" })], transports: [oolFlight], accommodations: [], items: [],
      tripStart: "2026-12-04", tripEnd: "2026-12-10", home, roundTrip: false,
      homeFirstStop: { id: "s1", name: "Paris" }, homeLastStop: { id: "s2", name: "Rome" },
      readyLegs: { out: readyOut, home: null },
    });
    expect(flags.find((f) => f.id === "missing-home-outbound")?.readyLeg).toEqual(readyOut);
  });
});

describe("Flag deep-link fields (spec 2026-10-06 §F)", () => {
  it("a missing connection carries the two Stops it would join", () => {
    expect(flagMissingConnections([LONDON, PARIS], [])[0].connection).toEqual({ from: LONDON.id, to: PARIS.id });
  });
  it("a missing home leg carries 'home' as its Home-base end", () => {
    const flags = flagMissingHomeConnection(homelessStops, [], home, true);
    expect(flags[0].connection).toEqual({ from: "home", to: "s1" });
    expect(flags[1].connection).toEqual({ from: "s2", to: "home" });
  });
});

describe("flagReturnLegAfterHardEnd", () => {
  it("warns when the return leg lands after the hard end date", () => {
    const transports = [{ id: "ret", mode: "FLIGHT", arrIsHome: true, fromStopId: "s2", toStopId: null, arrAt: new Date("2026-07-13T06:00:00Z") }];
    const flags = flagReturnLegAfterHardEnd(transports, "2026-07-12", "s2");
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ id: "return-after-hard-end", severity: "warning" });
  });
  it("is silent when the return lands on/before the hard end date", () => {
    const transports = [{ id: "ret", mode: "FLIGHT", arrIsHome: true, fromStopId: "s2", toStopId: null, arrAt: new Date("2026-07-12T06:00:00Z") }];
    expect(flagReturnLegAfterHardEnd(transports, "2026-07-12", "s2")).toEqual([]);
  });
  it("a free-text return leg (not home-flagged) past the hard end date still raises the flag (ADR 0032 amendment)", () => {
    const transports = [{ id: "ret", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: false, arrAt: new Date("2026-07-13T06:00:00Z") }];
    const flags = flagReturnLegAfterHardEnd(transports, "2026-07-12", "s2");
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ id: "return-after-hard-end", severity: "warning" });
  });

  it("lands a free-text return leg with its own zone on that zone's calendar date, not the UTC one", () => {
    // 2027-01-07T22:30:00Z is 2027-01-07 UTC but 2027-01-08 in Asia/Tokyo.
    const transports = [{ id: "ret", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: false, arrTimezone: "Asia/Tokyo", arrAt: new Date("2027-01-07T22:30:00Z") }];
    expect(flagReturnLegAfterHardEnd(transports, "2027-01-07", "s2")).toHaveLength(1);
    expect(flagReturnLegAfterHardEnd([{ ...transports[0], arrTimezone: null }], "2027-01-07", "s2")).toEqual([]);
  });

  it("lands an arrIsHome leg on its homeTimezone calendar date, not the UTC one (spec 2026-10-14)", () => {
    // 2027-01-07T22:30:00Z is 2027-01-07 UTC but 2027-01-08 in Australia/Brisbane.
    const transports = [{ id: "ret", mode: "FLIGHT", arrIsHome: true, fromStopId: "s2", toStopId: null, arrAt: new Date("2027-01-07T22:30:00Z") }];
    // Silent against the UTC date (on/before the hard end) when homeTimezone is omitted.
    expect(flagReturnLegAfterHardEnd(transports, "2027-01-07", "s2")).toEqual([]);
    // The Brisbane calendar date (2027-01-08) is after the hard end date, so it warns.
    const flags = flagReturnLegAfterHardEnd(transports, "2027-01-07", "s2", "Australia/Brisbane");
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ id: "return-after-hard-end", severity: "warning", message: expect.stringContaining("2027-01-08") });
  });
});

describe("flagReturnLegAfterHardEnd — a journey home in two legs", () => {
  const journey = (homeArrAt: string) => [
    { id: "r1", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: false, depPlace: "Rome (FCO)", arrPlace: "Doha (DOH)", arrAt: new Date("2027-01-07T13:05:00Z") },
    { id: "r2", mode: "FLIGHT", fromStopId: null, toStopId: null, arrIsHome: true, depPlace: "Doha (DOH)", arrPlace: "Brisbane (BNE)", depAt: new Date("2027-01-07T17:25:00Z"), arrAt: new Date(homeArrAt) },
  ];
  it("reads the landing of the last leg, at Home, not the arrival at the layover", () => {
    const flags = flagReturnLegAfterHardEnd(journey("2027-01-08T07:30:00Z"), "2027-01-07", "s2", "Australia/Brisbane");
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ id: "return-after-hard-end", message: expect.stringContaining("2027-01-08") });
  });
  it("is silent when the last leg lands on the hard end date, like a one-leg return", () => {
    expect(flagReturnLegAfterHardEnd(journey("2027-01-07T20:30:00Z"), "2027-01-08", "s2", "Australia/Brisbane")).toEqual([]);
  });
});

describe("detectFlags — the Trip's deadline (ADR 0068)", () => {
  const stops = [{ ...LONDON, sortOrder: 0 }, { ...PARIS, sortOrder: 1 }];
  // Departs Paris on the 9th; lands after the stored hard end date (the 20th).
  const ret = makeTransport({
    id: "ret", fromStopId: "paris", toStopId: null, arrIsHome: true,
    depAt: new Date("2026-07-09T10:00:00Z"), arrAt: new Date("2026-07-21T06:00:00Z"),
  });
  const base = {
    stops, transports: [ret], accommodations: [], items: [],
    tripStart: "2026-07-01", tripEnd: "2026-07-10",
    projectedEnd: "2026-07-10", hardEndDate: "2026-07-20",
  };
  const ids = (flags: { id: string }[]) => flags.map((f) => f.id);

  it("checks the projected end against the return leg and silences return-after-hard-end", () => {
    const flags = detectFlags({ travel: new Map(), ...base, deadline: { kind: "return-leg", date: "2026-07-09", mode: "FLIGHT", homeward: true } });
    expect(ids(flags)).toContain("hard-end-over");
    expect(flags.find((f) => f.id === "hard-end-over")!.message).toContain("past your flight home");
    expect(ids(flags)).not.toContain("return-after-hard-end");
  });

  it("without a deadline input it falls back to the hard end date (legacy callers)", () => {
    const flags = detectFlags({ travel: new Map(), ...base });
    expect(ids(flags)).not.toContain("hard-end-over");
    expect(ids(flags)).not.toContain("hard-end-approaching");
    expect(ids(flags)).toContain("return-after-hard-end");
  });

  it("a hard-end deadline keeps return-after-hard-end live", () => {
    const flags = detectFlags({ travel: new Map(), ...base, deadline: { kind: "hard-end", date: "2026-07-20" } });
    expect(ids(flags)).toContain("return-after-hard-end");
  });

  it("an explicit null deadline means no deadline flags at all", () => {
    const flags = detectFlags({ travel: new Map(), ...base, deadline: null });
    expect(ids(flags)).not.toContain("hard-end-over");
    expect(ids(flags)).not.toContain("hard-end-approaching");
  });
});

// ---------------------------------------------------------------------------
// Rule 14: Accommodation coverage gap
// ---------------------------------------------------------------------------

describe("flagAccommodationCoverageGaps", () => {
  const stop = { ...LONDON, arriveDate: "2026-07-01", departDate: "2026-07-05" }; // 4 nights: 1,2,3,4
  it("flags nights not covered when the stop HAS some accommodation", () => {
    const accom = makeAccom({ id: "h1", stopId: "london", checkIn: "2026-07-01", checkOut: "2026-07-04" }); // covers nights 1-3
    const flags = flagAccommodationCoverageGaps([stop], [accom]);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ severity: "warning", targetType: "STOP", targetId: "london" });
    expect(flags[0].message).toMatch(/1 night/);
  });
  it("does not flag full coverage", () => {
    const accom = makeAccom({ id: "h1", stopId: "london", checkIn: "2026-07-01", checkOut: "2026-07-05" });
    expect(flagAccommodationCoverageGaps([stop], [accom])).toHaveLength(0);
  });
  it("ignores stops with zero accommodation (handled by flagStopsWithoutAccommodation)", () => {
    expect(flagAccommodationCoverageGaps([stop], [])).toHaveLength(0);
  });
});

describe("detectFlags — nothing wholly past (spec 2026-12-16 R1)", () => {
  it("returns nothing once today is after the Trip's end", () => {
    const base = {
      travel: new Map() as TravelLookup,
      stops: [makeStop({ id: "paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-11", sortOrder: 0 })],
      transports: [],
      accommodations: [],
      items: [],
      tripStart: "2026-12-10",
      tripEnd: "2026-12-12",
      roughStopCount: 2,
    };
    expect(detectFlags(base).length).toBeGreaterThan(2);
    expect(detectFlags({ ...base, today: "2026-12-13" })).toEqual([]);
  });

  describe("coverage gap on a Stop still being stayed at", () => {
    const stay = makeStop({ id: "rome", name: "Rome", arriveDate: "2026-12-14", departDate: "2026-12-18", sortOrder: 0 });
    const input = (accommodations: FlagAccommodation[], today?: string) => ({
      travel: new Map() as TravelLookup,
      stops: [stay],
      transports: [],
      accommodations,
      items: [],
      tripStart: "2026-12-14",
      tripEnd: "2026-12-18",
      today,
    });
    const gapOf = (flags: ReturnType<typeof detectFlags>) => flags.find((f) => f.id === "accom-gap-rome");

    it("counts only the nights from today on, and is not raised when none are left uncovered", () => {
      const lateNights = [makeAccom({ id: "a", stopId: "rome", checkIn: "2026-12-16", checkOut: "2026-12-18" })];
      expect(gapOf(detectFlags(input(lateNights)))).toBeDefined();
      expect(gapOf(detectFlags(input(lateNights, "2026-12-16")))).toBeUndefined();
    });

    it("still raises it for the uncovered nights ahead, counting only those", () => {
      const earlyNights = [makeAccom({ id: "a", stopId: "rome", checkIn: "2026-12-14", checkOut: "2026-12-16" })];
      const flag = gapOf(detectFlags(input(earlyNights, "2026-12-16")));
      expect(flag?.message).toContain("2 nights");
      const middleNight = [makeAccom({ id: "a", stopId: "rome", checkIn: "2026-12-16", checkOut: "2026-12-17" })];
      expect(gapOf(detectFlags(input(middleNight)))?.message).toContain("3 nights");
      expect(gapOf(detectFlags(input(middleNight, "2026-12-16")))?.message).toContain("1 night ");
    });
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md Surprise, ADR 0051): hidden Stops raise nothing about their inside
// ---------------------------------------------------------------------------

describe("detectFlags — hiddenStopIds (Surprise)", () => {
  const paris = makeStop({ id: "paris", name: "Paris", arriveDate: "2026-07-01", departDate: "2026-07-04", sortOrder: 0 });
  const rome = makeStop({ id: "rome", name: "Rome", arriveDate: "2026-07-04", departDate: "2026-07-07", sortOrder: 1 });
  const base = {
    stops: [paris, rome],
    transports: [],
    accommodations: [],
    items: [],
    tripStart: "2026-07-01",
    tripEnd: "2026-07-08",
  };

  it("a hidden Stop with no accommodation raises nothing; a visible one still does", () => {
    const ids = detectFlags({ travel: new Map(), ...base, hiddenStopIds: ["paris"] }).map((f) => f.id);
    expect(ids).not.toContain("stop-no-accom-paris");
    expect(ids).toContain("stop-no-accom-rome");
    // Without the input, both fire as before.
    const all = detectFlags({ travel: new Map(), ...base }).map((f) => f.id);
    expect(all).toEqual(expect.arrayContaining(["stop-no-accom-paris", "stop-no-accom-rome"]));
  });

  it("no coverage-gap Flag for a hidden Stop", () => {
    const accommodations = [
      makeAccom({ id: "a1", stopId: "paris", checkIn: "2026-07-01", checkOut: "2026-07-02" }),
      makeAccom({ id: "a2", stopId: "rome", checkIn: "2026-07-04", checkOut: "2026-07-05" }),
    ];
    const ids = detectFlags({ travel: new Map(), ...base, accommodations, hiddenStopIds: ["paris"] }).map((f) => f.id);
    expect(ids).not.toContain("accom-gap-paris");
    expect(ids).toContain("accom-gap-rome");
  });

  it("no empty-day, overlap, packed, spread or tight Flag on a hidden Stop's days; other days still flag", () => {
    const timed = (id: string, date: string, start: string, end: string, lat = 0, lng = 0) =>
      makeItem({ id, date, startTime: start, endTime: end, lat, lng });
    const items = [
      // 2026-07-02 (Paris, hidden): overlapping, packed and spread
      ...Array.from({ length: 7 }, (_, i) => timed(`p${i}`, "2026-07-02", "10:00", "11:00", i, i)),
      // 2026-07-06 (Rome, visible): the same
      ...Array.from({ length: 7 }, (_, i) => timed(`r${i}`, "2026-07-06", "10:00", "11:00", i, i)),
    ];
    const flags = detectFlags({ travel: new Map(), ...base, items, hiddenStopIds: ["paris"] });
    const hiddenDays = flags.filter((f) => f.date && f.date >= "2026-07-01" && f.date <= "2026-07-04");
    expect(hiddenDays).toEqual([]);
    const ids = flags.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["item-overlap-2026-07-06", "packed-day-2026-07-06", "spread-day-2026-07-06", "empty-day-2026-07-08"]));
  });
});

describe("flagClosedVenue", () => {
  const item = (over: Partial<FlagItem>): FlagItem => ({ id: "i1", title: "Trattoria", date: "2026-03-05", ...over });

  it("warns that a scheduled venue closed for good", () => {
    expect(flagClosedVenue([item({ businessStatus: "CLOSED_PERMANENTLY" })])).toEqual([
      expect.objectContaining({
        id: "item-closed-for-good-i1",
        severity: "warning",
        message: "Trattoria has closed for good. Find a replacement.",
        targetType: "ITEM",
        targetId: "i1",
      }),
    ]);
  });

  it("says a temporarily closed venue was closed when last checked, with both date labels", () => {
    const [flag] = flagClosedVenue([item({ businessStatus: "CLOSED_TEMPORARILY", statusCheckedAt: new Date("2026-02-10T23:30:00Z") })]);
    expect(flag).toMatchObject({
      id: "item-closed-temporarily-i1",
      severity: "info",
      message: `Trattoria was temporarily closed when last checked on ${formatDayLabel("2026-02-10")}. Check it reopens before ${formatDayLabel("2026-03-05")}.`,
    });
  });

  it("drops the date when it was never checked", () => {
    const [flag] = flagClosedVenue([item({ businessStatus: "CLOSED_TEMPORARILY", statusCheckedAt: null, title: null })]);
    expect(flag.message).toBe(`This thing to do was temporarily closed when last checked. Check it reopens before ${formatDayLabel("2026-03-05")}.`);
  });

  it("is silent for OPERATIONAL, a null status or an unscheduled Item", () => {
    expect(flagClosedVenue([
      item({ businessStatus: "OPERATIONAL" }),
      item({ id: "i2", businessStatus: null }),
      item({ id: "i3", businessStatus: "CLOSED_PERMANENTLY", date: null }),
    ])).toEqual([]);
  });

  it("detectFlags drops it for a hidden Item", () => {
    const closed = item({ businessStatus: "CLOSED_PERMANENTLY", stopId: "s1" });
    const base = { stops: [], transports: [], accommodations: [], items: [closed], tripStart: "2026-03-01", tripEnd: "2026-03-10", today: "2026-03-01", travel: new Map() };
    expect(detectFlags(base).map((f) => f.id)).toContain("item-closed-for-good-i1");
    expect(detectFlags({ ...base, hiddenItemIds: ["i1"] }).map((f) => f.id)).not.toContain("item-closed-for-good-i1");
  });
});
