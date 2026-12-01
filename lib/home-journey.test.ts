import { describe, expect, it } from "vitest";
import { journeyShortfalls, pointShortName, readyGapLabel, readyLeg, readyLegBufferMinutes, type JourneyLeg, type ReadyLeg } from "@/lib/home-journey";
import { formatDuration } from "@/lib/transport";

const d = (s: string) => new Date(s);
const leg = (o: Partial<JourneyLeg> & { id: string; mode: string }): JourneyLeg => ({ ...o });

const OOL = "Gold Coast Airport (OOL)";
const BNE = "Brisbane Airport (BNE)";

describe("journey out", () => {
  it("is null when a drive from Home reaches the airport the flight leaves from", () => {
    const legs = [
      leg({ id: "a", mode: "CAR", depIsHome: true, arrPlace: OOL, arrAt: d("2026-12-04T05:00:00Z") }),
      leg({ id: "b", mode: "FLIGHT", depPlace: OOL, toStopId: "s1", depAt: d("2026-12-04T07:50:00Z") }),
    ];
    expect(journeyShortfalls(legs, "s1", null, true).out).toBeNull();
  });

  it("stops short at the airport and times the ready leg before an international flight", () => {
    const legs = [leg({
      id: "b", mode: "FLIGHT", depPlace: OOL, toStopId: "s1", depAt: d("2026-12-04T07:50:00Z"),
      depCountryCode: "au", arrCountryCode: "id",
    })];
    const s = journeyShortfalls(legs, "s1", null, true).out!;
    expect(s.point.name).toBe(OOL);
    expect(readyLeg(s, { routeMode: "DRIVE", minutes: 31, estimated: false })).toMatchObject({
      direction: "out", mode: "CAR", arrAt: "2026-12-04T05:50:00.000Z", depAt: "2026-12-04T05:19:00.000Z",
    });
  });

  it("uses the buffer for the edge leg's mode", () => {
    const mk = (mode: string, dep?: string, arr?: string) => journeyShortfalls([leg({
      id: "b", mode, depPlace: "X", toStopId: "s1", depCountryCode: dep, arrCountryCode: arr,
    })], "s1", null, false).out!;
    expect(readyLegBufferMinutes(mk("FLIGHT", "au", "au"))).toBe(60);
    expect(readyLegBufferMinutes(mk("FLIGHT", "au", undefined))).toBe(60);
    expect(readyLegBufferMinutes(mk("FLIGHT", "au", "id"))).toBe(120);
    expect(readyLegBufferMinutes(mk("TRAIN"))).toBe(15);
    expect(readyLegBufferMinutes(mk("CAR"))).toBe(0);
  });

  it("is null when there is no outbound leg or it departs Home or has no place text", () => {
    expect(journeyShortfalls([], "s1", null, true).out).toBeNull();
    expect(journeyShortfalls([leg({ id: "a", mode: "CAR", depIsHome: true, toStopId: "s1" })], "s1", null, true).out).toBeNull();
    expect(journeyShortfalls([leg({ id: "a", mode: "CAR", toStopId: "s1" })], "s1", null, true).out).toBeNull();
  });

  it("offers a ready leg with null times when the edge leg has no departure", () => {
    const s = journeyShortfalls([leg({ id: "b", mode: "FLIGHT", depPlace: OOL, toStopId: "s1" })], "s1", null, true).out!;
    expect(readyLeg(s, { routeMode: "DRIVE", minutes: 30, estimated: true })).toMatchObject({ depAt: null, arrAt: null, estimated: true });
  });
});

