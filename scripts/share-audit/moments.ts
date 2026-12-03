import { addDays, nightsBetween } from "@/lib/dates";
import { instantToZonedTime, zonedWallTimeToInstant } from "@/lib/tz";
import type { SourceSnapshot } from "../preview-trip";

export type MomentId = "before" | "first-leg" | "stop" | "changeover" | "transit" | "last-leg" | "after";
export interface Moment { id: MomentId; label: string; at: Date; why: string }

type AnyStop = SourceSnapshot["stops"][number] | SourceSnapshot["surpriseStops"][number];
type Leg = SourceSnapshot["transports"][number];

function nightsOf(s: AnyStop): number {
  return s.arriveDate && s.departDate ? nightsBetween(s.arriveDate, s.departDate) : (s.nights ?? 0);
}

export function pickMoments(s: SourceSnapshot): Moment[] {
  const homeZone = s.trip.homeTimezone ?? "UTC";
  const all: AnyStop[] = [...s.stops, ...s.surpriseStops]
    .filter((x) => x.arriveDate && x.departDate)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const surpriseIds = new Set(s.surpriseStops.map((x) => x.id));
  const isSurprise = (x: AnyStop) => surpriseIds.has(x.id);
  const zoneOf = (x: AnyStop) => x.timezone ?? "UTC";
  const byId = new Map(all.map((x) => [x.id, x]));
  const tag = (x: AnyStop) => (isSurprise(x) ? `${x.name} (a Surprise)` : x.name);
  const local = (d: Date, zone: string) => `${instantToZonedTime(d, zone)} ${zone}`;

  const legZone = (t: Leg) => (t.fromStopId ? zoneOf(byId.get(t.fromStopId)!) : homeZone);
  const end = (stopId: string | null, isHome: boolean, place: string | null) =>
    stopId ? tag(byId.get(stopId)!) : isHome ? s.trip.homeName ?? "Home" : place ?? "elsewhere";
  const legName = (t: Leg) => `${end(t.fromStopId, t.depIsHome, t.depPlace)} to ${end(t.toStopId, t.arrIsHome, t.arrPlace)}`;
  const midpoint = (t: Leg) => new Date((t.depAt!.getTime() + t.arrAt!.getTime()) / 2);
  const legMoment = (id: MomentId, label: string, t: Leg): Moment => {
    const d = midpoint(t);
    return { id, label, at: d, why: `${legName(t)}, midway at ${local(d, legZone(t))}` };
  };

  const first = all[0];
  const last = all[all.length - 1];
  const timed = s.transports.filter((t) => t.depAt && t.arrAt);

  const before = zonedWallTimeToInstant(addDays(s.trip.startDate!, -5), "12:00", homeZone);
  const after = zonedWallTimeToInstant(addDays(s.trip.endDate!, 2), "12:00", homeZone);

  const firstLeg = timed.filter((t) => t.toStopId === first.id).sort((a, b) => a.depAt!.getTime() - b.depAt!.getTime())[0];

  const scheduled = (x: AnyStop) => s.items.filter((i) => i.stopId === x.id && i.date).length;
  const long = all.filter((x) => nightsOf(x) >= 3);
  const stopPool = [long.filter((x) => !isSurprise(x)), long, all].find((p) => p.length > 0)!;
  const stopPick = stopPool.reduce((best, x) => (scheduled(x) > scheduled(best) ? x : best));
  const stopAt = zonedWallTimeToInstant(addDays(stopPick.arriveDate!, 1), "10:00", zoneOf(stopPick));

  const pairs = all
    .slice(0, -1)
    .map((x, i) => ({ x, i, next: all[i + 1] }))
    .filter((p) => p.next.arriveDate === p.x.departDate);
  const stopIndex = all.indexOf(stopPick);
  const clean = pairs.filter((p) => !isSurprise(p.x) && !isSurprise(p.next));
  const changePick =
    clean.find((p) => p.i > stopIndex) ?? clean[0] ?? pairs.find((p) => p.i > stopIndex) ?? pairs[0];
  const changeZone = zoneOf(changePick.x);
  const changeDefault = zonedWallTimeToInstant(changePick.x.departDate!, "08:00", changeZone);
  const changeLeave = timed.find((t) => t.fromStopId === changePick.x.id && t.toStopId === changePick.next.id);
  const changeAt =
    changeLeave && changeLeave.depAt!.getTime() <= changeDefault.getTime() + 30 * 60_000
      ? new Date(changeLeave.depAt!.getTime() - 3_600_000)
      : changeDefault;
  const changeSurprise = isSurprise(changePick.x) || isSurprise(changePick.next);

  const between = timed.filter((t) => t.fromStopId && t.toStopId && !t.depIsHome && !t.arrIsHome);
  const transitLeg = between.reduce((best, t) =>
    t.arrAt!.getTime() - t.depAt!.getTime() > best.arrAt!.getTime() - best.depAt!.getTime() ? t : best,
  );

  const lastLeg = timed.filter((t) => t.fromStopId === last.id).sort((a, b) => b.depAt!.getTime() - a.depAt!.getTime())[0];

  return [
    { id: "before", label: "Before the trip", at: before, why: `5 days before the start, 12:00 ${homeZone}` },
    legMoment("first-leg", "On the first leg", firstLeg),
    {
      id: "stop",
      label: "At a Stop",
      at: stopAt,
      why: `day 2 of ${tag(stopPick)}, 10:00 ${zoneOf(stopPick)}${isSurprise(stopPick) ? "; only a Surprise qualified" : ""}`,
    },
    {
      id: "changeover",
      label: "On a changeover day",
      at: changeAt,
      why: `${tag(changePick.x)} to ${tag(changePick.next)}, ${local(changeAt, changeZone)} on ${changePick.x.departDate}${changeSurprise ? "; only a Surprise pair qualified" : ""}`,
    },
    legMoment("transit", "In transit", transitLeg),
    legMoment("last-leg", "On the last leg", lastLeg),
    { id: "after", label: "After the trip", at: after, why: `2 days after the end, 12:00 ${homeZone}` },
  ];
}
