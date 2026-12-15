-- Vercel Web Analytics page views of the three Share routes on production for 2026-12-15 (UTC),
-- from 00:00 to 16:15, when Share visits began recording (production deploy created 16:11 UTC).
-- Closes the gap between 20261217130000_share_visit_backfill (to 2026-12-14) and the first recorded visit.
-- visitors is Vercel's distinct visitors over that same window.

INSERT INTO "ShareVisitBackfill" ("id", "day", "page", "country", "device", "opens") VALUES
('svb_d15_01', '2026-12-15', 'journey', 'AU', 'phone', 3),
('svb_d15_02', '2026-12-15', 'share', 'AU', 'phone', 12),
('svb_d15_03', '2026-12-15', 'share', 'DE', 'computer', 1),
('svb_d15_04', '2026-12-15', 'share', 'GB', 'phone', 1);

INSERT INTO "ShareVisitBackfillDay" ("day", "visitors") VALUES ('2026-12-15', 7);
