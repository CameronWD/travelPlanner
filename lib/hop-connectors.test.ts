import { describe, it, expect } from "vitest";
import { placeHopConnectors } from "./hop-connectors";
import type { DayHopEntry, DayHopWarning, DayHopsView } from "./day-hops-view";

function hop(from: string, to: string, over: Partial<DayHopEntry> = {}): DayHopEntry {
  return { fromItemId: from, toItemId: to, fromTitle: `T-${from}`, toTitle: `T-${to}`, minutes: 6, travel: "walk", estimated: false, mode: "WALK", modeSetByHand: false, ...over };
}

function warning(from: string, to: string): DayHopWarning {
  return {
    fine: { flagId: `tight-${from}-${to}`, fingerprint: "fp", between: { from: `T-${from}`, to: `T-${to}` } },
    severity: "warning",
    message: "Tight.",
    hop: { fromItemId: from, toItemId: to, mode: "WALK", modeSetByHand: false },
  };
}

const view = (over: Partial<DayHopsView>): DayHopsView => ({ hops: [], feasibility: [], markedFine: [], ...over });

describe("placeHopConnectors", () => {
  it("gives an empty map for an empty view", () => {
    expect(placeHopConnectors(["a", "b"], view({})).size).toBe(0);
  });

  it("does not name the from-side when the row above is the hop's from Item", () => {
    const m = placeHopConnectors(["a", "b"], view({ hops: [hop("a", "b")] }));
    expect(m.get("b")?.[0]).toMatchObject({ showFrom: false, minutes: 6, chooser: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: false } });
  });

  it("names the from-side when a Transport row sits between the two Items", () => {
    const m = placeHopConnectors(["a", null, "b"], view({ hops: [hop("a", "b")] }));
    expect(m.get("b")?.[0]).toMatchObject({ showFrom: true, fromTitle: "T-a" });
  });

  it("gives the start hop no chooser and always names where it starts", () => {
    const m = placeHopConnectors(["b"], view({ hops: [hop("acc1", "b", { start: true, fromTitle: "Hotel" })] }));
    expect(m.get("b")?.[0]).toMatchObject({ showFrom: true, chooser: null, fromTitle: "Hotel" });
  });

  it("makes no connector for a hop to an Item that is not in the timed rows", () => {
    expect(placeHopConnectors(["a"], view({ hops: [hop("a", "untimed")] })).size).toBe(0);
  });

  it("makes a connector from a warning alone when no hop has its pair", () => {
    const m = placeHopConnectors(["a", "b"], view({ feasibility: [warning("a", "b")] }));
    expect(m.get("b")?.[0]).toMatchObject({ showFrom: true, fromTitle: "T-a", travel: "walk", warning: { message: "Tight." }, chooser: { fromItemId: "a", toItemId: "b" } });
  });

  it("attaches a warning to the matching hop", () => {
    const m = placeHopConnectors(["a", "b"], view({ hops: [hop("a", "b")], feasibility: [warning("a", "b")] }));
    expect(m.get("b")?.[0]?.warning?.fine.flagId).toBe("tight-a-b");
    expect(m.get("b")?.[0]?.minutes).toBe(6);
  });

  it("carries a marked-fine pair without a warning", () => {
    const m = placeHopConnectors(["a", "b"], view({
      hops: [hop("a", "b")],
      markedFine: [{ flagId: "tight-a-b", message: "Tight.", markedByName: "Sam", between: { from: "T-a", to: "T-b" } }],
    }));
    expect(m.get("b")?.[0]).toMatchObject({ warning: null, markedFine: { markedByName: "Sam" } });
  });

  it("keeps a marked-fine entry with no matching hop, so its Undo has a home", () => {
    const m = placeHopConnectors(["a", "b"], view({
      markedFine: [{ flagId: "tight-a-b", message: "Tight.", markedByName: "Sam", between: { from: "T-a", to: "T-b" } }],
    }));
    expect(m.get("b")?.[0]).toMatchObject({ noHop: true, chooser: null, warning: null, markedFine: { flagId: "tight-a-b" } });
  });

  it("drops an unmatched marked-fine entry whose target is not a timed row", () => {
    const m = placeHopConnectors(["a"], view({
      markedFine: [{ flagId: "tight-a-b", message: "Tight.", markedByName: "Sam", between: { from: "T-a", to: "T-b" } }],
    }));
    expect(m.size).toBe(0);
  });

  describe("two hops into one row", () => {
    const rows = ["museum", "lunch", "tour"];
    const hops = [
      hop("museum", "lunch", { minutes: 9 }),
      hop("lunch", "tour", { minutes: 9 }),
      hop("museum", "tour", { minutes: 18 }),
    ];

    it("gives the slot above a row to the hop from the row directly above", () => {
      const m = placeHopConnectors(rows, view({ hops }));
      expect(m.get("lunch")).toHaveLength(1);
      expect(m.get("tour")).toHaveLength(1);
      expect(m.get("tour")?.[0]).toMatchObject({
        minutes: 9,
        showFrom: false,
        chooser: { fromItemId: "lunch", toItemId: "tour" },
      });
    });

    it("adds the non-neighbour hop after it when that hop is warned", () => {
      const m = placeHopConnectors(rows, view({ hops, feasibility: [warning("museum", "tour")] }));
      expect(m.get("tour")?.map((c) => c.chooser?.fromItemId)).toEqual(["lunch", "museum"]);
      expect(m.get("tour")?.[1]).toMatchObject({ showFrom: true, fromTitle: "T-museum", minutes: 18, warning: { fine: { flagId: "tight-museum-tour" } } });
      expect(m.get("tour")?.[0]?.warning).toBeNull();
    });

    it("adds the non-neighbour hop when it is marked fine", () => {
      const m = placeHopConnectors(rows, view({
        hops,
        markedFine: [{ flagId: "tight-museum-tour", message: "Tight.", markedByName: "Sam", between: { from: "T-museum", to: "T-tour" } }],
      }));
      expect(m.get("tour")?.[1]).toMatchObject({ chooser: { fromItemId: "museum" }, markedFine: { markedByName: "Sam" } });
    });

    it("adds the non-neighbour hop when its mode was set by hand", () => {
      const m = placeHopConnectors(rows, view({
        hops: [hops[0], hops[1], hop("museum", "tour", { minutes: 18, mode: "DRIVE", travel: "drive", modeSetByHand: true })],
      }));
      expect(m.get("tour")?.[1]).toMatchObject({ showFrom: true, travel: "drive", chooser: { fromItemId: "museum", modeSetByHand: true } });
    });

    it("keeps an unmatched marked-fine entry beside a connector already at its row", () => {
      const m = placeHopConnectors(["a", "b"], view({
        hops: [hop("a", "b")],
        markedFine: [{ flagId: "tight-x-b", message: "Tight.", markedByName: "Sam", between: { from: "T-x", to: "T-b" } }],
      }));
      expect(m.get("b")).toHaveLength(2);
      expect(m.get("b")?.[1]).toMatchObject({ noHop: true, markedFine: { flagId: "tight-x-b" } });
    });

    it("keeps a warning alone beside the neighbour hop rather than replacing it", () => {
      const m = placeHopConnectors(["a", "b"], view({ hops: [hop("a", "b")], feasibility: [warning("x", "b")] }));
      expect(m.get("b")?.map((c) => c.warning?.fine.flagId ?? null)).toEqual([null, "tight-x-b"]);
    });
  });
});
