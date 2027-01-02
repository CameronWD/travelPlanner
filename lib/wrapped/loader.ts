import "server-only";
import { smallPhotoUrl } from "@/lib/attachment-url";
import { db } from "@/lib/db";
import { orderPlanStops } from "@/lib/plan-order";
import { snackStop } from "@/lib/snacks";
import { stopHue } from "@/lib/stop-colours";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { TRAVELLER_SELECT, travellerFirstName, type TravellerLike } from "@/lib/traveller";
import { legEndPoints } from "@/lib/travel-stats-loader";
import type { StopTone, WrappedInput, WrappedPerson, WrappedPhoto } from "@/lib/wrapped/types";

const photo = (url: string): WrappedPhoto => ({ url, smallUrl: smallPhotoUrl(url) });

export function toWrappedPerson(u: TravellerLike): WrappedPerson {
  const name = travellerFirstName(u);
  return { id: u.id, name, initial: [...name][0]!.toUpperCase() };
}

// The caller has already access-checked `tripId`.
export async function loadWrappedInput(tripId: string, viewerId: string): Promise<WrappedInput | null> {
  const trip = await db.trip.findFirst({
    where: { id: tripId, deletedAt: null },
    select: { name: true, startDate: true, endDate: true, homeName: true, homeLat: true, homeLng: true },
  });
  if (!trip?.startDate) return null;

  const visibility = await loadSurpriseVisibility(tripId, viewerId);

  const [members, stops, transports, entries, snacks, items] = await Promise.all([
    db.tripMember.findMany({
      where: { tripId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { user: { select: TRAVELLER_SELECT } },
    }),
    db.stop.findMany({
      where: { tripId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true, lat: true, lng: true },
    }),
    db.transport.findMany({
      where: { tripId },
      select: {
        mode: true,
        fromStopId: true,
        toStopId: true,
        depIsHome: true,
        arrIsHome: true,
        depAt: true,
        arrAt: true,
      },
    }),
    db.journalEntry.findMany({
      where: { tripId },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { date: true, authorId: true, body: true, photo: { select: { mime: true, url: true } } },
    }),
    db.snack.findMany({
      where: { tripId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        date: true,
        name: true,
        stopId: true,
        createdAt: true,
        verdicts: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { authorId: true, score: true, comment: true },
        },
      },
    }),
    db.item.findMany({
      where: { tripId, date: { not: null }, skipped: false, ...visibility.where.item },
      orderBy: [{ date: "asc" }, { startTime: "asc" }, { sortOrder: "asc" }],
      select: { date: true, title: true, startTime: true, category: true },
    }),
  ]);

  const judged = snacks.filter((s) => s.verdicts.some((v) => v.authorId === viewerId));
  const attachments = judged.length
    ? await db.attachment.findMany({
        where: { tripId, targetType: "SNACK", targetId: { in: judged.map((s) => s.id) } },
        orderBy: { createdAt: "desc" },
        select: { url: true, targetId: true },
      })
    : [];
  const photoBySnack = new Map<string, WrappedPhoto>();
  for (const a of attachments) {
    if (a.targetId && !photoBySnack.has(a.targetId)) photoBySnack.set(a.targetId, photo(a.url));
  }

  const hidden = new Set(visibility.hiddenStopIds);
  const stopsById = new Map(stops.map((s) => [s.id, s]));
  const home = trip.homeLat != null && trip.homeLng != null ? { lat: trip.homeLat, lng: trip.homeLng } : null;
  const dated = stops.filter(
    (s): s is typeof s & { arriveDate: string; departDate: string } => s.arriveDate != null && s.departDate != null,
  );

  return {
    audience: "traveller",
    trip: {
      name: trip.name,
      startDate: trip.startDate,
      endDate: trip.endDate ?? trip.startDate,
      homeName: trip.homeName,
    },
    people: members.map((m) => toWrappedPerson(m.user)),
    stops: orderPlanStops(dated)
      .filter((s) => !hidden.has(s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        arriveDate: s.arriveDate,
        departDate: s.departDate,
        tone: stopHue(s.sortOrder) as StopTone,
      })),
    legs: transports.map((t) => ({
      mode: t.mode,
      fromStopId: t.fromStopId,
      toStopId: t.toStopId,
      ...legEndPoints(t, stopsById, home),
      depAt: t.depAt,
      arrAt: t.arrAt,
    })),
    journal: entries
      .filter((e) => e.photo.mime.startsWith("image/"))
      .map((e) => ({ date: e.date, authorId: e.authorId, caption: e.body, photo: photo(e.photo.url) })),
    snacks: judged.map((s) => {
      // Resolved against every dated Stop, then hidden: filtering first would move a Changeover-day Snack to the visible Stop.
      const stopId = snackStop(s.date, s.stopId, stops)?.id ?? null;
      return {
        id: s.id,
        date: s.date,
        name: s.name,
        stopId: stopId && !hidden.has(stopId) ? stopId : null,
        createdAt: s.createdAt.toISOString(),
        photo: photoBySnack.get(s.id) ?? null,
        verdicts: s.verdicts.map((v) => ({ authorId: v.authorId, score: v.score, comment: v.comment })),
      };
    }),
    items: items.map((i) => ({ date: i.date!, title: i.title, startTime: i.startTime, category: i.category })),
  };
}
