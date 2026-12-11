# Performance batch 2: repeated reads within one request — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Each page render asks the database for a thing once. Same output, fewer round trips.
**Architecture:** Per-request memoisation with React `cache()` on readers keyed by primitives, plus passing rows a caller already holds into loaders that re-read them. No schema change, no behaviour change.
**Tech Stack:** Next.js 16.4 server components, React 19 `cache()`, Prisma 7, Vitest.
**Spec:** `docs/specs/2026-12-11-whole-site-performance.md` (Batch 2)

## Global Constraints
- **Same output.** No task changes what any page, route, action or MCP tool returns. Existing tests keep passing unedited, except where a task names the assertion to change.
- **Where `cache()` works:** it dedupes inside one Server Component render (layouts, pages, Suspense children) and in `after()` registered from that render. It is a no-op in Server Actions, Route Handlers, `/api/mcp`, cron, scripts and Vitest. So writes from actions can never see a stale memo, and existing call-count tests are unaffected.
- **Memo rules, every task:**
  1. Keep every exported name and signature. Pattern: `async function fooUncached(...)` + `export const foo = cache(fooUncached)` (as lib/travelling-home-loader.ts:268). Never rename an import at a call site: ~47 test files mock these modules by name.
  2. Cache keys are primitives only. Normalise optional arguments in a thin wrapper (`forkId ?? null`); `f(a)` and `f(a, undefined)` are different keys. Precedent: lib/plan-reads.ts:288-291.
  3. A caller that passes `now` always takes the uncached path.
  4. A render (or its `after()`) never reads through a cached reader something it wrote in the same request; if it must, it calls the `Uncached` function.
  5. Cached results are shared objects: never mutate them (copy before sorting).
  6. A test that pins dedupe uses `test/helpers/request-cache.ts` (Task 0). Do not base tests on `lib/perf/*`.
