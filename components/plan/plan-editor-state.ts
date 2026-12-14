/**
 * The Plan editor's local rows, as a pure reducer (card 2.G, spec Q7).
 *
 * Five reconciliation rules:
 *  1. Server props are adopted when no write is in flight.
 *  2. Server props that arrive while a write is in flight are held, and
 *     adopted when the last write settles.
 *  3. Props are compared by content, never by reference.
 *  4. An Undo payload carries only the Stops a write touched.
 *  5. `revert` is the one path by which local rows go back.
 *
 * Every row set the reducer stores passes through `orderPlanStops`
 * (ADR 0038; ARCH-CMP-3). The commands are pure ports of the Plan's drag,
 * assign and nights handlers: they return the optimistic rows, the request
 * to send, and the local pre-image (`before`) that puts the rows back if the
 * write fails. `before` is not the server Undo payload: that is
 * `touchedPlacements(settledRows.stops, preRows.stops)`.
 */
import type { ItineraryStop, ItineraryTransport } from "@/components/trip/itinerary-manager";
import { addDays } from "@/lib/dates";
import { orderPlanStops } from "@/lib/plan-order";
import { moveStopInOrder, reflowArrangement } from "@/lib/reorder";

export interface PlanRows { stops: ItineraryStop[]; transports: ItineraryTransport[] }
export interface PlanEditorState {
  rows: PlanRows;          // what renders
  server: PlanRows;        // last server rows adopted
  pending: number;         // writes in flight
  held: PlanRows | null;   // server rows that arrived while pending (rule 2)
  newStopIds: string[];    // ids added by the last adoption (the flash)
}
/** The fields a placement write changes; what Undo writes back. */
export interface StopPlacement { id: string; sortOrder: number; arriveDate: string | null; departDate: string | null }
/**
 * The local pre-image a `revert` writes back (rule 5): Stop placements and
 * rough Stops' nights.
 */
export interface PlanRestore { placements: StopPlacement[]; nights?: { id: string; nights: number | null }[] }

export type PlanEditorEvent =
  | { type: "props"; rows: PlanRows }                                   // rules 1–3
  | { type: "begin"; rows?: PlanRows }                                  // optimistic rows (none: just pending); pending + 1
  | { type: "settle"; rows?: PlanRows; changed?: ChangedDates }         // pending − 1; rows = server-confirmed local rows, or `changed` applied to the current ones
  | { type: "revert"; restore: PlanRestore }                            // rule 5: the one revert path
  | { type: "flashed" };                                                // clear newStopIds

type StopItem = { id: string };
/** A write's confirmed dates (the server's `changed`), by Stop. */
export type ChangedDates = { id: string; arriveDate: string; departDate: string }[];

function ordered(rows: PlanRows): PlanRows {
  return { ...rows, stops: orderPlanStops(rows.stops) };
}

export function initPlanEditor(rows: PlanRows): PlanEditorState {
  return { rows: ordered(rows), server: rows, pending: 0, held: null, newStopIds: [] };
}

/** Rule 1: the props become both what renders and the server baseline. */
function adopt(state: PlanEditorState, rows: PlanRows): PlanEditorState {
  const next = ordered(rows);
  const before = new Set(state.server.stops.map((s) => s.id));
  const added = next.stops.filter((s) => !before.has(s.id)).map((s) => s.id);
  return {
    rows: next,
    server: rows,
    pending: state.pending,
    held: null,
    newStopIds: added.length > 0 ? added : state.newStopIds,
  };
}

