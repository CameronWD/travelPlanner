# Whole-site performance: speed first, and fit Hobby at trip-level traffic

Date: 2026-12-11
Why: Pro is switched off in a few weeks, after the current trip. Hobby allows 4h of Active CPU a month (about 8 min/day). The last 7 days averaged about 6.5 min/day; the week before the 12-10 cut it was 13–18. A future trip on Hobby has no room. Cam's ordering: speed a Traveller feels first, then CPU, with fewer database round trips as the means to both.

## Finish line
- Trip-level traffic costs at most about 4 min of Active CPU a day (half the Hobby allowance).
- No page or photo route above 1s TTFB at p75 in production.

## Production baseline (Vercel, 7 days to 2026-12-11, production, all in syd1)

| Route | Active CPU | Calls | CPU/call | TTFB p75 |
|---|---|---|---|---|
| /trips/[tripId]/day | 10m | 4,506 | 133ms | 66ms |
| /share/[token]/journal-photo/[attachmentId] | 6m | 1,653 | 228ms | 448ms |
| /trips/[tripId] | 5m | 1,148 | 282ms | 210ms |
| /share/[token] | 4m | 498 | 483ms | 2.0s |
| /trips/[tripId]/plan | 4m | 1,020 | 216ms | 152ms |
| / | 3m | 379 | 526ms | 3.06s |
| /api/avatars/[userId] | 2m | 255 | 448ms | 2.13s |
| /api/usage | 2m | 289 | 362ms | 1.62s |
| /api/mcp | 2m | 581 | 229ms | 392ms |
| /share/[token]/traveller-photo/[userId] | 2m | 513 | 276ms | 1.66s |

- Cold starts: 1,745 invocations at 829ms CPU each (about 24 min) against 16,176 hot at 113ms (about 30 min). Peak memory 650–840 MB.
- Proxy: 12,278 invocations, 6 min CPU.
- Share photo CDN since the 12-10 deploy: 61 HIT, 194 MISS (24%) over 41 distinct photos.
- Day: 4,584 GETs, 137 POSTs. 1,426 GETs had Trip home as referrer; most of the rest another Day page. Help was rendered 156 times.
- Speed Insights per-route numbers need Speed Insights Plus; not bought. Production speed is judged by function TTFB.

Query them again with `vercel metrics` (CLI logged in as the project owner; project linked in `.vercel/`).

## How the work runs (Cam, 2026-12-11)
- Project branch `perf/2026-12-11`. Each batch is its own branch off it.
- A batch merges into the project branch only when: its target number improves measurably on the measuring harness; no other measured page gets worse; `npm test`, `npm run build` and `npm run test:integration` pass on the project branch after the merge. A batch that fails is reported and left unmerged.
- One go covers all batches. Stop and ask before: any push (including preview deploys); running a migration anywhere but the local database; merging to `main` or anything reaching production; changing a behaviour ruled below or a privacy rule in an ADR.
- New UI is shown to Cam as screenshots before carrying on past it.
- Batches 4 onward get their own short spec when reached, written against the code as batches 1–3 leave it.

## Batch 1 — Measuring harness
Dev-only. For a server request, report the number of Prisma queries and the server time, per route, in a form a script can collect for a fixed list of pages against the local database with the screenshot fixtures. Never active in production. Its output is the before/after number every later batch is judged by.

Pages measured: Trip home (Travelling and Planning), Day, Plan, Budget, Calendar, Summary, Checklists, Files, Journal, Snacks, /trips, /share/[token], and the route handlers /api/attachments/[id], /api/avatars/[userId], /share/[token]/journal-photo/[attachmentId], /api/usage.

## Batch 2 — Repeated reads within one request
Same output, fewer round trips. No behaviour change; existing tests hold it to that.
- Surprise visibility is loaded once per request per viewer instead of 8–10 times. The first two queries do not depend on the viewer. Paths that write a Surprise and then re-read, and callers that pass `now`, must not see a stale memo (ADR 0072: hidden in the query, viewer-scoped).
- Day: the second `getDays` call does not repeat the whole-trip reads; only the date-dependent extras run per date set. The trip read and the visibility read run together.
- ~~`auth()` is resolved once per request.~~ Tried and taken out (2026-12-11): wrapping `auth()` in `cache()` saved no measured read (the session comes from the 5-minute cookie cache) and added about 30ms to every page on the harness. Unexplained; possibly dev-only. Revisit when a production-mode timing exists (Batch 5).
- Trip and plan rows are read once per request: Home's own trip read, `loadJournalWindow` on Journal and Snacks, `loadHopModes`, `loadMarkedFineRows`, `getTripProjection`, `loadFlagRows`, booking confirmations.
- Home while Travelling computes only the Next steps it shows. `/trips` does not run the full Home planning load for one chip.
- Over-fetch: Day does not load every attachment of the trip; travel times are read without `polyline` where only minutes are used; the share page's snack loader does not re-read visibility and stops; sequential waves that do not depend on each other run together (share route-leg paths, Files, per-member visibility in the travel-times refresh and usage store).
- No index changes: the hot queries are covered.

