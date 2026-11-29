import { tightFlagItems } from "@/lib/tight-flag-id";
import type { HopModeChoice } from "@/lib/travel-times/hops";
import type { DayHopWarning, DayMarkedFine, DayHopsView } from "@/lib/day-hops-view";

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

export function placeHopConnectors(timedRowItemIds: (string | null)[], view: DayHopsView): Map<string, HopConnectorModel> {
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

  const out = new Map<string, HopConnectorModel>();
  const used = new Set<string>();
  for (const hop of view.hops) {
    const row = rowOf.get(hop.toItemId);
    if (row === undefined) continue;
    const key = pairKey(hop.fromItemId, hop.toItemId);
    used.add(key);
    out.set(hop.toItemId, {
      toItemId: hop.toItemId,
      fromTitle: hop.fromTitle,
      showFrom: hop.start === true || timedRowItemIds[row - 1] !== hop.fromItemId,
      minutes: hop.minutes,
      travel: hop.travel,
      estimated: hop.estimated,
      chooser: hop.start ? null : { fromItemId: hop.fromItemId, toItemId: hop.toItemId, mode: hop.mode, modeSetByHand: hop.modeSetByHand },
      warning: warnings.get(key) ?? null,
      markedFine: markedFine.get(key) ?? null,
    });
  }

  for (const [key, warning] of warnings) {
    const hop = warning.hop;
    if (used.has(key) || !hop || !rowOf.has(hop.toItemId)) continue;
    out.set(hop.toItemId, {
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
    if (used.has(key) || !pair || !rowOf.has(pair.toItemId) || out.has(pair.toItemId)) continue;
    out.set(pair.toItemId, {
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
