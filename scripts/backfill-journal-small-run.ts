import type { db as realDb } from "../lib/db";
import type { Storage } from "../lib/storage";
import { isGif, makeCoverSmall } from "./lib/cover-small-image";

export interface BackfillJournalSmallDeps {
  db: { attachment: Pick<typeof realDb.attachment, "findMany" | "updateMany"> };
  storage: Pick<Storage, "read" | "save">;
  scheduleBlobDeletion: (keys: string[]) => Promise<void>;
  dryRun: boolean;
  log: (s: string) => void;
}

export interface BackfillJournalSmallResult {
  scanned: number;
  made: number;
  skipped: number;
  failed: number;
}

export const journalSmallKeyFor = (storageKey: string) => `${storageKey}-sm`;

export const journalSmallCandidateWhere = {
  targetType: "JOURNAL",
  smallKey: null,
  storageKey: { not: null },
  mime: { startsWith: "image/" },
} as const;

// Same shape as scripts/archive/backfill-cover-small-run.ts: save the blob
// first, then a guarded updateMany, so a row whose storageKey changed
// mid-run is skipped rather than given a copy of stale bytes.
export async function backfillJournalSmall(deps: BackfillJournalSmallDeps): Promise<BackfillJournalSmallResult> {
  const { db, storage, scheduleBlobDeletion, dryRun, log } = deps;

  const rows = await db.attachment.findMany({
    where: journalSmallCandidateWhere,
    select: { id: true, storageKey: true },
  });

  log(`[journal photos] ${rows.length} row(s) need a small copy`);

  let made = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    const key = row.storageKey as string;

    let bytes: Buffer | null;
    try {
      bytes = await storage.read(key);
    } catch (err) {
      log(`  FAILED to read ${row.id} (key "${key}": ${err instanceof Error ? err.message : String(err)})`);
      failed++;
      continue;
    }
    if (!bytes) {
      log(`  FAILED to read ${row.id} (key "${key}" missing from storage)`);
      failed++;
      continue;
    }

    if (isGif(bytes)) {
      log(`  skipped ${row.id} (key "${key}": GIF, no small copy would be made)`);
      skipped++;
      continue;
    }

    const small = await makeCoverSmall(bytes);
    if (!small) {
      log(`  FAILED to decode ${row.id} (key "${key}")`);
      failed++;
      continue;
    }

    const smallKey = journalSmallKeyFor(key);

    if (dryRun) {
      log(`  [dry-run] WOULD save ${smallKey} and set attachment ${row.id} smallKey`);
      made++;
      continue;
    }

    try {
      await storage.save(smallKey, small.webp, "image/webp");
    } catch (err) {
      log(`  FAILED to save ${smallKey} for ${row.id} (${err instanceof Error ? err.message : String(err)})`);
      failed++;
      continue;
    }

    let count: number;
    try {
      const result = await db.attachment.updateMany({
        where: { id: row.id, storageKey: key, smallKey: null },
        data: { smallKey },
      });
      count = result.count;
    } catch (err) {
      log(`  FAILED to update ${row.id} after saving ${smallKey} (${err instanceof Error ? err.message : String(err)}); scheduled ${smallKey} for deletion`);
      await scheduleBlobDeletion([smallKey]);
      failed++;
      continue;
    }

    if (count === 0) {
      log(`  skipped ${row.id} (photo changed mid-run; scheduled orphaned ${smallKey} for deletion)`);
      await scheduleBlobDeletion([smallKey]);
      skipped++;
      continue;
    }

    log(`  set ${row.id} smallKey=${smallKey}`);
    made++;
  }

  return { scanned: rows.length, made, skipped, failed };
}
