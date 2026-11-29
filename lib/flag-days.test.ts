import { describe, it, expect } from "vitest";
import { groupFlagsByDay } from "./flag-days";
import type { Flag } from "./flags";

const flag = (over: Partial<Flag> & { id: string }): Flag => ({
  severity: "warning",
  message: over.id,
  targetType: "TRIP",
  ...over,
});

const lookup = {
  stopArrive: { s1: "2026-12-10", s2: "2026-12-05" } as Record<string, string | null>,
  transportDepart: { t1: "2026-12-08" },
};

describe("groupFlagsByDay", () => {
  it("dates a Flag by its own date first", () => {
    const [g] = groupFlagsByDay([flag({ id: "a", targetType: "DAY", date: "2026-12-01", stopId: "s1" })], lookup);
    expect(g.dateISO).toBe("2026-12-01");
  });

  it("falls back to the Stop's arrive date, by stopId or by a STOP or ACCOMMODATION target", () => {
    const groups = groupFlagsByDay(
      [
        flag({ id: "a", targetType: "ITEM", targetId: "i1", stopId: "s1" }),
        flag({ id: "b", targetType: "STOP", targetId: "s2" }),
        flag({ id: "c", targetType: "ACCOMMODATION", targetId: "s1" }),
      ],
      lookup,
    );
    expect(groups.map((g) => [g.dateISO, g.warnings.map((f) => f.id)])).toEqual([
      ["2026-12-05", ["b"]],
      ["2026-12-10", ["a", "c"]],
    ]);
  });

  it("falls back to the Transport's departure date", () => {
    const [g] = groupFlagsByDay([flag({ id: "a", targetType: "TRANSPORT", targetId: "t1" })], lookup);
    expect(g.dateISO).toBe("2026-12-08");
  });

  it("puts a Flag on a Stop missing from the lookup (a hidden Stop) in Whole trip", () => {
    const groups = groupFlagsByDay(
      [
        flag({ id: "a", targetType: "STOP", targetId: "hidden" }),
        flag({ id: "b", targetType: "ITEM", targetId: "i", stopId: "hidden" }),
        flag({ id: "c", targetType: "STOP", targetId: "rough" }),
      ],
      { ...lookup, stopArrive: { ...lookup.stopArrive, rough: null } },
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].dateISO).toBeNull();
    expect(groups[0].warnings.map((f) => f.id)).toEqual(["a", "b", "c"]);
  });

  it("puts Whole trip first and ascends by date, splitting warnings from notes", () => {
    const groups = groupFlagsByDay(
      [
        flag({ id: "late", targetType: "DAY", date: "2026-12-20" }),
        flag({ id: "trip", targetType: "TRIP", severity: "info" }),
        flag({ id: "early", targetType: "DAY", date: "2026-12-02", severity: "info" }),
      ],
      lookup,
    );
    expect(groups.map((g) => g.dateISO)).toEqual([null, "2026-12-02", "2026-12-20"]);
    expect(groups[0].notes.map((f) => f.id)).toEqual(["trip"]);
    expect(groups[1].notes.map((f) => f.id)).toEqual(["early"]);
    expect(groups[2].warnings.map((f) => f.id)).toEqual(["late"]);
  });
});
