/**
 * Journal photo small-copy backfill (spec 2026-12-02 D5).
 *
 * Run command (dry run by default, nothing is written):
 *   npm run backfill:journal-small
 *   npm run backfill:journal-small -- --execute
 *
 * Makes the ~480px WebP copy, saved at `${storageKey}-sm`, for every Journal
 * photo uploaded before small copies shipped (smallKey IS NULL), then sets
 * Attachment.smallKey. Idempotent: a re-run only finds rows still missing one.
 * A GIF is skipped; a photo that cannot be read or decoded is counted failed
 * and left alone.
 *
 * Operator-run only, after the deploy. Loads DATABASE_URL and storage
 * credentials from .env.production.local (scripts/load-env.ts), and refuses
 * to run when local storage would be read against a remote database.
 */

import "./load-env";

import { db } from "../lib/db";
import { scheduleBlobDeletion } from "../lib/blob-retention";
import { getStorage } from "../lib/storage";
import { backfillJournalSmall } from "./backfill-journal-small-run";
import { assertStorageMatchesDatabase, describeTarget } from "./lib/storage-target";

const dryRun = !process.argv.includes("--execute");

async function run() {
  console.log(describeTarget(process.env, dryRun));
  try {
    assertStorageMatchesDatabase(process.env);
  } catch (err) {
    console.error(String(err));
    process.exitCode = 1;
    return;
  }

  return backfillJournalSmall({ db, storage: getStorage(), scheduleBlobDeletion: (keys) => scheduleBlobDeletion(keys), dryRun, log: (s) => console.log(s) });
}

run()
  .then((r) => {
    if (r) {
      console.log(`\n=== Summary ===\n  photos: scanned=${r.scanned} made=${r.made} skipped=${r.skipped} failed=${r.failed}`);
      if (dryRun) console.log("\n(dry run: nothing was written; pass --execute to write)");
    }
  })
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
