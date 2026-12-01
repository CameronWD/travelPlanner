-- ADR 0081 / spec 2026-12-01 J3: a Journal entry is its photo.
-- Keeper = each Traveller's earliest Journal photo for a day. Text-only
-- entries go; extra photos go, their blobs recorded for sweep:blobs.
-- Only images rank: before 2026-09-27 a non-image could be uploaded as a
-- Journal photo, and it must never win over, or delete, the real photo.

ALTER TABLE "JournalEntry" ADD COLUMN "photoId" TEXT;

CREATE TEMP TABLE "_JournalPhotoRank" AS
SELECT
  "id",
  "tripId",
  "targetId" AS "date",
  "uploadedById" AS "authorId",
  "storageKey",
  "createdAt",
  ROW_NUMBER() OVER (
    PARTITION BY "tripId", "targetId", "uploadedById"
    ORDER BY "createdAt", "id"
  ) AS "rank"
FROM "Attachment"
WHERE "targetType" = 'JOURNAL' AND "tripId" IS NOT NULL AND "targetId" IS NOT NULL
  AND "mime" LIKE 'image/%';

UPDATE "JournalEntry" e
SET "photoId" = r."id"
FROM "_JournalPhotoRank" r
WHERE r."rank" = 1
  AND r."tripId" = e."tripId"
  AND r."date" = e."date"
  AND r."authorId" = e."authorId";

INSERT INTO "JournalEntry" ("id", "tripId", "date", "body", "authorId", "hiddenFromShares", "createdAt", "updatedAt", "photoId")
SELECT gen_random_uuid()::text, r."tripId", r."date", '', r."authorId", false, r."createdAt", NOW(), r."id"
FROM "_JournalPhotoRank" r
WHERE r."rank" = 1
  AND NOT EXISTS (
    SELECT 1 FROM "JournalEntry" e
    WHERE e."tripId" = r."tripId" AND e."date" = r."date" AND e."authorId" = r."authorId"
  );

INSERT INTO "DeletedBlob" ("id", "storageKey", "deletedAt")
SELECT gen_random_uuid()::text, r."storageKey", NOW()
FROM "_JournalPhotoRank" r
WHERE r."rank" > 1 AND r."storageKey" IS NOT NULL
ON CONFLICT ("storageKey") DO NOTHING;

DELETE FROM "Attachment" a
USING "_JournalPhotoRank" r
WHERE a."id" = r."id" AND r."rank" > 1;

DELETE FROM "JournalEntry" WHERE "photoId" IS NULL;

DROP TABLE "_JournalPhotoRank";

ALTER TABLE "JournalEntry" ALTER COLUMN "photoId" SET NOT NULL;

CREATE UNIQUE INDEX "JournalEntry_photoId_key" ON "JournalEntry"("photoId");

ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
