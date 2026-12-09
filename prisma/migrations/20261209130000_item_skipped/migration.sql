-- Skipped (CONTEXT.md Skipped): a scheduled Item that did not happen on its day.
ALTER TABLE "Item" ADD COLUMN "skipped" BOOLEAN NOT NULL DEFAULT false;
