/**
 * One-off: a preview copy of a Trip, shifted so "today" is day N.
 *
 *   npx tsx --conditions=react-server scripts/preview-trip.ts \
 *     --source <tripId> --owner-email <email> [--today-day 6] [--name "..."] [--write] [--prod]
 *
 * Dry run unless --write. Local env (whatever the shell has) unless --prod,
 * which loads scripts/load-env.ts before anything touches the database.
 *
 * Two more modes build a local rig from a snapshot file:
 *
 *   --export <dir> --source <tripId> [--prod] [--photos-from <tripId>]
 *     Read-only. Writes <dir>/snapshot.json (the same Surprise-filtered queries
 *     as the preview copy) and prints counts only. --photos-from also saves that
 *     Trip's cover and Journal photos under <dir>/photos/preview/.
 *   --import <dir> --owner-email <email> --name "..."
 *     Writes the snapshot into the LOCAL database with its real dates (no shift,
 *     no Journal entries, no placeholder tickets). Refused with --prod.
 *
 * The source Trip is read-only: this only creates new rows on the new Trip and
 * saves new storage keys. Surprise insides are filtered out in the queries, so
 * they are never loaded, and never printed.
 *
 * Every db/storage module is imported dynamically inside main(), after the
 * optional env load: a static import would evaluate first and pin the local
 * env even under --prod (and tsx's CJS output refuses top-level await).
 */

import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import type {
  Accommodation, Chapter, ChecklistItem, Cost, DayTitle, ExchangeRate, HopMode, Item,
  Stop, Transport, Trip,
} from "@prisma/client";
import { addDays, daysBetween } from "../lib/dates";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

interface Args {
  source: string;
  ownerEmail: string;
  exportDir: string | null;
  importDir: string | null;
  photosFrom: string | null;
  todayDay: number;
  name: string | null;
  write: boolean;
  prod: boolean;
  noFiles: boolean;
}

function parseArgs(argv: string[]): Args {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i === -1) return null;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    return v;
  };
  const exportDir = value("--export");
  const importDir = value("--import");
  const prod = argv.includes("--prod");
  if (importDir && prod) throw new Error("--import writes to the local database and is refused with --prod");
  const source = value("--source");
  const ownerEmail = value("--owner-email");
  if (exportDir && !source) throw new Error("--export needs --source <tripId>");
  if (importDir && (!ownerEmail || !value("--name"))) throw new Error("--import needs --owner-email <email> and --name \"...\"");
  if (!exportDir && !importDir && (!source || !ownerEmail)) {
    throw new Error("Usage: preview-trip.ts --source <tripId> --owner-email <email> [--today-day N] [--name \"...\"] [--write] [--prod]\n       preview-trip.ts --export <dir> --source <tripId> [--prod] [--photos-from <tripId>]\n       preview-trip.ts --import <dir> --owner-email <email> --name \"...\"");
  }
  const todayDay = Number(value("--today-day") ?? "6");
  if (!Number.isInteger(todayDay) || todayDay < 1) throw new Error("--today-day must be a whole number ≥ 1");
  return {
    source: source ?? "",
    ownerEmail: ownerEmail ?? "",
    exportDir,
    importDir,
    photosFrom: value("--photos-from"),
    todayDay,
    name: value("--name"),
    write: argv.includes("--write"),
    prod,
    noFiles: argv.includes("--no-files"),
  };
}

type Db = typeof import("../lib/db").db;

// ---------------------------------------------------------------------------
// Pure plan builder
// ---------------------------------------------------------------------------

/** cuid-shaped: "c" + 24 base-36 chars. Ids are plain strings in the schema. */
export function newId(): string {
  const bytes = randomBytes(24);
  let s = "c";
  for (const b of bytes) s += (b % 36).toString(36);
  return s;
}

const DAY_MS = 24 * 60 * 60 * 1000;

interface SurpriseCols {
  surprisePlannerId: string | null;
  surpriseForIds: string | null;
  surpriseRevealedAt: Date | null;
}

/** Conservative: any unrevealed Surprise, even one whose date has passed. */
export function isSurprise(r: SurpriseCols): boolean {
  return (r.surprisePlannerId !== null || r.surpriseForIds !== null) && r.surpriseRevealedAt === null;
}

const NO_SURPRISE = { surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null } as const;

/** The outside of a Surprise Stop — the only columns ever read for one. */
export const SURPRISE_STOP_OUTSIDE = {
  id: true, name: true, country: true, countryCode: true, region: true, placeId: true,
  lat: true, lng: true, timezone: true, arriveDate: true, departDate: true, nights: true,
  sortOrder: true, pinned: true, chapterId: true, chapterSortOrder: true,
  surprisePlannerId: true, surpriseForIds: true, surpriseRevealedAt: true,
} as const;

export type SurpriseStopOutside = Pick<Stop, keyof typeof SURPRISE_STOP_OUTSIDE>;

export interface SourceSnapshot {
  trip: Trip;
  chapters: Chapter[];
  stops: Stop[];
  surpriseStops: SurpriseStopOutside[];
  transports: Transport[];
  accommodations: Accommodation[];
  items: Item[];
  dayTitles: DayTitle[];
  hopModes: HopMode[];
  costs: Cost[];
  checklistItems: ChecklistItem[];
  exchangeRates: ExchangeRate[];
}

