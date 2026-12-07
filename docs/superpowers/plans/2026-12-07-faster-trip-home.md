# Faster Trip home — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trip home shows something at once (skeleton, saved copy, background-loaded copy) and its lead no longer waits on the slow reads.

**Architecture:** (1) A `(home)` route group gives Trip home its own `loading.tsx`. (2) `loadTravellingHome` splits into a lead loader and an extras loader, both `cache()`d; the phone Phase streams Today's plan and Journal & Snacks behind Suspense; desktop awaits both. (3) The service worker answers a Trip home navigation from its saved copy at once and refreshes the cache behind it. (4) A `HomeFreshness` client component on Home asks for a refresh (via the existing `TripRefresher` event) when Home was a saved copy or its render is older than 30 s, and shows "Updating…". (5) A `HomePreloader` in the trip layout keeps Home prefetched.

**Tech Stack:** Next 16.4 App Router (read `node_modules/next/dist/docs/` for `loading.js`, route groups, `router.prefetch`), React, service worker in `public/sw.js` mirrored by `lib/offline.ts`, Vitest.

**Spec:** `docs/specs/2026-12-07-faster-trip-home.md` · ADR `docs/adr/0083-trip-home-shows-the-copy-it-holds-then-refreshes.md` (amends ADR 0077).

## Global Constraints

- Trip home path = `isCachedTripHome(path)` in `lib/offline.ts` (`/trips/<slug-or-id>`, not reserved slugs). Every other path keeps current behaviour exactly.
- Copy, exact: `Updating…` (U+2026); after 15 s with no fresh render: `Couldn't update just now. Showing the copy you had.`
- Timings, exact: refresh when the Home render is older than `30_000` ms; background preload every `5 * 60 * 1000` ms; failure text after `15_000` ms.
- Background preload never runs when `document.visibilityState !== "visible"`, `navigator.onLine === false`, or `navigator.connection?.saveData === true`; never prefetches Home while on Home.
- Refreshes go through `requestTripRefresh()` (`lib/trip-refresh.ts`) so `TripRefresher`'s server probe and open-dialog hold still apply. Do not call `router.refresh()` directly from new code.
- `lib/offline.ts` and `public/sw.js` stay mirrored (existing `public/sw.test.ts` pattern).
- Sections look identical once loaded; only loading order changes.
- Tests: `TZ=UTC npx vitest run --config .vitest.gates.config.ts <files>`; task-done adds `npx tsc --noEmit` + `npx eslint <changed>`.
- Zero comments unless the why is non-obvious. Commit trailer on the task that completes the user-facing fix (Task 6): `Resolves-Feedback: cmxdg19v3000308lbowb37qp4`.

## Task order

Execute in this order: **1, 4, 5, 6, 2, 3** (the visible wins first; the loader split last). Task 6 carries the `Resolves-Feedback` trailer regardless of order.

## Review Focus

1. **Skeleton leaking to sibling routes** (Day view → Journal shows Home skeleton) — Task 1 test asserts the loading file sits in the `(home)` group only.
2. **Desktop double-querying or breaking after the split** — Task 2 test: rendering phone and desktop on one request reads each loader once.
3. **SW serves a redirected/expired-session copy or a non-Home path instantly** — Task 4 tests: non-Home navigations unchanged; redirected cache entries never served.
4. **Refresh loop** (refresh → new render → still "old" → refresh again) — Task 5 test: a fresh render (age < 30 s) never requests a refresh; at most one request per render.
5. **Preload on save-data/hidden/offline** — Task 6 tests for each guard.

---

### Task 1: Trip home skeleton in its own route group

**Files:**
- Move: `app/(app)/trips/[tripId]/page.tsx` → `app/(app)/trips/[tripId]/(home)/page.tsx` (and `page.test.tsx` beside it); fix relative imports; update `lib/desktop-home-loader.ts` / `scripts/layout-audit/trips.ts` if they reference the old path.
- Create: `app/(app)/trips/[tripId]/(home)/loading.tsx`, `components/trip/home/home-skeleton.tsx`
- Test: `components/trip/home/home-skeleton.test.tsx`, `app/(app)/trips/[tripId]/(home)/loading.test.tsx`

**Interfaces:** Produces `HomeSkeleton()` — day-line bars, a Now / next block, two side-by-side compact blocks, a plan block; `aria-busy="true"`, `aria-label="Loading Home"`; reuse `HomeSectionSkeleton` styling/tokens; `lg:` shows the same stack (desktop is acceptable as a plain stack).

