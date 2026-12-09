# Skipped Follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Remove the last four places that still treat a Skipped Item as part of its day.

**Architecture:** Each fix applies the existing `countsTowardDay(item)` (lib/itinerary.ts) at one more site, or reuses the Timeline's struck-row treatment. The four tasks touch disjoint files and run in parallel.

**Tech Stack:** Next.js (repo version), React, vitest + happy-dom.

**Spec:** docs/superpowers/specs/2026-12-09-skipped-everywhere.md §3 (CONTEXT.md **Skipped** is the authority).

## Global Constraints

- The one rule is `countsTowardDay` in lib/itinerary.ts. Do not re-implement it.
- A Skipped Item stays visible in every list. Never filter it out of a rendered list, only out of counts, flags and the free-form test.
- The struck treatment matches components/trip/timeline.tsx: title `line-through` and muted, plus sr-only " (skipped)". Copy the class names that file uses.
- A surprised Traveller's placeholder has `skipped: false` and behaves as before.
- No em-dashes in UI copy (test/copy-style.test.ts).
- Tests: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <files>`. Task done: touched tests plus related tests, `npx tsc --noEmit`, `npx eslint <changed files>`.
- Subagents never run `npm run feedback:*`.
- Four tasks share the tree. Commit only your own paths.

## Review Focus

1. Plan page: a day with 3 Items (1 Skipped, BOOKED) reads "2 plans", and the booked count excludes the Skipped one. (T3)
2. Flags: 7 timed Items on one day with 1 Skipped falls under the packed threshold, so there is no packed flag. A tight connection whose only tight pair involves a Skipped Item has no flag. (T4)
3. Free-form: a day with only Skipped Items has `freeForm === true`, offers ideas, and still renders the struck rows (`hasEntries` stays true). (T5)
4. Print: a Skipped Item renders struck with "(skipped)". A non-skipped Item is unchanged. (T6)
5. Each data read feeding these sites selects `skipped`. A missing select must fail to compile or fail a test, not count silently.

---

### Task 3: Plan page header and rows
**Files:**
- Modify: `components/plan/day-section.tsx` (`daySummary` at ~:91; the row component at ~:199).
- Modify: `lib/stop-days.ts`, if `StopDayItem` lacks `skipped`. Thread it from the plan read (`PLAN_ITEM_SELECT` already selects it).
- Test: `components/plan/day-section.test.tsx` (or the nearest existing test).

- [ ] Write failing tests: "a Skipped Item is left out of the day's plan counts" (3 Items, 1 Skipped and BOOKED: "2 plans", no "1 booked" from it), and "a Skipped Item's row is struck through" (the title has line-through and the sr-only "(skipped)").
- [ ] Implement with `countsTowardDay` for the counts and the costs line. Costs: still include a Skipped Item's costs, because money was spent; say so in the report. Use the timeline's struck classes for the row.
- [ ] Run the checks, then commit `feat(plan): a Skipped Item is struck through and left out of the day's plan counts`.

### Task 4: Packed-day and tight-connection Flags
**Files:**
- Modify: `lib/flags.ts` (`FlagItem` gains `skipped?: boolean | null`). Filter with `countsTowardDay` before `flagPackedDays` (~:1577) and before tight-connection pairing (~:872, and its caller in lib/day-hops-view.ts if that one isn't already filtered).
- Modify: `lib/flags-loader.ts`: select `skipped` for Items.
- Test: `lib/flags.test.ts`, `lib/flags-loader.test.ts`.

- [ ] Write failing tests for Review Focus 2.
- [ ] Implement, then run the checks.
- [ ] Commit `fix(flags): a Skipped Item no longer makes a day packed or a connection tight`.

### Task 5: Day ideas on an all-Skipped day
**Files:**
- Modify: `lib/itinerary.ts` `isFreeFormDay` (~:668). It counts only Items where `countsTowardDay` holds.
- Modify: `components/trip/day/day-plan-card.tsx`, only if needed so the ideas and the struck rows both show when `freeForm && hasEntries`.
- Test: `lib/itinerary.test.ts`, `lib/day-view-model.test.ts`, `components/trip/day/day-plan-card.test.tsx`.
- Check every other caller of `isFreeFormDay` / `freeForm`, including the Home travelling card (lib/travelling-home-loader.ts, components/trip/home/phase-travelling.tsx). Each must still read sensibly. Report what each one does now.

- [ ] Write failing tests for Review Focus 3. In the card test, assert both the struck row and the ideas block render.
- [ ] Implement, then run the checks.
- [ ] Commit `feat(day): a day of only Skipped Items offers Day ideas`.

### Task 6: Print
**Files:**
- Modify: `app/(app)/trips/[tripId]/print/page.tsx`: pass `skipped` into `buildItinerary` (~:140) and select it in the page's Item read. Render a Skipped Item struck, with "(skipped)" as visible text, since print has no screen reader.
- Test: `app/(app)/trips/[tripId]/print/page.test.tsx`.

- [ ] Write a failing test for Review Focus 4.
- [ ] Implement, then run the checks.
- [ ] Commit `feat(print): a Skipped Item prints struck through`.

## Execution waves
Wave 1: T3, T4, T5 and T6 in parallel. Then the final review, `npm test`, `npm run build`, integration, and screenshots (Plan page at 390, Day view of an all-Skipped day at 390).
