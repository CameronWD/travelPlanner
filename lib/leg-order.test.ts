import { describe, it, expect } from "vitest";
import { orderLegsInGap, orderPlanLegs, planBookendGaps } from "./leg-order";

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

    const ordered = orderPlanLegs([va83, hop, toDoha, toBne, driveHome, driveOut], stops, { hasHomeBase: true, hasReturnBookend: true });

    expect(ids(ordered)).toEqual(["driveOut", "va83", "hop", "toDoha", "toBne", "driveHome"]);
  });
});

describe("the bookend gaps of Christmas in Europe 2026 (feedback cmx4fehl9000108jv7o8gqfmi)", () => {
  const stops = [{ id: "dps" }, { id: "paris" }, { id: "rome" }];
  const roundTrip = { hasHomeBase: true, hasReturnBookend: true };
  const base = { fromStopId: null, toStopId: null, anchorStopId: null, depIsHome: false, arrIsHome: false, depPlace: null, arrPlace: null, arrAt: null };
  const at = (iso: string) => new Date(iso);
  const va83 = { ...base, id: "va83", mode: "FLIGHT", sortOrder: 0, toStopId: "dps", depIsHome: true, depAt: at("2026-12-04T07:50:00Z") };
  const toParis = { ...base, id: "toParis", mode: "FLIGHT", sortOrder: 1, fromStopId: "dps", toStopId: "paris", anchorStopId: "dps", depAt: at("2026-12-12T01:00:00Z") };
  const toRome = { ...base, id: "toRome", mode: "TRAIN", sortOrder: 2, fromStopId: "paris", toStopId: "rome", anchorStopId: "paris", depAt: at("2026-12-20T09:00:00Z") };
  const toDoha = { ...base, id: "toDoha", mode: "FLIGHT", sortOrder: 3, fromStopId: "rome", anchorStopId: "rome", arrPlace: "Doha", depAt: at("2027-01-08T18:00:00Z"), arrAt: at("2027-01-09T00:00:00Z") };
  const toBne = { ...base, id: "toBne", mode: "FLIGHT", sortOrder: 4, anchorStopId: "rome", depPlace: "Doha", arrPlace: "BNE", depAt: at("2027-01-09T02:00:00Z"), arrAt: at("2027-01-09T16:00:00Z") };
  const driveOut = (anchorStopId: string | null) => ({ ...base, id: "driveOut", mode: "CAR", sortOrder: 16, anchorStopId, depIsHome: true, arrPlace: "Gold Coast Airport (OOL)", depAt: at("2026-12-04T04:45:00Z") });
  const driveHome = (anchorStopId: string | null, depPlace = "Brisbane Airport") => ({ ...base, id: "driveHome", mode: "CAR", sortOrder: 15, anchorStopId, arrIsHome: true, depPlace, depAt: at("2027-01-09T18:00:00Z") });

  describe.each([
    ["no anchor", null, null],
    ["anchored after Stop 1 / the last Stop", "dps", "rome"],
    ["anchored after a middle Stop / Stop 1", "paris", "dps"],
  ])("with the drives at %s", (_, outAnchor, homeAnchor) => {
    describe.each(["Brisbane Airport", "BNE"])("and the drive home leaving %s", (homeFrom) => {
      const legs = [va83, toParis, toRome, toDoha, toBne, driveOut(outAnchor), driveHome(homeAnchor, homeFrom)];

      it("lists the drive to OOL before VA 83", () => {
        expect(ids(orderPlanLegs(legs, stops, roundTrip)).slice(0, 2)).toEqual(["driveOut", "va83"]);
      });

      it("lists Rome → Doha, Doha → BNE, then the drive home", () => {
        expect(ids(orderPlanLegs(legs, stops, roundTrip)).slice(-3)).toEqual(["toDoha", "toBne", "driveHome"]);
      });

      it("puts both drives in their bookend's gap on the Plan overview", () => {
        const gaps = planBookendGaps({ legs, orderedStops: stops, ...roundTrip });
        expect(ids(gaps.outbound)).toEqual(["driveOut", "va83"]);
        expect(ids(gaps.inbound)).toEqual(["toDoha", "toBne", "driveHome"]);
        expect(gaps.head).toEqual([]);
      });

      it("agrees with orderPlanLegs gap for gap", () => {
        const gaps = planBookendGaps({ legs, orderedStops: stops, ...roundTrip });
        const flat = [...gaps.outbound, ...gaps.head, ...stops.flatMap((s) => gaps.bySlot.get(s.id) ?? []), ...gaps.inbound];
        expect(ids(orderPlanLegs(legs, stops, roundTrip))).toEqual(ids(flat));
      });
    });
  });

  it("keeps a drive from Home before Stop 1 while there is no journey out to join", () => {
    const gaps = planBookendGaps({ legs: [toParis, driveOut("dps")], orderedStops: stops, ...roundTrip });
    expect(ids(gaps.head)).toEqual(["driveOut"]);
    expect(ids(gaps.bySlot.get("dps") ?? [])).toEqual(["toParis"]);
  });

  it("keeps a drive home after the last Stop when no return bookend is drawn", () => {
    const gaps = planBookendGaps({ legs: [toParis, driveHome("dps")], orderedStops: stops, hasHomeBase: true, hasReturnBookend: false });
    expect(ids(gaps.bySlot.get("rome") ?? [])).toEqual(["driveHome"]);
    expect(ids(gaps.bySlot.get("dps") ?? [])).toEqual(["toParis"]);
  });

  it("names every Leg whose gap it fixes whatever its anchor, and no other", () => {
    const legs = [va83, toParis, toRome, toDoha, toBne, driveOut("paris"), driveHome("dps")];
    expect([...planBookendGaps({ legs, orderedStops: stops, ...roundTrip }).bookendIds].sort()).toEqual(["driveHome", "driveOut", "toBne", "toDoha", "va83"]);
    expect([...planBookendGaps({ legs: [toParis, driveHome("dps")], orderedStops: stops, hasHomeBase: true, hasReturnBookend: false }).bookendIds]).toEqual(["driveHome"]);
  });

  it.each([
    ["a round trip from Home", roundTrip],
    ["a one-way trip from Home", { hasHomeBase: true, hasReturnBookend: false }],
    ["no Home base", { hasHomeBase: false, hasReturnBookend: false }],
  ])("draws every Leg exactly once on %s", (_, flags) => {
    const legs = [va83, toParis, toRome, toDoha, toBne, driveOut("dps"), driveHome(null)];
    const gaps = planBookendGaps({ legs, orderedStops: stops, ...flags });
    const drawn = [...gaps.outbound, ...gaps.head, ...[...gaps.bySlot.values()].flat(), ...gaps.inbound];
    expect(ids(drawn).sort()).toEqual(ids(legs).sort());
  });
});

