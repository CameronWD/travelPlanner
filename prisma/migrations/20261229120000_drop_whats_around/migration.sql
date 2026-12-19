-- Drops What's around: the Trip switch and the NearbyCache table. The code
-- stopped using both in ADR 0087's round of cuts; the rows go with them.
ALTER TABLE "Trip" DROP COLUMN IF EXISTS "whatsAroundEnabled";

DROP TABLE IF EXISTS "NearbyCache";
