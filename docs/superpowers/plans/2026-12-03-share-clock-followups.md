# Share clock follow-ups: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four small corrections to the Share page's clock logic so a departure is never read as a side trip, the trip card agrees during a side trip, the page has one "today", and Day 1's leaving line names the Stop.

**Architecture:** All four are local to `app/share/[token]/page.tsx`, which already holds `sideTrip`, `baseStopId`, `where`, `cardDayISO` and the `leaving` branch. No new modules.

**Tech Stack:** Next.js, React, Vitest.

**Spec:** `docs/specs/2026-12-03-share-clock-followups.md`

## Global Constraints

- Branch `fix/share-followups-2026-12-03`. Commit after every task. No `Resolves-Feedback:` trailer.
- You are a dispatched subagent. Never run any `npm run feedback:*` script; never read `.env.production.local`; never touch a production database.
- Inner loop: `TZ=UTC npx vitest run <test file>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test` or `npm run build`.
- Zero comments by default; a comment only for a non-obvious why. No docstrings. No defensive checks for impossible cases. Nothing beyond the task.
- The Home timezone and Home address never reach the Share page's output.

## Review Focus

1. **A day trip on the morning of the depart date.** It now reads as a departure (no base Stop). The page must still render coherently: nothing current, statuses by date, the heading "Travelling to …". Pinned in Task 1.
2. **A side trip whose base Stop is the last Stop of a round trip.** The trip card's Stop state must still offer Home as what comes next. Pinned in Task 1.
3. **A Stop with a single day.** The today link only shows for a Stop with two or more days; moving it to the Stop's date must not make it appear. Pinned in Task 2.

---

### Task 1: A departure is not a side trip, and the trip card agrees during one

**Files:**
- Modify: `app/share/[token]/page.tsx` (the `baseStopId` derivation near `const sideTrip`, and the `tripCardView({ … moment … })` call)
- Test: `app/share/[token]/page.test.tsx`

Rules:
- `baseStopId`: after the existing `whereYouAre(…without the leg…)` lookup finds a base Stop, keep it only when the leg's departure date read in the base Stop's zone is earlier than the base Stop's `departDate`. Otherwise `baseStopId` is null.
- `tripCardView` receives `moment: { kind: "stop" }` in place of the real moment when the real moment is a `leg` and `where.currentStopId` is set. Nothing else reads the substituted moment.

