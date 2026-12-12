# Cut Postgres egress from the offline save and the Day read

Agreed with Cam 2026-12-12.

## Why

teepee used Neon Free's 5 GB monthly transfer allowance in about 12 days and
the compute was suspended. The whole database is 18 MB.

Measured 29 Nov to 12 Dec (Vercel function invocations, production):
`/trips/[tripId]/day` rendered 12,690 times out of 34,668 for the top 25
routes; 6,124 of those on 3 December alone. Nearly all are the Saved-for-offline
warm-up, not people. Each Day render reads the whole Trip: for "Christmas in
Europe 2026" about 132 kB of Items, Transports, Accommodation and Attachments,
of which 53 kB is Item free text, plus the Trip's travel-time rows with their
route lines (172 kB of route lines in the whole table).

Until 68d91e46 (11 Dec) every change to a Trip made every open device re-save
every page 30 seconds later. That rule is already gone. What is left:

## A. A new deploy no longer re-saves every page

Today a save made under a different build forces a full save on the next open
(`lib/offline-warm-policy.ts`, `!sameBuild`). The phone keeps the scripts of
the current build and the one before it, so a saved page survives one deploy.

After:

- On a new build, Home, Plan, today and tomorrow are re-saved straight away,
  once per build.
- Every other page is re-saved (a full save) only once the last full save is
  6 hours old (`WARM_FRESH_MS`), changed or not.
- Unchanged: "Save again", no save yet, a failed page, the 24-hour full save,
  the 6-hours-and-a-change full save, the skip on a connection that asks to
  save data, a page missing from the cache, attachments and the cover.

Accepted cost: two or more deploys inside 6 hours can leave a long-tail saved
page readable but not interactive offline until the next full save.

Amend ADR 0016. CONTEXT.md **Saved for offline** changes only if its wording
is no longer true.

## B. The Day read fetches heavy data only for the days shown

`readDayRows` (`lib/day-reads.ts`) selects every column of every dated Item of
the Trip. Its callers: the Day page (`lib/day-view-loader.ts`), the Travelling
Home (`lib/travelling-home-loader.ts`) and the Claude connection's day read
(`lib/mcp/reads/day.ts`).

After:

- Every dated Item is still read, with skeleton columns. The heavy text
  (`notes`, `openingHours`, `tryList`, `booking`, `link`, `endAddress`) is
  read only for Items on the dates the caller shows, and merged in.
- Route lines (`TravelTime.polyline`) are read only for the hops of the days
  shown; minutes and distance are still read for the whole Trip.
- Nothing a Traveller or Claude sees changes.

## C. Local builds stop reaching production

A local `next build` reads `.env.production.local`. Add `build:local` to
`package.json`, which sets `DATABASE_URL` and `DIRECT_URL` to the local Docker
database, and use it in CLAUDE.md's once-per-branch verification row.
`.env.production.local`, the scripts that read production on purpose and
Vercel's `build` are untouched.

## Not doing

No Neon branch (beta and previews stay on production), no schema change, no
data migration, the nightly `pg_dump` stays daily (18 MB a night), no
`pg_stat_statements`.