- [ ] Step 1: Tests: `HomeSkeleton` renders `aria-label="Loading Home"` with `aria-busy`; the loading file default-exports it; a filesystem test asserts no `loading.tsx` exists directly in `app/(app)/trips/[tripId]/` and one exists in `(home)/`.
- [ ] Step 2: Run, FAIL. Step 3: Implement + move. Step 4: Run the moved `page.test.tsx` and new tests, PASS; task-done checks.
- [ ] Step 5: Commit `feat(home): Trip home skeleton`

### Task 2: Split the travelling Home loader

**Files:** Modify `lib/travelling-home-loader.ts`; test `lib/travelling-home-loader.test.ts` (create or extend).

**Interfaces — Produces:**
- `loadTravellingLead(tripId, userId): Promise<{ kind: "no-dates" } | DatedTravellingLead>` (`cache()`d) — `readDayRows` with alongside `costs` (editor needs it for the lead cards), `slug`, and today's `holidays` (chain `loadHolidayLines` off `ctx.stopRows` like `openDay`). Returns every field today's model returns EXCEPT `hopsView`, `dayMapModel`, `spend`, `todaysJournal`, `todaysSnacks`.
- Extras reads that do not need the lead's rows (exchange rates, hop modes, marked-fine rows, Snacks waiting count) start in parallel with the lead, not after it. The travel lookup and hops need the lead's `rows` and `day`; expose those on the lead (internal field) so extras need no second read.
- `loadTravellingExtras(tripId, userId): Promise<{ hopsView, dayMapModel, spend, todaysJournal, todaysSnacks } | null>` (`cache()`d) — awaits `loadTravellingLead` (free via cache), then reads hop modes, travel lookup, marked-fine rows, exchange rates, Journal and Snacks; `null` for `no-dates`.
- `loadTravellingHome` kept as `cache()`d composition `{ ...lead, ...extras }` with the same `DatedTravellingHome` type, so the desktop and any other caller are unchanged.

- [ ] Step 1: Tests (mock `db`/readers the way existing loader tests do): lead does not call `loadTravelLookupFor`, `loadHopModes`, `loadMarkedFineRows`, `db.exchangeRate.findMany`, `loadTodaysJournal`, `countSnacksWaiting`; extras + lead on one request call `readDayRows` once; `loadTravellingHome` output deep-equals the old shape for a fixture.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS + `vitest related` for the loader; task-done checks.
- [ ] Step 5: Commit `perf(home): split the travelling loader into lead and extras`

### Task 3: Phone travelling Home streams below the lead

**Files:** Modify `components/trip/home/phase-travelling.tsx`; test `components/trip/home/phase-travelling.test.tsx`.

**Interfaces — Consumes** Task 2. Phone layout awaits only `loadTravellingLead`. Today's plan card becomes an async child (`TodaysPlanSection`) inside `<Suspense fallback={<HomeSectionSkeleton />}>` that awaits `loadTravellingExtras` for `hopsView`; Journal & Snacks likewise await extras for `todaysSnacks`; `whatsAroundFor` gets what it needs from lead (or extras inside its existing Suspense). Desktop branch keeps `loadTravellingHome`.

- [ ] Step 1: Tests: with extras' promise left pending, the phone render shows the day line, `now-next`, Tonight card, and a skeleton where `todays-plan` will be; resolving extras shows `todays-plan` and Journal & Snacks. Existing phone/desktop tests stay green.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS; task-done checks.
- [ ] Step 5: Commit `perf(home): the lead no longer waits for today's plan, Journal and Snacks`

### Task 4: Service worker answers Trip home from its saved copy at once

**Files:** `public/sw.js` (`networkFirst`/`navigationAnswer`), `lib/offline.ts` (mirror: `answersSavedCopyFirst(path, search)`), tests `public/sw.test.ts`, `lib/offline.test.ts`.

**Interfaces — Produces:** `answersSavedCopyFirst(pathname: string, search: string): boolean` — `true` iff `isCachedTripHome(pathname)` and `search === ""`. In `networkFirst`, for a navigation where it is true and `servableCached(request)` returns an entry: start `fetchAndKeep(event)` under `event.waitUntil(network.catch(() => {}))` and return `announceSavedCopy(event, cached)` immediately. No servable entry → today's `navigationAnswer` path.

Also the app-open path: the PWA starts at `/launch.html` → hands over to `/` (`LAUNCH_HANDOVER_PATH`) → server redirects a signed-in user to their last Trip's Home. Today `/` races the network 4 s before `redirectToSavedTrip`. Change: a navigation to `/` whose `pickOfflineStart(cached, lastTrip)` (via the existing `savedCopy`/offline-start helpers) names a cached Trip home answers `redirectToSavedTrip(path)` at once, with the `/` fetch continuing under `event.waitUntil`; with no saved Trip home, `/` is unchanged. Mirror the rule in `lib/offline.ts` (`answersSavedCopyFirst("/", "")` → true only for this case, or a separate named helper).