const SNAPSHOT_MODELS: Record<keyof SourceSnapshot, string> = {
  trip: "Trip", chapters: "Chapter", stops: "Stop", surpriseStops: "Stop", transports: "Transport",
  accommodations: "Accommodation", items: "Item", dayTitles: "DayTitle", hopModes: "HopMode",
  costs: "Cost", checklistItems: "ChecklistItem", exchangeRates: "ExchangeRate",
};

export function serializeSnapshot(s: SourceSnapshot): string {
  return JSON.stringify(s, null, 2);
}

export function parseSnapshot(json: string): SourceSnapshot {
  const raw = JSON.parse(json) as Record<keyof SourceSnapshot, Record<string, unknown> | Record<string, unknown>[]>;
  const revive = (model: string, row: Record<string, unknown>) => {
    const out = { ...row };
    for (const f of Prisma.dmmf.datamodel.models.find((m) => m.name === model)!.fields) {
      const v = out[f.name];
      if (v === null || v === undefined) continue;
      if (f.type === "DateTime") out[f.name] = new Date(v as string);
      else if (f.type === "Decimal") out[f.name] = new Prisma.Decimal(v as string);
    }
    return out;
  };
  const out: Record<string, unknown> = {};
  for (const [key, model] of Object.entries(SNAPSHOT_MODELS)) {
    const v = raw[key as keyof SourceSnapshot];
    out[key] = Array.isArray(v) ? v.map((r) => revive(model, r)) : revive(model, v);
  }
  return out as unknown as SourceSnapshot;
}

function hostnameOf(url: string | undefined): string {
  try {
    return new URL(url ?? "").hostname;
  } catch {
    return "";
  }
}

const isLocalHostname = (host: string) => ["localhost", "127.0.0.1", "host.docker.internal"].includes(host);

export function assertLocalDb(url: string | undefined): void {
  const host = hostnameOf(url);
  if (!isLocalHostname(host)) {
    throw new Error(`Refusing: DATABASE_URL host "${host || "(unset)"}" is not a local database`);
  }
}

export function assertLocalStorage(env: Record<string, string | undefined> = process.env): void {
  const driver = env.STORAGE_DRIVER ?? "local";
  if (driver !== "local") throw new Error(`Refusing: STORAGE_DRIVER "${driver}" is not local storage`);
}

export function assertTargetGuards(a: { prod: boolean; write: boolean }, env: Record<string, string | undefined> = process.env): void {
  if (!a.prod) {
    assertLocalDb(env.DATABASE_URL);
    assertLocalStorage(env);
    return;
  }
  const host = hostnameOf(env.DATABASE_URL);
  if (isLocalHostname(host)) throw new Error(`--prod refused: db host is ${host}`);
  // A prod write with local-disk storage commits a Trip whose photos live on this laptop.
  if (a.write && env.STORAGE_DRIVER !== "r2" && env.STORAGE_DRIVER !== "s3") {
    throw new Error(`--prod --write refused: STORAGE_DRIVER is "${env.STORAGE_DRIVER ?? ""}", not r2/s3`);
  }
}

export interface ModelCount {
  copied: number;
  skippedSurprise: number;
  skippedOther: number;
}

export interface PreviewPlan {
  shiftDays: number;
  trip: Prisma.TripUncheckedCreateInput;
  chapters: Prisma.ChapterCreateManyInput[];
  stops: Prisma.StopCreateManyInput[];
  surpriseStopNewIds: Set<string>;
  dayTitles: Prisma.DayTitleCreateManyInput[];
  transports: Prisma.TransportCreateManyInput[];
  accommodations: Prisma.AccommodationCreateManyInput[];
  /** Layered so an Item's sourceItemId is always inserted in an earlier layer. */
  itemLayers: Prisma.ItemCreateManyInput[][];
  hopModes: Prisma.HopModeCreateManyInput[];
  costs: Prisma.CostCreateManyInput[];
  checklistItems: Prisma.ChecklistItemCreateManyInput[];
  exchangeRates: Prisma.ExchangeRateCreateManyInput[];
  counts: Record<string, ModelCount>;
}

function omit<T extends object, K extends keyof T>(row: T, keys: readonly K[]): Omit<T, K> {
  const out = { ...row };
  for (const k of keys) delete out[k];
  return out;
}

const ROW_META = ["id", "createdAt", "updatedAt"] as const;

