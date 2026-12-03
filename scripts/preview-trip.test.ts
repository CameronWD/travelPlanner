import { describe, expect, it } from "vitest";
import { assertLocalDb, assertTargetGuards, buildPreviewPlan, parseSnapshot, serializeSnapshot, type SourceSnapshot } from "./preview-trip";

const when = (iso: string) => new Date(iso);

function fixture(): SourceSnapshot {
  const trip = {
    id: "trip1", name: "Europe", startDate: "2026-12-20", endDate: null, hardEndDate: null, roughMonth: null,
    homeCurrency: "AUD", homeTimezone: "Australia/Sydney", chaptersEnabled: false, whatsAroundEnabled: false,
    packingListsOpen: false, roundTrip: true, drivingWindingFactor: 1.3, drivingAvgSpeedKph: 80,
    deletedAt: null, createdAt: when("2026-01-01T00:00:00Z"), updatedAt: when("2026-01-02T00:00:00Z"),
  };
  const stop = {
    id: "stop1", tripId: "trip1", forkId: null, name: "Paris", country: "France", countryCode: "FR", region: null,
    placeId: null, lat: 48.85, lng: 2.35, timezone: "Europe/Paris", arriveDate: "2026-12-20", departDate: "2026-12-23",
    nights: 3, sortOrder: 0, pinned: false, chapterId: null, chapterSortOrder: 0, notes: null, localTravelMode: null,
    surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null,
    createdAt: when("2026-01-01T00:00:00Z"), updatedAt: when("2026-01-01T00:00:00Z"),
  };
  const surpriseOutside = {
    id: "stop2", name: "Somewhere", country: "Italy", countryCode: "IT", region: null, placeId: null,
    lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-12-23", departDate: "2026-12-26", nights: 3,
    sortOrder: 1, pinned: false, chapterId: null, chapterSortOrder: 0,
    surprisePlannerId: "u1", surpriseForIds: "u2", surpriseRevealedAt: null,
  };
  const transport = {
    id: "tr1", tripId: "trip1", forkId: null, mode: "FLIGHT", fromStopId: null, toStopId: "stop1", anchorStopId: null,
    depAt: when("2026-12-19T22:30:00Z"), arrAt: when("2026-12-20T07:10:00Z"), bookBy: null, sortOrder: 0,
    createdAt: when("2026-01-01T00:00:00Z"), updatedAt: when("2026-01-01T00:00:00Z"),
  };
  const cost = {
    id: "c1", tripId: "trip1", forkId: null, ownerType: "OTHER", ownerId: null, costMinor: 123456, currency: "EUR", rateToHome: 1.6,
    paidAt: when("2026-02-01T10:00:00Z"), refundedAt: null, dueDate: null,
    createdAt: when("2026-01-01T00:00:00Z"), updatedAt: when("2026-01-01T00:00:00Z"),
  };
  return {
    trip, chapters: [], stops: [stop], surpriseStops: [surpriseOutside], transports: [transport], accommodations: [],
    items: [], dayTitles: [], hopModes: [], costs: [cost], checklistItems: [], exchangeRates: [],
  } as unknown as SourceSnapshot;
}

describe("snapshot round trip", () => {
  it("revives Dates and keeps nulls", () => {
    const s = fixture();
    expect(parseSnapshot(serializeSnapshot(s))).toEqual(s);
  });
});

describe("assertLocalDb", () => {
  it("accepts local hosts", () => {
    expect(() => assertLocalDb("postgresql://u:p@host.docker.internal:5432/trip")).not.toThrow();
    expect(() => assertLocalDb("postgresql://u:p@localhost:5432/trip")).not.toThrow();
    expect(() => assertLocalDb("postgresql://u:p@127.0.0.1:5432/trip")).not.toThrow();
  });
  it("refuses anything else", () => {
    expect(() => assertLocalDb("postgresql://u:p@ep-x.aws.neon.tech/trip")).toThrow();
    expect(() => assertLocalDb(undefined)).toThrow();
  });
});

describe("buildPreviewPlan unshifted", () => {
  it("keeps every Stop's arriveDate", () => {
    const s = fixture();
    const plan = buildPreviewPlan(parseSnapshot(serializeSnapshot(s)), { newTripId: "n", ownerId: "o", name: "x", shiftDays: 0 });
    const want = [...s.stops, ...s.surpriseStops].map((x) => x.arriveDate).sort();
    expect(plan.stops.map((x) => x.arriveDate).sort()).toEqual(want);
    expect(plan.trip.startDate).toBe(s.trip.startDate);
  });
});

describe("assertTargetGuards", () => {
  const local = "postgresql://u:p@localhost:5432/db";
  const remote = "postgresql://u:p@db.example.com:5432/db";
  it("refuses a remote db without --prod", () => {
    expect(() => assertTargetGuards({ prod: false, write: false }, { DATABASE_URL: remote })).toThrow(/not a local database/);
  });
  it("refuses r2 storage without --prod", () => {
    expect(() => assertTargetGuards({ prod: false, write: false }, { DATABASE_URL: local, STORAGE_DRIVER: "r2" })).toThrow(/not local storage/);
  });
  it("passes a local db with unset storage driver without --prod", () => {
    expect(() => assertTargetGuards({ prod: false, write: true }, { DATABASE_URL: local })).not.toThrow();
  });
  it("refuses --prod against a local db", () => {
    expect(() => assertTargetGuards({ prod: true, write: false }, { DATABASE_URL: local, STORAGE_DRIVER: "r2" })).toThrow(/db host is localhost/);
  });
  it("refuses --prod --write without r2/s3 but allows a prod read", () => {
    expect(() => assertTargetGuards({ prod: true, write: true }, { DATABASE_URL: remote })).toThrow(/not r2\/s3/);
    expect(() => assertTargetGuards({ prod: true, write: false }, { DATABASE_URL: remote })).not.toThrow();
  });
});