## Batch 3 — Renders nobody asked for
Amended 2026-12-11 after the prefetch behaviour was checked against Next 16.4.6 and measured (docs/perf/2026-12-11-prefetch-baseline.json). The first version of this section assumed a prefetched Day link was a full Day render and that a Day `loading.tsx` would make taps instant. Neither is so: with no loading file on the new part of the route, a default prefetch is two small requests (route tree, then head), each a function invocation and a proxy run; a `loading.tsx` is delivered by the server, so it either costs a render per prefetching link or arrives after a round trip. Opening a page fires, with no taps: Trip home 22 server requests, Plan 23, Day 41, Calendar 61, Day at 1280px 87.
- Link prefetch stays on the four phone tabs only (Home, Plan, Days, Money). Every other link has it off, including Day neighbours, the Home "today" link, the `/trips` cards and the trip switcher (Cam, 2026-12-11). Tapping a day has always waited for the server; the Day carousel already holds its neighbours.
- No Day `loading.tsx` (Cam, 2026-12-11; ADR 0063 stands). Feedback on a tap is client-side: the navigation-pending system the app already has (the destination's tab lights at once, a progress bar if the wait drags). Day links inside page content (Calendar cells, agenda rows, Plan day headings, Journal, Snacks, Flags, Home tiles) are plain links today and report nothing; they become `AppLink`s so a tap gives that feedback. Screenshots to Cam before the batch merges.
- An action that already revalidates is not followed by `router.refresh()` (booking-confirmation marker, nothing-to-attach switch, set-arrival button, itinerary manager arrival, trip-details rename). The review-run panel keeps its refresh: its pending state relies on it.
- Marking notifications read clears every mounted bell through a shared client store, without re-rendering the layout and page. A newer activity brings the dot back.
- Sidebar counts are fetched by the client from a route handler only when the sidebar is shown (1280px and wider), not computed on every trip-layout render. Accepted: at that width the counts appear one round trip after the page and after each edit; a page saved for offline at that width shows none.
- Left alone: the Home preloader (ADR 0083), `TripRefresher`, share-page links, and the links on the public landing, sign-in, terms and legal pages (cheap static pages, outside the signed-in app).

## Batch 4 — The offline warm-up fetches what is worth fetching
Amended 2026-12-11. The first version of this section (a last-changed time per scope per Trip, written in `revalidateTrip`) was dropped after the warm-up was read closely and measured: it needed a migration, an awaited database write on every edit across 33 write paths, and special handling so a Traveller being surprised did not learn the plan had changed; and for changes the activity log does not record today (Snacks, Journal text, exchange rates, share settings) it would have added downloads. Cam chose the lighter rule (2026-12-11), on the condition that getting updates stays easy for a Traveller using the app.

How the warm-up runs today: `OfflineWarmer` (trip layout) fetches whole documents — Trip home, about ten sections, the Day pages (up to 15 while Travelling, up to 60 otherwise), files and the cover. Pages are re-fetched when the build changed, when the last save is over 6 hours old (checked only when something else wakes the warmer: a full load, returning to the tab, a change), when a page failed last time, and 30 seconds after the Trip's newest visible Activity changes on a device that has the Trip open (which is mostly the Traveller's own edits). Production, 7 days to 2026-12-11: about 2,500 warm-up document fetches (Day 1,024, Trip home 248, Plan 133, Summary 126, Help 104) — Help and Summary had no real page loads at all.

The rule now:
- A change (the newest visible Activity differs from the one at the last full save) fetches only Trip home, Plan, today and tomorrow, 30 seconds after the last change while the Trip is open, or as soon as the Trip is opened. The other pages wait for the next full save.
- A full save (every page) happens when: the build changed; a page failed last time; a Traveller taps "Save now" / "Save again"; the last full save is over 6 hours old AND something changed since it; or the last full save is over 24 hours old.
- So a device with nothing changed fetches nothing for up to 24 hours, where it used to re-fetch everything every 6.
- Any page missing from the device's cache is fetched whenever the warmer runs; today and tomorrow are re-fetched when the Trip's day rolls over.
- Files and the cover are unchanged.
- Accepted trade-off (Cam, 2026-12-11): an offline copy of a page other than Trip home, Plan, today and tomorrow can be up to 6 hours behind a recorded change, and up to 24 hours behind a change the activity log does not record (Snacks, Journal text, exchange rates, reviews, share settings). Like the six-hour rule always was, those limits are checked only when the warm-up runs (the Trip is opened, the tab is returned to, a change arrives, the day rolls over, or Save is tapped), so a device that runs none of those keeps its older copy longer. Online is unaffected: pages are always fetched from the server first, every page opened online refreshes its own saved copy, and "Save again" in Settings re-downloads everything at once.
- No schema change. The change marker is the one the layout already sends, which is already filtered by Surprise visibility (ADR 0072), so nothing new reaches a Traveller being surprised.
- Constraints: ADR 0016, ADR 0043, ADR 0077, ADR 0083.