- ADR 0072: the Surprise rule stays inside `lib/surprise-visibility.ts`; a `SurpriseVisibility` is per viewer and a `null` viewer never shares one with a signed-in viewer. Files listed in `SURPRISE_VISIBILITY_READERS` (eslint.config.mjs) keep their import from `@/lib/surprise-visibility`.
- Verification per task: `TZ=UTC npx vitest run <the test files for the changed source>` + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs: do not use it. Never run the full suite or `next build` per task. Never connect to a database except the local one in integration tests, and never run a `feedback:*` script.
- Zero comments unless the WHY is non-obvious (a memo's key or freshness rule is such a WHY); no new JSDoc; fix existing doc comments the change makes false.
- Don't touch `lib/perf/*`, `scripts/perf-measure*`, `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`.
- Out of this batch: nav counts / sidebar (Batch 3), merging Travelling Home's three plan reads, the `/trips` chip short-circuit, the HolidayFeed upsert-per-request, the layout's warm-attachments read.

## Review Focus
1. Two viewers in one request must never receive each other's hidden set (Task 1 test).
2. A `now` caller (digest cron, travel-times refresh, the existing unit tests) must get a fresh computation every call (Task 1 test).
3. The Day ring read failing must not turn a good near read into an error where it did not before; and the near read's results must equal a lone `getDays` (Task 3 tests).
4. Booking confirmations built from preloaded rows must list the same bookings as the self-loading path, including for a viewer with a hidden Surprise (Task 4 test).
5. Travelling Home must show the same Next steps with the nudge-only reads skipped (Task 6 test).

## Order
Task 0 first. Then in parallel: Tasks 1, 2, 3, 4, 7. Then in parallel: Tasks 5, 6 (both need Task 4). Then Task 8 (needs 2, 3, 6).

---

### Task 0: Request-cache test helper
**Files:** Create `test/helpers/request-cache.ts`, `test/helpers/request-cache.test.ts`.
**Produces:**
```ts
export function installRequestCache(): { reset(): void };
```
Used as `vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: requestCache.cache }))` — so export what makes that one-liner work: `export const requestCache = { cache<F extends (...a: never[]) => unknown>(fn: F): F; reset(): void }`. `cache` memoises **per function** (a `WeakMap<Function, Map<string, unknown>>`, key `JSON.stringify(args)`), so two cached functions called with the same `(tripId)` never collide. `reset()` clears every store (call in `afterEach`). Model on lib/guards.test.ts:96-108, which shares one store and must not be copied as is.
- [ ] Tests: same function + same args → underlying called once; different args → twice; two different functions with identical args → each called once and neither returns the other's value; after `reset()` the function runs again.
- [ ] Implement, verify, commit `test: a per-function request-cache stand-in for React cache()`.

### Task 1: Surprise visibility once per request per viewer
**Files:** `lib/surprise-visibility.ts`, `lib/surprise-visibility.test.ts`, `lib/travel-times/refresh.ts`, `lib/travel-times/refresh.test.ts`.
**Today:** `loadSurpriseVisibility(tripId, viewerId, opts: { now?: Date } = {})` (:117) runs a viewer-independent pre-query (Stop.findMany + Item.findMany, :124-137), then lazily a members read (:146, tripId only) and inside reads (:162-167, depend only on the hidden stop ids). It is called 7–10 times per page render.
**Design** (exported name and signature unchanged):
```ts
async function readSurpriseRows(tripId: string)                       // the two pre-queries
async function readSurpriseMembers(tripId: string)                    // TripMember + TRAVELLER_SELECT
async function readInside(tripId: string, hiddenStopIdsKey: string)   // key = sorted ids joined by ","
function deriveVisibility(tripId, viewerId, now, readers: { rows; members; inside }): Promise<SurpriseVisibility>
// cached variants of the three readers, and:
const forViewer = cache((tripId: string, viewerId: string | null) => deriveVisibility(tripId, viewerId, new Date(), cachedReaders));
export async function loadSurpriseVisibility(tripId, viewerId, opts = {}) {
  if (opts.now) return deriveVisibility(tripId, viewerId, opts.now, uncachedReaders);
  return forViewer(tripId, viewerId ?? null);
}
export async function loadSurpriseVisibilities(tripId: string, viewerIds: (string | null)[], opts: { now: Date }): Promise<SurpriseVisibility[]>
```
- Members and inside reads stay lazy: they run only when something is live / hidden, exactly as today.
- `loadSurpriseVisibilities` reads the rows once, members at most once, inside once per distinct hidden set; result `i` equals `loadSurpriseVisibility(tripId, viewerIds[i], opts)`.
- `hiddenItemViews` in lib/travel-times/refresh.ts (:29-40) calls `loadSurpriseVisibilities` instead of one `loadSurpriseVisibility` per member; add the new export to the factory mock at lib/travel-times/refresh.test.ts:24.
- Docblock: in the cached path `now` is fixed at the first call per (trip, viewer) in the request; the digest cron (lib/surprise-sweep.ts:48, lib/digest-dispatch.ts:144) is a route handler so it has no memo.
- [ ] **Failing tests** (with `requestCache`): "two calls for the same trip and viewer read the pre-query once"; "two viewers share the pre-query but get their own hidden sets" (a fixture where viewer A is surprised and viewer B planned it: A's `hiddenStopIds` non-empty, B's empty, Stop.findMany called once); "a null viewer and a user viewer get different objects"; "a call with `now` always queries, ignoring the memo" (two calls → pre-query twice); "the cached result deep-equals the `now` path at the same instant" (fake timers); "`loadSurpriseVisibilities` deep-equals N separate `now` calls and reads the pre-query once".
- [ ] Implement; the existing tests (all pass `now`, :73-283) must pass unedited.
- [ ] Verify; commit `perf(surprise): one visibility read per request per viewer`.

### Task 2: Cache the per-trip plan readers, and `auth()`
**Files:** `lib/hop-modes.ts`, `lib/flag-dismissals-read.ts`, `lib/trip-projection-reads.ts`, `lib/flags-loader.ts`, `lib/auth/auth.ts`; tests `lib/flags-loader.test.ts`, `lib/trip-projection-reads.test.ts`, `lib/auth/auth.test.ts`.
- `loadHopModes(tripId)` (lib/hop-modes.ts:7) and `loadMarkedFineRows(tripId)` (lib/flag-dismissals-read.ts:6): wrap in `cache`.
- `getTripProjection(tripId, forkId?)` (lib/trip-projection-reads.ts:17) stays as a wrapper calling `readProjection(tripId, forkId ?? null)`, where `readProjection = cache(async (tripId: string, forkId: string | null) => { await requireTripAccess(tripId); return loadTripProjection(tripId, forkId); })`. The access check stays inside the cached function. `loadTripProjection` stays uncached (lib/review/input.ts:27 calls it).
- `loadFlagRows(tripId, viewerId, plan?)` (lib/flags-loader.ts:322) stays as a wrapper calling `readFlagRows(tripId, viewerId, plan ?? null)`, `readFlagRows = cache(loadFlagRowsUncached)`. If `plan` is an object rather than a primitive, do not key on it: call the uncached function when `plan` is given and the cached one when it is absent.
- `auth` (lib/auth/auth.ts:274): `export const auth = cache(async (): Promise<{ user: SessionUser } | null> => …)`.
- [ ] **Failing tests** (with `requestCache`): flags-loader "the same trip and viewer read the rows once; `plan` undefined and null share one entry"; trip-projection "`getTripProjection(t)` and `getTripProjection(t, null)` read once, and access is checked"; auth "`auth()` calls getSession once per request".
- [ ] Implement; verify; commit `perf: read hop modes, marked-fine rows, the projection, flag rows and the session once per request`.

### Task 3: Day — the second `getDays` reuses the whole-trip reads
**Files:** `lib/day-reads.ts`, `lib/day-view-loader.ts`; tests `lib/day-reads.test.ts`, `lib/day-view-loader.test.ts`, `test/integration/day-reads.test.ts`, `test/integration/day-view-loader.test.ts`.
**Today:** app/(app)/trips/[tripId]/day/page.tsx calls `getDays` at :67 (near days) and :87 (the ring). Each runs all of `readDayRows`: trip (:47) → visibility (:61) → a 9-query wave (:75-138), in sequence; then `loadHopModes`, the travel lookup, `loadHolidayLines`, `loadMarkedFineRows` (lib/day-view-loader.ts:245-255). In `readWindowExtras` (:190-226) only journal entries and snacks depend on the dates; costs and stay files do not.
**Design:**
```ts
// lib/day-reads.ts
export const readDayContext: (tripId: string, viewerId: string | null) => Promise<"missing" | "dateless" | DayReadContext>
  // cache(); trip read and loadSurpriseVisibility start together (Promise.all)
const readDayStops   // cache((tripId) => the unmasked stop rows, select as :66-71) — viewer-independent
const readDayWave    // cache(async (tripId, viewerId) => the wave :75-138 and assembly :140-169)
export async function readDayRows<X>(tripId, viewerId, alongside)   // signature and result unchanged
// lib/day-view-loader.ts
const readWindowBase   // cache(async (tripId: string, viewerId: string) => readDayRows with a date-free alongside (costs + stay-file targets), hop modes, travel lookup, holiday lines, marked-fine rows, shareAcrossDays)
async function readDatedExtras(tripId: string, viewerId: string, dates: readonly string[])   // journal entries + snacks; visibility and stops from readDayContext / readDayStops
export async function getDays(tripId, dates, viewerId)   // unchanged signature: Promise.all([readWindowBase, readDatedExtras, loadTripFlags]); identical DayResult[]
```
- Keep `trip.endDate === null → "dateless"` (:191). `readDayRows` keeps its contract for lib/travelling-home-loader.ts:56 and lib/mcp/reads/day.ts:87.
- The snack stop context needs **unmasked** stops plus `hiddenStopIds` (lib/day-view-loader.ts:220-224): use `readDayStops`, never `rows.stops` (already masked by `maskSurpriseStops`).
- `rows` becomes one object shared by both calls; nothing may mutate it.
- **The one assertion to change:** lib/day-reads.test.ts:47-53 asserts visibility is *not* loaded for a missing or dateless trip. The spec requires trip and visibility to load together. Keep "no Stop read" there; drop "visibility not called". Leave :88 and lib/day-view-loader.test.ts:587 as they are (the wave still waits for both).
- [ ] **Failing tests** (with `requestCache`, in lib/day-view-loader.test.ts): "two getDays calls with disjoint dates read the trip's rows once" — `db.trip.findUnique` once, hop modes once, holiday lines once, `db.journalEntry.findMany` twice, and `db.item.findMany` called the same number of times as for one call; "each memoised result toEquals a lone getDays with a fresh cache" (near dates and ring dates); in lib/day-reads.test.ts "the trip read and the visibility read start together" (both invoked before either resolves).
- [ ] Implement; run the two unit files and the two integration files (`npm run test:integration -- test/integration/day-reads.test.ts test/integration/day-view-loader.test.ts` if the local database is up; say so if it is not).
- [ ] Verify; commit `perf(day): the ring reuses the near days' whole-trip reads`.

### Task 4: Booking confirmations from rows already read
**Files:** `lib/booking-confirmations-loader.ts`, `lib/desktop-home-loader.ts`; tests `lib/booking-confirmations-loader.test.ts`, `test/integration/booking-confirmations-loader.test.ts`, `lib/desktop-home-loader.test.ts`.
**Today:** `loadBookingConfirmationsToAdd(tripId, viewerId)` (:21) re-reads visibility, Trip, Stop, Transport, Accommodation, Item (:22-46) inside Home's planning wave (lib/desktop-home-loader.ts:271), which already reads the same models (:178-249) with narrower selects.
**Produces:**
```ts
export interface BookingConfirmationRows {
  trip: { startDate: string | null; endDate: string | null; homeTimezone: string | null };
  stops: { id: string; timezone: string | null; arriveDate: string | null; departDate: string | null; sortOrder: number }[]; // REAL_PLAN, sortOrder asc
  transports: /* the current select at :33-37 */; accommodations: /* BOOKED only */; items: /* BOOKED and stopId != null */;
  visibility: SurpriseVisibility;
}
export async function loadBookingConfirmationsNeeding(tripId: string, viewerId: string, rows?: BookingConfirmationRows): Promise<{ kind: ConfirmationKind; id: string }[]>  // :22-104 without owners
export async function loadBookingConfirmationsToAdd(tripId: string, viewerId: string, rows?: BookingConfirmationRows): Promise<BookingConfirmationToAdd[]>            // needing + loadFileOwners (:106-115)
```
- lib/desktop-home-loader.ts: widen its selects (transports + `nothingToAttach`, `reference`, `arrAt`; accommodations + `nothingToAttach`; items + `nothingToAttach`, `photoAttachmentId`), take `loadBookingConfirmationsToAdd` out of the wave and call it right after with rows built from what the wave read (`accommodations.filter(BOOKED)`, `itemRows.filter(BOOKED && stopId)`, `visibility: v`). It must resolve before the nudge input reads `.length` (:392).
- `today` stays `tripTodayISO(allStops, homeTimezone)` over all REAL_PLAN stops by sortOrder (:49).
- The `needing.sort` comparator (:98) returns 0 on ties and today's self-loading queries have no `orderBy`; with preloaded (ordered) rows ties follow that order. Accept the defined order; if an existing test pins a tie order, report it rather than editing the test.
- Callers with no rows argument stay as they are (plan/page.tsx:141, lib/mcp/reads/confirmations.ts:6).
- [ ] **Failing tests:** "preloaded rows give the same list as the self-loading path" (same fixture, `toEqual`, including one booking inside a Surprise hidden from the viewer); "with rows it reads no Trip, Stop, Transport, Accommodation or Item"; update the module-mock expectation at lib/desktop-home-loader.test.ts:21-23 for the new call shape.
- [ ] Implement; run the unit files and the integration file if the local database is up.
- [ ] Verify; commit `perf(home): booking confirmations use the rows Home already read`.

### Task 5: Files — three waves and one owners pass (needs Task 4)
**Files:** `app/(app)/trips/[tripId]/files/page.tsx`, its `page.test.tsx`.
**Consumes:** `loadBookingConfirmationsNeeding(tripId, viewerId)` from Task 4.
**Today (:58-125):** six sequential awaits and three `loadFileOwners` passes (one inside `loadBookingConfirmationsToAdd`).
**Design:** Wave A: shell, slug, storage, `v`, `loadBookingConfirmationsNeeding(tripId, user.id)`, photo ids. Wave B (needs `v`): attachments + the five move-target reads. Wave C: one `loadFileOwners(tripId, slug, <rows ∪ confirmations ∪ move transports>, v.hiddenStopIds)`; build `toAdd` and `transportOwners` from that one map (lookups through `ownerKey`).
- [ ] **Failing tests:** "`loadFileOwners` is called once"; "the rendered groups, move targets and to-add list are unchanged" (assert the props the page passes down equal the current ones for the test fixture).
- [ ] Implement; verify; commit `perf(files): three waves, one owners pass`.

### Task 6: Home reads the Trip through the shell; Travelling skips nudge-only reads (needs Task 4)
**Files:** `app/(app)/trips/[tripId]/(home)/page.tsx` (:77-114), `lib/trip-shell-reads.ts`, `lib/desktop-home-loader.ts`, `lib/travelling-home-loader.ts` (:275), `lib/home-next-steps-loader.ts` (:62-65), `lib/trips/trips-page-loader.ts` (:55-70, :86-95); tests beside each.
- Add `roughMonth: true` to `TRIP_SHELL_SELECT`; Home uses `readTripShell(tripId)` instead of its own `db.trip.findUnique`. Do not add a `deletedAt` check Home does not have today.
- In `load` (lib/desktop-home-loader.ts:155), when `phase === "travelling"` skip `chapter.count` (:265), both `checklistItem.count` (:268-269) and `surprisesToReveal`, passing neutral nudge inputs. Keep the dated-chapters read (the budget uses it, :330). Before gating, confirm no Travelling consumer reads `undatedChapterCount` or the skipped values; if one does, leave that read in and say so.
- Add `readExchangeRates = cache((tripId: string) => db.exchangeRate.findMany({ where: { tripId }, select: { base: true, quote: true, rate: true } }))` in lib/trip-shell-reads.ts; use it at lib/travelling-home-loader.ts:275 and lib/desktop-home-loader.ts:252.
- `/trips`: widen the memberships trip select to cover `TRIP_SELECT` (lib/home-next-steps-loader.ts:11-28) and let `HomeNextStepsPreloaded` carry an optional `trip` so `loadPlanning` skips its `findUniqueOrThrow`.
- [ ] **Failing tests:** desktop-home-loader "Travelling: `stepsFor('travelling', …)` output, stillToBook, payments and confirmations equal the ungated load for the same fixture"; "Travelling reads no checklist counts"; page test "Home reads the Trip through `readTripShell`" (one `db.trip.findUnique`, with the shell select); trips-page-loader "the hero trip is not read a second time".
- [ ] Implement; verify; commit `perf(home): one Trip read, no nudge-only reads while Travelling, exchange rates once`.

### Task 7: Journal, Snacks, Share and the usage store
**Files:** `lib/journal-window-loader.ts`, `app/(app)/trips/[tripId]/journal/page.tsx` (:54), `app/(app)/trips/[tripId]/snacks/page.tsx` (:24), `lib/share/snacks.ts`, `app/share/[token]/page.tsx` (:209-310, :754), `lib/usage/store.ts` (:17-22); tests beside each.
- `export function journalWindowFromShell(shell: { startDate; endDate; homeTimezone; stops }): JournalWindowInput` (pure). The Journal and Snacks pages already hold the shell: they call it and keep `notFound()` when the shell is null. `loadJournalWindow` stays for lib/snack-fields.ts:29 and the share journal-photo route (never route those through the shell: it carries members' contact details).
- `loadShareSnacks(tripId, token, opts, ctx?: { stops: StopSpan[]; hiddenStopIds: readonly string[] })` skips its Stop read and its visibility call when `ctx` is given. The share page passes `stops.filter((s) => s.arriveDate !== null)` and `v.hiddenStopIds` — not `scheduledShareStops`, which also requires `departDate`. Keep its members read. `shareShowsSnackPhoto` unchanged.
- Share page: chain `loadRouteLegPaths(scheduled, transports, homeMapPoint(trip))` onto the transports promise inside the :209 wave instead of awaiting at :754.
- lib/usage/store.ts:18-21: the `for … await` over trips becomes `Promise.all`.
- [ ] **Failing tests:** "`journalWindowFromShell` equals `loadJournalWindow` for the same rows" (include a rough Stop and a timezone case); lib/share/snacks.test.ts "with ctx: no Stop or visibility read, and the same snacks and chips"; the share page snapshot is unchanged; test/integration/usage-endpoint.test.ts still passes if the local database is up.
- [ ] Implement; verify; commit `perf: Journal and Snacks use the shell's window; the share page reads stops and visibility once`.

### Task 8: Over-fetch — polyline, travel-time memo, Day attachments (needs Tasks 2, 3, 6)
**Files:** `lib/travel-times/store.ts` (:15-25), `lib/travel-times/read.ts` (:28-40, :54, :65), `lib/flags-loader.ts` (:371), `lib/desktop-home-loader.ts` (:410), `lib/day-reads.ts` (:110); tests `lib/travel-times/read.test.ts`, `test/integration/travel-times-store.test.ts`, `lib/day-view-loader.test.ts`.
- `loadTravelTimes(keys: string[], opts: { polyline?: boolean } = {})`, default true; with false, select without `polyline` and return it as null. Pass `{ polyline: false }` only from the Flags lookup (flags-loader:371), Home planning (desktop-home-loader:410) and `loadDriveTimes` (read.ts:65). The Day map, Travelling extras, route legs and the Plan page keep the default.
- Memoise the store read: `cache((joinedSortedKeys: string, polyline: boolean) => …)`; the polyline flag is part of the key.
- lib/day-reads.ts:110: narrow the attachments read to `targetType: { in: ["STOP", "ITEM", "TRANSPORT", "ACCOMMODATION"] }`. **First** confirm an Item's photo is ITEM-targeted and that nothing on the Day page or in `get_day` (lib/mcp/reads/day.ts) takes journal, snack or trip-level attachments from this read (`buildDayModel`, lib/day-view-model.ts:293-300, and the editor at :439). If anything does, leave the read as it is and report it.
- [ ] **Failing tests:** "`polyline: false` omits polyline from the select and resolved minutes are identical"; "the same keys and flag read the store once; a different flag reads again" (with `requestCache`); "narrowing leaves `attachmentsByTarget` and `attachmentsById` unchanged for every entity on the day" (near lib/day-view-loader.test.ts:247).
- [ ] Implement; verify; commit `perf: no polyline where only minutes are used; travel times once per request; Day reads only plan attachments`.

### Task 9 (controller): measure and gate
- [ ] `npm run perf:measure -- … --compare docs/perf/2026-12-11-baseline-<trip>.json --out docs/perf/2026-12-11-b2-<trip>.json` for both fixture trips; commit the results.
- [ ] Branch gate; merge into `perf/2026-12-11` with the before/after numbers in the merge message if the bar in the spec is met.
