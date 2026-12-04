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

describe("firstDeparture", () => {
  it("skips the drive to the airport and takes the flight after it", () => {
    expect(firstDeparture([later, flight, drive], "bali")?.id).toBe("flight");
  });

  it("names the drive when it is the only leg into the first Stop", () => {
    const only = { ...drive, arrPlace: "Byron Bay", toStopId: "bali" };
    expect(firstDeparture([only, later], "bali")?.id).toBe("drive");
  });

  it("takes the first by departure, not a flight over an earlier train", () => {
    const train = leg("train", { mode: "TRAIN", depIsHome: true, arrPlace: "Brisbane Airport", depAt: new Date("2026-12-04T05:00:00Z") });
    const plane = { ...flight, depPlace: "Brisbane Airport" };
    expect(firstDeparture([plane, train], "bali")?.id).toBe("train");
  });

  it("without a journey into the first Stop, takes the trip's first timed Transport", () => {
    expect(firstDeparture([later], "bali")?.id).toBe("later");
  });

  it("without a journey into the first Stop, skips an earlier drive for a later train", () => {
    const roadFirst = leg("road", { mode: "CAR", fromStopId: "bali", toStopId: "munich", depAt: new Date("2026-12-05T07:00:00Z") });
    expect(firstDeparture([later, roadFirst], "nowhere")?.id).toBe("later");
    expect(firstDeparture([roadFirst], "nowhere")?.id).toBe("road");
  });

  it("is null without Transport, or without a departure time", () => {
    expect(firstDeparture([], "bali")).toBeNull();
    expect(firstDeparture([{ ...flight, depAt: null }], "bali")).toBeNull();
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
