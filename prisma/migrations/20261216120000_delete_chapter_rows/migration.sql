-- Chapters are removed (ADR 0085). The table and columns are dropped by a
-- later migration, after this code is live.
UPDATE "Stop" SET "chapterId" = NULL WHERE "chapterId" IS NOT NULL;
DELETE FROM "Chapter";
UPDATE "Trip" SET "chaptersEnabled" = false WHERE "chaptersEnabled";
