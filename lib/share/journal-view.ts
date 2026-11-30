import { formatDayMonth } from "@/lib/dates";
import { stopForDate } from "@/lib/itinerary";
import { instantToZonedDateISO } from "@/lib/tz";
import type { TravellerLike } from "@/lib/traveller";

export interface ShareJournalEntryRow {
  date: string;
  authorId: string;
  body: string;
  createdAt: Date;
  author: TravellerLike;
}

export interface ShareJournalPhotoRow {
  id: string;
  targetId: string | null;
  uploadedById: string;
  createdAt: Date;
  uploadedBy: TravellerLike;
}

export function latestJournalCards<C extends { dateISO: string }>(cards: readonly C[], days = 2): C[] {
  const keep = new Set([...new Set(cards.map((c) => c.dateISO))].sort().reverse().slice(0, days));
  return cards.filter((c) => keep.has(c.dateISO));
}

export function lastEntryLabel(
  cards: readonly { createdAt: string }[],
  now: Date,
  timeZone: string,
): string | null {
  if (cards.length === 0) return null;
  const newest = cards.reduce((a, b) => (b.createdAt > a.createdAt ? b : a)).createdAt;
  const ms = Math.max(0, now.getTime() - new Date(newest).getTime());
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (ms < 60_000) return "Last entry just now";
  if (ms < 3_600_000) return `Last entry ${plural(Math.floor(ms / 60_000), "minute")}`;
  if (ms < 86_400_000) return `Last entry ${plural(Math.floor(ms / 3_600_000), "hour")}`;
  if (ms < 7 * 86_400_000) return `Last entry ${plural(Math.floor(ms / 86_400_000), "day")}`;
  return `Last entry on ${formatDayMonth(instantToZonedDateISO(newest, timeZone))}`;
}

export function journalStopId(
  stops: readonly { id: string; arriveDate: string; departDate: string }[],
  dateISO: string,
): string | null {
  const covering = stopForDate(stops, dateISO);
  if (covering) return covering.id;
  const left = stops.filter((s) => s.departDate < dateISO);
  if (left.length > 0) return left.reduce((a, b) => (b.departDate >= a.departDate ? b : a)).id;
  return stops[0]?.id ?? null;
}

export function cardsByDate<C extends { dateISO: string }>(cards: readonly C[]): Map<string, C[]> {
  const out = new Map<string, C[]>();
  for (const c of cards) {
    const list = out.get(c.dateISO);
    if (list) list.push(c);
    else out.set(c.dateISO, [c]);
  }
  return out;
}

export function groupJourney<C extends { dateISO: string }>(
  cards: readonly C[],
  stops: readonly { id: string; name: string; arriveDate: string; departDate: string }[],
): {
  stopId: string | null;
  name: string | null;
  arriveDate: string | null;
  departDate: string | null;
  days: { dateISO: string; cards: C[] }[];
}[] {
  const byDate = cardsByDate(cards);
  const groups: ReturnType<typeof groupJourney<C>> = [];
  for (const dateISO of [...byDate.keys()].sort()) {
    const stopId = journalStopId(stops, dateISO);
    const last = groups[groups.length - 1];
    const day = { dateISO, cards: byDate.get(dateISO)! };
    if (last && last.stopId === stopId) {
      last.days.push(day);
      continue;
    }
    const stop = stops.find((s) => s.id === stopId);
    groups.push({
      stopId,
      name: stop?.name ?? null,
      arriveDate: stop?.arriveDate ?? null,
      departDate: stop?.departDate ?? null,
      days: [day],
    });
  }
  return groups;
}