- [ ] Step 1: Tests: `/` with a cached last Trip home redirects to it at once (no 4 s wait) and the followed navigation is served from cache, marked; `/` with no cached Trip home unchanged; Home path with a servable cached copy answers from cache without awaiting the fetch, marks the saved copy (header + record), and still stores the network answer; Home path without a copy behaves as before; `/trips/x/day/2026-12-07` unchanged (still races 4 s); a redirected cache entry is not served; `?query` Home unchanged.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS; task-done checks.
- [ ] Step 5: Commit `feat(offline): Trip home answers from its saved copy at once (ADR 0083)`

### Task 5: Home refreshes itself and says "Updating…"

**Files:** Create `components/trip/home/home-freshness.tsx` (+ test); render `<HomeFreshness renderedAt={Date.now()} />` from the `(home)/page.tsx` top of the Home stack. Age is the only trigger: a saved copy carries its original render time, so it is caught by the age check (do NOT key off the saved-copy flag — it stays set for the document and would loop).

**Interfaces — Produces:** `HomeFreshness({ renderedAt }: { renderedAt: number })`. On mount and whenever `renderedAt` changes: if `Date.now() - renderedAt > 30_000`, call `requestTripRefresh()` once for that `renderedAt` and show `<p role="status">Updating…</p>`; when a new `renderedAt` arrives that is fresh, hide it; if 15 s pass without one, show the failure copy. Offline (`navigator.onLine === false`): show nothing new (the offline banner already speaks).

- [ ] Step 1: Tests (fake timers, mock `requestTripRefresh`): fresh render → no request, no line; old render → one request + "Updating…"; re-render with fresh `renderedAt` → line gone, no second request; 15 s without fresh render → failure copy; same `renderedAt` re-rendered → no second request.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS; task-done checks.
- [ ] Step 5: Commit `feat(home): Home refreshes a held copy and says Updating…`

### Task 6: Keep Trip home loaded in the background

**Files:** Create `components/trip/home-preloader.tsx` (+ test); mount `<HomePreloader homeHref={tripPath(slug)} />` in `app/(app)/trips/[tripId]/layout.tsx` beside `TripRefresher`.

**Interfaces — Produces:** `HomePreloader({ homeHref }: { homeHref: string })`. Must be a FULL prefetch: the default `router.prefetch(href)` is `PrefetchKind.AUTO`, which for a route with `loading.js` fetches only up to the loading boundary (Task 1 adds one) — useless here. Call `router.prefetch(homeHref, { kind: "full" as PrefetchKind, onInvalidate })` (`PrefetchKind` type from `next/dist/client/components/router-reducer/router-reducer-types`; verified in `node_modules/next/dist/client/components/prefetch.js`: FULL → `FetchStrategy.Full`). Re-prefetch when `onInvalidate` fires (the documented pattern in `node_modules/next/dist/docs/01-app/02-guides/prefetching.md`, "Extending or ejecting link") and also on a 5-min timer as a backstop. Guards as Global Constraints. The layout does not remount on navigation, so the effect must re-evaluate on `usePathname()` changes (leaving Home starts the schedule; arriving on Home pauses it). A Home render makes no paid external calls (checked: travel times and venue status refresh only on mutations via `lib/revalidate.ts`; weather is Open-Meteo, free), so preloading spends no Google quota.

- [ ] Step 1: Tests: prefetches on mount off-Home with `kind: "full"`; not on Home; starts when the pathname changes from Home to the Day view (same mounted component); re-prefetches when `onInvalidate` is called; not when hidden / offline / saveData; again after 5 min (fake timers); on becoming visible after > 5 min.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS; task-done checks.
- [ ] Step 5: Commit `feat(home): keep Trip home loaded in the background` with trailer `Resolves-Feedback: cmxdg19v3000308lbowb37qp4`

### Branch finish (main session)

`npm test` + `npm run build` + `npm run test:integration`. Then `next start` (production build, SW active) on localhost with `DATABASE_URL`/`DIRECT_URL` pinned to `postgresql://trip:trip@localhost:5432/trip?schema=public` (next start loads `.env.production.local` too) and blanked paid keys; sign in the way `scripts/layout-audit/trips.ts` does. Deploy-skew check: build A, open Home, rebuild B with a trivial change, restart, open Home → at most one reload, then fresh content. phone-width Playwright — skeleton on Day→Home tap, saved-copy-first on reload of Home (second load shows "Updating…" then clears), no skeleton on Day→Journal. Screenshots to Cam before merge.
