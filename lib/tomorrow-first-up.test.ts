import { describe, it, expect } from "vitest";
import type { NowNextTimed } from "@/lib/now-next";
import { firstUpTomorrow } from "./tomorrow-first-up";

const item = (id: string, time: string): NowNextTimed => ({
  type: "item", id, title: `Item ${id}`, date: "2026-12-18", time, stopId: "s-1", place: null, address: null, placeId: null,
});
const departure = (time: string) => ({ transportId: "t-1", time, label: "Munich → Strasbourg" });

describe("firstUpTomorrow", () => {
  it("is none with nothing timed and no departure", () => {
    expect(firstUpTomorrow({ timed: [], departure: null })).toEqual({ kind: "none" });
  });

  it("is a departure that leaves before the first Item", () => {
    expect(firstUpTomorrow({ timed: [item("i-1", "10:00")], departure: departure("06:51") })).toEqual({
      kind: "departure", transportId: "t-1", time: "06:51", label: "Munich → Strasbourg",
    });
  });

  it("is the departure when it and an Item share a time", () => {
    expect(firstUpTomorrow({ timed: [item("i-1", "06:51")], departure: departure("06:51") })).toMatchObject({ kind: "departure" });
  });

  it("is the Item when it starts before the departure", () => {
    expect(firstUpTomorrow({ timed: [item("i-1", "06:00")], departure: departure("06:51") })).toEqual({
      kind: "item", id: "i-1", time: "06:00", title: "Item i-1",
    });
  });

  it("is the earliest of the Items it is given, in any order", () => {
    expect(firstUpTomorrow({ timed: [item("i-late", "14:00"), item("i-early", "09:30"), item("i-mid", "11:00")], departure: null })).toEqual({
      kind: "item", id: "i-early", time: "09:30", title: "Item i-early",
    });
  });

  it("never leads with a check-in or check-out", () => {
    const checkIn: NowNextTimed = { ...item("a-1", "08:00"), type: "accommodation", title: "Check-in: Hotel" };
    expect(firstUpTomorrow({ timed: [checkIn, item("i-1", "10:00")], departure: null })).toMatchObject({ kind: "item", id: "i-1" });
    expect(firstUpTomorrow({ timed: [checkIn], departure: null })).toEqual({ kind: "none" });
  });
});