export function buildPreviewPlan(
  src: SourceSnapshot,
  opts: { newTripId: string; ownerId: string; name: string; shiftDays: number },
): PreviewPlan {
  const { newTripId, ownerId, shiftDays } = opts;
  const sd = (d: string | null) => (d === null ? null : addDays(d, shiftDays));
  const si = (d: Date | null) => (d === null ? null : new Date(d.getTime() + shiftDays * DAY_MS));
  const count = (): ModelCount => ({ copied: 0, skippedSurprise: 0, skippedOther: 0 });
  const counts: Record<string, ModelCount> = {
    chapters: count(), stops: count(), dayTitles: count(), transports: count(), accommodations: count(),
    items: count(), hopModes: count(), costs: count(), checklistItems: count(), exchangeRates: count(),
  };

  const t = src.trip;
  const startDate = sd(t.startDate);
  const trip: Prisma.TripUncheckedCreateInput = {
    id: newTripId,
    name: opts.name,
    startDate,
    endDate: sd(t.endDate),
    hardEndDate: sd(t.hardEndDate),
    roughMonth: startDate ? null : t.roughMonth,
    homeCurrency: t.homeCurrency,
    homeName: t.homeName,
    homePlaceId: t.homePlaceId,
    homeLat: t.homeLat,
    homeLng: t.homeLng,
    homeCountryCode: t.homeCountryCode,
    homeRegion: t.homeRegion,
    homeTimezone: t.homeTimezone,
    homeAddress: t.homeAddress,
    homeAddressLat: t.homeAddressLat,
    homeAddressLng: t.homeAddressLng,
    roundTrip: t.roundTrip,
    chaptersEnabled: t.chaptersEnabled,
    forksEnabled: false,
    whatsAroundEnabled: t.whatsAroundEnabled,
    packingListsOpen: t.packingListsOpen,
    drivingWindingFactor: t.drivingWindingFactor,
    drivingAvgSpeedKph: t.drivingAvgSpeedKph,
    createdById: ownerId,
  };

  const chapterIds = new Map<string, string>();
  const chapters = src.chapters.map((c) => {
    const id = newId();
    chapterIds.set(c.id, id);
    counts.chapters.copied++;
    return {
      ...omit(c, ROW_META),
      id, tripId: newTripId, forkId: null,
      startDate: sd(c.startDate), endDate: sd(c.endDate),
    };
  });

  // Stops: a full row that turns out to be a Surprise is demoted to its outside.
  const outsides: SurpriseStopOutside[] = [...src.surpriseStops];
  const plainStops: Stop[] = [];
  for (const s of src.stops) (isSurprise(s) ? outsides : plainStops).push(s);
  const surpriseSourceIds = new Set(outsides.map((s) => s.id));

  const stopIds = new Map<string, string>();
  const surpriseStopNewIds = new Set<string>();
  const stops: Prisma.StopCreateManyInput[] = [];
  for (const s of plainStops) {
    const id = newId();
    stopIds.set(s.id, id);
    counts.stops.copied++;
    stops.push({
      ...omit(s, ROW_META),
      ...NO_SURPRISE,
      id, tripId: newTripId, forkId: null,
      arriveDate: sd(s.arriveDate), departDate: sd(s.departDate),
      chapterId: s.chapterId ? (chapterIds.get(s.chapterId) ?? null) : null,
    });
  }
  for (const s of outsides) {
    const id = newId();
    stopIds.set(s.id, id);
    surpriseStopNewIds.add(id);
    counts.stops.copied++;
    stops.push({
      id, tripId: newTripId, forkId: null,
      name: s.name, country: s.country, countryCode: s.countryCode, region: s.region, placeId: s.placeId,
      lat: s.lat, lng: s.lng, timezone: s.timezone,
      arriveDate: sd(s.arriveDate), departDate: sd(s.departDate), nights: s.nights,
      sortOrder: s.sortOrder, pinned: s.pinned,
      chapterId: s.chapterId ? (chapterIds.get(s.chapterId) ?? null) : null,
      chapterSortOrder: s.chapterSortOrder,
      notes: null, localTravelMode: null,
      ...NO_SURPRISE,
    });
  }
  const insideSurprise = (stopId: string | null) => stopId !== null && surpriseSourceIds.has(stopId);
  const remapStop = (stopId: string | null) => (stopId ? (stopIds.get(stopId) ?? null) : null);

  const dayTitles: Prisma.DayTitleCreateManyInput[] = [];
  for (const d of src.dayTitles) {
    if (insideSurprise(d.stopId)) { counts.dayTitles.skippedSurprise++; continue; }
    const stopId = stopIds.get(d.stopId);
    if (!stopId) { counts.dayTitles.skippedOther++; continue; }
    counts.dayTitles.copied++;
    dayTitles.push({ id: newId(), stopId, dayIndex: d.dayIndex, title: d.title });
  }

  const transportIds = new Map<string, string>();
  const transports = src.transports.map((x) => {
    const id = newId();
    transportIds.set(x.id, id);
    counts.transports.copied++;
    return {
      ...omit(x, ROW_META),
      id, tripId: newTripId, forkId: null,
      fromStopId: remapStop(x.fromStopId),
      toStopId: remapStop(x.toStopId),
      anchorStopId: remapStop(x.anchorStopId),
      depAt: si(x.depAt), arrAt: si(x.arrAt),
      bookBy: sd(x.bookBy),
    };
  });

  const accommodationIds = new Map<string, string>();
  const accommodations: Prisma.AccommodationCreateManyInput[] = [];
  for (const a of src.accommodations) {
    if (insideSurprise(a.stopId)) { counts.accommodations.skippedSurprise++; continue; }
    const stopId = stopIds.get(a.stopId);
    if (!stopId) { counts.accommodations.skippedOther++; continue; }
    const id = newId();
    accommodationIds.set(a.id, id);
    counts.accommodations.copied++;
    accommodations.push({
      ...omit(a, ROW_META),
      id, tripId: newTripId, forkId: null, stopId,
      checkIn: addDays(a.checkIn, shiftDays), checkOut: addDays(a.checkOut, shiftDays),
      bookBy: sd(a.bookBy),
    });
  }

  const keptItems: Item[] = [];
  for (const i of src.items) {
    if (isSurprise(i) || insideSurprise(i.stopId)) { counts.items.skippedSurprise++; continue; }
    keptItems.push(i);
  }
  const itemIds = new Map<string, string>(keptItems.map((i) => [i.id, newId()]));
  const itemRows = new Map<string, Prisma.ItemCreateManyInput>();
  for (const i of keptItems) {
    counts.items.copied++;
    itemRows.set(i.id, {
      ...omit(i, ROW_META),
      ...NO_SURPRISE,
      id: itemIds.get(i.id)!, tripId: newTripId, forkId: null,
      stopId: remapStop(i.stopId),
      sourceItemId: i.sourceItemId ? (itemIds.get(i.sourceItemId) ?? null) : null,
      sourceMarkerId: null,
      photoAttachmentId: null,
      date: sd(i.date),
      bookBy: sd(i.bookBy),
    });
  }
  const itemLayers: Prisma.ItemCreateManyInput[][] = [];
  const placed = new Set<string>();
  let pending = [...itemRows.values()];
  while (pending.length) {
    const layer = pending.filter((r) => !r.sourceItemId || placed.has(r.sourceItemId));
    if (!layer.length) throw new Error("Item sourceItemId cycle");
    layer.forEach((r) => placed.add(r.id!));
    itemLayers.push(layer);
    pending = pending.filter((r) => !placed.has(r.id!));
  }

  const hopModes: Prisma.HopModeCreateManyInput[] = [];
  for (const h of src.hopModes) {
    const fromItemId = itemIds.get(h.fromItemId);
    const toItemId = itemIds.get(h.toItemId);
    if (!fromItemId || !toItemId) { counts.hopModes.skippedOther++; continue; }
    counts.hopModes.copied++;
    hopModes.push({ id: newId(), tripId: newTripId, fromItemId, toItemId, mode: h.mode, setById: ownerId });
  }

  const skippedItemSourceIds = new Set(src.items.filter((i) => !itemIds.has(i.id)).map((i) => i.id));
  const skippedAccSourceIds = new Set(src.accommodations.filter((a) => !accommodationIds.has(a.id)).map((a) => a.id));
  const costs: Prisma.CostCreateManyInput[] = [];
  for (const c of src.costs) {
    let ownerIdNew: string | null = null;
    if (c.ownerType !== "OTHER") {
      const map = c.ownerType === "TRANSPORT" ? transportIds : c.ownerType === "ACCOMMODATION" ? accommodationIds : c.ownerType === "ITEM" ? itemIds : null;
      ownerIdNew = c.ownerId && map ? (map.get(c.ownerId) ?? null) : null;
      if (!ownerIdNew) {
        const surprise = c.ownerId !== null && (skippedItemSourceIds.has(c.ownerId) || skippedAccSourceIds.has(c.ownerId));
        if (surprise) counts.costs.skippedSurprise++;
        else counts.costs.skippedOther++;
        continue;
      }
    }
    counts.costs.copied++;
    costs.push({
      ...omit(c, ROW_META),
      id: newId(), tripId: newTripId, forkId: null,
      ownerId: ownerIdNew,
      paidAt: si(c.paidAt), refundedAt: si(c.refundedAt),
      dueDate: sd(c.dueDate),
    });
  }

  const checklistItems: Prisma.ChecklistItemCreateManyInput[] = [];
  for (const c of src.checklistItems) {
    // Another Traveller's own Packing list stays theirs; the copy has one member.
    if (c.ownerId !== null && c.ownerId !== ownerId) { counts.checklistItems.skippedOther++; continue; }
    counts.checklistItems.copied++;
    checklistItems.push({
      ...omit(c, ROW_META),
      id: newId(), tripId: newTripId,
      dueDate: sd(c.dueDate),
      assignedToId: c.assignedToId === ownerId ? ownerId : null,
      packedById: c.packedById === ownerId ? ownerId : null,
    });
  }

  const exchangeRates = src.exchangeRates.map((r) => {
    counts.exchangeRates.copied++;
    return { ...omit(r, ["id"] as const), id: newId(), tripId: newTripId };
  });

  return {
    shiftDays, trip, chapters, stops, surpriseStopNewIds, dayTitles, transports, accommodations,
    itemLayers, hopModes, costs, checklistItems, exchangeRates, counts,
  };
}

