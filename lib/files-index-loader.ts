import { db } from "@/lib/db";
import { tripPath } from "@/lib/trip-path";
import { serializePlanHash } from "@/lib/plan/plan-hash";
import type { TargetType } from "@/lib/enum-values";
import type { FileOwner } from "@/lib/attachment-view";
import { instantToZonedDateISO } from "@/lib/tz";
import { resolveEndpointZones } from "@/lib/time-display";
import { addDays } from "@/lib/dates";

export interface OwnerRef {
  targetType: TargetType;
  targetId: string | null;
}

export const REMOVED_OWNER: FileOwner = { label: "(removed)", href: null };

export function ownerKey(targetType: TargetType, targetId: string): string {
  return `${targetType}:${targetId}`;
}

/**
 * Files is the Trip's complete index (CONTEXT.md "Attachment"; spec
 * 2026-10-02 §C): every non-Trip file names its owner and links to where
 * it lives. One query per owner type, scoped to the Trip and to the ids
 * actually present, plus one for Transport endpoints. An owner that no
 * longer exists is simply absent — the page shows REMOVED_OWNER. A Stop in
 * `hiddenStopIds` (a Surprise the viewer may not see inside) is never named,
 * linked or placed: a Transport leg that touches one is labelled by its other
 * end, as a leg with no Stop at that end is.
 */
export async function loadFileOwners(
  tripId: string,
  ref: string,
  refs: OwnerRef[],
  hiddenStopIds: readonly string[] = [],
): Promise<Map<string, FileOwner>> {
  const hidden = new Set(hiddenStopIds);
  const shown = (id: string | null | undefined): string | null => (id && !hidden.has(id) ? id : null);
  const idsOf = (type: TargetType) =>
    refs.filter((r) => r.targetType === type && r.targetId).map((r) => r.targetId as string);

  const [stops, items, transports, accommodations, snacks] = await Promise.all([
    db.stop.findMany({ where: { tripId, id: { in: idsOf("STOP") } }, select: { id: true, name: true } }),
    db.item.findMany({ where: { tripId, id: { in: idsOf("ITEM") } }, select: { id: true, title: true, date: true, stopId: true } }),
    db.transport.findMany({
      where: { tripId, id: { in: idsOf("TRANSPORT") } },
      select: {
        id: true, fromStopId: true, toStopId: true, depIsHome: true, arrIsHome: true, depPlace: true, arrPlace: true,
        depAt: true, depTimezone: true, arrTimezone: true,
      },
    }),
    db.accommodation.findMany({ where: { tripId, id: { in: idsOf("ACCOMMODATION") } }, select: { id: true, name: true, stopId: true, checkIn: true, checkOut: true } }),
    db.snack.findMany({ where: { tripId, id: { in: idsOf("SNACK") } }, select: { id: true, name: true } }),
  ]);
  const trip = transports.some((t) => t.depIsHome || t.arrIsHome)
    ? await db.trip.findUnique({ where: { id: tripId }, select: { homeName: true, homeTimezone: true } })
    : null;
  const homeName = trip?.homeName ?? "Home";

  const legStopIds = transports.flatMap((t) => [shown(t.fromStopId), shown(t.toStopId)]).filter((id): id is string => id !== null);
  const legStops =
    legStopIds.length > 0
      ? await db.stop.findMany({ where: { tripId, id: { in: legStopIds } }, select: { id: true, name: true, timezone: true } })
      : [];
  const stopName = new Map([...stops, ...legStops].map((s) => [s.id, s.name] as const));
  const stopZone = new Map(legStops.map((s) => [s.id, s.timezone] as const));

  const planWith = (stopId: string | null | undefined) =>
    shown(stopId) ? tripPath(ref, `/plan#${serializePlanHash({ open: [stopId as string], day: null })}`) : tripPath(ref, "/plan");

  const owners = new Map<string, FileOwner>();
  for (const s of stops) {
    owners.set(ownerKey("STOP", s.id), { label: s.name, href: planWith(s.id), place: { targetType: "STOP", stopId: shown(s.id), date: null } });
  }
  for (const i of items) {
    owners.set(ownerKey("ITEM", i.id), {
      label: i.title,
      href: i.date ? tripPath(ref, `/day/${i.date}`) : shown(i.stopId) ? planWith(i.stopId) : tripPath(ref, "/wishlist"),
      place: { targetType: "ITEM", stopId: shown(i.stopId), date: i.date ?? null },
    });
  }
  for (const t of transports) {
    // A leg with an unnamed end names the end it has — never a bare "?" (LA-162).
    const fromId = shown(t.fromStopId);
    const toId = shown(t.toStopId);
    // An end with no Stop is named by its point, as the Plan names it; a hidden Stop's end stays unnamed.
    const from = t.depIsHome ? homeName : fromId ? stopName.get(fromId) : t.fromStopId ? undefined : t.depPlace?.trim() || undefined;
    const to = t.arrIsHome ? homeName : toId ? stopName.get(toId) : t.toStopId ? undefined : t.arrPlace?.trim() || undefined;
    const label = from && to ? `${from} → ${to}` : to ? `→ ${to}` : from ? `${from} →` : "Transport";
    const { depTz: zone } = resolveEndpointZones(
      (fromId ? stopZone.get(fromId) : null) ?? t.depTimezone,
      (toId ? stopZone.get(toId) : null) ?? t.arrTimezone,
      { depIsHome: t.depIsHome, arrIsHome: t.arrIsHome, homeTimezone: trip?.homeTimezone },
    );
    owners.set(ownerKey("TRANSPORT", t.id), {
      label,
      href: planWith(t.fromStopId),
      place: { targetType: "TRANSPORT", stopId: fromId, date: t.depAt ? instantToZonedDateISO(t.depAt, zone) : null },
    });
  }
  for (const a of accommodations) {
    const placed = shown(a.stopId) !== null;
    const lastNight = a.checkOut > a.checkIn ? addDays(a.checkOut, -1) : a.checkIn;
    owners.set(ownerKey("ACCOMMODATION", a.id), {
      label: a.name,
      href: planWith(a.stopId),
      place: { targetType: "ACCOMMODATION", stopId: shown(a.stopId), date: placed ? a.checkIn : null, until: placed ? lastNight : null },
    });
  }
  for (const sn of snacks) {
    owners.set(ownerKey("SNACK", sn.id), { label: `Snack · ${sn.name}`, href: tripPath(ref, "/snacks") });
  }
  for (const r of refs) {
    if (r.targetType === "JOURNAL" && r.targetId) {
      owners.set(ownerKey("JOURNAL", r.targetId), { label: `Journal · ${r.targetId}`, href: tripPath(ref, "/journal") });
    }
  }
  return owners;
}
