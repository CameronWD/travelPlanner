import { tightFlagItems } from "@/lib/tight-flag-id";
import type { HopModeChoice } from "@/lib/travel-times/hops";
import type { DayHopEntry, DayHopWarning, DayMarkedFine, DayHopsView } from "@/lib/day-hops-view";

export interface HopConnectorModel {
  toItemId: string;
  fromTitle: string;
  showFrom: boolean;
  minutes: number;
  travel: "walk" | "drive" | "transit";
  estimated: boolean;
  chooser: { fromItemId: string; toItemId: string; mode: HopModeChoice; modeSetByHand: boolean } | null;
  warning: DayHopWarning | null;
  markedFine: DayMarkedFine | null;
  noHop?: true;
}

const pairKey = (from: string, to: string) => `${from}|${to}`;
const TRAVEL_OF_MODE = { WALK: "walk", DRIVE: "drive", TRANSIT: "transit" } as const;

export function placeHopConnectors(timedRowItemIds: (string | null)[], view: DayHopsView): Map<string, HopConnectorModel[]> {
  const rowOf = new Map<string, number>();
  timedRowItemIds.forEach((id, i) => {
    if (id) rowOf.set(id, i);
  });

  const warnings = new Map<string, DayHopWarning>();
  for (const w of view.feasibility) {
    const pair = tightFlagItems(w.fine.flagId);
    if (pair) warnings.set(pairKey(pair.fromItemId, pair.toItemId), w);
  }
  const markedFine = new Map<string, DayMarkedFine>();
  for (const m of view.markedFine) {
    const pair = tightFlagItems(m.flagId);
    if (pair) markedFine.set(pairKey(pair.fromItemId, pair.toItemId), m);
  }

  const hopsInto = new Map<string, DayHopEntry[]>();
  for (const hop of view.hops) {
    if (!rowOf.has(hop.toItemId)) continue;
    hopsInto.set(hop.toItemId, [...(hopsInto.get(hop.toItemId) ?? []), hop]);
  }

  const out = new Map<string, HopConnectorModel[]>();
  const add = (toItemId: string, model: HopConnectorModel) => out.set(toItemId, [...(out.get(toItemId) ?? []), model]);
  const used = new Set<string>();

  for (const [toItemId, hops] of hopsInto) {
    const row = rowOf.get(toItemId)!;
    const neighbour = closestAbove(hops, row, rowOf) ?? hops.find((h) => h.start) ?? hops[0];
    for (const hop of [neighbour, ...hops.filter((h) => h !== neighbour)]) {
      const key = pairKey(hop.fromItemId, hop.toItemId);
      const warning = warnings.get(key) ?? null;
      const fine = markedFine.get(key) ?? null;
      used.add(key);
      if (hop !== neighbour && !warning && !fine && !hop.modeSetByHand) continue;
      add(toItemId, {
        toItemId,
        fromTitle: hop.fromTitle,
        showFrom: hop.start === true || timedRowItemIds[row - 1] !== hop.fromItemId,
        minutes: hop.minutes,
        travel: hop.travel,
        estimated: hop.estimated,
        chooser: hop.start ? null : { fromItemId: hop.fromItemId, toItemId: hop.toItemId, mode: hop.mode, modeSetByHand: hop.modeSetByHand },
        warning,
        markedFine: fine,
      });
    }
  }

  for (const [key, warning] of warnings) {
    const hop = warning.hop;
    if (used.has(key) || !hop || !rowOf.has(hop.toItemId)) continue;
    add(hop.toItemId, {
      toItemId: hop.toItemId,
      fromTitle: warning.fine.between.from,
      showFrom: true,
      minutes: 0,
      travel: TRAVEL_OF_MODE[hop.mode],
      estimated: false,
      chooser: { ...hop },
      warning,
      markedFine: null,
    });
  }
  for (const [key, fine] of markedFine) {
    const pair = tightFlagItems(fine.flagId);
    if (used.has(key) || !pair || !rowOf.has(pair.toItemId)) continue;
    add(pair.toItemId, {
      toItemId: pair.toItemId,
      fromTitle: fine.between.from,
      showFrom: true,
      minutes: 0,
      travel: "walk",
      estimated: false,
      chooser: null,
      warning: null,
      markedFine: fine,
      noHop: true,
    });
  }
  return out;
}

function closestAbove(hops: DayHopEntry[], row: number, rowOf: Map<string, number>): DayHopEntry | undefined {
  let best: DayHopEntry | undefined;
  let bestRow = -1;
  for (const hop of hops) {
    const from = rowOf.get(hop.fromItemId);
    if (from !== undefined && from < row && from > bestRow) {
      best = hop;
      bestRow = from;
    }
  }
  return best;
}
