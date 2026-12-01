import { findOutboundLeg, findReturnLeg } from "@/lib/home-base";
import { isConnection, type ConnectionLeg } from "@/lib/connections";
import { formatDuration } from "@/lib/transport";

export type JourneyLeg = ConnectionLeg & {
  depCountryCode?: string | null; arrCountryCode?: string | null;
  depLat?: number | null; depLng?: number | null; arrLat?: number | null; arrLng?: number | null;
  depTimezone?: string | null; arrTimezone?: string | null;
};
export type JourneyPoint = { name: string; placeId: string | null; lat: number | null; lng: number | null; countryCode: string | null; timezone: string | null };
export type Shortfall = { direction: "out" | "home"; point: JourneyPoint; edgeLeg: JourneyLeg };

const MINUTE = 60_000;

type TimeIn = Date | string | null | undefined;
const toDate = (v: TimeIn) => (v ? new Date(v) : null);

export function journeyLegs(legs: readonly (Omit<JourneyLeg, "depAt" | "arrAt"> & { depAt?: TimeIn; arrAt?: TimeIn })[]): JourneyLeg[] {
  return legs.map((t) => ({ ...t, depAt: toDate(t.depAt), arrAt: toDate(t.arrAt) }));
}

const byId = (x: JourneyLeg, y: JourneyLeg) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

const latestArrival = (x: JourneyLeg, y: JourneyLeg) => {
  const tx = x.arrAt?.getTime();
  const ty = y.arrAt?.getTime();
  if (tx !== ty) {
    if (tx === undefined) return 1;
    if (ty === undefined) return -1;
    return ty - tx;
  }
  return byId(x, y);
};

const earliestDeparture = (x: JourneyLeg, y: JourneyLeg) => {
  const tx = x.depAt?.getTime() ?? Infinity;
  const ty = y.depAt?.getTime() ?? Infinity;
  if (tx !== ty) return tx < ty ? -1 : 1;
  return byId(x, y);
};

function journeyHead(legs: readonly JourneyLeg[], first: JourneyLeg): JourneyLeg {
  const seen = new Set([first]);
  let head = first;
  for (;;) {
    const prev = legs.filter((p) => !seen.has(p) && isConnection(p, head)).sort(latestArrival)[0];
    if (!prev) return head;
    seen.add(prev);
    head = prev;
  }
}

function journeyTail(legs: readonly JourneyLeg[], first: JourneyLeg): JourneyLeg {
  const seen = new Set([first]);
  let tail = first;
  for (;;) {
    const next = legs.filter((n) => !seen.has(n) && isConnection(tail, n)).sort(earliestDeparture)[0];
    if (!next) return tail;
    seen.add(next);
    tail = next;
  }
}

const orNull = <T>(v: T | null | undefined) => v ?? null;

export function journeyShortfalls(
  legs: readonly JourneyLeg[], firstStopId: string | null, lastStopId: string | null, roundTrip: boolean,
): { out: Shortfall | null; home: Shortfall | null } {
  let out: Shortfall | null = null;
  const outbound = findOutboundLeg(legs, firstStopId);
  if (outbound) {
    const head = journeyHead(legs, outbound);
    const name = head.depPlace?.trim();
    if (!head.depIsHome && !head.fromStopId && name) {
      out = {
        direction: "out",
        point: {
          name, placeId: orNull(head.depPlaceId), lat: orNull(head.depLat), lng: orNull(head.depLng),
          countryCode: orNull(head.depCountryCode), timezone: orNull(head.depTimezone),
        },
        edgeLeg: head,
      };
    }
  }
  let home: Shortfall | null = null;
  const returning = roundTrip ? findReturnLeg(legs, lastStopId) : null;
  if (returning) {
    const tail = journeyTail(legs, returning);
    const name = tail.arrPlace?.trim();
    if (!tail.arrIsHome && !tail.toStopId && name) {
      home = {
        direction: "home",
        point: {
          name, placeId: orNull(tail.arrPlaceId), lat: orNull(tail.arrLat), lng: orNull(tail.arrLng),
          countryCode: orNull(tail.arrCountryCode), timezone: orNull(tail.arrTimezone),
        },
        edgeLeg: tail,
      };
    }
  }
  return { out, home };
}

export function pointShortName(name: string): string {
  const trimmed = name.trim();
  return /\(([A-Z]{3})\)\s*$/.exec(trimmed)?.[1] ?? trimmed;
}

export type LegTravel = { routeMode: "DRIVE" | "WALK"; minutes: number; estimated: boolean };
export type ReadyLeg = {
  direction: "out" | "home"; mode: "CAR" | "WALK"; point: JourneyPoint;
  depAt: string | null; arrAt: string | null;
  minutes: number; estimated: boolean;
};
export type ReadyLegs = { out: ReadyLeg | null; home: ReadyLeg | null };
export type ReadyLegDraft = Pick<ReadyLeg, "direction"> & Partial<Pick<ReadyLeg, "mode" | "depAt" | "arrAt">> & { point: JourneyPoint | null };

export function readyLegBufferMinutes(s: Shortfall): number {
  const leg = s.edgeLeg;
  if (s.direction === "home") return leg.mode === "FLIGHT" ? 45 : 0;
  if (leg.mode === "FLIGHT") {
    const a = leg.depCountryCode?.toLowerCase();
    const b = leg.arrCountryCode?.toLowerCase();
    return a && b && a !== b ? 120 : 60;
  }
  return leg.mode === "TRAIN" || leg.mode === "BUS" || leg.mode === "FERRY" ? 15 : 0;
}

export function readyLeg(s: Shortfall, travel: LegTravel): ReadyLeg {
  const minutes = Math.round(travel.minutes);
  const buffer = readyLegBufferMinutes(s) * MINUTE;
  const mode = travel.routeMode === "WALK" ? "WALK" : "CAR";
  let depAt: string | null = null;
  let arrAt: string | null = null;
  if (s.direction === "home" && s.edgeLeg.arrAt) {
    const dep = s.edgeLeg.arrAt.getTime() + buffer;
    depAt = new Date(dep).toISOString();
    arrAt = new Date(dep + minutes * MINUTE).toISOString();
  } else if (s.direction === "out" && s.edgeLeg.depAt) {
    const arr = s.edgeLeg.depAt.getTime() - buffer;
    arrAt = new Date(arr).toISOString();
    depAt = new Date(arr - minutes * MINUTE).toISOString();
  }
  return { direction: s.direction, mode, point: s.point, depAt, arrAt, minutes, estimated: travel.estimated };
}

export function readyGapLabel(r: ReadyLeg): string {
  const short = pointShortName(r.point.name);
  const route = r.direction === "home" ? `${short} → home` : `home → ${short}`;
  return `${route} · about ${formatDuration(r.minutes)} ${r.mode === "WALK" ? "walk" : "drive"}${r.estimated ? " (estimated)" : ""}`;
}
