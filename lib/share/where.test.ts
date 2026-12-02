import { describe, expect, it } from "vitest";
import { shareWhere } from "./where";

const ids = ["a", "b", "c"];
const between = (toStopId: string) => ({ fromHome: false, toHome: false, toStopId });

describe("shareWhere", () => {
  it("is finished once they are home again, whatever the clock says", () => {
    expect(shareWhere({ moment: { kind: "home" }, clockStopId: "c", stopIds: ids, journey: null })).toEqual({ currentStopId: null, moving: null, finished: true });
  });
  it("a leg under way moves between the Stop before its journey's destination and that destination", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("b") })).toEqual({ currentStopId: null, moving: { fromId: "a", toId: "b" }, finished: false });
  });
  it("a layover moves the same pair, and never names a current Stop", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "c", nextLegId: "y" }, clockStopId: "b", stopIds: ids, journey: between("c") })).toEqual({ currentStopId: null, moving: { fromId: "b", toId: "c" }, finished: false });
  });
  it("a layover with no journey uses the moment's destination", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "b", nextLegId: null }, clockStopId: null, stopIds: ids, journey: null }).moving).toEqual({ fromId: "a", toId: "b" });
  });
  it("the journey out of Home moves from Home to the first Stop", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: true, toHome: false, toStopId: "a" } }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it("the journey home moves from the last Stop to Home", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: false, toHome: true, toStopId: null } }).moving).toEqual({ fromId: "c", toId: null });
  });
  it("an unclaimed leg into the first Stop has no Stop behind it", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("a") }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it.each([{ kind: "stop" } as const, { kind: "none" } as const, { kind: "leaving", nextLegId: null } as const])("in a Stop or leaving ($kind): the clock's Stop, nothing moving", (moment) => {
    expect(shareWhere({ moment, clockStopId: "b", stopIds: ids, journey: null })).toEqual({ currentStopId: "b", moving: null, finished: false });
  });
});
