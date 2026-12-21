ALTER TABLE IF EXISTS "Stop" DROP COLUMN IF EXISTS "forkId";
ALTER TABLE IF EXISTS "Transport" DROP COLUMN IF EXISTS "forkId";
ALTER TABLE IF EXISTS "Accommodation" DROP COLUMN IF EXISTS "forkId";
ALTER TABLE IF EXISTS "Item" DROP COLUMN IF EXISTS "forkId";
ALTER TABLE IF EXISTS "Cost" DROP COLUMN IF EXISTS "forkId";
ALTER TABLE IF EXISTS "Chapter" DROP COLUMN IF EXISTS "forkId";

ALTER TABLE "Trip" DROP COLUMN IF EXISTS "forksEnabled";

DROP TABLE IF EXISTS "Fork";

CREATE INDEX IF NOT EXISTS "Stop_tripId_sortOrder_idx" ON "Stop"("tripId", "sortOrder");
CREATE INDEX IF NOT EXISTS "Transport_tripId_sortOrder_idx" ON "Transport"("tripId", "sortOrder");
CREATE INDEX IF NOT EXISTS "Item_tripId_sortOrder_idx" ON "Item"("tripId", "sortOrder");
