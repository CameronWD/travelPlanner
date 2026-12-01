import { describe, it, expect } from "vitest";
import { orderLegsInGap, orderPlanLegs } from "./leg-order";

const leg = (id: string, sortOrder: number, depAt: string | null, arrAt: string | null = null) => ({ id, sortOrder, depAt, arrAt });
const ids = (legs: readonly { id: string }[]) => legs.map((l) => l.id);

describe("orderLegsInGap", () => {
  it("lists the drive to OOL before VA 83 (feedback cmx4fehl9000108jv7o8gqfmi)", () => {
    const va83 = leg("va83", 0, "2026-12-04T07:50:00Z", "2026-12-04T14:00:00Z");
    const drive = leg("drive", 1, "2026-12-04T04:45:00Z", "2026-12-04T05:05:00Z");
    expect(ids(orderLegsInGap([va83, drive]))).toEqual(["drive", "va83"]);
  });

  it("lists the Doha → BNE flight before the drive home", () => {
    const drive = leg("drive", 0, "2027-01-10T08:00:00Z");
    const flight = leg("flight", 1, "2027-01-09T20:00:00Z");
    expect(ids(orderLegsInGap([drive, flight]))).toEqual(["flight", "drive"]);
  });

  it("keeps an untimed leg in its position while the timed legs swap around it", () => {
    const late = leg("late", 0, "2026-12-04T10:00:00Z");
    const untimed = leg("untimed", 1, null);
    const early = leg("early", 2, "2026-12-04T08:00:00Z");
    expect(ids(orderLegsInGap([early, untimed, late]))).toEqual(["early", "untimed", "late"]);
  });

  it("breaks a departure tie by arrival, then by stored order", () => {
    const dep = "2026-12-04T08:00:00Z";
    expect(ids(orderLegsInGap([leg("a", 0, dep, "2026-12-04T12:00:00Z"), leg("b", 1, dep, "2026-12-04T10:00:00Z")]))).toEqual(["b", "a"]);
    expect(ids(orderLegsInGap([leg("a", 0, dep, null), leg("b", 1, dep, "2026-12-04T10:00:00Z")]))).toEqual(["b", "a"]);
    expect(ids(orderLegsInGap([leg("b", 1, dep, "2026-12-04T10:00:00Z"), leg("a", 0, dep, "2026-12-04T10:00:00Z")]))).toEqual(["a", "b"]);
  });

  it("reads Date instants as well as strings", () => {
    const a = { id: "a", sortOrder: 0, depAt: new Date("2026-12-04T09:00:00Z"), arrAt: null };
    const b = { id: "b", sortOrder: 1, depAt: new Date("2026-12-04T08:00:00Z"), arrAt: null };
    expect(ids(orderLegsInGap([a, b]))).toEqual(["b", "a"]);
  });

  it("returns a new array and leaves its input untouched", () => {
    const input = [leg("va83", 0, "2026-12-04T07:50:00Z"), leg("drive", 1, "2026-12-04T04:45:00Z")];
    const before = [...input];
    const out = orderLegsInGap(input);
    expect(out).not.toBe(input);
    expect(input).toEqual(before);
  });
});

describe("orderPlanLegs", () => {
  const stops = [{ id: "dps" }, { id: "rome" }];
  const base = { fromStopId: null, toStopId: null, anchorStopId: null, depIsHome: false, arrIsHome: false, depPlace: null, arrPlace: null, arrAt: null };
  const at = (iso: string) => new Date(iso);

  it("lists each gap in plan order, its legs in time order, the journeys home in the last gap", () => {
    const va83 = { ...base, id: "va83", mode: "FLIGHT", sortOrder: 4, toStopId: "dps", depIsHome: true, depAt: at("2026-12-04T07:50:00Z") };
    const hop = { ...base, id: "hop", mode: "FLIGHT", sortOrder: 1, fromStopId: "dps", toStopId: "rome", depAt: at("2026-12-12T01:00:00Z") };
    const toDoha = { ...base, id: "toDoha", mode: "FLIGHT", sortOrder: 2, fromStopId: "rome", arrPlace: "Doha", depAt: at("2027-01-08T18:00:00Z"), arrAt: at("2027-01-09T00:00:00Z") };
    const toBne = { ...base, id: "toBne", mode: "FLIGHT", sortOrder: 3, depPlace: "Doha", arrPlace: "BNE", depAt: at("2027-01-09T02:00:00Z"), arrAt: at("2027-01-09T16:00:00Z") };
    const driveHome = { ...base, id: "driveHome", mode: "CAR", sortOrder: 0, anchorStopId: "rome", arrIsHome: true, depPlace: "Brisbane", depAt: at("2027-01-09T18:00:00Z") };
    const driveOut = { ...base, id: "driveOut", mode: "CAR", sortOrder: 5, depIsHome: true, arrPlace: "Gold Coast Airport (OOL)", depAt: at("2026-12-04T04:45:00Z") };

    const ordered = orderPlanLegs([va83, hop, toDoha, toBne, driveHome, driveOut], stops);

    expect(ids(ordered)).toEqual(["driveOut", "va83", "hop", "toDoha", "toBne", "driveHome"]);
  });
});