describe("orderPlanLegs on a Trip with no Home base", () => {
  const stops = [{ id: "dps" }, { id: "paris" }, { id: "rome" }];
  const base = { fromStopId: null, toStopId: null, anchorStopId: null, depIsHome: false, arrIsHome: false, depPlace: null, arrPlace: null, arrAt: null };
  const at = (iso: string) => new Date(iso);
  const legs = [
    { ...base, id: "toSin", mode: "FLIGHT", sortOrder: 0, depPlace: "BNE", arrPlace: "SIN", depAt: at("2026-12-03T23:00:00Z"), arrAt: at("2026-12-04T07:00:00Z") },
    { ...base, id: "toDps", mode: "FLIGHT", sortOrder: 1, depPlace: "SIN", toStopId: "dps", depAt: at("2026-12-04T09:00:00Z"), arrAt: at("2026-12-04T11:30:00Z") },
    { ...base, id: "taxi", mode: "CAR", sortOrder: 2, depPlace: "House", arrPlace: "Brisbane Airport", depAt: at("2026-12-03T20:00:00Z") },
    { ...base, id: "toParis", mode: "FLIGHT", sortOrder: 3, fromStopId: "dps", toStopId: "paris", anchorStopId: "dps", depAt: at("2026-12-12T01:00:00Z") },
    { ...base, id: "dayTrip", mode: "TRAIN", sortOrder: 4, anchorStopId: "paris", depPlace: "Paris", arrPlace: "Versailles", depAt: null },
    { ...base, id: "toRome", mode: "TRAIN", sortOrder: 5, fromStopId: "paris", toStopId: "rome", anchorStopId: "paris", depAt: at("2026-12-20T09:00:00Z") },
    { ...base, id: "toDoha", mode: "FLIGHT", sortOrder: 6, fromStopId: "rome", arrPlace: "Doha", anchorStopId: "rome", depAt: at("2027-01-08T18:00:00Z"), arrAt: at("2027-01-09T00:00:00Z") },
    { ...base, id: "toBne", mode: "FLIGHT", sortOrder: 7, depPlace: "Doha", arrPlace: "BNE", depAt: at("2027-01-09T02:00:00Z"), arrAt: at("2027-01-09T16:00:00Z") },
    { ...base, id: "romeTour", mode: "BUS", sortOrder: 8, anchorStopId: "rome", depPlace: "Rome", arrPlace: "Tivoli", depAt: at("2027-01-02T08:00:00Z") },
  ];

  it("keeps every Leg, in the order it has always had", () => {
    expect(ids(orderPlanLegs(legs, stops, { hasHomeBase: false, hasReturnBookend: false }))).toEqual(["taxi", "toSin", "toDps", "toParis", "dayTrip", "toRome", "romeTour", "toDoha", "toBne"]);
  });
});
