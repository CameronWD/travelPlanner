import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { assertLocalDb, importSnapshot, parseSnapshot, placeFor } from "../preview-trip";
import { makeCoverSmall } from "../lib/cover-small-image";
import { sharePath } from "../../lib/share/address";
import { attachmentBlobKeys } from "../../lib/attachment-blob-keys";
import { AUDIENCES, type AudienceId } from "./audiences";
import { pickMoments, type MomentId } from "./moments";
import { assertLocalStorage } from "./journal-store";
import { planJournal, type PlannedEntry } from "./journal-plan";

export interface AuditManifest {
  trips: { key: "real" | "photos"; tripId: string; name: string; links: { audience: AudienceId; token: string; path: string; journeyPath: string }[] }[];
  moments: { id: MomentId; label: string; at: string; why: string }[];
  journal: { tripId: string; authorIds: [string, string]; plan: PlannedEntry[]; photoFiles: string[] };
}

const OWNER_EMAIL = "you@example.com";
const PARTNER_EMAIL = "partner@example.com";
const TRIPS = [
  { key: "real", name: "Audit · real" },
  { key: "photos", name: "Audit · photos" },
] as const;
const PEOPLE = [
  { email: OWNER_EMAIL, mobile: "+61 491 570 156", travelNumber: "+44 7700 900001" },
  { email: PARTNER_EMAIL, mobile: "+61 491 570 157", travelNumber: "+44 7700 900002" },
];

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const isImage = (name: string) => IMAGE_EXT.has(path.extname(name).toLowerCase());

export function audiencePlaceFor(place: string | null): string | null {
  return place?.startsWith("On the way") ? null : place;
}

async function filesIn(dir: string, match: (name: string) => boolean): Promise<string[]> {
  const names = await readdir(dir);
  return names.filter(match).sort().map((n) => path.join(dir, n));
}

async function main() {
  assertLocalDb(process.env.DATABASE_URL);
  assertLocalStorage(process.env);
  const i = process.argv.indexOf("--dir");
  if (i < 0 || !process.argv[i + 1]) throw new Error("Usage: setup.ts --dir <dir>");
  const dir = path.resolve(process.argv[i + 1]);

  const { db } = await import("../../lib/db");
  const { getStorage } = await import("../../lib/storage");
  const { saveCoverFiles, coverAspectOf } = await import("../../lib/cover-save");
  const storage = getStorage();

  try {
    const stale = await db.trip.findMany({
      where: { name: { in: [...TRIPS.map((t) => t.name), "Import selftest"] } },
      select: { id: true, coverImageKey: true, coverSmallKey: true, attachments: { select: { storageKey: true, smallKey: true } } },
    });
    for (const t of stale) {
      const keys = [t.coverImageKey, t.coverSmallKey, ...t.attachments.flatMap(attachmentBlobKeys)].filter((k): k is string => k != null);
      for (const k of keys) await storage.delete(k);
      await db.trip.delete({ where: { id: t.id } });
    }

    const snapshot = parseSnapshot(await readFile(path.join(dir, "snapshot.json"), "utf8"));
    const users = await db.user.findMany({ where: { email: { in: [OWNER_EMAIL, PARTNER_EMAIL] } }, select: { id: true, email: true } });
    const idOf = (email: string) => users.find((u) => u.email === email)!.id;
    for (const p of PEOPLE) {
      await db.travellerDetails.upsert({ where: { userId: idOf(p.email) }, create: { userId: idOf(p.email), mobile: p.mobile }, update: { mobile: p.mobile } });
    }

    const manifestTrips: AuditManifest["trips"] = [];
    for (const t of TRIPS) {
      const { tripId } = await importSnapshot({ dir, name: t.name, ownerEmail: OWNER_EMAIL });
      await db.tripMember.create({ data: { tripId, userId: idOf(PARTNER_EMAIL), role: "member" } });
      for (const p of PEOPLE) {
        await db.tripMember.update({ where: { tripId_userId: { tripId, userId: idOf(p.email) } }, data: { travelNumber: p.travelNumber } });
      }

      if (t.key === "photos") {
        const stock = await filesIn(path.join(dir, "photos", "stock"), isImage);
        let cover: Buffer | null = null;
        let file = "";
        for (const f of stock) {
          const m = await sharp(f).rotate().metadata();
          if (m.height! > m.width!) {
            file = f;
            cover = await readFile(f);
            break;
          }
        }
        if (!cover) throw new Error("No portrait photo in stock to use as the cover");
        const mime = path.extname(file).toLowerCase() === ".png" ? "image/png" : "image/jpeg";
        const small = (await makeCoverSmall(cover))!.webp;
        const { key, smallKey } = await saveCoverFiles({ tripId, bytes: cover, mime, small, route: "scripts/share-audit/setup.ts" });
        await db.trip.update({
          where: { id: tripId },
          data: { coverImageKey: key, coverSmallKey: smallKey, coverFocalX: null, coverFocalY: null, coverAspect: coverAspectOf(cover) },
        });
      }

      const links: AuditManifest["trips"][number]["links"] = [];
      for (const a of AUDIENCES) {
        const token = `audit${t.key}${a.id}`;
        await db.shareLink.create({ data: { tripId, token, label: a.label, ...a.dials } });
        const p = sharePath(t.name, token);
        links.push({ audience: a.id, token, path: p, journeyPath: `${p}/journey` });
      }
      manifestTrips.push({ key: t.key, tripId, name: t.name, links });
    }

    const photoFiles = [
      ...(await filesIn(path.join(dir, "photos", "preview"), (n) => n.startsWith("journal-"))),
      ...(await filesIn(path.join(dir, "photos", "stock"), isImage)),
    ];
    const plan = planJournal({
      startDate: snapshot.trip.startDate!,
      endDate: snapshot.trip.endDate!,
      photoCount: photoFiles.length,
      placeFor: (date) => audiencePlaceFor(placeFor(date, snapshot.stops)),
    });
    const moments = pickMoments(snapshot).map((m) => ({ id: m.id, label: m.label, at: m.at.toISOString(), why: m.why }));
    const photosTrip = manifestTrips.find((t) => t.key === "photos")!;
    const manifest: AuditManifest = {
      trips: manifestTrips,
      moments,
      journal: { tripId: photosTrip.tripId, authorIds: [idOf(OWNER_EMAIL), idOf(PARTNER_EMAIL)], plan, photoFiles },
    };
    await writeFile(path.resolve("audit", "manifest.json"), JSON.stringify(manifest, null, 2));

    for (const t of manifestTrips) console.log(`${t.name} | ${t.tripId} | ${t.links.length} links`);
    for (const m of moments) console.log(`${m.id} | ${m.at} | ${m.why}`);
    console.log(`journal: ${plan.length} entries, ${photoFiles.length} photos`);
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
