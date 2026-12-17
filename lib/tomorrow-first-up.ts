import type { NowNextTimed } from "@/lib/now-next";

export type FirstUp =
  | { kind: "none" }
  | { kind: "item"; id: string; time: string; title: string }
  | { kind: "departure"; transportId: string; time: string; label: string };

export function firstUpTomorrow(i: {
  timed: NowNextTimed[];
  departure: { transportId: string; time: string; label: string } | null;
}): FirstUp {
  const item = i.timed
    .filter((t) => t.type === "item")
    .reduce<NowNextTimed | null>((first, t) => (!first || t.time < first.time ? t : first), null);
  if (i.departure && (!item || i.departure.time <= item.time)) return { kind: "departure", ...i.departure };
  if (item) return { kind: "item", id: item.id, time: item.time, title: item.title };
  return { kind: "none" };
}
