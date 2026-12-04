import { describe, it, expect } from "vitest";
import { departureTitle, firstDeparture } from "./first-departure";
import type { ShareTransportRow } from "./share-leg";

type Row = ShareTransportRow & { id: string };

const leg = (id: string, over: Partial<Row>): Row => ({
  id,
  mode: "FLIGHT",
  depPlace: null,
  arrPlace: null,
  depAt: null,
  arrAt: null,
  serviceNumber: null,
  fromStopId: null,
  toStopId: null,
  depIsHome: false,
  arrIsHome: false,
  depPlaceId: null,
  arrPlaceId: null,
  depTimezone: null,
  arrTimezone: null,
  ...over,
});

const drive = leg("drive", {
  mode: "CAR",
  depIsHome: true,
  arrPlace: "Gold Coast Airport (OOL)",
  depAt: new Date("2026-12-04T04:45:00Z"),
  arrAt: new Date("2026-12-04T05:16:00Z"),
});
const flight = leg("flight", {
  depPlace: "Gold Coast Airport (OOL)",
  arrPlace: "Denpasar (DPS)",
  toStopId: "bali",
  depAt: new Date("2026-12-04T07:50:00Z"),
  arrAt: new Date("2026-12-04T13:00:00Z"),
});
const later = leg("later", { mode: "TRAIN", fromStopId: "bali", toStopId: "munich", depAt: new Date("2026-12-06T07:00:00Z") });
const bali = { id: "bali", arriveDate: "2026-12-05" };
const dateOf = (t: Row) => new Date(t.depAt!).toISOString().slice(0, 10);

describe("firstDeparture", () => {
  it("skips the drive to the airport and takes the flight after it", () => {
    expect(firstDeparture([later, flight, drive], bali, dateOf)?.id).toBe("flight");
  });

  it("names the drive when it is the only leg into the first Stop", () => {
    const only = { ...drive, arrPlace: "Byron Bay", toStopId: "bali" };
    expect(firstDeparture([only, later], bali, dateOf)?.id).toBe("drive");
  });

  it("takes the first by departure, not a flight over an earlier train", () => {
    const train = leg("train", { mode: "TRAIN", depIsHome: true, arrPlace: "Brisbane Airport", depAt: new Date("2026-12-04T05:00:00Z") });
    const plane = { ...flight, depPlace: "Brisbane Airport" };
    expect(firstDeparture([plane, train], bali, dateOf)?.id).toBe("train");
  });

  it("without a journey into the first Stop, takes a leg that can come before it", () => {
    const toAirport = leg("road", { mode: "CAR", depIsHome: true, arrPlace: "Airport", depAt: new Date("2026-12-04T05:00:00Z") });
    const plane = leg("plane", { depPlace: "Airport", arrPlace: "Somewhere", depAt: new Date("2026-12-05T07:00:00Z") });
    expect(firstDeparture([later, plane, toAirport], bali, dateOf)?.id).toBe("plane");
    expect(firstDeparture([later, toAirport], bali, dateOf)?.id).toBe("road");
  });

  it("is null when the only recorded leg is the return", () => {
    const home = leg("home", { fromStopId: "bali", arrIsHome: true, depAt: new Date("2026-12-10T07:00:00Z") });
    expect(firstDeparture([home], bali, dateOf)).toBeNull();
    expect(firstDeparture([{ ...home, fromStopId: null }], bali, dateOf)).toBeNull();
  });

  it("is null when the only recorded leg is a later Stop-to-Stop leg", () => {
    expect(firstDeparture([later], bali, dateOf)).toBeNull();
  });

  it("is null for a leg without a from-Stop that leaves after the first Stop's arrival", () => {
    const after = leg("after", { depPlace: "Airport", arrPlace: "Somewhere", depAt: new Date("2026-12-06T07:00:00Z") });
    expect(firstDeparture([after], bali, dateOf)).toBeNull();
  });

  it("names a recorded leg into the first Stop that has no from-Stop", () => {
    const into = leg("into", { mode: "TRAIN", depPlace: "Surabaya", toStopId: "bali", depAt: new Date("2026-12-04T03:00:00Z") });
    expect(firstDeparture([into, later], bali, dateOf)?.id).toBe("into");
  });

  it("is null rather than naming the drive when the journey out has an untimed flight", () => {
    expect(firstDeparture([drive, { ...flight, depAt: null }], bali, dateOf)).toBeNull();
  });

  it("is null without Transport, or without a departure time", () => {
    expect(firstDeparture([], bali, dateOf)).toBeNull();
    expect(firstDeparture([{ ...flight, depAt: null }], bali, dateOf)).toBeNull();
  });
});

describe("departureTitle", () => {
  it("reads a flight by its tidied landing place", () => {
    expect(departureTitle(flight, "Bali")).toBe("Flight to Denpasar");
  });

  it("reads a drive by the Stop it reaches, and a leg into Home without naming Home", () => {
    expect(departureTitle({ mode: "CAR", arrPlace: "12 Long Rd", arrIsHome: false }, "Byron Bay")).toBe("Car to Byron Bay");
    expect(departureTitle({ mode: "TRAIN", arrPlace: "12 Long Rd", arrIsHome: true }, null)).toBe("Train home");
  });
});
