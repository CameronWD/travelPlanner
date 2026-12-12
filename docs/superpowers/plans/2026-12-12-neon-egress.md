# Neon Egress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the Saved-for-offline warm-up and the Day read from shipping the whole Trip out of Postgres over and over.

**Architecture:** Three independent changes. The warm policy (a pure function) stops treating a new build as a reason for a full save. `readDayRows` reads Item skeletons for the Trip and heavy text only for the dates its caller shows; the Day loaders read route lines the same way. A `build:local` script keeps local production builds on the local database.

**Tech Stack:** Next.js 16 App Router, Prisma 7 on Postgres, Vitest (unit, and a real-Postgres integration tier in `test/integration/`).

**Spec:** `docs/specs/2026-12-12-neon-egress.md`

## Global Constraints

- No schema change, no migration, no new dependency.
- Nothing a Traveller or Claude sees may change (Task 1's deploy behaviour excepted, as the spec describes).
- Never connect to production: no script that imports `scripts/load-env.ts`, no `feedback:*`, no `next build` without the local `DATABASE_URL` (use `build:local` once Task 4 lands).
- Verification per task: `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and build run once, at the end.
- Integration tests need the local Docker Postgres (`travelplanner-db-1`, up): `npx vitest run --config vitest.integration.config.ts <file>`.
- Code style: zero comments unless the why is non-obvious; no JSDoc; no defensive checks for impossible cases; no features beyond the task.
- Commit per task on branch `perf/neon-egress`. Never push.

## Review Focus

1. A phone that did the new-build partial save must not repeat it on every open: the now-set is re-saved once per build, not once per visit.
2. Trip Settings' "Saved for offline" row and Home's offline line must still read true after a deploy with no full save (they read `savedAt` / `savedBuild` from `lib/offline-status.ts`).
3. An Item hidden by a Surprise must stay hidden: the heavy-text query carries the same `v.where.item` filter as the skeleton query.
4. A date outside the Trip clamps to its end (`clampDate`): the heavy text must be read for the clamped date, or the last day renders without notes.
5. The Travelling Home's today is only known after the Stops land (`tripTodayISO`), so its heavy dates cannot be passed as a plain array up front.

---

### Task 1: A new build re-saves the now-set once; a full save waits for 6 hours

**Files:**
- Modify: `lib/offline-warm-policy.ts`, `lib/offline-warm-policy.test.ts`
- Modify: `lib/offline-status.ts`, `lib/offline-status.test.ts` (a `nowBuild` mark)
- Modify: `components/offline-warmer.tsx`, `components/offline-warmer.test.tsx`
- Modify: `docs/adr/0016-offline-read-only-auto-warm.md` (amendment dated 2026-12-12); `CONTEXT.md` only if **Saved for offline** no longer reads true; the header comment in `public/sw.js` near line 37 if it describes the old rule.

**Interfaces:**
- `WarmPolicyInput` gains `nowSameBuild: boolean` (the now-set was last saved under the current build).
- `WarmMarks` gains `nowBuild: string | null`; `finishWarm` and `finishPartialWarm` write `currentBuildId()` into it.

- [ ] **Step 1: Change the policy tests first** in `lib/offline-warm-policy.test.ts`. The fixture's `input()` gets `nowSameBuild: true`. Replace "a new build: every page, full" (and the `["a new build", { sameBuild: false }]` table row near line 126, moving it to wherever its new expectation belongs) with:

```ts
it("a new build, saved 1 hour ago: Home, Plan, today and tomorrow", () => {
  expect(planWarm(input({ sameBuild: false, nowSameBuild: false }))).toEqual(NOW_PAGES);
});
it("a new build whose now-set was already re-saved: nothing", () => {
  expect(planWarm(input({ sameBuild: false, nowSameBuild: true }))).toEqual(NOTHING);
});
it("a new build, saved 7 hours ago, nothing changed: every page, full", () => {
  expect(planWarm(input({ sameBuild: false, nowSameBuild: false, savedAt: NOW - 7 * HOUR }))).toEqual(FULL);
});
it("a new build, saved exactly 6 hours ago: every page, full", () => {
  expect(planWarm(input({ sameBuild: false, savedAt: NOW - 6 * HOUR }))).toEqual(FULL);
});
it("the same build, saved 7 hours ago, nothing changed: still nothing", () => {
  expect(planWarm(input({ savedAt: NOW - 7 * HOUR }))).toEqual(NOTHING);
});
```

- [ ] **Step 2: Run** `npx vitest run lib/offline-warm-policy.test.ts`. Expected: the new cases fail.
- [ ] **Step 3: Implement.** `isFullSave`: `!sameBuild` alone no longer returns true; a full save is due when `age >= WARM_FRESH_MS && (changeStamp !== savedStamp || !sameBuild)`, alongside the unchanged forced / never saved / pagesFailed / negative age / `WARM_MAX_AGE_MS` rules. `planWarm`: `nowDue` is also true when `!sameBuild && !nowSameBuild`.
- [ ] **Step 4: The `nowBuild` mark.** In `lib/offline-status.ts` add `nowBuild` to `WarmMarks`, `NO_MARKS` and the marks parser; write it in `finishWarm` and (when no page failed) `finishPartialWarm`. Tests in `lib/offline-status.test.ts`: after `finishPartialWarm`, `getWarmMarks(trip).nowBuild` is the current build id and `getStatus(trip).savedBuild` and `savedAt` are unchanged; a stored mark without `nowBuild` reads as `null`.
- [ ] **Step 5: Wire the warmer.** `components/offline-warmer.tsx` passes `nowSameBuild: marks.nowBuild === currentBuildId()`. Tests in `components/offline-warmer.test.tsx`: a save under another build made 1 hour ago fetches exactly Home, Plan, today and tomorrow; opening again fetches nothing (Review Focus 1); a save under another build made 7 hours ago fetches every page. Update the header comment to the new rule.
- [ ] **Step 6: Review Focus 2.** Read `components/trip/settings/saved-for-offline.tsx` and `components/trip/home/offline-line.tsx`: if either words a save from an older build as missing or stale, add a test pinning that a save from the previous build made 1 hour ago still shows as saved with its time, and fix the wording logic if the test fails. If neither consults the build, say so in the commit body and change nothing.
- [ ] **Step 7: Docs.** Amend ADR 0016 with the rule and the accepted cost from the spec.
- [ ] **Step 8: Verify** (task tier) and commit: `perf(offline): a new deploy re-saves Home, Plan, today and tomorrow; a full save waits for six hours`.

### Task 2: `readDayRows` reads heavy Item text only for the dates shown

**Files:**
- Modify: `lib/day-reads.ts`, `lib/day-reads.test.ts`, `test/integration/day-reads.test.ts`
- Modify: `lib/day-view-loader.ts`, `test/integration/day-view-loader.test.ts`
- Modify: `lib/travelling-home-loader.ts`, `lib/mcp/reads/day.ts` (and their tests where the mocked call shape changes)

**Interfaces:**
- Produces: `readDayRows<X>(tripId, viewerId, alongside, heavyDates?: (ctx: DayReadContext) => readonly string[] | Promise<readonly string[]>)`. Omitted: every dated Item carries its heavy text, as today. Given: an Item whose `date` is not in the returned list has `notes`, `openingHours`, `tryList`, `booking`, `link` and `endAddress` as `null` (the stored-null shape `withOpeningHours` / `withTryList` produce); every other field is identical.
- Heavy columns are exactly: `notes`, `openingHours`, `tryList`, `booking`, `link`, `endAddress`. `address` stays in the skeleton (the Home's tomorrow list and the hop list read it for other days).

- [ ] **Step 1: Failing integration test** in `test/integration/day-reads.test.ts`: seed a Trip with Items on three dates, each with distinct text in all six heavy columns. `readDayRows(trip, viewer, none, () => [d2])` returns the same Items, in the same order, as the call without `heavyDates`; Items on `d2` are deep-equal to the full read's; Items on other dates equal the full read's with the six heavy fields `null`. A second case: with a Surprise hiding an Item on `d2` from the viewer, the narrow read equals the full read for that viewer (Review Focus 3).
- [ ] **Step 2: Run it**, expect failure (unknown parameter / heavy text present).
- [ ] **Step 3: Implement** in `lib/day-reads.ts`: when `heavyDates` is given, the dated-Items query drops the six heavy columns and a second `db.item.findMany` in the same wave (`where: { tripId, ...REAL_PLAN, date: { in: dates }, ...v.where.item }`, `select: { id: true, <the six> }`) is merged by `id` before `withOpeningHours` / `withTryList` run. It chains on `heavyDates(ctx)` without delaying the rest of the wave. Placeholder Items are untouched.
- [ ] **Step 4: Day page.** `readWindowBase` in `lib/day-view-loader.ts` takes the requested dates (its `cache` key becomes trip, viewer and the joined dates) and passes `heavyDates: (ctx) =>` the well-formed dates clamped with `clampDate(d, ctx.startDate, ctx.endDate)`, out-of-range ones dropped (Review Focus 4). `getDays` passes its `dates`.
- [ ] **Step 5: Equivalence test** in `test/integration/day-view-loader.test.ts`, on a seeded Trip whose every Item has sentinel text in all six heavy columns: (a) for each shown date, `buildDayModel(narrowRows, date)` deep-equals `buildDayModel(fullRows, date)`; (b) `JSON.stringify(await getDays(trip, [d2], viewer))` contains the sentinels of `d2`'s Items and none belonging to an Item on a date outside the request; (c) a request for a date one day past the Trip's end returns the last day with its Items' notes.
- [ ] **Step 6: If (a) fails**, a consumer reads another day's heavy text: widen that caller's `heavyDates` to the dates it really shows, or move the one field it needs into the skeleton, and name it in the commit body. Do not weaken the assertion.
- [ ] **Step 7: Travelling Home.** `lib/travelling-home-loader.ts` passes `heavyDates: (ctx) => ctx.stopRows.then((rows) => [effectiveTodayISO(tripTodayISO(rows, ctx.trip.homeTimezone), ctx.startDate, ctx.endDate)])` (Review Focus 5). Its tomorrow list reads only title, time and `address`. Run its existing unit and integration tests; add one integration assertion that today's Item still carries its `notes` and tomorrow's Item still appears in the tomorrow list.
- [ ] **Step 8: Claude's day read.** `lib/mcp/reads/day.ts` passes `() => [date]`. Its existing tests stay green; add one asserting the returned day's Item still carries its notes.
- [ ] **Step 9: Verify** (task tier, plus the three integration files) and commit: `perf(day): the Day read fetches Item notes, hours and try lists only for the days shown`.

### Task 3: Route lines are read only for the days shown

**Files:**
- Modify: `lib/day-view-loader.ts`, `lib/travelling-home-loader.ts`, `lib/mcp/reads/day.ts`, and the tests beside them.

**Interfaces:**
- Consumes: `loadTravelLookupFor(input, now, { polyline })` from `lib/travel-times/read.ts` (unchanged; `polyline` defaults to `true`). `loadTravelTimes` caches per (keys, polyline).

- [ ] **Step 1: Find what draws a route line.** In each of the three loaders, trace where a lookup row's `polyline` reaches the output (`lib/travel-times/hops.ts` `resolveHop`-style results carry `polyline`). Write down, in the commit body, which outputs use it.
- [ ] **Step 2: Failing tests.** Day loader (unit, mocking `loadTravelLookupFor` as the existing tests do): for `getDays(trip, [d2])` it is called once with every Item and `{ polyline: false }`, and once with only the Items dated in the shown dates and polylines on; the view for `d2` carries the same hop polylines as before. Same shape for the Travelling Home with today (and tomorrow only if Step 1 shows tomorrow draws a line). For the Claude day read: if Step 1 shows no polyline reaches its output, assert the single call passes `{ polyline: false }`.
- [ ] **Step 3: Implement.** Two lookups merged into one `TravelLookup` (the shown-days rows, which carry polylines, override the whole-Trip rows). Stops, Transports, home, hop modes and Accommodations are passed to both calls unchanged.
- [ ] **Step 4: Integration check** in `test/integration/day-view-loader.test.ts`: with a seeded `TravelTime` row (status `OK`, a polyline) for a hop on `d2` and another for a hop on `d5`, `getDays(trip, [d2])` output contains `d2`'s polyline string and not `d5`'s, and the minutes for both days' hops are unchanged against a read made before this task's change (compare with the values seeded).
- [ ] **Step 5: Verify** (task tier, plus the integration file) and commit: `perf(day): route lines are read only for the days shown`.

### Task 4: `build:local`

**Files:**
- Modify: `package.json`, `CLAUDE.md`

- [ ] **Step 1:** Add `"build:local": "DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip next build"` after `"build"`. `"build"` stays `next build`.
- [ ] **Step 2:** In `CLAUDE.md`'s verification table, the once-per-branch row reads `npm test` + `npm run build:local` + `npm run test:integration`; the sentence under it that names `next build` keeps its meaning. Add one line under the table: `build:local` points the build at the local Docker database, because a plain local `next build` reads `.env.production.local`.
- [ ] **Step 3: Verify:** `npm run build:local` completes; while it runs nothing connects to a `neon.tech` host (`lsof -i -nP | grep -i 5432` shows only localhost). If any test pins `package.json` scripts, run it.
- [ ] **Step 4: Commit:** `chore(build): build:local keeps a local production build on the local database`.

### After the last task (controller)

`npm test`, `npm run build:local`, `npm run test:integration`. Then a whole-branch review, and the before/after bytes for one Day read of the largest Trip (column sizes from production, read-only) reported to Cam.