export function planEditorReducer(state: PlanEditorState, event: PlanEditorEvent): PlanEditorState {
  switch (event.type) {
    case "props": {
      if (sameRows(event.rows, state.server)) {
        // Rule 3 — and a held snapshot the server has since walked back is stale.
        return state.held ? { ...state, held: null } : state;
      }
      if (state.pending > 0) return { ...state, held: event.rows }; // rule 2
      return adopt(state, event.rows); // rule 1
    }
    case "begin":
      return { ...state, rows: event.rows ? ordered(event.rows) : state.rows, pending: state.pending + 1 };
    case "settle": {
      const pending = Math.max(0, state.pending - 1);
      const rows = event.rows ? ordered(event.rows) : event.changed ? applyChanged(state.rows, event.changed) : state.rows;
      const next: PlanEditorState = { ...state, pending, rows };
      if (pending === 0 && next.held) return adopt(next, next.held); // rule 1, applied late
      return next;
    }
    case "revert": {
      const { placements, nights } = event.restore;
      const byId = new Map(placements.map((p) => [p.id, p]));
      const nightsById = new Map((nights ?? []).map((n) => [n.id, n.nights]));
      const stops = state.rows.stops
        .map((s) => {
          const p = byId.get(s.id);
          const placed = p ? { ...s, sortOrder: p.sortOrder, arriveDate: p.arriveDate, departDate: p.departDate } : s;
          return nightsById.has(s.id) ? { ...placed, nights: nightsById.get(s.id)! } : placed;
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);
      return { ...state, rows: { ...state.rows, stops: orderPlanStops(stops) } };
    }
    case "flashed":
      return state.newStopIds.length === 0 ? state : { ...state, newStopIds: [] };
  }
}

/** JSON with object keys sorted, so key order never reads as a change. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

/**
 * Rule 3: equal by content. Compares every field of every row (so every field
 * the editor renders — a Stop's Stays and Costs, a leg's mode and places —
 * counts), never the array or object references.
 */
export function sameRows(a: PlanRows, b: PlanRows): boolean {
  if (a === b) return true;
  return canonical(a.stops) === canonical(b.stops)
    && canonical(a.transports) === canonical(b.transports);
}

function placementOf(s: StopPlacement): StopPlacement {
  return { id: s.id, sortOrder: s.sortOrder, arriveDate: s.arriveDate, departDate: s.departDate };
}

/**
 * Rule 4: the placements that turn `before` into `after` — only the Stops
 * whose sortOrder or dates differ, carrying their `after` values.
 * Pass (optimistic, current) to get what puts a write back.
 */
export function touchedPlacements(before: ItineraryStop[], after: ItineraryStop[]): StopPlacement[] {
  const prior = new Map(before.map((s) => [s.id, s]));
  const out: StopPlacement[] = [];
  for (const s of after) {
    const p = prior.get(s.id);
    if (!p) continue;
    if (p.sortOrder !== s.sortOrder || p.arriveDate !== s.arriveDate || p.departDate !== s.departDate) {
      out.push(placementOf(s));
    }
  }
  return out;
}

/** Rebuild full Stops from an ordered slim list; sortOrder becomes the index, as the server writes it. */
function fromItems(stops: ItineraryStop[], items: StopItem[]): ItineraryStop[] {
  const byId = new Map(stops.map((s) => [s.id, s]));
  return items.map((slim, idx) => ({ ...byId.get(slim.id)!, sortOrder: idx }));
}

/**
 * The server's span reflow (reflowSpanTx, ADR 0038) predicted locally, so a
 * scheduled drop keeps its new place under `orderPlanStops` until the
 * confirmed `changed` dates arrive.
 */
function predictReflow(stops: ItineraryStop[], movedIds: ReadonlySet<string>): ItineraryStop[] {
  const { results } = reflowArrangement(stops, movedIds);
  const byId = new Map(results.filter((r) => r.changed).map((r) => [r.id, r]));
  return stops.map((s) => {
    const r = byId.get(s.id);
    return r ? { ...s, arriveDate: r.arriveDate, departDate: r.departDate } : s;
  });
}

/**
 * A Stop drag (handleDragEnd's stop branch). Null when the handler bailed:
 * unknown Stop, pinned scheduled Stop (the caller toasts), or scheduled self-drop.
 */
export function reorderCommand(state: PlanEditorState, a: { activeId: string; overId: string }):
  { rows: PlanRows; request: { items: { id: string }[]; movedStopIds: string[] }; before: PlanRestore } | null {
  const { activeId, overId } = a;
  const stops = state.rows.stops;
  const activeStop = stops.find((s) => s.id === activeId);
  if (!activeStop) return null;
  const activeIsScheduled = activeStop.arriveDate !== null;
  if (activeIsScheduled && activeStop.pinned) return null;
  if (activeIsScheduled && activeId === overId) return null;

  const overStop = stops.find((s) => s.id === overId);

  let items: StopItem[];
  if (activeIsScheduled) {
    // moveStopInOrder pins dated stops in place, so reorder the full list:
    // pull the active stop out and reinsert it at the drop target.
    const working = stops.map((s) => ({ id: s.id }));
    working.splice(working.findIndex((s) => s.id === activeId), 1);
    let insertAt = overStop ? working.findIndex((s) => s.id === overId) : -1;
    if (insertAt === -1) insertAt = working.length;
    working.splice(insertAt, 0, { id: activeId });
    items = working;
  } else {
    const containerStops = stops.filter((s) => s.arriveDate === null);
    let targetIndex = containerStops.length;
    if (overStop && overStop.arriveDate === null) {
      const overIdx = containerStops.findIndex((s) => s.id === overId);
      if (overIdx !== -1) targetIndex = overIdx;
    }
    items = moveStopInOrder(stops.map((s) => ({ id: s.id, chapterId: null, arriveDate: s.arriveDate })), activeId, null, targetIndex).map(({ id }) => ({ id }));
  }

  let next = fromItems(stops, items);
  if (activeIsScheduled) next = predictReflow(next, new Set([activeId]));
  next = orderPlanStops(next);
  return {
    rows: { ...state.rows, stops: next },
    request: { items, movedStopIds: [activeId] },
    before: { placements: touchedPlacements(next, stops) },
  };
}

/** −/+ nights (handleSetNights): a scheduled Stop moves its depart date; a rough Stop writes nights. */
export function setNightsCommand(state: PlanEditorState, a: { stopId: string; nights: number }): { rows: PlanRows; before: PlanRestore } {
  const stops = state.rows.stops;
  const next = orderPlanStops(
    stops.map((s) =>
      s.id !== a.stopId ? s : s.arriveDate ? { ...s, departDate: addDays(s.arriveDate, a.nights) } : { ...s, nights: a.nights },
    ),
  );
  const target = stops.find((s) => s.id === a.stopId);
  const nights = target && !target.arriveDate ? [{ id: target.id, nights: target.nights }] : undefined;
  return { rows: { ...state.rows, stops: next }, before: { placements: touchedPlacements(next, stops), ...(nights ? { nights } : {}) } };
}

/** The server's reflowed dates (a write's `changed`), applied in plan order. */
export function applyChanged(rows: PlanRows, changed: ChangedDates): PlanRows {
  if (changed.length === 0) return rows;
  const byId = new Map(changed.map((c) => [c.id, c]));
  return {
    ...rows,
    stops: orderPlanStops(rows.stops.map((s) => {
      const c = byId.get(s.id);
      return c ? { ...s, arriveDate: c.arriveDate, departDate: c.departDate } : s;
    })),
  };
}