- [ ] **Step 1: Failing page tests** (use the file's existing side-trip and one-way fixtures; search for `Salzburg` and for the one-way last-leg case added with commit `22cdd57f`):
  - Side trip under way mid-stay (the existing Salzburg case): the trip card's `data-state` is `"stop"`, its line names the night of the stay, and it does not contain "On the way to".
  - One-way Trip, last leg out of the last Stop to a place not marked Home, `now` while it is under way on the last Stop's depart date: no Stop has status `"current"`, every status is `"past"`, no element has `data-stop-open`, the map picture's progress has `hereId: null` and `travelled` equal to the last index (compare the full `staticMapUrl`), and the heading reads "Travelling to" that place.
  - A leg out of a mid-trip Stop to a place that is not a Stop, departing on that Stop's depart date, `now` while it is under way: the page renders, no Stop is `"current"`, the heading reads "Travelling to" that place (Review Focus 1).
  - Side trip under way from the last Stop of a round trip, two days before its depart date: trip card `data-state` is `"stop"` and its next slot is Home (Review Focus 2).
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement the two rules.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`. List any existing assertion you changed, with old and new expectation.
- [ ] **Step 5: Commit** `fix(share): a leg that leaves on the Stop's depart date is a departure, and the trip card stays on the Stop during a side trip`

---

### Task 2: One today on the page, and Day 1's leaving line names the Stop

**Files:**
- Modify: `app/share/[token]/page.tsx` (`isToday` in the `dayStops` mapping, `todayBlock` / `todayLink`, and the `moment.kind === "leaving"` branch's `toName`)
- Test: `app/share/[token]/page.test.tsx`

Rules:
- `isToday` for a Day by day row, `todayBlock` and the `todayLink` href all compare against `cardDayISO` (already defined: the current Stop's own date when the moment is `stop`, the Trip's `todayISO` otherwise). `cardDayISO` must be defined before the `dayStops` mapping; move nothing else.
- In the `leaving` branch, `toName` is `null` when the leg arrives Home (as now), else the scheduled Stop's name when `t.toStopId` is a scheduled Stop, else `t.arrPlace`.

- [ ] **Step 1: Failing page tests:**
  - The Munich/Bangkok evening case added with commit `ddc3889e` (heading "In Munich", flight 22:00, Trip zone already on Bangkok's date): the Day by day row marked today is Munich's 6 Dec row, not 7 Dec, and when Munich has two or more days the today link's `href` is `#share-day-2026-12-06` (use that fixture's real dates).
  - The Day 1 unmarked-outbound case: change its pinned line from the raw arrival place to the Stop's name: "Flight to Munich · departs 16:00" (use the fixture's real time), and assert the card does not contain "(MUC)".
  - A `leaving` leg whose `toStopId` is null and is not Home keeps printing its `arrPlace`.
  - A current Stop with a single day, in the same zone-edge setup: no today link is rendered (Review Focus 3).
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement the two rules.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`. List any existing assertion you changed.
- [ ] **Step 5: Commit** `fix(share): the today link and Day by day's marker follow the Stop's own day, and Day 1's leaving line names the Stop`

---

### Task 3: The Share map picture fills its frame on desktop

**Files:**
- Modify: `lib/map/static-map.ts`, `lib/map/static-map.test.ts`
- Modify: `components/trip/route-map-preview.tsx`, `components/trip/route-map-preview.test.tsx`
- Modify: `app/share/[token]/page.tsx` (the `case "map"` block), `app/share/[token]/page.test.tsx`

**Interfaces:**
- Produces:
  - `StaticMapInput` gains `margin?: number`: a fraction of the pins' bounding box. When set, `staticMapUrl` adds one `visible=` parameter holding the two corners of the bounding box grown by that fraction on every side (latitude clamped to ±85), so Google fits the grown box and the pins sit inside a margin. Omitted, the URL is byte-identical to today's.
  - `RouteMapPreview` gains `wideImageUrl?: string | null`. When set, the picture is a `<picture>` whose `<source media="(min-width: 1024px)" srcSet={wideImageUrl}>` precedes the existing `<img>`.

Rules in `page.tsx`:
- `const spansColumns = routeIsDays && stage !== "before"` already decides the map's `lg:col-span-2`; reuse that one condition for both.
- When `spansColumns`: build a second URL at `width: 640, height: 213, margin: 0.12` with the same stops, home, legPaths and progress, pass it as `wideImageUrl`, and the frame class from `lg` is `lg:aspect-[3/1] lg:h-auto`.
- Otherwise: no wide URL, and the frame from `lg` is `lg:aspect-[2/1] lg:h-auto`.
- The fixed `lg:h-[400px]` goes. Below `lg` the frame classes are unchanged (`h-[180px]` during, `h-[200px]` otherwise). The same `frameClassName` still goes to `RouteMap`.

- [ ] **Step 1: Failing tests.**
  - `static-map.test.ts`: with stops at (40, -9) and (42, 2) and `margin: 0.1`, the URL has exactly one `visible` parameter equal to `39.8,-10.1|42.2,3.1`; without `margin` the URL equals today's for the same input (compare against a call with `margin` undefined and assert no `visible`).
  - `route-map-preview.test.tsx`: with `wideImageUrl`, a `source` with `media="(min-width: 1024px)"` and that `srcSet` is rendered before the `img`, and the `img` keeps `imageUrl`; without it no `picture`/`source` is rendered.
  - `page.test.tsx`: in a During render where the route is Day by day, the map frame has `lg:aspect-[3/1]` and not `lg:h-[400px]`, and the `source`'s `srcSet` decodes to a URL with `size=640x213` and a `visible` parameter; in a Before render the frame has `lg:aspect-[2/1]` and there is no `source`.
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run lib/map/static-map.test.ts components/trip/route-map-preview.test.tsx "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Browser check.** Start `next dev -p 3100` on the scratch database (`DATABASE_URL` and `DIRECT_URL` = `postgresql://trip:trip@localhost:5433/trip_travelling?schema=public`; `AUTH_RESEND_KEY`, `AUTH_RESEND_FROM`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` empty). Share token `c5d5f383-3406-4831-a535-01a277c97cff`. Google refuses the browser key from localhost, so route `maps.googleapis.com/maps/api/staticmap` requests through a Node `fetch` in Playwright (`page.route`), as `scratchpad/measure-share.mjs` does. At 1024, 1280 and 1536 wide, and at 390: measure the frame's box, the picture's drawn box, and the cropped pixels per edge (expect 0 everywhere and the picture filling the frame from 1024 up); and for each pin report whether its marker falls under the "Explore map" button, the chip, or the bottom-left 70x26 / bottom-right 200x16 of the picture (compute from the pins' lat/lng and the picture's bounds, or sample pixels). Click "Explore map" and confirm the live map takes the same frame box. Never write the page's text or a screenshot of the real route into the report or any file: numbers and class names only. Stop the server.
- [ ] **Step 5: If a pin still sits under the button, chip or logo at 1280,** raise `margin` in steps of 0.04 up to 0.24 and re-measure; report the value that clears it. If none does, report DONE_WITH_CONCERNS with the numbers.
- [ ] **Step 6: Verify.** `TZ=UTC npx vitest related --run lib/map/static-map.ts components/trip/route-map-preview.tsx "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint lib/map/static-map.ts components/trip/route-map-preview.tsx "app/share/[token]"`
- [ ] **Step 7: Commit** `feat(share): from desktop width the map frame takes its picture's shape, with a wide picture where the map spans the page`

---

### Task 4: The Trip Home cover band shows the whole route

**Files:**
- Modify: `lib/trips/route-snapshot.ts` (`SnapshotShape`, `SNAPSHOT_SIZE`) and its test
- Modify: `components/trips/trip-cover.tsx` (`shapeFor`, the band's snapshot sources), `components/trips/cover-route-snapshot.tsx` and their tests
- Modify: `app/globals.css` (one colour token)
- Check: `app/api/trips/[tripId]/route-snapshot/route.ts` accepts the new shapes through `SNAPSHOT_SIZE` (its `isShape` reads the record's keys)

**Interfaces:**
- `SnapshotShape` becomes `"tall" | "square" | "band-phone" | "band-wide"`; `SNAPSHOT_SIZE` gains `"band-phone": { width: 640, height: 400 }` and `"band-wide": { width: 640, height: 160 }` and loses `band`. Find every use of `"band"` as a snapshot shape with a grep and move it.
- `CoverRouteSnapshot` gains `wideSrc?: string` and `fit?: "cover" | "contain"` (default `"cover"`). With `fit: "contain"` the picture is `object-contain` on a background of the new token; with `wideSrc` it is a `<picture>` whose `<source media="(min-width: 640px)" srcSet={wideSrc}>` precedes the `<img>`.
- `CoverArt` with `box="band"` requests both band shapes and renders the snapshot with `fit="contain"`; the `3:4` and `1:1` boxes are unchanged (`cover`, one source).
- `app/globals.css` gains `--map-sea` (light and dark blocks, same value) and `--color-map-sea`, set to the sea colour of the app's static map style. Sample it from a real picture: fetch one static map with the app's map id from Node and read a pixel that is open sea.

- [ ] **Step 1: Failing tests.**
  - `route-snapshot` test: `SNAPSHOT_SIZE["band-phone"]` is 640x400, `["band-wide"]` is 640x160, and `"band"` is not a key.
  - `cover-route-snapshot.test.tsx`: with `wideSrc` and `fit="contain"`, a `source` with `media="(min-width: 640px)"` precedes the `img`, the `img` has `object-contain` and not `object-cover`, and the wrapper has `bg-map-sea`; with neither prop the markup is what it is today (`object-cover`, `bg-map-fill`, no `picture`).
  - `trip-cover` test: `CoverArt` with `box="band"` and a route renders an `img` whose `src` asks for `shape=band-phone` and a `source` whose `srcSet` asks for `shape=band-wide`; with `box="3:4"` the `src` asks for `shape=tall` and there is no `source`.
  - Route test (`app/api/trips/[tripId]/route-snapshot/route.test.ts`): `shape=band-wide` is accepted and `shape=band` is a 400.
- [ ] **Step 2: Run to fail.**
- [ ] **Step 3: Implement.** The `broken image` handling in `CoverRouteSnapshot` (`markIfBroken`, `onError`) must still fall back when either source fails.
- [ ] **Step 4: Browser check.** Same dev server setup as Task 3, plus `ALLOW_DEV_LOGIN=true APP_URL=http://localhost:3100`; sign in by POSTing `{ email }` (the trip owner's, read from the scratch DB's `User` table) to `/api/auth/dev-login` with a matching `origin` header from the Playwright context. Open the Trip Home of trip `cmtw8sgpw0001osqh3i54rx1o` at 320, 390, 640, 820 and 1280 wide. If that Trip has a cover photo the snapshot will not render: say so, and instead measure with a Trip in that database that has none (list Trips without `coverImageKey`), or report the arithmetic from the frame sizes as computed, not observed. For the band: report the frame box, the picture's drawn box, cropped pixels per edge (expect 0), and the band widths left over. Numbers and class names only; no screenshots or page text in the report. Stop the server.
- [ ] **Step 5: Verify.** `TZ=UTC npx vitest related --run lib/trips/route-snapshot.ts components/trips/trip-cover.tsx components/trips/cover-route-snapshot.tsx "app/api/trips/[tripId]/route-snapshot/route.ts" && npx tsc --noEmit && npx eslint lib/trips components/trips "app/api/trips/[tripId]/route-snapshot"`
- [ ] **Step 6: Commit** `feat(cover): the Trip Home cover band shows the whole route in a picture shaped for it`

---

### Task 5: A middle shape for the cover band

**Files:**
- Modify: `lib/trips/route-snapshot.ts` and its test
- Modify: `components/trips/cover-route-snapshot.tsx`, `components/trips/trip-cover.tsx` and their tests
- Test: `app/api/trips/[tripId]/route-snapshot/route.test.ts`

Between 480 and 639px wide the band is 448 to 607px by 224px, and the phone picture (1.6:1) leaves up to 124px of sea each side.

**Interfaces:**
- `SnapshotShape` gains `"band-mid"`; `SNAPSHOT_SIZE["band-mid"]` is `{ width: 640, height: 280 }`.
- `CoverRouteSnapshot` gains `midSrc?: string`. In the `<picture>`, the sources come in this order: the wide source (`media="(min-width: 640px)"`) when `wideSrc` is set, then the mid source (`media="(min-width: 480px)"`) when `midSrc` is set, then the `<img>`. A browser takes the first source whose media matches, so the order is the behaviour. The `failed` reset also keys on `midSrc`.
- `CoverArt` with `box="band"` passes all three; other boxes are unchanged.

- [ ] **Step 1: Failing tests.**
  - `route-snapshot` test: `SNAPSHOT_SIZE["band-mid"]` is 640x280.
  - `cover-route-snapshot.test.tsx`: with `wideSrc` and `midSrc`, exactly two `source` elements are rendered before the `img`, in the order `(min-width: 640px)` then `(min-width: 480px)`, each with its `srcSet`; with only `wideSrc`, one `source` as before; a change of `midSrc` alone clears a failed state (follow the file's existing test for `src` changing).
  - `trip-cover` test: `CoverArt` with `box="band"` renders sources asking for `shape=band-wide` then `shape=band-mid`, and an `img` asking for `shape=band-phone`.
  - Route test: `shape=band-mid` is accepted.
- [ ] **Step 2: Run to fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run lib/trips/route-snapshot.ts components/trips/trip-cover.tsx components/trips/cover-route-snapshot.tsx "app/api/trips/[tripId]/route-snapshot/route.ts" && npx tsc --noEmit && npx eslint lib/trips components/trips "app/api/trips/[tripId]/route-snapshot"`
- [ ] **Step 5: Commit** `feat(cover): the cover band gets a middle shape, so widths between a phone and a tablet keep slim bands`
