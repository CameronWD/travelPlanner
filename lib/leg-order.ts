import { journeyHome, journeyOut, type ConnectionLeg } from "@/lib/connections";
import { HEAD_SLOT, resolveTransportSlot, type AnchorStopLike, type AnchorTransportLike } from "@/lib/transport-anchor";

interface GapLeg {
  sortOrder: number;
  depAt?: Date | string | null;
  arrAt?: Date | string | null;
}

const instant = (at: Date | string | null | undefined) => (at == null ? null : new Date(at).getTime());

export function orderLegsInGap<T extends GapLeg>(legs: readonly T[]): T[] {
  const stored = [...legs].sort((a, b) => a.sortOrder - b.sortOrder);
  const slots = stored.flatMap((t, i) => (instant(t.depAt) === null ? [] : [i]));
  const timed = slots
    .map((i) => stored[i])
    .sort(
      (a, b) =>
        instant(a.depAt)! - instant(b.depAt)! ||
        (instant(a.arrAt) ?? Infinity) - (instant(b.arrAt) ?? Infinity) ||
        a.sortOrder - b.sortOrder,
    );
  slots.forEach((slot, k) => (stored[slot] = timed[k]));
  return stored;
}

type PlanLeg = GapLeg & ConnectionLeg & AnchorTransportLike;

export interface BookendFlags {
  hasHomeBase: boolean;
  hasReturnBookend: boolean;
}

export interface BookendGaps<T> {
  outbound: T[];
  head: T[];
  bySlot: Map<string, T[]>;
  inbound: T[];
  bookendIds: Set<string>;
}

export function planBookendGaps<T extends PlanLeg>({
  legs,
  orderedStops,
  hasHomeBase,
  hasReturnBookend,
}: { legs: readonly T[]; orderedStops: readonly AnchorStopLike[] } & BookendFlags): BookendGaps<T> {
  const lastStopId = orderedStops.at(-1)?.id ?? null;
  const out = journeyOut(legs, orderedStops[0]?.id ?? null);
  const back = journeyHome(legs, lastStopId).filter((t) => !out.includes(t));
  const outDrawn = hasHomeBase ? out : out.slice(-1);
  const backDrawn = hasReturnBookend ? back : back.slice(0, 1);
  const drawn = new Set<T>([...outDrawn, ...backDrawn]);
  const tail = lastStopId ?? HEAD_SLOT;

  // A Leg that only touches Home belongs to its bookend's gap whatever its
  // anchor says: a drive added from Stop 1's day is still the trip out.
  const bookendSlotOf = (t: T) => {
    const stopless = !t.fromStopId && !t.toStopId;
    if ((stopless && t.depIsHome) || out.includes(t)) return HEAD_SLOT;
    if ((stopless && t.arrIsHome) || back.includes(t)) return tail;
    return null;
  };
  const slotOf = (t: T) => bookendSlotOf(t) ?? resolveTransportSlot(t, orderedStops);

  const bySlot = new Map<string, T[]>();
  for (const t of legs) {
    if (drawn.has(t)) continue;
    const slot = slotOf(t);
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), t]);
  }
  for (const [slot, gap] of bySlot) {
    bySlot.set(slot, orderLegsInGap([...gap].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))));
  }

  const take = (slot: string) => {
    const gap = bySlot.get(slot) ?? [];
    bySlot.delete(slot);
    return gap;
  };
  const headJoins = hasHomeBase && out.length > 0;
  const tailJoins = hasReturnBookend && back.length > 0;
  const outbound = orderLegsInGap([...outDrawn, ...(headJoins ? take(HEAD_SLOT) : [])]);
  const inbound = orderLegsInGap([...(tailJoins ? take(tail) : []), ...backDrawn]);
  const bookendIds = new Set(legs.filter((t) => bookendSlotOf(t) !== null).map((t) => t.id));
  return { outbound, head: take(HEAD_SLOT), bySlot, inbound, bookendIds };
}

export function orderPlanLegs<T extends PlanLeg>(
  legs: readonly T[],
  orderedStops: readonly AnchorStopLike[],
  flags: BookendFlags,
): T[] {
  const { outbound, head, bySlot, inbound } = planBookendGaps({ legs, orderedStops, ...flags });
  const lastStopId = orderedStops.at(-1)?.id;
  return [
    ...orderLegsInGap([...outbound, ...head]),
    ...orderedStops.flatMap((s) => {
      const gap = bySlot.get(s.id) ?? [];
      return s.id === lastStopId ? orderLegsInGap([...gap, ...inbound]) : gap;
    }),
  ];
}
