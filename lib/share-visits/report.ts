import "server-only";
import { db } from "@/lib/db";
import { isValidTimeZone } from "@/lib/usage/report-text";
import type { ShareDevice, SharePage } from "./lists";

export type Tally<K> = { key: K; opens: number };

export type ShareVisitsLinkReport = {
  shareLinkId: string;
  tripId: string;
  tripName: string | null;
  label: string | null;
  opens: number;
  visitors: number;
  returningVisitors: number;
  albumOpens: number;
  snackOpens: number;
  travellerOpens: number;
  byDay: { day: string; opens: number }[];
  byCountry: Tally<string | null>[];
  byDevice: Tally<ShareDevice>[];
};

export type ShareVisitsBefore = {
  from: string;
  to: string;
  pageViews: number;
  albumOpens: number;
  snackOpens: number;
  visitorDays: number;
  byCountry: Tally<string | null>[];
  byDevice: Tally<ShareDevice>[];
};

export type ShareVisitsReport = { links: ShareVisitsLinkReport[]; before: ShareVisitsBefore | null };

type VisitRow = {
  shareLinkId: string;
  tripId: string;
  page: SharePage;
  startsVisit: boolean;
  visitorCode: string;
  country: string | null;
  device: ShareDevice;
  byTraveller: boolean;
  day: string;
};

type BackfillRow = { day: string; page: string; country: string | null; device: string; opens: number };

function add<K>(map: Map<K, number>, key: K, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

function tallies<K extends string | null>(map: Map<K, number>): Tally<K>[] {
  return [...map.entries()]
    .map(([key, opens]) => ({ key, opens }))
    .sort((a, b) => b.opens - a.opens || (a.key ?? "").localeCompare(b.key ?? ""));
}

export function summariseBackfill(rows: BackfillRow[], visitorDays: number): ShareVisitsBefore | null {
  if (rows.length === 0) return null;
  const byCountry = new Map<string | null, number>();
  const byDevice = new Map<ShareDevice, number>();
  let pageViews = 0;
  let albumOpens = 0;
  let snackOpens = 0;
  let from = rows[0].day;
  let to = rows[0].day;
  for (const row of rows) {
    pageViews += row.opens;
    if (row.page === "journey") albumOpens += row.opens;
    else if (row.page === "snacks") snackOpens += row.opens;
    add(byCountry, row.country, row.opens);
    add(byDevice, row.device as ShareDevice, row.opens);
    if (row.day < from) from = row.day;
    if (row.day > to) to = row.day;
  }
  return { from, to, pageViews, albumOpens, snackOpens, visitorDays, byCountry: tallies(byCountry), byDevice: tallies(byDevice) };
}

export async function readShareVisitsReport(timeZone: string): Promise<ShareVisitsReport> {
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";

  const [visits, backfill, backfillDays] = await Promise.all([
    db.$queryRaw<VisitRow[]>`
      SELECT "shareLinkId", "tripId", "page", "startsVisit", "visitorCode", "country", "device", "byTraveller",
             to_char(("occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS "day"
      FROM "ShareVisit"
    `,
    db.shareVisitBackfill.findMany({ select: { day: true, page: true, country: true, device: true, opens: true } }),
    db.shareVisitBackfillDay.aggregate({ _sum: { visitors: true } }),
  ]);

  const linkIds = new Set(visits.map((v) => v.shareLinkId));
  const tripIds = new Set(visits.map((v) => v.tripId));
  const [links, trips] = await Promise.all([
    db.shareLink.findMany({ where: { id: { in: [...linkIds] } }, select: { id: true, label: true } }),
    db.trip.findMany({ where: { id: { in: [...tripIds] } }, select: { id: true, name: true } }),
  ]);
  const labels = new Map(links.map((l) => [l.id, l.label]));
  const tripNames = new Map(trips.map((t) => [t.id, t.name]));

  const byLink = new Map<string, VisitRow[]>();
  for (const v of visits) {
    const rows = byLink.get(v.shareLinkId);
    if (rows) rows.push(v);
    else byLink.set(v.shareLinkId, [v]);
  }

  const reports: ShareVisitsLinkReport[] = [];
  for (const [shareLinkId, rows] of byLink) {
    const visitors = new Set<string>();
    const startDays = new Map<string, Set<string>>();
    const byDay = new Map<string, number>();
    const byCountry = new Map<string | null, number>();
    const byDevice = new Map<ShareDevice, number>();
    let opens = 0;
    let albumOpens = 0;
    let snackOpens = 0;
    let travellerOpens = 0;

    for (const row of rows) {
      if (row.byTraveller) {
        if (row.startsVisit) travellerOpens++;
        continue;
      }
      visitors.add(row.visitorCode);
      if (row.page === "journey") albumOpens++;
      else if (row.page === "snacks") snackOpens++;
      if (!row.startsVisit) continue;
      opens++;
      add(byDay, row.day);
      add(byCountry, row.country);
      add(byDevice, row.device);
      const days = startDays.get(row.visitorCode);
      if (days) days.add(row.day);
      else startDays.set(row.visitorCode, new Set([row.day]));
    }

    reports.push({
      shareLinkId,
      tripId: rows[0].tripId,
      tripName: tripNames.get(rows[0].tripId) ?? null,
      label: labels.get(shareLinkId) ?? null,
      opens,
      visitors: visitors.size,
      returningVisitors: [...startDays.values()].filter((days) => days.size > 1).length,
      albumOpens,
      snackOpens,
      travellerOpens,
      byDay: [...byDay.entries()].map(([day, n]) => ({ day, opens: n })).sort((a, b) => a.day.localeCompare(b.day)),
      byCountry: tallies(byCountry),
      byDevice: tallies(byDevice),
    });
  }

  reports.sort((a, b) => {
    if ((a.tripName === null) !== (b.tripName === null)) return a.tripName === null ? 1 : -1;
    return (a.tripName ?? "").localeCompare(b.tripName ?? "") || b.opens - a.opens;
  });

  return { links: reports, before: summariseBackfill(backfill, backfillDays._sum.visitors ?? 0) };
}
