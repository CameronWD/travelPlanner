import { describe, it, expect } from "vitest";
import { stop, type StopRow } from "@/test/builders";
import type { ItineraryStop } from "@/components/trip/itinerary-manager";
import {
  applyChanged,
  initPlanEditor,
  planEditorReducer,
  reorderCommand,
  sameRows,
  setNightsCommand,
  touchedPlacements,
  type PlanRows,
} from "./plan-editor-state";

function itineraryStop(o: Partial<StopRow> = {}): ItineraryStop {
  const s = stop(o);
  return {
    id: s.id, name: s.name, country: s.country, timezone: s.timezone, arriveDate: s.arriveDate, departDate: s.departDate,
    nights: s.nights, pinned: s.pinned, notes: s.notes, lat: s.lat, lng: s.lng,
    sortOrder: s.sortOrder, surprise: null, accommodations: [],
  };
}
function rough(id: string, sortOrder: number): ItineraryStop {
  return itineraryStop({ id, name: id, sortOrder, arriveDate: null, departDate: null, timezone: null, nights: 2 });
}
function rows(stops: ItineraryStop[]): PlanRows {
  return { stops, transports: [] };
}
const ids = (s: { id: string }[]) => s.map((x) => x.id);

// Scheduled a (1–4 Nov) then b (4–6 Nov).
const sa = itineraryStop({ id: "a", name: "Lisbon", sortOrder: 0, arriveDate: "2026-11-01", departDate: "2026-11-04" });
const sb = itineraryStop({ id: "b", name: "Porto", sortOrder: 1, arriveDate: "2026-11-04", departDate: "2026-11-06" });
const rowsAB = rows([sa, sb]);
// b moved first: the reflowed dates (b 1–3 Nov, a 3–6 Nov) with the new sortOrders.
const rowsBA = rows([
  { ...sb, sortOrder: 0, arriveDate: "2026-11-01", departDate: "2026-11-03" },
  { ...sa, sortOrder: 1, arriveDate: "2026-11-03", departDate: "2026-11-06" },
]);
const rowsAB_withRename = rows([{ ...sa, name: "Renamed" }, sb]);

const stopsABC = [rough("a", 0), rough("b", 1), rough("c", 2)];
const stopsACB = [rough("a", 0), { ...rough("c", 2), sortOrder: 1 }, { ...rough("b", 1), sortOrder: 2 }];

