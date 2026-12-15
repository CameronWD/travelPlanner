-- Forks are removed (ADR 0085). Deleting a Fork cascades to its Stops,
-- Transport, Accommodation, Items, Costs and Chapters. The tables and
-- columns are dropped by a later migration, after this code is live.
DELETE FROM "Fork";
