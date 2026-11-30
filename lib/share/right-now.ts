export interface MomentLeg {
  id: string;
  depAt: Date | null;
  arrAt: Date | null;
  depDateISO: string | null;
}

export interface MomentJourney {
  fromHome: boolean;
  toHome: boolean;
  toStopId: string | null;
  legs: MomentLeg[];
}

export type Moment =
  | { kind: "home" }
  | { kind: "leg"; legId: string }
  | { kind: "layover"; toHome: boolean; toStopId: string | null; nextLegId: string }
  | { kind: "leaving"; nextLegId: string | null }
  | { kind: "stop" }
  | { kind: "none" };

type TimedLeg = MomentLeg & { depAt: Date; arrAt: Date };

const isTimed = (l: MomentLeg): l is TimedLeg => l.depAt !== null && l.arrAt !== null;

export function rightNowMoment(i: {
  now: Date;
  todayISO: string;
  startDate: string;
  hasCurrentStop: boolean;
  journeys: MomentJourney[];
}): Moment {
  const t = i.now.getTime();
  const timed = i.journeys.map((j) => ({ j, legs: j.legs.filter(isTimed) }));

  for (const { j, legs } of timed) {
    const last = legs.at(-1);
    if (j.toHome && last && last === j.legs.at(-1) && last.arrAt.getTime() <= t) return { kind: "home" };
  }

  for (const { legs } of timed) {
    const inFlight = legs.find((l) => l.depAt.getTime() <= t && t < l.arrAt.getTime());
    if (inFlight) return { kind: "leg", legId: inFlight.id };
  }

  for (const { j, legs } of timed) {
    const landed = legs.findLastIndex((l) => l.arrAt.getTime() <= t);
    const next = landed < 0 ? undefined : legs.slice(landed + 1).find((l) => l.depAt.getTime() > t);
    if (next) return { kind: "layover", toHome: j.toHome, toStopId: j.toStopId, nextLegId: next.id };
  }

  for (const j of i.journeys) {
    const first = j.legs[0];
    if (j.fromHome && first && isTimed(first) && first.depAt.getTime() > t && first.depDateISO === i.todayISO) {
      return { kind: "leaving", nextLegId: first.id };
    }
  }
  if (i.journeys.length === 0 && !i.hasCurrentStop && i.todayISO === i.startDate) return { kind: "leaving", nextLegId: null };

  return i.hasCurrentStop ? { kind: "stop" } : { kind: "none" };
}