/** The Stop a Journal day belongs to: the one covering it; on a changeover, the one arrived at. */
export function placeFor(
  date: string,
  stops: { name: string; arriveDate?: string | null; departDate?: string | null }[],
): string | null {
  let best: { name: string; arrive: string } | null = null;
  for (const s of stops) {
    if (!s.arriveDate || !s.departDate) continue;
    if (s.arriveDate <= date && date < s.departDate) {
      if (!best || s.arriveDate > best.arrive) best = { name: s.name, arrive: s.arriveDate };
    }
  }
  if (best) return best.name;
  const next = stops
    .filter((s) => s.arriveDate && s.arriveDate > date)
    .sort((a, b) => (a.arriveDate! < b.arriveDate! ? -1 : 1))[0];
  return next ? `On the way to ${next.name}` : null;
}

// ---------------------------------------------------------------------------
// Generated files
// ---------------------------------------------------------------------------

function hslHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function journalPhoto(day: number, place: string): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const W = 1600, H = 1200;
  const hue = (day * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${hslHex(hue, 55, 74)}"/>
    <stop offset="1" stop-color="${hslHex((hue + 40) % 360, 60, 42)}"/>
  </linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <text x="800" y="560" font-family="Helvetica, Arial, sans-serif" font-size="220" font-weight="700" fill="#ffffff" text-anchor="middle">Day ${day}</text>
  <text x="800" y="720" font-family="Helvetica, Arial, sans-serif" font-size="96" fill="#ffffff" text-anchor="middle">${xmlEscape(place)}</text>
  <text x="800" y="1130" font-family="Helvetica, Arial, sans-serif" font-size="40" fill="#ffffff" fill-opacity="0.8" text-anchor="middle">placeholder</text>
</svg>`;
  // A light grain so the JPEG lands at a realistic photo size.
  const noise = Buffer.alloc(W * H * 4);
  const rnd = randomBytes(W * H);
  for (let p = 0; p < W * H; p++) {
    const v = rnd[p];
    noise[p * 4] = v; noise[p * 4 + 1] = v; noise[p * 4 + 2] = v; noise[p * 4 + 3] = 14;
  }
  return sharp(Buffer.from(svg))
    .composite([{ input: noise, raw: { width: W, height: H, channels: 4 } }])
    .jpeg({ quality: 82 })
    .toBuffer();
}

/** A one-page PDF with a few ASCII lines; xref offsets computed, not hardcoded. */
function placeholderPdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");
  const content = `BT /F1 20 Tf 72 720 Td ${lines.map((l, i) => `${i ? "0 -30 Td " : ""}(${esc(l)}) Tj`).join(" ")} ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const SURPRISE = {
  OR: [{ surprisePlannerId: { not: null } }, { surpriseForIds: { not: null } }],
  surpriseRevealedAt: null,
};

interface SourceSkips {
  surpriseItems: number;
  insideAccs: number;
  insideDayTitles: number;
  surpriseCosts: number;
  costTotal: number;
  hopTotal: number;
}

async function loadSource(db: Db, tripId: string): Promise<{ snapshot: SourceSnapshot; skips: SourceSkips }> {
  const trip = await db.trip.findFirst({ where: { id: tripId, deletedAt: null } });
  if (!trip) throw new Error(`No live Trip ${tripId}`);
  const realPlan = { tripId: trip.id, forkId: null };

  const surpriseStops = await db.stop.findMany({
    where: { ...realPlan, ...SURPRISE },
    select: SURPRISE_STOP_OUTSIDE,
  });
  const surpriseStopIds = surpriseStops.map((s) => s.id);
  const outsideSurpriseStop = { OR: [{ stopId: null }, { stopId: { notIn: surpriseStopIds } }] };

  const [chapters, stops, transports, accommodations, items, dayTitles, checklistItems, exchangeRates] = await Promise.all([
    db.chapter.findMany({ where: realPlan }),
    db.stop.findMany({ where: { ...realPlan, NOT: SURPRISE } }),
    db.transport.findMany({ where: realPlan }),
    db.accommodation.findMany({ where: { ...realPlan, stopId: { notIn: surpriseStopIds } } }),
    db.item.findMany({ where: { ...realPlan, NOT: SURPRISE, ...outsideSurpriseStop } }),
    db.dayTitle.findMany({ where: { stop: { ...realPlan }, stopId: { notIn: surpriseStopIds } } }),
    db.checklistItem.findMany({ where: { tripId: trip.id } }),
    db.exchangeRate.findMany({ where: { tripId: trip.id } }),
  ]);

  // Surprise insides: ids only, to count and to keep their Costs out.
  const [surpriseItemIds, insideItemIds, insideAccIds, insideDayTitles] = await Promise.all([
    db.item.findMany({ where: { ...realPlan, ...SURPRISE }, select: { id: true } }),
    db.item.findMany({ where: { ...realPlan, NOT: SURPRISE, stopId: { in: surpriseStopIds } }, select: { id: true } }),
    db.accommodation.findMany({ where: { ...realPlan, stopId: { in: surpriseStopIds } }, select: { id: true } }),
    db.dayTitle.count({ where: { stopId: { in: surpriseStopIds } } }),
  ]);
  const surpriseOwnerIds = [...surpriseItemIds, ...insideItemIds, ...insideAccIds].map((r) => r.id);

  const copiedOwnerIds = [...transports, ...accommodations, ...items].map((r) => r.id);
  const [costs, costTotal, surpriseCostCount] = await Promise.all([
    db.cost.findMany({ where: { ...realPlan, OR: [{ ownerType: "OTHER" }, { ownerId: { in: copiedOwnerIds } }] } }),
    db.cost.count({ where: realPlan }),
    db.cost.count({ where: { ...realPlan, ownerId: { in: surpriseOwnerIds } } }),
  ]);
  const itemIdSet = new Set(items.map((i) => i.id));
  const hopModes = (await db.hopMode.findMany({ where: { tripId: trip.id } }))
    .filter((h) => itemIdSet.has(h.fromItemId) && itemIdSet.has(h.toItemId));
  const hopTotal = await db.hopMode.count({ where: { tripId: trip.id } });

  return {
    snapshot: { trip, chapters, stops, surpriseStops, transports, accommodations, items, dayTitles, hopModes, costs, checklistItems, exchangeRates },
    skips: {
      surpriseItems: surpriseItemIds.length + insideItemIds.length,
      insideAccs: insideAccIds.length,
      insideDayTitles,
      surpriseCosts: surpriseCostCount,
      costTotal,
      hopTotal,
    },
  };
}


async function writeTrip(
  db: Db,
  plan: PreviewPlan,
  ownerId: string,
  name: string,
  attachments: Prisma.AttachmentCreateManyInput[] = [],
  journalEntries: Prisma.JournalEntryCreateManyInput[] = [],
): Promise<string> {
  const { assignTripSlug } = await import("../lib/trip-slug-store");
  return db.$transaction(async (tx) => {
    await tx.trip.create({ data: plan.trip });
    const slug = await assignTripSlug(tx, plan.trip.id!, name);
    await tx.tripMember.create({ data: { tripId: plan.trip.id!, userId: ownerId, role: "owner" } });
    await tx.chapter.createMany({ data: plan.chapters });
    await tx.stop.createMany({ data: plan.stops });
    await tx.dayTitle.createMany({ data: plan.dayTitles });
    await tx.transport.createMany({ data: plan.transports });
    await tx.accommodation.createMany({ data: plan.accommodations });
    for (const layer of plan.itemLayers) await tx.item.createMany({ data: layer });
    await tx.hopMode.createMany({ data: plan.hopModes });
    await tx.cost.createMany({ data: plan.costs });
    await tx.checklistItem.createMany({ data: plan.checklistItems });
    await tx.exchangeRate.createMany({ data: plan.exchangeRates });
    await tx.attachment.createMany({ data: attachments });
    await tx.journalEntry.createMany({ data: journalEntries });
    return slug;
  }, { timeout: 120_000, maxWait: 15_000 });
}

export async function importSnapshot(opts: { dir: string; name: string; ownerEmail: string }): Promise<{ tripId: string; slug: string }> {
  assertLocalDb(process.env.DATABASE_URL);
  const { db } = await import("../lib/db");
  try {
    const snapshot = parseSnapshot(await readFile(path.join(opts.dir, "snapshot.json"), "utf8"));
    const owner = await db.user.findFirst({
      where: { email: { equals: opts.ownerEmail, mode: "insensitive" } },
      select: { id: true },
    });
    if (!owner) throw new Error(`No user with email ${opts.ownerEmail}`);
    const tripId = newId();
    const plan = buildPreviewPlan(snapshot, { newTripId: tripId, ownerId: owner.id, name: opts.name, shiftDays: 0 });
    const slug = await writeTrip(db, plan, owner.id, opts.name);
    return { tripId, slug };
  } finally {
    await db.$disconnect();
  }
}

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "image/gif": ".gif",
};

