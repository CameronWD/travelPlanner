import { instantToZonedDateISO } from "@/lib/tz";
import type { Flag, FlagStop, FlagTransport } from "@/lib/flags";

export interface WhollyPastContext {
  today: string | null | undefined;
  tripEnd: string;
  stops: FlagStop[];
  transports: FlagTransport[];
  homeTimezone?: string | null;
}

function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

const tzOf = (stop: FlagStop | undefined | null) => stop?.timezone ?? "UTC";

export function departureDayInZone(t: FlagTransport, stopById: ReadonlyMap<string, FlagStop>, homeTimezone?: string | null): string | null {
  const dep = toDate(t.depAt);
  if (!dep) return null;
  const fromStop = t.fromStopId ? stopById.get(t.fromStopId) : undefined;
  const depTz = (t.depIsHome && homeTimezone) || (!fromStop && t.depTimezone) || tzOf(fromStop);
  return instantToZonedDateISO(dep, depTz);
}

export function arrivalDayInZone(t: FlagTransport, stopById: ReadonlyMap<string, FlagStop>, homeTimezone?: string | null): string | null {
  const arr = toDate(t.arrAt);
  if (!arr) return null;
  const toStop = t.toStopId ? stopById.get(t.toStopId) : undefined;
  const arrTz = (t.arrIsHome && homeTimezone) || (!toStop && t.arrTimezone) || tzOf(toStop ?? (t.fromStopId ? stopById.get(t.fromStopId) : undefined));
  return instantToZonedDateISO(arr, arrTz);
}

const NIGHT_PREFIXES = ["stop-no-accom-", "accom-gap-"];

export function dropWhollyPast(flags: Flag[], ctx: WhollyPastContext): Flag[] {
  const { today } = ctx;
  if (!today) return flags;
  if (ctx.tripEnd < today) return [];

  const stopById = new Map(ctx.stops.map((s) => [s.id, s]));
  const transportById = new Map(ctx.transports.map((t) => [t.id, t]));
  const arrivalDay = (transportId: string | undefined) => {
    const t = transportId ? transportById.get(transportId) : undefined;
    return t ? (arrivalDayInZone(t, stopById, ctx.homeTimezone) ?? departureDayInZone(t, stopById, ctx.homeTimezone)) : null;
  };

  const whollyPast = (f: Flag): boolean => {
    if (f.id === "missing-home-return") return false;
    if (f.id === "missing-home-outbound" || f.id.startsWith("missing-connection-")) {
      const to = f.connection ? stopById.get(f.connection.to) : undefined;
      return !!to && to.arriveDate < today;
    }
    if (f.id.startsWith("drive-short-")) {
      const day = arrivalDay(f.rearrive?.transportId);
      return day !== null && day < today;
    }
    if (f.targetType === "STOP") {
      const stop = f.targetId ? stopById.get(f.targetId) : undefined;
      if (!stop) return false;
      return NIGHT_PREFIXES.some((p) => f.id.startsWith(p)) ? stop.departDate <= today : stop.departDate < today;
    }
    if (f.targetType === "TRANSPORT" && f.targetId) {
      const day = arrivalDay(f.targetId);
      return day !== null && day < today;
    }
    if (f.date) return f.date < today;
    if (f.targetType === "ITEM" && f.id.startsWith("item-late-slot-") && f.stopId) {
      const stop = stopById.get(f.stopId);
      return !!stop && stop.departDate < today;
    }
    return false;
  };

  return flags.filter((f) => !whollyPast(f));
}
