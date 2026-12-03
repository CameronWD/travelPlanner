import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { attachmentBlobKeys } from "../../lib/attachment-blob-keys";
import { makeCoverSmall } from "../lib/cover-small-image";
import { assertLocalDb, assertLocalStorage, newId } from "../preview-trip";
import type { PlannedEntry } from "./journal-plan";

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

export { assertLocalStorage };

export function mimeOf(file: string): string {
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(`Unsupported Journal photo type: ${path.basename(file)}`);
  return mime;
}

export async function setJournalUpTo(o: {
  db: PrismaClient;
  tripId: string;
  authorIds: [string, string];
  plan: PlannedEntry[];
  photoFiles: string[];
  upTo: string;
}): Promise<number> {
  assertLocalDb(process.env.DATABASE_URL);
  assertLocalStorage();
  const { getStorage, generateKey } = await import("../../lib/storage");
  const storage = getStorage();
  const wanted = o.plan.filter((e) => e.date <= o.upTo);
  const keyOf = (date: string, authorId: string) => `${date}/${authorId}`;
  const wantedKeys = new Set(wanted.map((e) => keyOf(e.date, o.authorIds[e.author])));

  const existing = await o.db.journalEntry.findMany({
    where: { tripId: o.tripId },
    select: { date: true, authorId: true, photo: { select: { id: true, storageKey: true, smallKey: true } } },
  });
  const stale = existing.filter((e) => !wantedKeys.has(keyOf(e.date, e.authorId)));
  for (const e of stale) {
    for (const key of attachmentBlobKeys(e.photo)) await storage.delete(key);
  }
  await o.db.attachment.deleteMany({ where: { id: { in: stale.map((e) => e.photo.id) } } });

  const have = new Set(existing.filter((e) => wantedKeys.has(keyOf(e.date, e.authorId))).map((e) => keyOf(e.date, e.authorId)));
  for (const e of wanted) {
    const authorId = o.authorIds[e.author];
    if (have.has(keyOf(e.date, authorId))) continue;
    const file = o.photoFiles[e.photo];
    const mime = mimeOf(file);
    const bytes = await readFile(file);
    const smallCopy = await makeCoverSmall(bytes);
    if (!smallCopy) throw new Error(`Couldn't make a small copy of ${file}`);
    const small = smallCopy.webp;
    const id = newId();
    const filename = path.basename(file);
    const storageKey = generateKey({ trip: o.tripId }, id, filename);
    const smallKey = `${storageKey}-sm`;
    const createdAt = new Date(`${e.date}T20:00:00.000Z`);
    await storage.save(storageKey, bytes, mime);
    await storage.save(smallKey, small, "image/webp");
    await o.db.attachment.create({
      data: {
        id, tripId: o.tripId, targetType: "JOURNAL", targetId: e.date, filename, title: null,
        mime, size: bytes.length, url: `/api/attachments/${id}`, storageKey, smallKey,
        uploadedById: authorId, createdAt,
      },
    });
    await o.db.journalEntry.create({
      data: { tripId: o.tripId, date: e.date, authorId, body: e.caption, hiddenFromShares: false, photoId: id, createdAt },
    });
  }
  return o.db.journalEntry.count({ where: { tripId: o.tripId } });
}