async function exportSnapshot(db: Db, args: Args): Promise<void> {
  const { snapshot } = await loadSource(db, args.source);
  const dir = args.exportDir!;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "snapshot.json"), serializeSnapshot(snapshot));
  const n = (rows: unknown[]) => rows.length;
  console.log(`Snapshot written to ${path.join(dir, "snapshot.json")}`);
  console.log(`  stops ${n(snapshot.stops)}, surprise stops (outside only) ${n(snapshot.surpriseStops)}, chapters ${n(snapshot.chapters)}, transports ${n(snapshot.transports)}, accommodations ${n(snapshot.accommodations)}, items ${n(snapshot.items)}, dayTitles ${n(snapshot.dayTitles)}, hopModes ${n(snapshot.hopModes)}, costs ${n(snapshot.costs)}, checklistItems ${n(snapshot.checklistItems)}, exchangeRates ${n(snapshot.exchangeRates)}`);

  if (!args.photosFrom) return;
  const { getStorage } = await import("../lib/storage");
  const storage = getStorage();
  const photoDir = path.join(dir, "photos", "preview");
  await mkdir(photoDir, { recursive: true });
  const photoTrip = await db.trip.findFirst({ where: { id: args.photosFrom, deletedAt: null }, select: { coverImageKey: true } });
  if (!photoTrip) throw new Error(`No live Trip ${args.photosFrom} for --photos-from`);
  let cover = 0;
  if (photoTrip.coverImageKey) {
    const bytes = await storage.read(photoTrip.coverImageKey);
    if (bytes) {
      await writeFile(path.join(photoDir, `cover${path.extname(photoTrip.coverImageKey) || ".jpg"}`), bytes);
      cover = 1;
    }
  }
  const entries = await db.journalEntry.findMany({
    where: { tripId: args.photosFrom },
    select: { id: true, photoId: true },
    orderBy: [{ date: "asc" }, { id: "asc" }],
  });
  const attachments = await db.attachment.findMany({
    where: { id: { in: entries.map((e) => e.photoId) } },
    select: { id: true, storageKey: true, mime: true },
  });
  const byId = new Map(attachments.map((a) => [a.id, a]));
  let journal = 0;
  for (const e of entries) {
    const a = byId.get(e.photoId);
    if (!a?.storageKey) continue;
    const bytes = await storage.read(a.storageKey);
    if (!bytes) continue;
    journal++;
    await writeFile(path.join(photoDir, `journal-${journal}${EXT_BY_MIME[a.mime] ?? ".jpg"}`), bytes);
  }
  console.log(`Photos: cover ${cover}, journal ${journal} of ${entries.length}`);
}

function dbHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").host || "(unset)";
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.importDir) {
    const { tripId, slug } = await importSnapshot({ dir: args.importDir, name: args.name!, ownerEmail: args.ownerEmail });
    const { tripPath } = await import("../lib/trip-path");
    console.log(`Imported Trip ${tripId}`);
    console.log(`URL path: ${tripPath(slug)}  (by id: ${tripPath(tripId)})`);
    return;
  }
  if (args.prod) await import("./load-env");
  assertTargetGuards({ prod: args.prod, write: args.write }, process.env);

  const { db } = await import("../lib/db");
  const { getStorage, generateKey } = await import("../lib/storage");
  const { todayISOInZone } = await import("../lib/tz");
  const { tripTodayISO } = await import("../lib/trip-today");
  const { tripPath } = await import("../lib/trip-path");

  try {
    console.log(`Target: ${args.prod ? "PRODUCTION" : "local"} — db host ${dbHost()}, storage ${process.env.STORAGE_DRIVER || "local"}`);
    if (args.exportDir) {
      await exportSnapshot(db, args);
      return;
    }
    console.log(`Mode: ${args.write ? "WRITE" : "dry run (pass --write to create)"}`);

    const { snapshot, skips } = await loadSource(db, args.source);
    const { trip, stops, surpriseStops, transports, accommodations, items, dayTitles, chapters, checklistItems, exchangeRates, costs, hopModes } = snapshot;
    if (!trip.startDate) throw new Error("Source Trip has no start date — nothing to shift");

    const owner = await db.user.findFirst({
      where: { email: { equals: args.ownerEmail, mode: "insensitive" } },
      select: { id: true },
    });
    console.log(`Owner email found: ${owner ? "yes" : "no"}`);

    // Shift: today (Home zone) becomes day N.
    const zone = trip.homeTimezone
      ?? [...stops, ...surpriseStops].filter((s) => s.arriveDate && s.timezone).sort((a, b) => a.sortOrder - b.sortOrder)[0]?.timezone
      ?? "UTC";
    const zoneWhy = trip.homeTimezone ? "Home timezone" : zone === "UTC" ? "fallback UTC" : "first dated Stop's zone (no Home timezone)";
    const today = todayISOInZone(zone);
    const shiftDays = daysBetween(addDays(trip.startDate, args.todayDay - 1), today);
    const name = args.name ?? `${trip.name} (preview)`;
    const newTripId = newId();

    const plan = buildPreviewPlan(
      { trip, chapters, stops, surpriseStops, transports, accommodations, items, dayTitles, hopModes, costs, checklistItems, exchangeRates },
      { newTripId, ownerId: owner?.id ?? "(no owner)", name, shiftDays },
    );
    plan.counts.items.skippedSurprise += skips.surpriseItems;
    plan.counts.accommodations.skippedSurprise += skips.insideAccs;
    plan.counts.dayTitles.skippedSurprise += skips.insideDayTitles;
    plan.counts.costs.skippedSurprise += skips.surpriseCosts;
    plan.counts.costs.skippedOther += skips.costTotal - costs.length - skips.surpriseCosts;
    plan.counts.hopModes.skippedOther += skips.hopTotal - hopModes.length;

    console.log(`\nToday (${zoneWhy}, ${zone}): ${today}`);
    console.log(`Shift: ${shiftDays} days (source start ${trip.startDate} → ${plan.trip.startDate}; end ${trip.endDate ?? "-"} → ${plan.trip.endDate ?? "-"}; hard end ${plan.trip.hardEndDate ?? "-"})`);
    console.log(`New Trip name: ${name}`);

    // What the app itself will call "today" once the plan is shifted.
    const datedNew = plan.stops
      .filter((s) => s.arriveDate)
      .map((s) => ({ id: s.id!, sortOrder: s.sortOrder, timezone: s.timezone ?? null, arriveDate: s.arriveDate ?? null, departDate: s.departDate ?? null }));
    const appToday = tripTodayISO(datedNew, trip.homeTimezone);
    const appDay = daysBetween(plan.trip.startDate as string, appToday) + 1;
    console.log(`App's Trip-local today after shift: ${appToday} = day ${appDay}${appDay === args.todayDay ? "" : `  ⚠ not day ${args.todayDay} right now (zone difference)`}`);

    console.log("\nPer model (copied / skipped: surprise / skipped: other):");
    for (const [model, c] of Object.entries(plan.counts)) {
      console.log(`  ${model.padEnd(15)} ${String(c.copied).padStart(4)} / ${c.skippedSurprise} / ${c.skippedOther}`);
    }
    console.log(`  Surprise Stops copied as outside only: ${surpriseStops.length}`);
    console.log("  Not copied by design: Attachments, Notes, Votes, Activity, Reviews/Findings, Reminders, Share links, Forks, Invites, Feedback, Push/Digest, TravelTime, JournalEntries, FlagDismissals, cover photo");

    console.log("\nStops (shifted):");
    const sortedStops = [...plan.stops].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const s of sortedStops) {
      const tag = plan.surpriseStopNewIds.has(s.id!) ? "  [Surprise — outside only]" : "";
      console.log(`  ${s.arriveDate ?? "rough"} → ${s.departDate ?? "rough"}  ${s.name}${tag}`);
    }

    // Journal: start .. yesterday (Trip-local, as the app sees it), within the Trip.
    const yesterday = addDays(appToday, -1);
    const lastDay = plan.trip.endDate && plan.trip.endDate < yesterday ? plan.trip.endDate : yesterday;
    const journalDays: { date: string; day: number; place: string }[] = [];
    for (let d = plan.trip.startDate as string; d <= lastDay; d = addDays(d, 1)) {
      const day = daysBetween(plan.trip.startDate as string, d) + 1;
      journalDays.push({ date: d, day, place: placeFor(d, plan.stops) ?? "On the way" });
    }
    console.log(`\nJournal days planned: ${journalDays.length}`);
    for (const j of journalDays) console.log(`  ${j.date}  Day ${j.day} · ${j.place}`);

    const flights = plan.transports
      .filter((x) => x.mode === "FLIGHT")
      .sort((a, b) => (a.depAt ? new Date(a.depAt).getTime() : Infinity) - (b.depAt ? new Date(b.depAt).getTime() : Infinity) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .slice(0, 2);
    console.log(`Placeholder tickets planned: ${flights.length} (first FLIGHT Transports by departure)`);

    if (args.noFiles) {
      journalDays.length = 0;
      flights.length = 0;
      console.log("--no-files: no Journal entries or placeholder tickets");
    }
    if (!args.write) {
      console.log("\nDry run — nothing written.");
      return;
    }
    if (!owner) throw new Error(`No user with email ${args.ownerEmail} — nothing written.`);

    // Files first; only keys minted here are ever deleted on failure.
    const storage = getStorage();
    const uploaded: string[] = [];
    const attachments: Prisma.AttachmentCreateManyInput[] = [];
    const journalEntries: Prisma.JournalEntryCreateManyInput[] = [];
    const save = async (opts: { targetType: "JOURNAL" | "TRANSPORT"; targetId: string; filename: string; title: string | null; mime: string; bytes: Buffer }) => {
      const id = newId();
      const storageKey = generateKey({ trip: newTripId }, id, opts.filename);
      await storage.save(storageKey, opts.bytes, opts.mime);
      uploaded.push(storageKey);
      attachments.push({
        id, tripId: newTripId, targetType: opts.targetType, targetId: opts.targetId,
        filename: opts.filename, title: opts.title, mime: opts.mime, size: opts.bytes.length,
        url: `/api/attachments/${id}`, storageKey, uploadedById: owner.id,
      });
      return id;
    };

    let slug: string;
    try {
      let photoBytes = 0;
      for (const j of journalDays) {
        const bytes = await journalPhoto(j.day, j.place);
        photoBytes += bytes.length;
        const photoId = await save({ targetType: "JOURNAL", targetId: j.date, filename: `day-${j.day}.jpg`, title: null, mime: "image/jpeg", bytes });
        journalEntries.push({
          id: newId(), tripId: newTripId, date: j.date, authorId: owner.id, hiddenFromShares: false,
          body: `Day ${j.day} · ${j.place} — placeholder`, photoId,
        });
      }
      if (journalDays.length) console.log(`Journal photos: ${journalDays.length}, avg ${Math.round(photoBytes / journalDays.length / 1024)} KB`);
      for (const [i, f] of flights.entries()) {
        const bytes = placeholderPdf([
          "PLACEHOLDER TICKET - not a real booking",
          `Flight ${[f.carrier, f.serviceNumber].filter(Boolean).join(" ") || "(no flight number)"}`,
          `${f.depPlace ?? "?"} -> ${f.arrPlace ?? "?"}`,
          `Departs ${f.depAt ? new Date(f.depAt).toISOString() : "(no time)"}`,
        ]);
        await save({ targetType: "TRANSPORT", targetId: f.id!, filename: `placeholder-ticket-${i + 1}.pdf`, title: "Placeholder ticket", mime: "application/pdf", bytes });
      }

      slug = await writeTrip(db, plan, owner.id, name, attachments, journalEntries);
    } catch (err) {
      for (const key of uploaded) {
        await storage.delete(key).catch((e) => console.error(`Couldn't remove ${key}`, e));
      }
      throw err;
    }

    console.log(`\nCreated Trip ${newTripId}`);
    console.log(`URL path: ${tripPath(slug)}  (by id: ${tripPath(newTripId)})`);
    console.log(`Attachments: ${attachments.length} (${journalEntries.length} Journal photos, ${flights.length} tickets)`);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("preview-trip.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