describe("planEditorReducer — the Q7 reconciliation rules", () => {
  it("holds server rows that arrive mid-write and adopts them when idle (CMP-1, Review Focus 1)", () => {
    let s = initPlanEditor(rowsAB);
    s = planEditorReducer(s, { type: "begin", rows: rowsBA });
    s = planEditorReducer(s, { type: "props", rows: rowsAB_withRename });
    expect(s.rows.stops.map((x) => x.id)).toEqual(["b", "a"]);
    s = planEditorReducer(s, { type: "settle" });
    expect(s.rows.stops.find((x) => x.id === "a")!.name).toBe("Renamed");
  });

  it("ignores fresh-reference props with the same content", () => {
    const s = initPlanEditor(rowsAB);
    expect(planEditorReducer(s, { type: "props", rows: structuredClone(rowsAB) })).toBe(s);
  });

  it("adopts changed props when idle, in plan order, flashing only the added stops", () => {
    const s0 = initPlanEditor(rowsAB);
    const sc = itineraryStop({ id: "c", name: "Faro", sortOrder: 2, arriveDate: "2026-10-28", departDate: "2026-11-01" });
    const s = planEditorReducer(s0, { type: "props", rows: rows([sa, sb, sc]) });
    expect(ids(s.rows.stops)).toEqual(["c", "a", "b"]);
    expect(ids(s.server.stops)).toEqual(["a", "b", "c"]);
    expect(s.newStopIds).toEqual(["c"]);
    expect(planEditorReducer(s, { type: "flashed" }).newStopIds).toEqual([]);
  });

  it("drops a held snapshot when the server comes back to what is already adopted", () => {
    let s = initPlanEditor(rowsAB);
    s = planEditorReducer(s, { type: "begin", rows: rowsBA });
    s = planEditorReducer(s, { type: "props", rows: rowsAB_withRename });
    s = planEditorReducer(s, { type: "props", rows: structuredClone(rowsAB) });
    expect(s.held).toBeNull();
    s = planEditorReducer(s, { type: "settle" });
    expect(ids(s.rows.stops)).toEqual(["b", "a"]);
  });

  it("settle with rows applies the server-confirmed local rows, in plan order", () => {
    let s = planEditorReducer(initPlanEditor(rowsAB), { type: "begin", rows: rowsAB });
    s = planEditorReducer(s, { type: "settle", rows: applyChanged(s.rows, [
      { id: "a", arriveDate: "2026-11-05", departDate: "2026-11-07" },
    ]) });
    expect(s.pending).toBe(0);
    expect(ids(s.rows.stops)).toEqual(["b", "a"]);
  });

  it("begin with no rows only counts the write; settle can apply a write's changed dates to the current rows", () => {
    let s = planEditorReducer(initPlanEditor(rowsAB), { type: "begin" });
    expect(s.pending).toBe(1);
    expect(s.rows).toEqual(initPlanEditor(rowsAB).rows);
    s = planEditorReducer(s, { type: "settle", changed: [{ id: "a", arriveDate: "2026-11-05", departDate: "2026-11-07" }] });
    expect(s.pending).toBe(0);
    expect(ids(s.rows.stops)).toEqual(["b", "a"]);
    expect(s.rows.stops[1].departDate).toBe("2026-11-07");
  });

  it("touchedPlacements keeps only moved rows (CMP-2, Review Focus 2)", () => {
    expect(touchedPlacements(stopsABC, stopsACB).map((p) => p.id).sort()).toEqual(["b", "c"]);
  });

  it("revert puts rows back in plan order (CMP-3)", () => {
    const s = planEditorReducer(initPlanEditor(rowsAB), { type: "begin", rows: rowsBA });
    const r = planEditorReducer(s, { type: "revert", restore: { placements: touchedPlacements(rowsBA.stops, rowsAB.stops) } });
    expect(r.rows.stops.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("a failed write while a snapshot is held: revert, then settle adopts the held rows", () => {
    let s = initPlanEditor(rowsAB);
    s = planEditorReducer(s, { type: "begin", rows: rowsBA });
    s = planEditorReducer(s, { type: "props", rows: rowsAB_withRename });
    s = planEditorReducer(s, { type: "revert", restore: { placements: touchedPlacements(rowsBA.stops, rowsAB.stops) } });
    expect(ids(s.rows.stops)).toEqual(["a", "b"]);
    expect(s.rows.stops[0].name).toBe("Lisbon");
    s = planEditorReducer(s, { type: "settle" });
    expect(s.pending).toBe(0);
    expect(s.held).toBeNull();
    expect(s.rows.stops[0].name).toBe("Renamed");
  });

  it("overlapping writes adopt the held rows only when the last one settles", () => {
    let s = initPlanEditor(rowsAB);
    s = planEditorReducer(s, { type: "begin", rows: rowsBA });
    s = planEditorReducer(s, { type: "begin", rows: rowsBA });
    s = planEditorReducer(s, { type: "props", rows: rowsAB_withRename });
    s = planEditorReducer(s, { type: "settle" });
    expect(s.pending).toBe(1);
    expect(ids(s.rows.stops)).toEqual(["b", "a"]);
    expect(s.held).not.toBeNull();
    s = planEditorReducer(s, { type: "settle" });
    expect(s.pending).toBe(0);
    expect(ids(s.rows.stops)).toEqual(["a", "b"]);
    expect(s.rows.stops[0].name).toBe("Renamed");
  });

  it("sameRows compares by content, not reference", () => {
    expect(sameRows(rowsAB, structuredClone(rowsAB))).toBe(true);
    expect(sameRows(rowsAB, rowsAB_withRename)).toBe(false);
    expect(sameRows(rowsAB, rows([sa, { ...sb, pinned: true }]))).toBe(false);
  });
});

describe("reorderCommand (ported from handleDragEnd's stop drag)", () => {
  it("blocks dragging a pinned scheduled stop (was the handler-capture toast test)", () => {
    const s = initPlanEditor(rows([{ ...sa, pinned: true }, sb]));
    expect(reorderCommand(s, { activeId: "a", overId: "b" })).toBeNull();
  });

  it("does not block a scheduled stop that is not pinned, and asks for the reflow", () => {
    const s = initPlanEditor(rowsAB);
    const cmd = reorderCommand(s, { activeId: "b", overId: "a" })!;
    expect(cmd.request).toEqual({ items: [{ id: "b" }, { id: "a" }], movedStopIds: ["b"] });
    // The optimistic rows predict the server's span reflow, so plan order keeps the drop.
    expect(ids(cmd.rows.stops)).toEqual(["b", "a"]);
    expect(cmd.rows.stops.map((x) => [x.arriveDate, x.departDate])).toEqual([
      ["2026-11-01", "2026-11-03"], ["2026-11-03", "2026-11-06"],
    ]);
    expect(ids(cmd.before.placements).sort()).toEqual(["a", "b"]);
    expect(cmd.before.placements.find((p) => p.id === "b")).toEqual({
      id: "b", sortOrder: 1, arriveDate: "2026-11-04", departDate: "2026-11-06",
    });
  });

  it("a scheduled self-drop is a no-op", () => {
    expect(reorderCommand(initPlanEditor(rowsAB), { activeId: "a", overId: "a" })).toBeNull();
  });

  it("reorders a rough stop within its container; dates never move", () => {
    const s = initPlanEditor(rows(stopsABC));
    const cmd = reorderCommand(s, { activeId: "c", overId: "b" })!;
    expect(cmd.request).toEqual({
      items: [{ id: "a" }, { id: "c" }, { id: "b" }],
      movedStopIds: ["c"],
    });
    expect(ids(cmd.rows.stops)).toEqual(["a", "c", "b"]);
    expect(cmd.rows.stops.map((x) => x.sortOrder)).toEqual([0, 1, 2]);
    expect(ids(cmd.before.placements).sort()).toEqual(["b", "c"]);
  });
});

describe("setNightsCommand", () => {
  it("moves a scheduled stop's depart date, in plan order", () => {
    const cmd = setNightsCommand(initPlanEditor(rowsAB), { stopId: "a", nights: 5 });
    expect(cmd.rows.stops.find((x) => x.id === "a")!.departDate).toBe("2026-11-06");
    expect(cmd.before).toEqual({ placements: [{ id: "a", sortOrder: 0, arriveDate: "2026-11-01", departDate: "2026-11-04" }] });
  });

  it("writes nights on a rough stop", () => {
    const cmd = setNightsCommand(initPlanEditor(rows(stopsABC)), { stopId: "a", nights: 4 });
    expect(cmd.rows.stops.find((x) => x.id === "a")!.nights).toBe(4);
    expect(cmd.before).toEqual({ placements: [], nights: [{ id: "a", nights: 2 }] });
  });

  it("a failed rough setNights puts the nights back", () => {
    const s0 = initPlanEditor(rows(stopsABC));
    const cmd = setNightsCommand(s0, { stopId: "a", nights: 4 });
    let s = planEditorReducer(s0, { type: "begin", rows: cmd.rows });
    s = planEditorReducer(s, { type: "revert", restore: cmd.before });
    expect(s.rows.stops.find((x) => x.id === "a")!.nights).toBe(2);
  });
});
