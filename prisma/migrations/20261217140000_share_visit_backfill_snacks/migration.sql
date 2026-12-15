-- Vercel Web Analytics page views of the snack board Share route (/share/[token]/snacks) on production,
-- per UTC day, up to 2026-12-14. Read 2026-12-15. Same source and rules as 20261217130000_share_visit_backfill.

INSERT INTO "ShareVisitBackfill" ("id", "day", "page", "country", "device", "opens") VALUES
('svb_s01', '2026-12-08', 'snacks', 'AU', 'phone', 5),
('svb_s02', '2026-12-09', 'snacks', 'AU', 'phone', 1),
('svb_s03', '2026-12-09', 'snacks', 'GB', 'phone', 1),
('svb_s04', '2026-12-09', 'snacks', 'NL', 'phone', 1),
('svb_s05', '2026-12-10', 'snacks', 'AU', 'phone', 4),
('svb_s06', '2026-12-10', 'snacks', 'GB', 'phone', 1),
('svb_s07', '2026-12-11', 'snacks', 'AU', 'phone', 6),
('svb_s08', '2026-12-12', 'snacks', 'AU', 'phone', 3),
('svb_s09', '2026-12-13', 'snacks', 'AU', 'phone', 4),
('svb_s10', '2026-12-13', 'snacks', 'GB', 'phone', 1),
('svb_s11', '2026-12-13', 'snacks', 'NL', 'phone', 1),
('svb_s12', '2026-12-14', 'snacks', 'US', 'phone', 1);
UPDATE "ShareVisitBackfillDay" SET "visitors" = 11 WHERE "day" = '2026-12-10';
UPDATE "ShareVisitBackfillDay" SET "visitors" = 7 WHERE "day" = '2026-12-12';
