import { journeyHome, journeyOut, type ConnectionLeg } from "@/lib/connections";
import { groupTransportsBySlot, HEAD_SLOT, type AnchorStopLike, type AnchorTransportLike } from "@/lib/transport-anchor";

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

export function orderPlanLegs<T extends GapLeg & ConnectionLeg & AnchorTransportLike>(
  legs: readonly T[],
  orderedStops: readonly AnchorStopLike[],
): T[] {
  const out = journeyOut(legs, orderedStops[0]?.id ?? null);
  const back = journeyHome(legs, orderedStops.at(-1)?.id ?? null).filter((t) => !out.includes(t));
  const slots = groupTransportsBySlot(legs, orderedStops, new Set([...out, ...back].map((t) => t.id)));
  const gaps = [
    [...out, ...(slots.get(HEAD_SLOT) ?? [])],
    ...orderedStops.map((s, i) => [...(slots.get(s.id) ?? []), ...(i === orderedStops.length - 1 ? back : [])]),
  ];
  return gaps.flatMap(orderLegsInGap);
}
