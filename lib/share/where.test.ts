import { describe, expect, it } from "vitest";
import { shareWhere } from "./where";

const ids = ["a", "b", "c"];
const between = (toStopId: string) => ({ fromHome: false, toHome: false, toStopId });

describe("shareWhere", () => {
  it("is finished once they are home again, whatever the clock says", () => {
    expect(shareWhere({ moment: { kind: "home" }, clockStopId: "c", stopIds: ids, journey: null, baseStopId: null })).toEqual({ currentStopId: null, moving: null, finished: true });
  });
  it("a leg under way moves between the Stop before its journey's destination and that destination", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("b"), baseStopId: null })).toEqual({ currentStopId: null, moving: { fromId: "a", toId: "b" }, finished: false });
  });
  it("a layover moves the same pair, and never names a current Stop", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "c", nextLegId: "y" }, clockStopId: "b", stopIds: ids, journey: between("c"), baseStopId: null })).toEqual({ currentStopId: null, moving: { fromId: "b", toId: "c" }, finished: false });
  });
  it("a layover with no journey uses the moment's destination", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "b", nextLegId: null }, clockStopId: null, stopIds: ids, journey: null, baseStopId: null }).moving).toEqual({ fromId: "a", toId: "b" });
  });
  it("the journey out of Home moves from Home to the first Stop", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: true, toHome: false, toStopId: "a" }, baseStopId: null }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it("the journey home moves from the last Stop to Home", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: false, toHome: true, toStopId: null }, baseStopId: null }).moving).toEqual({ fromId: "c", toId: null });
  });
  it("an unclaimed leg into the first Stop has no Stop behind it", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("a"), baseStopId: null }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it.each([
    ["no destination", null],
    ["their base as its destination", "b"],
  ])("an unclaimed leg out of their base, with %s, keeps that Stop current", (_n, toStopId) => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: false, toHome: false, toStopId }, baseStopId: "b" })).toEqual({ currentStopId: "b", moving: null, finished: false });
  });
  it.each([
    ["no destination", null],
    ["a destination that is no scheduled Stop", "rough"],
  ])("a leg with no base and %s, not Home, is nowhere and moves nothing", (_n, toStopId) => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: false, toHome: false, toStopId }, baseStopId: null })).toEqual({ currentStopId: null, moving: null, finished: false });
  });
  it("a layover home with no journey moves from the last Stop to Home", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: true, toStopId: null, nextLegId: null }, clockStopId: null, stopIds: ids, journey: null, baseStopId: null }).moving).toEqual({ fromId: "c", toId: null });
  });
  it("a journey out of Home that names its Stop moves from Home to the first Stop", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: true, toHome: false, toStopId: "a" }, baseStopId: null }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it.each([{ kind: "stop" } as const, { kind: "none" } as const, { kind: "leaving", nextLegId: null } as const])("in a Stop or leaving ($kind): the clock's Stop, nothing moving", (moment) => {
    expect(shareWhere({ moment, clockStopId: "b", stopIds: ids, journey: null, baseStopId: null })).toEqual({ currentStopId: "b", moving: null, finished: false });
  });
});
