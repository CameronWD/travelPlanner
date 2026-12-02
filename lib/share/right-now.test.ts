import { describe, it, expect } from "vitest";
import { rightNowMoment, type MomentJourney, type MomentLeg } from "./right-now";

const at = (iso: string) => new Date(iso);
const leg = (id: string, dep: string | null, arr: string | null): MomentLeg => ({
  id,
  depAt: dep ? at(dep) : null,
  arrAt: arr ? at(arr) : null,
  depDateISO: dep ? dep.slice(0, 10) : null,
});

const OUT: MomentJourney = {
  fromHome: true,
  toHome: false,
  toStopId: "rome",
  legs: [leg("l1", "2026-12-04T05:00:00Z", "2026-12-04T13:00:00Z"), leg("l2", "2026-12-04T15:00:00Z", "2026-12-04T23:00:00Z")],
};
const BETWEEN: MomentJourney = {
  fromHome: false,
  toHome: false,
  toStopId: "naples",
  legs: [leg("b1", "2026-12-08T09:00:00Z", "2026-12-08T10:10:00Z")],
};
const BACK: MomentJourney = {
  fromHome: false,
  toHome: true,
  toStopId: null,
  legs: [leg("h1", "2026-12-11T08:00:00Z", "2026-12-11T14:00:00Z"), leg("h2", "2026-12-11T17:00:00Z", "2026-12-12T06:00:00Z")],
};
const ALL = [OUT, BETWEEN, BACK];

const moment = (now: string, over: Partial<Parameters<typeof rightNowMoment>[0]> = {}) =>
  rightNowMoment({ now: at(now), todayISO: now.slice(0, 10), startDate: "2026-12-04", endDate: "2026-12-12", hasCurrentStop: false, nextStopId: null, roundTrip: false, journeys: ALL, ...over });

