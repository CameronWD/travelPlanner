# Phone Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small coloured Weather card on the phone while Travelling (Today view, Day view, share Right now card), a tighter phone trip header, share-page sections that always appear and an expandable "+N more", and equal-height Tomorrow/Tonight cards.

**Architecture:** `WeatherCard` gains a third size, `"mini"` (no daylight arc, ~90px), used where the collapsed `WeatherStrip` was and inside the share Right now card via an async server component in a Suspense slot. Header and share fixes are local CSS/markup changes plus one small client component for "+N more".

**Tech Stack:** Next.js (this repo's version — read `node_modules/next/dist/docs/` before touching routes, server components or Suspense), React, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-02-phone-polish.md`. Glossary: CONTEXT.md **Weather card**.

## Global Constraints

- Commit each task's work with a path-scoped `git add`; never commit `AGENTS.md`; no attribution lines; no `Resolves-Feedback` trailer (no Feedback note).
- Subagents never run `feedback:*` scripts, never touch production, never read `.env.production.local`.
- Verification tiers: inner `TZ=UTC npx vitest run <files>`; task done `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`; branch end (orchestrator) `npm test` + `npm run build` + integration.
- Zero comments unless the WHY is non-obvious; no JSDoc; no extra features.
- Desktop (`lg`+) and Planning-phase layouts must not change except where a task says so.
- Mini Weather card: same theme fill, border, scene and text colours as the compact card; height `h-[92px]`; shows high/low (or "now" at night) and condition (+chip); no eyebrow, no daylight arc, no "most useful fact", not interactive.
- Copy: "+N more" button → `+${n} more`; expanded → `Show less`.

## Review Focus

1. **Night and edge states of the mini card** (night "now", Too far out, No forecast, offline chip) render without the daylight arc and without overflowing 92px at 320px wide. Pinned in Task 1.
2. **A very long share section** (taller than many viewports) becomes visible as soon as any part is on screen. Pinned in Task 3.
3. **Header at 320px wide** with 2 avatars + share + bell: wraps cleanly, no horizontal scroll. Pinned in Task 2.
4. **Share weather never blocks the page**: a slow or failed weather fetch leaves the Right now card rendered (Suspense fallback / no card). Pinned in Task 4.
5. **Equal-height cards when only one card exists**: a single card stays full width, no stretch artefacts. Pinned in Task 5.

---

## Lanes

- Parallel first wave: Task 1 (weather/day/home weather files), Task 2 (trip layout header), Task 3 (share reveal + right-now rows). No shared files.
- Second wave, parallel: Task 4 (share page + right-now card weather slot; needs 1 and 3), Task 5 (Today view card row; needs 1 only because both touch `components/trip/home/phase-travelling.tsx` — Task 5 runs after Task 1 is committed).
- Task 6 is the orchestrator's: gates + phone screenshots to Cam before merge.

---

### Task 1: The mini Weather card replaces the collapsed weather bar

**Files:**
- Modify: `components/weather/WeatherCard.tsx` (`size: "regular" | "compact" | "mini"`), `components/weather/WeatherCardSkeleton.tsx` (mini footprint), `components/trip/day/day-weather.tsx` (the `collapsed` path renders `size="mini"` with no strip), `components/trip/day/day-slot.tsx` (mini fallback skeleton when collapsed), `components/trip/home/phase-travelling.tsx` (passes the mini path), `components/weather/scenes.tsx` only if it needs a mini scene size.
- Delete: `components/weather/weather-strip.tsx`, `components/weather/weather-strip.test.tsx`, and `lib/weather/strip-summary.ts` (+ its test) if nothing else imports them after the change.
- Tests: `components/weather/WeatherCard.test.tsx`, `components/trip/day/day-weather.test.tsx` (create if absent), `components/trip/day/day-slot.test.tsx` if it asserts the strip.

**Interfaces:**
- Produces: `<WeatherCard size="mini" … />` (same props as today; `daylight`, `dateLabel`, `nowLocal`, `forecastOpensOn` accepted but the mini ignores the arc/eyebrow); `<WeatherCardSkeleton size="mini" />`. `DayWeather`'s `collapsed` prop is renamed `mini` (boolean) — callers updated.

- [ ] **Step 1: Failing tests** — mini card: has `h-[92px]`, renders high/low text and condition, renders no daylight arc (assert the arc's test id/aria is absent), no eyebrow; night theme shows "now"; too-far shows "Too far out" without the sunrise chip; no-forecast shows "No forecast right now" without the arc; `DayWeather` with `mini` renders a `section[aria-label="Weather"]` directly (no button with `aria-expanded`).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Mini layout: one row — left column temps (`text-[34px]` high, `text-[16px]` "/ low" or "now") over condition (`text-[15px]`, chip `text-[10px]`); scene in the corner at compact size, clipped by the card. `p-[12px_16px] rounded-[18px] shadow-hard-2`.
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(weather): a small coloured Weather card on the phone while Travelling`.

### Task 2: A tighter phone trip header

**Files:**
- Modify: `app/(app)/trips/[tripId]/layout.tsx` (header block ~173–245, page content padding ~248), `lib/dates.ts` (add a short range formatter).
- Tests: `lib/dates.test.ts`, the layout's existing test if it asserts header structure (grep `data-trip-header` tests).

**Interfaces:**
- Produces: `formatDateRangeShort(start: string, end: string): string` in `lib/dates.ts` — `"27 Nov – 1 Jan 2027"` (first year dropped when the end is the same or next year; both years kept otherwise; same month `"4 – 9 Dec 2026"`).

- [ ] **Step 1: Failing tests** — `formatDateRangeShort("2026-11-27","2027-01-01") === "27 Nov – 1 Jan 2027"`; `("2026-12-04","2026-12-09") === "4 – 9 Dec 2026"`; `("2026-12-04","2028-01-02") === "4 Dec 2026 – 2 Jan 2028"`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Below `sm`: render the dates line as a flex row `justify-between flex-wrap gap-2` containing [short dates + currency badge] and [avatars, fork switcher, share, bell]; the separate actions row is `hidden` below `sm` and unchanged at `sm`+ (use the existing long `formatDateRange` at `sm`+). Page content top padding: `pt-4 sm:pt-6` (keep the `[[data-trip-page-header]+&]:pt-0` rule) and header `pb-2 sm:pb-4`. Render the actions once (don't duplicate interactive controls in the DOM for two breakpoints if avoidable — prefer moving the single actions element with responsive order/placement; if duplication is unavoidable, the hidden copy must be `hidden` (display:none), never just visually hidden).
- [ ] **Step 4: Task-done verification**, plus a quick render test at the component level that the actions container is inside the dates line on phone classes.
- [ ] **Step 5: Commit** `feat(header): the trip header's buttons share the dates line on a phone`.

### Task 3: Share sections always appear; "+N more" expands

**Files:**
- Modify: `app/share/[token]/share-reveal.tsx` (observer), `app/share/[token]/right-now-card.tsx` (rows list), Create: `app/share/[token]/right-now-rows.tsx` (client component).
- Tests: `app/share/[token]/share-reveal.test.tsx` (create if absent), `app/share/[token]/right-now-card.test.tsx`.

**Interfaces:**
- Produces: `RightNowRows({ rows, limit }: { rows: ShareRowModel[]; limit: number })` client component rendering `ShareRows` for the first `limit`, then a button `+${n} more` that reveals the rest and becomes `Show less`.

- [ ] **Step 1: Failing tests** — reveal: the IntersectionObserver is created with `threshold: 0` (or a callback that reveals on any `isIntersecting` entry regardless of ratio) — mock IO, fire an entry with `isIntersecting: true, intersectionRatio: 0.01`, expect `data-revealed`; rows: 7 rows, limit 5 → 5 rendered + button "+2 more"; click → 7 rows + "Show less"; click → 5.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Keep the one-shot behaviour and the failsafe attributes.
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `fix(share): long sections appear as soon as they're on screen; +N more expands`.

### Task 4: Weather on the share Right now card

**Files:**
- Modify: `app/share/[token]/page.tsx` (build the weather input when `place.kind === "stop"` and the stage is `during`: the current Stop's lat/lng/timezone, today in that zone, place name), `app/share/[token]/right-now-card.tsx` (`weather?: ReactNode` slot rendered under the place lines, above today's rows). Create: `app/share/[token]/share-weather.tsx` (async server component).
- Tests: `app/share/[token]/page.test.tsx`, `app/share/[token]/right-now-card.test.tsx`, `app/share/[token]/share-weather.test.tsx`.

**Interfaces:**
- Consumes: `WeatherCard size="mini"`, `WeatherCardSkeleton size="mini"` (Task 1); `getDayWeatherView({ lat, lng, timezone, dateISO, today, placeName })` from `lib/day-view-loader.ts`; `RightNowCard` (Task 3 version).
- Produces: `ShareWeather({ input }: { input: { lat: number; lng: number; timezone: string; dateISO: string; today: string; placeName: string } })`.

- [ ] **Step 1: Failing tests** — page passes a weather slot only for `place.kind === "stop"` during the trip and only when that Stop has coordinates; none for leg/layover/leaving/home/none or before/after; the card renders the slot under the place; `ShareWeather` renders a mini card from a mocked `getDayWeatherView`; a rejected `getDayWeatherView` renders nothing (no throw) (Review Focus 4).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Wrap in `<Suspense fallback={<WeatherCardSkeleton size="mini" />}>` so the page never waits. The input uses only the Stop's own coordinates and zone — never the Home base or Home address. A Surprise Stop's outside is already public on share links (CONTEXT.md **Surprise**), so no extra filtering.
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(share): the Right now card shows where they are's weather`.

### Task 5: Tomorrow and Tonight cards line up

**Files:**
- Modify: `components/trip/home/phase-travelling.tsx` (~line 186 grid), `components/trip/home/next-transport-card.tsx`, `components/trip/home/tonight-compact-card.tsx` (fill the grid cell height).
- Tests: `components/trip/home/phase-travelling.test.tsx` or the two card tests.

- [ ] **Step 1: Failing test** — with both cards, the grid has `items-stretch` (not `items-start`) and each card root has `h-full`; with one card, `grid-cols-1` unchanged.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `fix(today): Tomorrow and Tonight cards are the same height`.

### Task 7: Opening the app goes to the trip you're on

**Files:**
- Modify: `app/page.tsx` (signed-in branch, ~line 49–55). Create: `lib/launch-trip.ts` (+ `lib/launch-trip.test.ts`).
- Tests: `lib/launch-trip.test.ts`, `app/page.test.tsx`.

**Interfaces:**
- Produces: `pickLaunchTrip<T extends { id: string; phase: TripPhase; startDate: string | null }>(trips: T[], lastTripId: string | null | undefined): T | null` — among trips with `phase === "travelling"`: the one whose id is `lastTripId`, else the earliest `startDate` (ties by id); null when none is travelling.
- Produces: an async loader in the same file, `loadLaunchTrip(userId: string, lastTripId: string | null): Promise<{ id: string; slug: string | null } | null>` — reads the user's live Trips (member, `deletedAt: null`) with what's needed to compute each Trip's phase **exactly as the trip layout does** (`app/(app)/trips/[tripId]/layout.tsx` ~108–119: Trip-local today via the same zone helper, then `computeTripPhase`), then `pickLaunchTrip`.

Rules (spec L1–L3): only when signed in AND there is no explicit destination (`next` from `callbackUrl` / OAuth continuation) — those keep winning. Redirect target `tripPath(slug ?? id)` (the Trip's Home). The `/trips` page itself never redirects. The last-trip cookie is `LAST_TRIP_COOKIE` from `lib/last-trip.ts`.

- [ ] **Step 1: Failing tests** — `pickLaunchTrip`: none travelling → null; one travelling → it; two travelling, lastTripId matches the later one → that one; two travelling, no/unknown lastTripId → earliest start. Page: signed-in with a travelling trip → `redirect` to its Home path; with `callbackUrl` → callback path; no travelling trip → `/trips`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(launch): opening the app goes to the trip you're on`.

### Task 6 (orchestrator): gates and screenshots before merge

- [ ] `npm test`, `npm run build`, integration — pass.
- [ ] Final whole-branch review; one fix wave if needed.
- [ ] Phone-width (390×844) screenshots from the local gallery harness (`~/teepee-audit/2026-12-01/`, scratch DB on 5433, fake time mid-trip): Today view top (header + mini weather + Tomorrow/Tonight), phone Day view weather, share page Right now card with weather and an expanded "+N more", share page scrolled to the day-by-day list. Send to Cam; wait for his yes.
- [ ] Merge to main, push, confirm live, push `main:beta`.