describe("journey home", () => {
  const toDoha = leg({ id: "r", mode: "FLIGHT", fromStopId: "s9", arrPlace: "Doha", arrAt: d("2026-12-28T20:00:00Z") });
  const toBne = leg({ id: "q", mode: "FLIGHT", depPlace: "Doha", arrPlace: BNE, depAt: d("2026-12-28T23:00:00Z"), arrAt: d("2026-12-29T05:10:00Z") });

  it("stops short at the airport and times the ready leg after landing", () => {
    const s = journeyShortfalls([toDoha, toBne], "s1", "s9", true).home!;
    expect(s.point.name).toBe(BNE);
    const r = readyLeg(s, { routeMode: "DRIVE", minutes: 40, estimated: false });
    expect(r.depAt).toBe("2026-12-29T05:55:00.000Z");
    expect(r.arrAt).toBe("2026-12-29T06:35:00.000Z");
  });

  it("is null when a drive home completes the chain", () => {
    const drive = leg({ id: "z", mode: "CAR", depPlace: BNE, arrIsHome: true, depAt: d("2026-12-29T06:00:00Z") });
    expect(journeyShortfalls([toDoha, toBne, drive], "s1", "s9", true).home).toBeNull();
  });

  it("is null when not a round trip", () => {
    expect(journeyShortfalls([toDoha, toBne], "s1", "s9", false).home).toBeNull();
  });

  it("stops short when place text differs, but chains when place ids match", () => {
    const withIds = (id: string | null) => [
      { ...toBne, arrPlaceId: id },
      leg({ id: "z", mode: "CAR", depPlace: "Brisbane Airport", depPlaceId: id, arrIsHome: true }),
    ];
    const legs = (id: string | null) => [toDoha, ...withIds(id)];
    expect(journeyShortfalls(legs(null), "s1", "s9", true).home?.point.name).toBe(BNE);
    expect(journeyShortfalls(legs("p1"), "s1", "s9", true).home).toBeNull();
  });

  it("offers a ready leg with null times when the edge leg has no arrival", () => {
    const s = journeyShortfalls([toDoha, { ...toBne, arrAt: null }], "s1", "s9", true).home!;
    expect(readyLeg(s, { routeMode: "DRIVE", minutes: 40, estimated: false })).toMatchObject({ depAt: null, arrAt: null });
  });

  it("does not loop on a cycle", () => {
    const a = leg({ id: "a", mode: "FLIGHT", fromStopId: "s9", arrPlace: "X" });
    const b = leg({ id: "b", mode: "FLIGHT", depPlace: "X", arrPlace: "Y" });
    const c = leg({ id: "c", mode: "FLIGHT", depPlace: "Y", arrPlace: "X" });
    expect(journeyShortfalls([a, b, c], "s1", "s9", true).home).not.toBeNull();
  });
});

describe("helpers", () => {
  it("shortens a point name", () => {
    expect(pointShortName("Brisbane Airport (BNE)")).toBe("BNE");
    expect(pointShortName("Roma Termini")).toBe("Roma Termini");
  });

  it("walks when the route mode is WALK", () => {
    const s = journeyShortfalls([leg({ id: "b", mode: "TRAIN", depPlace: "X", toStopId: "s1" })], "s1", null, false).out!;
    expect(readyLeg(s, { routeMode: "WALK", minutes: 9.6, estimated: false })).toMatchObject({ mode: "WALK", minutes: 10 });
  });
});

describe("readyGapLabel", () => {
  const point = (name: string) => ({ name, placeId: null, lat: 0, lng: 0, countryCode: "au", timezone: "Australia/Brisbane" });
  const ready = (o: Partial<ReadyLeg>): ReadyLeg => ({
    direction: "home", mode: "CAR", point: point(BNE), depAt: null, arrAt: null, minutes: 31, estimated: false, ...o,
  });

  it("reads the way home as a drive from the point", () => {
    expect(readyGapLabel(ready({}))).toBe(`BNE → home · about ${formatDuration(31)} drive`);
  });

  it("reads the way out as an estimated walk to the point", () => {
    expect(readyGapLabel(ready({ direction: "out", mode: "WALK", point: point(OOL), minutes: 12, estimated: true })))
      .toBe(`home → OOL · about ${formatDuration(12)} walk (estimated)`);
  });
});