describe("rightNowMoment", () => {
  it("is leaving on the morning of the first leg from Home, before it departs", () => {
    expect(moment("2026-12-04T03:00:00Z")).toEqual({ kind: "leaving", nextLegId: "l1" });
  });

  it("is nothing on a day that is not the first leg's departure day, with no Stop", () => {
    expect(moment("2026-12-04T03:00:00Z", { todayISO: "2026-12-03" })).toEqual({ kind: "none" });
  });

  it("is the leg in progress", () => {
    expect(moment("2026-12-04T06:00:00Z")).toEqual({ kind: "leg", legId: "l1" });
    expect(moment("2026-12-04T16:00:00Z")).toEqual({ kind: "leg", legId: "l2" });
    expect(moment("2026-12-08T09:30:00Z", { hasCurrentStop: true })).toEqual({ kind: "leg", legId: "b1" });
  });

  it("is a layover between two legs of the journey out", () => {
    expect(moment("2026-12-04T14:00:00Z")).toEqual({ kind: "layover", toHome: false, toStopId: "rome", nextLegId: "l2" });
  });

  it("is the Stop once the journey out has landed", () => {
    expect(moment("2026-12-04T23:30:00Z", { hasCurrentStop: true })).toEqual({ kind: "stop" });
  });

  it("is a layover home between the legs of the journey home", () => {
    expect(moment("2026-12-11T15:00:00Z", { hasCurrentStop: true })).toEqual({ kind: "layover", toHome: true, toStopId: null, nextLegId: "h2" });
  });

  it("is home once the last leg home has landed, even with a current Stop", () => {
    expect(moment("2026-12-12T07:00:00Z", { hasCurrentStop: true })).toEqual({ kind: "home" });
  });

  it("never names an untimed leg as the leg in progress or the next leg", () => {
    const three: MomentJourney = {
      fromHome: false,
      toHome: false,
      toStopId: "naples",
      legs: [leg("a", "2026-12-08T09:00:00Z", "2026-12-08T10:00:00Z"), leg("mid", null, null), leg("c", "2026-12-08T16:00:00Z", "2026-12-08T18:00:00Z")],
    };
    expect(moment("2026-12-08T12:00:00Z", { journeys: [three] })).toEqual({ kind: "layover", toHome: false, toStopId: "naples", nextLegId: "c" });
    const untimed: MomentJourney = { ...three, legs: [leg("x", null, null), { ...leg("y", "2026-12-08T09:00:00Z", null) }] };
    expect(moment("2026-12-08T09:30:00Z", { journeys: [untimed], hasCurrentStop: true })).toEqual({ kind: "stop" });
  });

  it("is leaving on the start date when there are no journeys and no Stop yet", () => {
    expect(moment("2026-12-04T03:00:00Z", { journeys: [] })).toEqual({ kind: "leaving", nextLegId: null });
  });

  it("is leaving on the start date before an outbound not flagged Home departs, naming its earliest leg", () => {
    const unflagged: MomentJourney = { ...OUT, fromHome: false };
    expect(moment("2026-12-04T03:00:00Z", { journeys: [BETWEEN, unflagged] })).toEqual({ kind: "leaving", nextLegId: "l1" });
    expect(moment("2026-12-04T03:00:00Z", { journeys: [unflagged], hasCurrentStop: true })).toEqual({ kind: "stop" });
  });

  it("names the earliest leg on the start date only when it departs that day", () => {
    const later: MomentJourney = { ...BETWEEN, legs: [leg("t5", "2026-12-05T08:10:00Z", "2026-12-05T10:00:00Z")] };
    expect(moment("2026-12-04T03:00:00Z", { journeys: [later] })).toEqual({ kind: "leaving", nextLegId: null });
    const today: MomentJourney = { ...BETWEEN, legs: [leg("t1", "2026-12-04T08:10:00Z", "2026-12-04T10:00:00Z")] };
    expect(moment("2026-12-04T03:00:00Z", { journeys: [today, later] })).toEqual({ kind: "leaving", nextLegId: "t1" });
  });

  it("is on the way, with nothing named, on a later day with no Stop and no journeys to read", () => {
    expect(moment("2026-12-05T03:00:00Z", { journeys: [] })).toEqual({ kind: "layover", toHome: false, toStopId: null, nextLegId: null });
    expect(moment("2026-12-05T03:00:00Z", { journeys: [], hasCurrentStop: true })).toEqual({ kind: "stop" });
    expect(moment("2026-12-03T03:00:00Z", { journeys: [] })).toEqual({ kind: "none" });
  });

  it("is nothing on the last day with no Stop and no journeys: Home again cannot be known", () => {
    expect(moment("2026-12-12T03:00:00Z", { journeys: [] })).toEqual({ kind: "none" });
  });

  it("a day inside the trip with no current Stop is on the way to the next Stop, journeys or not", () => {
    const l = { id: "l", depAt: new Date("2026-12-01T09:00:00Z"), arrAt: new Date("2026-12-01T11:00:00Z"), depDateISO: "2026-12-01" };
    expect(rightNowMoment({ now: new Date("2026-12-05T12:00:00Z"), todayISO: "2026-12-05", startDate: "2026-12-01", endDate: "2026-12-10", hasCurrentStop: false, nextStopId: "s2", roundTrip: true, journeys: [{ fromHome: true, toHome: false, toStopId: "s1", legs: [l] }] }))
      .toEqual({ kind: "layover", toHome: false, toStopId: "s2", nextLegId: null });
  });
  it("with no Stop left and a round trip, it is on the way home", () => {
    expect(rightNowMoment({ now: new Date("2026-12-09T12:00:00Z"), todayISO: "2026-12-09", startDate: "2026-12-01", endDate: "2026-12-10", hasCurrentStop: false, nextStopId: null, roundTrip: true, journeys: [] }))
      .toEqual({ kind: "layover", toHome: true, toStopId: null, nextLegId: null });
  });
});
