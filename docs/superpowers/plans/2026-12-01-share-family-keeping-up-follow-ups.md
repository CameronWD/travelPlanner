# Share link: family keeping up, follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the four items parked at the end of the family-keeping-up build: the Home again day's route rows, the "Explore map" button covering a pin, an ended visit being revived, and the " · Teepee" suffix on the share title.

**Architecture:** Four small, independent changes on the existing branch `feat/share-family-keeping-up-2026-12-01`. No new files, no new modules; each change is one or two lines of source plus the tests that pin it.

**Tech Stack:** Next.js (this repo's version; read `node_modules/next/dist/docs/` before using a metadata API), React, Vitest, Testing Library.

**Spec:** `docs/specs/2026-12-01-share-family-keeping-up.md`, section "Follow-ups (2026-12-01)" (F-A to F-D).

## Global Constraints

- You are a dispatched subagent. Do not run `npm run feedback:pull`, `feedback:resolve`, `feedback:accept`, or any session-start step. Do not read `.env.production.local` or `.env.vercel-prod`. Do not connect to any database other than a local one.
- Never open, capture, log or describe the days of the Frankfurt Stop (13 to 15 Dec), in any database copy. No fixture uses those dates.
- ADR 0051 floor: the Home timezone is never sent to the browser and no timezone *name* is rendered. It may be used on the server to compute a time.
- No schema change. No new dependency.
- The share directory has style bans (`app/share/[token]/share-style-bans.test.ts`); keep that test green.
- Tests: `TZ=UTC npx vitest run <files>` in the inner loop. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite or `next build` in a task.
- Commit with `git commit -m "<message>" -- <paths>`. No attribution lines. Never commit `AGENTS.md` or `docs/feedback/inbox.md`. Never push.
- Zero comments unless the why is non-obvious. No JSDoc.
- Existing tests describe current behaviour; update the ones this plan changes, keep the rest green.

## Lanes

- Lane A: Task 1, then Task 4 (both edit `app/share/[token]/page.tsx` and its test).
- Lane B: Task 2.
- Lane C: Task 3.

Lanes run in parallel in one checkout with path-scoped commits.

## Review Focus

1. Home again day when Home's date is already the day after the last Stop's date (evening in Europe, next morning at Home): the route's rows for the last day are struck by Home's clock time, the same as Right now's rows, and nothing throws. Pinned in Task 1.
2. A Trip with no `homeTimezone` on the Home again day: the route's rows fall back to the last Stop's clock, as today. Pinned in Task 1.
3. A visit record exactly 30 minutes old at `keepVisit`: still the same visit (the rule is "more than 30 minutes", matching `nextVisit`). Pinned in Task 2.
4. A reader whose laptop slept for hours with the page open and visible: the next minute tick starts a new visit, so "New" tags reflect what arrived while it slept, and later ticks keep that new visit alive. Pinned in Task 2.
5. The map picture with both the off-frame chip (bottom left) and the button: neither overlaps the other at 320px width. Pinned by position classes in Task 3; looked at in the browser pass.

---

### Task 1: Home again day, the route's rows strike by Home's clock (F-A)

**Files:**
- Modify: `app/share/[token]/page.tsx` (the `rightNowHHMM` constant near line 480 and the `dayStops` build near line 544)
- Test: `app/share/[token]/page.test.tsx` (describe "Right now at the edges of the Trip", beside the existing "on the Home again day, Right now strikes its rows by Home's clock…" test near line 1336)

**Interfaces:**
- Consumes: `moment` (`rightNowMoment` result), `trip.homeTimezone`, `instantToZonedTime`, `nowHHMM`, `localDateISO`, all already in `page.tsx`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Failing tests.** Reuse the existing Home again fixture (now `2026-12-10T10:00:00Z`, Home `Australia/Sydney` = 21:00, Items "Car home" 18:30 and "Late tea" 21:30 on 10 Dec at Stop `s2`).
  - "on the Home again day, the route strikes the day's rows by Home's clock too": inside the route (the day-by-day section, not the Right now card), the row "Car home" carries `data-done` and "Late tea" does not; `expectNoZoneOrHome` still passes.
  - "with no Home timezone, the Home again day's route rows keep the last Stop's clock": same fixture with `homeTimezone: null`; in the route, "Car home" (18:30) is not struck at 10:00 London.
  - "Home's date already a day ahead": now `2026-12-10T20:00:00Z` (07:00 on 11 Dec in Sydney, 20:00 in London); the page renders, and in the route "Car home" 18:30 is not struck and nothing later is (Home's clock reads 07:00). Right now's rows agree with the route's rows for the same day.
- [ ] **Step 2: Run, expect the first test to fail** (`TZ=UTC npx vitest run "app/share/[token]/page.test.tsx" -t "Home again day"`: "Car home" is not struck in the route).
- [ ] **Step 3: Implement.** Rename `rightNowHHMM` to `todayRowsHHMM` (it now serves both), move its declaration above the `dayStops` build if needed, and use it in `dayStops` where `nowHHMM` is passed for the day matching `localDateISO`. Update the comment above it to say both Right now and the route use it. The date match (`day.dateISO === localDateISO`) is unchanged.
- [ ] **Step 4: Verify** (task-done tier) and **commit**: `fix(share): on the Home again day the route strikes rows by Home's clock, as Right now does`

---

### Task 2: An ended visit stays ended (F-B)

**Files:**
- Modify: `lib/share/last-visit.ts` (`keepVisit`)
- Modify: `app/share/[token]/share-visit.tsx` (`createVisitStore`'s interval)
- Test: `lib/share/last-visit.test.ts`, `app/share/[token]/share-visit.test.tsx`

**Interfaces:**
- Consumes: `VISIT_GAP_MS`, `nextVisit`, `touchVisit` as they are.
- Produces: `keepVisit(refKey: string, now?: Date): void`, same signature; it now writes nothing when `now - prev.seenAt > VISIT_GAP_MS`.

- [ ] **Step 1: Failing tests.**
  - `last-visit.test.ts`, describe `keepVisit`:
    - "leaves a visit that has already ended alone": record `{ baseline: "B", seenAt: iso(T0) }`; `keepVisit("abc", plus(T0, 31))`; the stored record is unchanged. Then `touchVisit("abc", plus(T0, 32))?.baseline` is `iso(T0)`.
    - "still keeps a visit exactly 30 minutes old": `keepVisit("abc", plus(T0, 30))` moves `seenAt` to `iso(plus(T0, 30))`, baseline "B".
  - `share-visit.test.tsx`, describe "ShareVisitProvider keeps the visit alive":
    - "a tab hidden past the gap does not revive the visit on pagehide": record baseline B, seenAt T0; mount; set `visibilityState` hidden; advance 40 minutes; dispatch `pagehide`; stored `seenAt` is still the value written at mount.
    - "a minute tick after a long sleep starts a new visit": record baseline B, seenAt T0; mount at T0 with a card created between B and T0 (tagged "New") and a card created at T0 + 60 min; without firing `visibilitychange`, jump the clock 2 hours (`vi.setSystemTime`), then advance one 60 s tick while visible; the stored baseline is the pre-sleep `seenAt`, the first card's tag is gone and the second card's tag shows. A further tick keeps that baseline.
- [ ] **Step 2: Run, expect failures** (`TZ=UTC npx vitest run lib/share/last-visit.test.ts "app/share/[token]/share-visit.test.tsx"`).
- [ ] **Step 3: Implement.** In `keepVisit`, return before writing when the gap is over `VISIT_GAP_MS`. In `createVisitStore`, the interval calls `touch()` (not `keep`) while visible: inside the gap `touchVisit` does what `keepVisit` did, past it it starts the new visit and notifies listeners. `pagehide` keeps calling `keepVisit`.
- [ ] **Step 4: Verify** (task-done tier) and **commit**: `fix(share): a visit that has ended is not revived by pagehide or a late timer`

---

### Task 3: "Explore map" moves to the top right (F-C)

**Files:**
- Modify: `components/trip/route-map-preview.tsx` (the `Button`'s position classes)
- Test: `components/trip/route-map-preview.test.tsx`

**Interfaces:** none. `RouteMapPreview` is used only by `app/share/[token]/page.tsx`; its props do not change.

- [ ] **Step 1: Failing test.** "the button sits top right, clear of the off-frame chip": render with `chip="+ Denpasar"`; the "Explore map" button has classes `top-3` and `right-3` and not `bottom-3`; the `[data-slot="map-off-frame"]` chip keeps `bottom-3` and `left-3`.
- [ ] **Step 2: Run, expect failure** (`TZ=UTC npx vitest run components/trip/route-map-preview.test.tsx`).
- [ ] **Step 3: Implement.** Replace `bottom-3 right-3` with `top-3 right-3` on the button. Nothing else moves.
- [ ] **Step 4: Verify** (task-done tier) and **commit**: `fix(share): Explore map sits top right, off the southern pins`

---

### Task 4: The share title is the trip's name alone (F-D)

Runs after Task 1 (same files).

**Files:**
- Modify: `app/share/[token]/page.tsx` (`generateMetadata`)
- Modify: `app/share/[token]/journey/page.tsx` (`generateMetadata`)
- Test: `app/share/[token]/page.test.tsx` (the two `generateMetadata` tests near line 274), `app/share/[token]/journey/page.test.tsx` (near line 78)

**Interfaces:** none.

- [ ] **Step 1: Read** the metadata title guide under `node_modules/next/dist/docs/` and confirm that `title: { absolute: string }` opts a page out of the root layout's `template: "%s · Teepee"` in this Next version. If it does not, stop and report.
- [ ] **Step 2: Failing tests.** Change the expectations: for a live token both pages return `title: { absolute: "EU Christmas" }`; for an unknown token the main page returns `title: { absolute: "Shared itinerary" }`. Add the unknown-token case to the journey page's test with the same expectation. `robots` is unchanged.
- [ ] **Step 3: Run, expect failures.**
- [ ] **Step 4: Implement** in both `generateMetadata` functions.
- [ ] **Step 5: Verify** (task-done tier) and **commit**: `fix(share): the share pages' title is the trip's name, without the app's suffix`

---

## Branch finish (orchestrator, not a task)

1. Whole-branch review of the follow-up range against F-A to F-D and the Review Focus list; one fix wave if needed.
2. `npm test`, `npm run build` (with `DATABASE_URL`/`DIRECT_URL` pointed at the scratch container and mail and push variables blanked), `npm run test:integration` on `trip_itest`.
3. Real browser, phone width, against the mid-trip scratch copy: the map picture on a Bali day (pin clear of the button), the button on a Europe day with the chip, the tab title on both pages. Element shots only; never a shot that includes the Frankfurt days.
