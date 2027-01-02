import "server-only";
import { db } from "@/lib/db";
import { journalWritableDates } from "@/lib/journal-window";
import { loadShareJournal } from "@/lib/share/journal";
import { loadShareStops } from "@/lib/share/lookup";
import { shareTraveller } from "@/lib/share/share-traveller";
import { loadShareSnacks } from "@/lib/share/snacks";
import { scheduledShareStops } from "@/lib/share/view";
import { stopHue } from "@/lib/stop-colours";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { legEndPoints } from "@/lib/travel-stats-loader";
import type { StopTone, WrappedInput } from "@/lib/wrapped/types";

// The caller has resolved `link` with findShareLink and checked includeJournal.
export async function loadShareWrappedInput(link: {
  token: string;
  includeTransport: boolean;
  includeDailyPlans: boolean;
  showTravellers: boolean;
  trip: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    homeName: string | null;
    homeLat: number | null;
    homeLng: number | null;
  };
}): Promise<WrappedInput | null> {
  const { token, trip } = link;
  const { id: tripId, startDate } = trip;
  if (!startDate) return null;
  const endDate = trip.endDate ?? startDate;

  const [visibility, stops] = await Promise.all([loadSurpriseVisibility(tripId, null), loadShareStops(tripId)]);
  const scheduled = scheduledShareStops(stops);

  const [members, transports, entries, { snacks }, items] = await Promise.all([
    db.tripMember.findMany({
      where: { tripId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { user: { select: TRAVELLER_SELECT } },
    }),
    link.includeTransport
      ? db.transport.findMany({
          where: { tripId },
          orderBy: { sortOrder: "asc" },
          select: {
            mode: true,
            fromStopId: true,
            toStopId: true,
            depIsHome: true,
            arrIsHome: true,
            depAt: true,
            arrAt: true,
          },
        })
      : null,
    // The photo route refuses an entry dated outside the Trip.
    loadShareJournal(tripId, journalWritableDates({ startDate, endDate, today: endDate })),
    // Every dated Stop, hidden ones included: without them a Changeover-day Snack moves to the visible Stop.
    loadShareSnacks(tripId, token, { showPhoto: link.showTravellers }, {
      stops: scheduled,
      hiddenStopIds: visibility.hiddenStopIds,
    }),
    link.includeDailyPlans
      ? db.item.findMany({
          where: { tripId, date: { not: null }, skipped: false, hiddenFromShares: false, ...visibility.where.item },
          orderBy: [{ date: "asc" }, { startTime: "asc" }, { sortOrder: "asc" }],
          select: { date: true, title: true, startTime: true, category: true },
        })
      : null,
  ]);

  const hidden = new Set(visibility.hiddenStopIds);
  const stopsById = new Map(stops.map((s) => [s.id, s]));
  const home = trip.homeLat != null && trip.homeLng != null ? { lat: trip.homeLat, lng: trip.homeLng } : null;

  return {
    audience: "share",
    trip: { name: trip.name, startDate, endDate, homeName: trip.homeName },
    people: members.map((m) => {
      const { id, firstName } = shareTraveller(m.user, { token, showPhoto: false });
      return { id, name: firstName, initial: [...firstName][0]!.toUpperCase() };
    }),
    stops: scheduled
      .filter((s) => !hidden.has(s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        arriveDate: s.arriveDate,
        departDate: s.departDate,
        tone: stopHue(s.sortOrder) as StopTone,
      })),
    legs:
      transports &&
      transports.map((t) => ({
        mode: t.mode,
        fromStopId: t.fromStopId,
        toStopId: t.toStopId,
        ...legEndPoints(t, stopsById, home),
        depAt: t.depAt,
        arrAt: t.arrAt,
      })),
    journal: [...entries]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => {
        const url = `/share/${token}/journal-photo/${e.photoId}`;
        return { date: e.date, authorId: e.authorId, caption: e.body, photo: { url, smallUrl: `${url}?size=sm` } };
      }),
    snacks: snacks.map((s) => ({
      id: s.id,
      date: s.date,
      name: s.name,
      stopId: s.stop?.id ?? null,
      createdAt: s.createdAt,
      photo: s.photo && { url: s.photo.url, smallUrl: s.photo.smallUrl },
      verdicts: s.verdicts.flatMap((v) => (v.hidden ? [] : [{ authorId: v.author.id, score: v.score, comment: v.comment }])),
    })),
    items: items && items.map((i) => ({ date: i.date!, title: i.title, startTime: i.startTime, category: i.category })),
  };
}
