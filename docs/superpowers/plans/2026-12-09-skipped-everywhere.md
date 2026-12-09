# Skipped Everywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Skipped Item stops counting as part of its day (counts, map, route), and desktop gets the same Didn't do it control as the phone.

**Architecture:** Task 1 filters Skipped Items out at the places that count, map or route a day, but leaves them in the day's list. Task 2 threads the existing `DidntDo` eligibility into the desktop Item edit form. The two tasks touch disjoint files and run in parallel.

**Tech Stack:** Next.js (repo version, see node_modules/next/dist/docs), React, vitest + happy-dom.

**Spec:** docs/superpowers/specs/2026-12-09-skipped-everywhere.md (CONTEXT.md **Skipped** is the authority).

## Global Constraints

- A Skipped Item stays in its day's list, struck through, and is still tappable. Never filter it out of `dayPlan` / the Timeline itself.
- Only Items can be Skipped. Transport and Stay counts are untouched.
- No copy changes beyond what the existing count helpers produce, and no em-dashes in UI copy (test/copy-style.test.ts).
- Phone behaviour is unchanged.
- Tests: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <files>`. Task-done check: the touched tests plus their related tests, `npx tsc --noEmit`, `npx eslint <changed files>`.
- Subagents never run `npm run feedback:*`.

## Review Focus

1. A day whose only Items are all Skipped: the list still renders the struck rows, the count reads `planCountLabel(0)`, and the Day map shows no Item pins. A Day map button with an empty model must not crash. (Task 1 test.)
2. A Skipped Item with a location between two others: the route and Directions skip it, going A to C, not A to B to C. (Task 1 test.)
3. A surprised Traveller's placeholder (`skipped: false` by design) still counts as it does today. (Task 1 test.)
4. Editing on a phone through the details sheet's Edit must NOT show Didn't do it a second time inside the form. (Task 2 test.)
5. After Skipped or Not today in the desktop form, the form closes or reflects the new state with no stale toggle. Not today closes it, like the sheet does. (Task 2 test.)

---

### Task 1: A Skipped Item stops counting toward its day

**Files:**
- Modify:
  - `lib/day-view-model.ts:374-376`: `dayItems` drops `i.skipped`. This feeds `buildDayMapModel` (pins and route), `buildItemDirections`, and the nearby-Wishlist anchors.
  - `lib/day-view-loader.ts:288-289`: the strip's `itemsByDate` doesn't count Skipped Items.
  - `lib/day-view-loader.ts:477`: `planCount` excludes Skipped Item entries.
  - `components/trip/month-grid.tsx:~185`: `itemCount` excludes Skipped.
  - `components/trip/agenda-view.tsx` `countLine`: excludes Skipped.
- Test: `lib/day-view-model.test.ts`, `lib/day-view-loader.test.ts` (or wherever planCount and strip are tested; find with grep), `components/trip/month-grid.test.tsx`, `components/trip/agenda-view.test.tsx`.

**Interfaces:**
- Produces: `countsTowardDay(item: { skipped?: boolean | null }): boolean` in `lib/itinerary.ts`, next to `dayHasEntries`. Every filter in this task uses it, so the rule lives in one place.
- Consumes: `ItineraryItem.skipped?` (lib/itinerary.ts:71). The day rows already select `skipped` (lib/day-reads.ts). Check that the Plan page's itinerary read (month grid and agenda) selects `skipped` too. If it doesn't, add it to that select, using the same FIELD_SPECS pattern.

- [ ] **Step 1: Write the failing tests**
  - day-view-model: "a Skipped Item is left off the day map and its route". Three located Items A, B (skipped), C. Assert `dayMap` has pins only for A and C, the route legs go A to C, and `itemDirections` has no entry for B. B is still in `dayPlan.timedItems`.
  - day-view-model: "a day of only Skipped Items keeps its list but maps nothing". `hasEntries` is true, the dayPlan items are present, and there are zero Item pins.
  - day-view-loader: "the day plan count and the strip leave Skipped Items out". 3 Items with 1 skipped gives `planCount === 2` and a strip count of 2 for that date. With all skipped, both are 0. A surprise placeholder still counts.
  - month-grid: a day with 2 Items, 1 skipped, renders "1 thing".
  - agenda-view: the same day renders "1 thing".
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Add `countsTowardDay` and apply it at the five sites.** For `planCount`, count `ordered.entries` and `ordered.anytime` entries whose Item is skipped as excluded. Non-Item entries always count.
- [ ] **Step 4: Run the tests; they pass.** Then run the task-done checks.
- [ ] **Step 5: Commit.** `feat(day): a Skipped Item no longer counts toward its day, its map or its route`

### Task 2: Didn't do it in the desktop Item edit form

**Files:**
- Modify:
  - `components/trip/day-entry-link.tsx`: export `didntDoFor`. Pass `didntDo` to `ItemFormDialog` only when the form was opened directly by the tap (the desktop path at :90), never when it was opened through the details sheet's Edit.
  - `components/trip/item-form-dialog.tsx`: a new optional prop `didntDo?: DidntDo`. When it is set and this is an existing Item, render `<DidntDoChoice didntDo={didntDo} onMoved={() => onOpenChange(false)} />` near the form's actions, matching how DetailsSheet places it beside Edit. Choose a spot that reads as an action, not a field.
- Test: `components/trip/day-entry-link.test.tsx`, `components/trip/item-form-dialog.test.tsx`.

**Interfaces:**
- Consumes: `DidntDo` and `DidntDoChoice` from `components/trip/didnt-do.tsx`, unchanged.
- Produces: `ItemFormDialogProps.didntDo?: DidntDo`.

- [ ] **Step 1: Write the failing tests**
  - day-entry-link: "on desktop the edit form offers Didn't do it for a past Item". Stub `isPhoneViewport` to return false and use a past dated Item. Tapping opens the form, which has a "Didn't do it" button.
  - day-entry-link: "a Skipped Item's desktop form offers Un-skip".
  - day-entry-link: "a future Item's desktop form offers neither".
  - day-entry-link: "Edit from the phone sheet does not repeat Didn't do it in the form". Stub phone true and `readFirst`, open the sheet, then Edit. The form has no "Didn't do it" or "Un-skip".
  - item-form-dialog: "Not today closes the form". Choosing Not today, then Back to things to do, calls `onOpenChange(false)`. Mock the action the way didnt-do's own tests do.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.** Track whether the form was opened from the sheet with a small state flag set in the sheet's `onEdit`.
- [ ] **Step 4: Run the tests; they pass.** Then run the task-done checks.
- [ ] **Step 5: Commit.** `feat(items): Didn't do it in the desktop edit form`

## Execution waves

Wave 1: Task 1 and Task 2 in parallel (disjoint files). Then the final review.

## Branch finish

- Run `npm test`, `npm run build`, and `npm run test:integration` against the local DB.
- Take screenshots:
  - the desktop form (1280px) with Didn't do it, and with Un-skip;
  - the phone Day view (390px) with a Skipped Item: the count, and the Day map without its pin.
