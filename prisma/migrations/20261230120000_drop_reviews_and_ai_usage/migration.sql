-- Drops Reviews and AI spend: the Finding, Review and AiUsage tables and
-- User.reviewPermission. The code stopped using them in ADR 0087's round of
-- cuts; every stored Review goes with them and cannot be brought back.
-- Finding references Review, so it goes first.
DROP TABLE IF EXISTS "Finding";
DROP TABLE IF EXISTS "Review";
DROP TABLE IF EXISTS "AiUsage";

ALTER TABLE "User" DROP COLUMN IF EXISTS "reviewPermission";