## Batch 5 — Cold starts
Diagnosed 2026-12-11 (laptop, production build). A cold start is 360–450ms of CPU locally against 800–1,000ms on Vercel: Next's own boot about 140ms, the app's module code 120–200ms, Prisma's query compiler about 37ms at the first query, the AWS S3 SDK about 72ms at the first signed URL (both already lazy). Importing `lib/auth/auth.ts` also makes Better Auth's OAuth provider look up, and insert if missing, one `OauthResource` row per MCP resource address, in sequence, before any session read; `/share/[token]` imports it by accident (`mergePlanItems` → `lib/plan-reads` → `lib/trip-shell-reads` → `lib/activity-reads` → `lib/guards`).

**A preview deployment uses the production database, and every deployment has its own URL in that list. So a preview writes those rows the first time any auth-importing route is opened, and Vercel's post-deploy check opens `/`.** Batch 5 is therefore built and tested locally; previews are measured only on the two share photo routes, which import no auth; a push needs Cam's OK each time.

Built in this batch (Cam, 2026-12-11):
1. **Timing marks.** `lib/perf/cold.ts` records uptime and CPU at named points of a cold start. Off in production. With `PERF_COLD=1` it logs each mark; on a Vercel preview the two share photo routes return the marks once per instance in a `Server-Timing` header.
2. **The Share page imports no auth.** `mergePlanItems` moves to a pure module; a test walks the static imports of the Share page and both share photo routes and fails if `lib/auth/auth.ts` or `lib/guards.ts` is reachable.
3. **R2 URLs are signed without the S3 SDK.** `lib/r2-presign.ts` signs a GET with `node:crypto`; a test proves it `===` the SDK's `getSignedUrl` across keys, options and dates. The R2 driver uses it; the S3 driver keeps the SDK. Uploads, deletes, reads and copies still use the SDK.

Measured locally (five fresh processes each, medians; `docs/perf/2026-12-11-b5-cold.txt`): the share photo route's first request spends 330ms of CPU in the handler against 425ms, and answers in 212ms against 260ms; the Share page's first request costs 0.80s of CPU against 0.88s and answers in 404ms against 467ms, and no longer loads the auth module. Not yet measured on Vercel.

Not in this batch, each needing its own decision: a lean session-only auth path for ordinary pages (security-critical); registering only stable MCP resource addresses; Prisma's smaller compiler build; route handlers avoiding React's `cache`.

## Batch 6 — Share photos: long CDN window, purged on the event
- Verify first, on a preview deploy: a route handler's 302 can carry cache tags and a purge by tag removes it from Vercel's CDN.
- If it works: each cached photo is tagged with its share link and its attachment; the window runs to UTC midnight; a revoke or rotate, the Journal dial going off, Keep off Share links, a Snack moving into a Surprise, and a replace or delete purge the tags at once. Exposure after those events drops from up to an hour to seconds. Same for traveller photos on share pages and the link-preview image.
- If it does not: keep the 1-hour window, rely on batch 5 to make a miss cheap, and return to Cam. The window is not lengthened without a purge.
- Unchanged: a browser that already loaded a photo keeps its copy until UTC midnight.

## Batch 7 — Browser JavaScript
Built: the Item, Transport and Accommodation form dialogs load on demand on Day and Trip home (from `day-entry-link` and the Day add menu, through one shared `components/trip/edit-dialogs.ts` and `createLazyDialog`), preload at idle, and are fetched by the offline warm-up after a run that saves the pages. The fork switcher loads only when rendered.

Measured first-load JS (`npm run perf:js`, uncompressed): Day 1,485 → 1,276 KB, Trip home 1,517 → 1,336 KB, Plan 1,682 → 1,671 KB, Calendar 1,131 → 1,124 KB, shell 991 KB unchanged.

Not done: the Feedback launcher and command palette stay in the shell (the launcher drains the offline feedback queue, ADR 0041; at most 40 KB); Plan's booking-import editor.

Known and accepted: a first tap before a dialog's chunk arrives shows nothing until it does (as on Plan); after a deploy, a dialog chunk never fetched gives the "Couldn't open that. Try again." toast until the page is reloaded.

Precondition recorded for later: the fork switcher never renders today (`WHAT_IF_PLANS_HIDDEN`). Before forks are shown again its lazy wrapper needs a null-fallback error boundary, because a failed chunk would otherwise take down the trip shell.

## Out of scope
- Page-level CDN caching of `/share` (ADR 0051: a revoked link stops showing at once).
- Buying Speed Insights Plus.
- pickem-tracker.

## Checking it worked
Per batch: harness numbers before and after, in the merge commit message. After Cam deploys the project branch: the same `vercel metrics` queries as the baseline, compared a few days later.
- `docs/perf/2026-12-11-prefetch-baseline.json` was classified before the classify rule order was fixed, so its per-kind rows are not comparable with later runs; its non-asset totals are.
