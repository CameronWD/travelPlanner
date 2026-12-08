# Correctness batch A: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix three things:

- Chapter seam days resolve to the Chapter being arrived in.
- Start-dated Trips whose Stops are all rough show a rough range everywhere the Trip's dates are described.
- Legs in a gap are listed in departure order.

**Architecture:**

- **Seam days.** One rule change in `lib/chapters.ts` (membership plus overlap) flows to every consumer. The span writers keep their shape, and firm-up loses its seam trim.
- **Rough range.** One new pure helper, `lib/trip-span.ts`, computes the Trip's displayed range from `computeProjectedEnd` (`lib/firm-up.ts`). Every "describe the trip" surface reads it.
- **Leg order.** The bookend-gap assembly moves into one pure function in `lib/leg-order.ts`, shared by the Plan overview and MCP `get_trip_plan`.

**Tech Stack:** Next 16 (non-standard: read `node_modules/next/dist/docs/` before touching Next APIs), React 19, Prisma, and Vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-correctness-batch-a.md` (glossary: CONTEXT.md **Chapter**, **Projected end**)

## Global Constraints

### Vocabulary and copy

- Use CONTEXT.md vocabulary: **Phase** (never "state"), **Stop** (rough or scheduled), **Chapter**, **Firm up**, **Projected end**, **seam day**, **Leg**.
- The rough range copy is exactly `<formatted range> · rough`. Use a lowercase "rough", a middle dot, and a space on each side.
- The empty-state copy for dated-day pages on a start-dated rough Trip has these exact strings:
  - Title: `Give your stops dates`
  - Action label: `Firm up on Plan`
  - The action links to the Trip's Plan page.
- A Trip with no start date still says `No dates yet` everywhere. The same applies to a start-dated Trip with no Stops.

### Process

- No new dependencies. No comments unless the WHY is non-obvious. No JSDoc.
- Subagents never run `npm run feedback:*`, never read `.env.production.local`, and never run `next start`.
- Stage files by explicit path. `AGENTS.md`, `.vitest.gates.config.ts` and `designhandover/` are untracked and are not ours. Do not stage `CLAUDE.md` or `AGENTS.md` changes made by `next dev`.
- No `Resolves-Feedback:` trailers on any commit in this plan.

### Verification per task

1. Run `npx vitest related --run <changed source files>`.
2. Run `npx tsc --noEmit`.
3. Run `npx eslint <changed files>`.

## Review Focus

1. **Zero-night Stop on a seam.** A Chapter whose only Stop arrives and departs on the seam day (for example Lapland 7–11, Bavaria 11–11, Tyrol 11–15). Membership must still be deterministic: the date goes to the Chapter that starts latest, with ties broken by the later end date and then by id. The overlap check must refuse a one-day Chapter that sits wholly inside another's range. This is pinned in Task 1.
2. **Rough Stops with `nights = null`.** These count as 1 night, which matches `computeProjectedEnd`. The header range and the nights stat must agree. Pinned in Task 3.
3. **Start-dated Trip with zero Stops.** It must stay `No dates yet`, not show a one-day "rough" range. Pinned in Task 3.
4. **Chapter seam on the trip's last day or first day.** A cost dated the trip start, when the first Chapter starts later, must stay Ungrouped. Pinned in Task 1.
5. **Return bookend with no Stop on the drive's departure end** (Rome → Doha → BNE, then BNE → Home). It must order by departure exactly like the outbound end. Pinned in Task 5.

---

### Task 1: Seam-day membership and touching Chapters

**Files:**
- Modify: `lib/chapters.ts` (`chapterForDate`, `chaptersOverlap`)
- Test: `lib/chapters.test.ts`, `lib/money/budget.test.ts`, `lib/day-view-model.test.ts`

**Interfaces:**
- Produces:
  - `chapterForDate(dateISO, chapters)`: when more than one dated Chapter covers the date, it returns the one that starts latest. Ties go to the later end date, then to the greater id, so the result does not depend on input order.
  - `chaptersOverlap(a, b)`: returns false when the two Chapters share exactly the seam day, meaning `a.endDate === b.startDate && a.startDate < b.startDate`, or the same with a and b swapped. Every other intersection still returns true.
  - The signatures do not change.

- [ ] **Step 1: Write the failing tests in `lib/chapters.test.ts`.** Use these Chapters: Lapland `2026-12-07`–`2026-12-11` and Bavaria `2026-12-11`–`2026-12-15`.
  - `chapterForDate("2026-12-11", [lapland, bavaria])?.id === "bavaria"`.
  - The same call with the array reversed also returns bavaria.
  - `chapterForDate("2026-12-10", …)?.id === "lapland"`.
  - `chapterForStop({ arriveDate: "2026-12-11", departDate: "2026-12-13", … })` returns bavaria.
  - `groupStopsByChapter` over three Stops (7–9, 9–11, 11–13) gives groups `[lapland: 2 stops, bavaria: 1 stop]`.
  - `chaptersOverlap(lapland, bavaria) === false`.
  - `chaptersOverlap(lapland, { 2026-12-10 – 2026-12-15 }) === true`.
  - `chaptersOverlap({ 2026-12-11 – 2026-12-11 }, bavaria) === true`. A one-day band inside another's range is an overlap.
  - `chaptersOverlap` against a rough Chapter is still false.
  - Review Focus 1: Chapters Lapland 7–11, Bavaria 11–11 and Tyrol 11–15. `chapterForDate("2026-12-11")` returns the same id on every call and for both array orders. That id is tyrol, because Bavaria and Tyrol tie on start and Tyrol ends later.
- [ ] **Step 2: Write the failing seam cost test in `lib/money/budget.test.ts`.** Follow the file's existing fixture helpers. A cost whose item has no Stop and is dated `2026-12-11` rolls up under bavaria, not lapland.
  - Review Focus 4: an item dated before the first Chapter's start rolls up as Ungrouped.
- [ ] **Step 3: Write the failing seam Day test in `lib/day-view-model.test.ts`.** Follow the file's existing fixture shape. The view model for date `2026-12-11` has `chapter.id === "bavaria"`.
- [ ] **Step 4: Confirm the tests fail.** Run `npx vitest run lib/chapters.test.ts lib/money/budget.test.ts lib/day-view-model.test.ts`. The new seam assertions should fail.
- [ ] **Step 5: Implement the two rule changes in `lib/chapters.ts`.**
  - For `chapterForDate`, pick among the covering Chapters by latest start, then latest end, then greatest id.
  - Do not touch `isDateWithin`.
- [ ] **Step 6: Confirm the tests pass.** Rerun the Step 4 command and expect PASS. Then run `npx vitest related --run lib/chapters.ts`, because `spanContributors`, `isTransportBetweenLegs` and `chapter-suggest` all depend on it.
  - An existing test may assert the old first-match or inclusive-overlap behaviour. Update it only if it encodes the old seam rule. Note each such test in your report.
- [ ] **Step 7: Commit.** Stage the four files and commit with the message `fix(chapters): a seam day belongs to the Chapter arrived in`.

### Task 2: Span writers keep the shared seam, and firm-up stops trimming

**Files:**
- Modify: `server/actions/stops.ts`. Remove the seam-trim loop in `firmUpTrip`, around lines 1117-1142, along with its now-stale comment, and drop `addDays` from the imports if it is no longer used.
- Test:
  - `server/actions/stops.test.ts`: recompute and seam-arrival cases, near the existing `chapterSpan` tests around line 3845.
  - `server/actions/firm-up-trip.test.ts`
  - `server/actions/chapters.test.ts`

**Interfaces:**
- Consumes: Task 1's `chapterForDate` and `chaptersOverlap` rules.
- Produces: stored Chapter bands always end on their last Stop's depart day. Two adjacent Chapters may store the same seam day.

- [ ] **Step 1: Write the failing and pinning tests.** Use each file's existing harness, whether that is mocked Prisma or the test DB.
  - **`stops.test.ts`, recompute on adjacent Chapters.** Set up:
    - Stored bands before the call: A = `2026-12-07…2026-12-11`, B = `2026-12-11…2026-12-15`. `recomputeChapterSpans` resolves membership against this snapshot, so seeding B with a null band would test the wrong thing.
    - Chapter A with Stops 7–9 and 9–11, which are unlinked (`chapterId` null).
    - A Stop 11–13 with no explicit `chapterId`, which must count toward B, plus a Stop 13–15 linked to B.

    After `recomputeChapterSpans`, A is `2026-12-07…2026-12-11` and B is `2026-12-11…2026-12-15`.
  - **`stops.test.ts`, seam-arrival Stop.** Run recompute again on the result. The bands are unchanged, which shows the result is stable.
  - **`firm-up-trip.test.ts`.** Firming up a Trip whose rough Stops are 2 in Chapter A then 2 in Chapter B writes A's end equal to B's start. This replaces any existing assertion that A ends the day before.
  - **`chapters.test.ts`, the overlap edge.**
    - `createChapter` with dates touching an existing Chapter's end succeeds.
    - `createChapter` sharing two days is refused with `"Chapters cannot overlap another chapter's dates"`.
    - `updateChapter` that moves a start onto a sibling's end succeeds.
- [ ] **Step 2: Confirm the new tests fail.** Run `npx vitest run server/actions/stops.test.ts server/actions/firm-up-trip.test.ts server/actions/chapters.test.ts`. The firm-up and touching-create tests should fail.
- [ ] **Step 3: Remove the seam trim in `firmUpTrip`.** Each Chapter's span becomes min arrive to max depart of its Stops. Leave `firmUpSegment`'s `chapterSpan` write and `recomputeChapterSpans` unchanged, because they already end on the last depart day.
  - Leave `suggestChapters`' own trim alone. Suggestions are proposals, not stored bands.
- [ ] **Step 4: Confirm the tests pass.** Rerun the Step 2 command and expect PASS.
- [ ] **Step 5: Commit.** Stage the changed files and commit with the message `fix(firm-up): keep the shared seam day on adjacent Chapters`.

### Task 3: Rough range helper and the "describe the trip" surfaces

**Files:**
- Create: `lib/trip-span.ts`, `lib/trip-span.test.ts`
- Modify:
  - `app/(app)/trips/[tripId]/layout.tsx:128-135`: the header `dateRange` and `dateRangeShort`.
  - `components/trip/home/countdown-hero.tsx`: the range and nights.
  - `components/trip/home/phase-planning.tsx`: the route panel title, and the nights it passes to the hero.
  - `components/trip/home/desktop/home-header.tsx`
  - `lib/home-stats.ts` and its test.
  - `lib/trips/trip-status.ts` (`cardDateLine`, the Trips list card's date line, fed by `lib/trips/trips-page-loader.ts`) and its test. Leave `lib/travel-stats-loader.ts` (the Your-travels map label) unchanged.
  - The Home page or loader that feeds these components. Locate it from `phase-planning.tsx`'s props; it needs the Stops' `nights`, `pinned`, `sortOrder`, `arriveDate` and `departDate`.
- Test: `lib/trip-span.test.ts`, `lib/home-stats.test.ts`, `lib/trips/trip-status.test.ts` (create it if absent), `components/trip/home/phase-planning.test.tsx`

**Interfaces:**
- Consumes: `computeProjectedEnd(stops: readonly ProjectionStop[], anchorDate: string | null): string | null` and `ProjectionStop`, both from `lib/firm-up.ts`.
- Produces, in `lib/trip-span.ts`:
  - `export interface TripSpan { start: string; end: string; rough: boolean }`
  - `export function tripSpan(trip: { startDate: string | null; endDate: string | null }, stops: readonly ProjectionStop[]): TripSpan | null`. The cases:
    - Both dates set: return `{ start, end, rough: false }`.
    - Start set, no end, and `computeProjectedEnd(stops, startDate)` is non-null: return `{ start, end: projectedEnd, rough: true }`.
    - Otherwise: return `null`.
  - `export function formatTripSpan(span: TripSpan, format: (start: string, end: string) => string): string`. It returns `format(start, end)`, with `" · rough"` appended when `span.rough` is true.
- Nights are always `nightsBetween(span.start, span.end)`, so the rough nights match the projected end.

- [ ] **Step 1: Write `lib/trip-span.test.ts`.**
  - **Both dates.** `{ startDate: "2027-04-10", endDate: "2027-04-20" }` gives `{ start: "2027-04-10", end: "2027-04-20", rough: false }`.
  - **Start only, with rough Stops.** Stops with nights 3, 2 and `null` give `end: "2027-04-16"` and `rough: true`. Review Focus 2: null counts as 1 night.
  - **Start only, zero Stops.** Returns `null`. This is Review Focus 3.
  - **No start.** Returns `null`.
  - **Formatting.** `formatTripSpan({start, end, rough: true}, (a, b) => \`${a}–${b}\`) === "2027-04-10–2027-04-16 · rough"`. With `rough: false` there is no suffix.
- [ ] **Step 2: Update the existing surface tests.** For each surface below, the Trip has a start date, no end date, and rough Stops totalling 6 nights. Use whatever fixture each test file already builds.
  - **`home-stats.test.ts`.** The stats include `{ label: "Nights", value: "6" }`. A Sketching Trip still has no Nights stat.
  - **`trip-status.test.ts`.** `cardDateLine` for an up-next card given a rough span shows the start–projected-end compact range followed by `" · rough"`, then the existing ` · N stops`. It no longer collapses to the start day alone. A Trip with no start keeps `Add dates`.
  - **`phase-planning.test.tsx`.** The hero shows `6 nights`. The route panel title is not `No stops yet` when Stops exist.
    - Read the component to find the title it should show for rough Stops. Reuse the title already used for a dated route, or the Stop count, whichever the component already has. Do not invent new copy.
- [ ] **Step 3: Confirm the tests fail.** Run `npx vitest run lib/trip-span.test.ts lib/home-stats.test.ts lib/trips/trip-status.test.ts components/trip/home/phase-planning.test.tsx`.
- [ ] **Step 4: Implement `lib/trip-span.ts` and wire it in.**
  - **Header (`layout.tsx`).** Use `formatTripSpan(span, formatDateRange)` and `formatTripSpan(span, formatDateRangeShort)`, or `"No dates yet"` when the span is null.
  - **Home and Trips surfaces.** The countdown hero, desktop header, `homeStats` and `cardDateLine` take a `TripSpan | null`, or a range computed from it, instead of raw `startDate`/`endDate` for display.
  - **Loaders.** Add the Stop fields each loader needs to its Prisma `select`.
  - **Phase-dependent logic stays put.** Leave `computeTripPhase` and the countdown arithmetic on the raw Trip dates.
- [ ] **Step 5: Confirm the tests pass.** Rerun the Step 3 command and expect PASS. Then run the task-done tier.
- [ ] **Step 6: Commit.** Stage the changed files and commit with the message `fix(trip): a start-dated rough Trip shows its rough range and nights`.

### Task 4: Summary body, and the dated-day empty states

**Files:**
- Modify:
  - `app/(app)/trips/[tripId]/summary/page.tsx:123-175`
  - `app/(app)/trips/[tripId]/budget/page.tsx:100-118`
  - `app/(app)/trips/[tripId]/calendar/page.tsx:58-80`
  - The Day route's date-less empty state, if one exists. Search for `"No dates yet"` under `app/(app)/trips/[tripId]/`.
  - `lib/flags-loader.ts:322`, only if it surfaces copy.
- Create: `components/trip/needs-dates-empty.tsx`. It is a small wrapper around `EmptyState` used by Budget, Calendar and Day.
- Test: `components/trip/needs-dates-empty.test.tsx`, plus a Summary range assertion in the Summary page's existing test if one exists. If none exists, test the Summary range through `tripSpan` usage in a loader-level test.

**Interfaces:**
- Consumes: `tripSpan` and `formatTripSpan` from Task 3.
- Produces: `NeedsDatesEmpty({ firmable: boolean, planHref: string })`, where callers pass `firmable = trip.startDate != null && stops.length > 0`.
  - With `firmable` true, it renders title `Give your stops dates` and a link `Firm up on Plan` to `planHref`.
  - Otherwise it renders the page's existing `No dates yet` empty state unchanged.

- [ ] **Step 1: Write `needs-dates-empty.test.tsx`.**
  - `firmable` true shows a heading `Give your stops dates` and a link named `Firm up on Plan` whose `href` is `planHref`.
  - `firmable` false shows `No dates yet` and no Firm up link. This covers Sketching Trips, and a start-dated Trip with zero Stops.
- [ ] **Step 2: Confirm the test fails.** Run `npx vitest run components/trip/needs-dates-empty.test.tsx`.
- [ ] **Step 3: Implement `NeedsDatesEmpty` and swap it into each page.**
  - **Budget, Calendar, Day.** Swap it into each page's date gate. The gate condition itself is unchanged.
  - **Calendar's branch order.** Calendar checks `!hasDates` before `stops.length === 0`. Put the `NeedsDatesEmpty` branch only where `firmable` is true, so a start-dated Trip with zero Stops still reaches the existing `No stops yet` state.
  - **Summary's gate.** Gate on `tripSpan(...) === null` instead of both dates.
  - **Summary's body.** Pass `span.start`/`span.end` where the body used `startDate`/`endDate`: `tripStart`, `tripEnd`, and `totalNights`. Show the range with `formatTripSpan`.
  - **Print and Share pages stay unchanged.**
- [ ] **Step 4: Confirm the tests pass.** Rerun the Step 2 test and the task-done tier. Run `npx tsc --noEmit` as part of the tier, because the Summary body types change.
- [ ] **Step 5: Commit.** Stage the changed files and commit with the message `fix(trip): dated-day pages tell a rough Trip to firm up`.

### Task 5: Leg order in the bookend gaps (Feedback `cmx4fehl…`, item 1)

**Files:**
- Modify:
  - `lib/leg-order.ts`
  - `components/trip/itinerary-manager.tsx:1297-1323`, the bookend assembly.
  - `lib/transport-anchor.ts`, only if the diagnosis below lands there.
- Test: `lib/leg-order.test.ts`, `lib/mcp/reads/trip-plan.test.ts` (if a plan-level fixture exists there)

**Interfaces:**
- Produces: one pure function, `export function planBookendGaps<T>(input: { legs: readonly T[]; orderedStops: readonly AnchorStopLike[]; hasHomeBase: boolean; hasReturnBookend: boolean }): { outbound: T[]; head: T[]; bySlot: Map<string, T[]>; inbound: T[] }`, in `lib/leg-order.ts`.
  - It holds what itinerary-manager computes inline today: `bookendLegIds`, `legsBySlot`, head and tail joining, all ordered by `orderLegsInGap`.
  - `orderPlanLegs` is re-expressed on it, so the Plan overview and MCP cannot disagree.
  - `T` is bounded the way `orderPlanLegs`'s `T` is.
  - `orderPlanLegs` gains the two flags as parameters. `lib/mcp/reads/trip-plan.ts` passes the real values from the trip row: `hasHomeBase` is the trip has a Home base, and `hasReturnBookend` is `hasHomeBase && roundTrip && stops.length > 0`, matching itinerary-manager.
  - Pin today's no-Home-base output: a no-Home-base trip's `orderPlanLegs` result keeps every Leg and keeps the order the current code gives. Write the test against the current code first, before refactoring.

**The note's shape** (Christmas in Europe 2026), which is the reproduction:
- The Trip has a Home base.
- **Stop 1** is Denpasar.
- **VA 83** is Home → Denpasar Stop. It has `depIsHome: true` and `toStopId: stop1`, departs `2026-12-04T07:50:00Z`, and has a lower `sortOrder`.
- **The drive** is Home → place "Gold Coast Airport (OOL)". It has `depIsHome: true`, no `fromStopId`, no `toStopId`, departs `2026-12-04T04:45:00Z`, and has the highest `sortOrder`, because it was the newest of 17 Legs.
- **Return end:** Rome Stop → Doha → BNE, then a drive BNE → Home with `arrIsHome: true`, no Stop on either end, and the latest departure.

- [ ] **Step 0: Check how Legs get their anchor.** Read how `anchorStopId` is set when a Leg is created through MCP (`lib/mcp/tools/bookings-write.ts`) and through `server/actions/transport.ts`. The null-anchor path already resolves to `HEAD_SLOT`, joins the outbound journey and sorts correctly, so the anchored variant is the likely real failure. Confirm it from the code, not by elimination.
- [ ] **Step 1: Reproduce in `lib/leg-order.test.ts`.**
  - **Outbound.** Call `orderPlanLegs` with the outbound legs above and assert `[drive, VA83]` order. Run it once with the drive's `anchorStopId` null and once with `anchorStopId: stop1`. The second variant is the shape a Leg created "after Stop 1" gets.
  - **Return.** Same pattern: assert `[Rome→Doha, Doha→BNE, BNE→Home drive]`, with the drive's anchor both null and `anchorStopId: lastStop`.
  - Run `npx vitest run lib/leg-order.test.ts`. Record in your report which variants fail.
- [ ] **Step 2: Diagnose.**
  - **If only the anchored variants fail:** the drive sits in another Stop's slot. Rule: a Leg with no Stop on either end that departs Home joins the outbound gap. Likewise, one that arrives Home joins the return gap, regardless of `anchorStopId`. Put this in `planBookendGaps`; do not put it in `resolveTransportSlot`, which also decides creation anchors.
  - **If the null-anchor variants fail:** fix the assembly so the whole gap goes through `orderLegsInGap` once.
  - **If nothing fails:** add a `planBookendGaps` test for the itinerary-manager path, with `hasHomeBase` true and false, and find the failing case there. Write the ruling in your report.
- [ ] **Step 3: Pin the agreement between the two surfaces.** Write the `planBookendGaps` tests: `outbound` is `[drive, VA83]` and `inbound` ends with the BNE → Home drive, for both anchor variants. `orderPlanLegs(legs, stops)` equals `[...outbound, ...head, ...per-stop slots, ...inbound]` flattened in the same order.
- [ ] **Step 4: Implement and wire it in.** Implement `planBookendGaps` and rewrite `orderPlanLegs` on top of it. Replace itinerary-manager's inline `bookendLegIds` / `legsBySlot` / `headLegs` / `outboundLegs` / `tailLegs` / `returnLegs` with one `useMemo` call to it. Keep the render branches as they are.
- [ ] **Step 5: Confirm the tests pass.** Run `npx vitest run lib/leg-order.test.ts lib/mcp/reads/trip-plan.test.ts components/trip/itinerary-manager.test.tsx` and expect PASS.
- [ ] **Step 6: Commit.** Stage the changed files and commit with the message `fix(legs): order every Leg in a bookend gap by departure`. Add no `Resolves-Feedback` trailer, because items 2 and 3 of the note stay open.
