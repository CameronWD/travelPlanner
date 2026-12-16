# On the road: loose ends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close six open points from the On the road build: the quick add on the wide-screen Home, the Unplanned mark never surviving ahead of its day, the placeholder, the Plan's tag, a lighter waiting row, and two help sentences.

**Architecture:** One pure rule (`lib/unplanned.ts`) applied at every server write that changes an Item's day; everything else is presentational wiring of components that exist. No schema change.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using an API you are unsure of), React, Prisma, Vitest, Tailwind.

**Spec:** `docs/specs/2026-12-17-on-the-road-loose-ends.md` (it amends `docs/specs/2026-12-16-on-the-road.md`). Glossary: `CONTEXT.md` **Unplanned**, **Outbox**.

## Global Constraints

- Copy is exact: "Something unplanned", "Unplanned", "Any time", "A place, or just a name", "On the last day there's no Tomorrow, so Money takes its place.", "Move it to a later day and it stops being Unplanned." Typographic apostrophes in JSX as the surrounding file writes them (`&rsquo;` or `’`).
- "Today" is always the Trip's own today: `tripTodayISO(stops, homeTimezone)` from `lib/trip-today.ts`. Never the server clock or the browser's date.
- No new dependencies, no schema change, no Release note, no `Resolves-Feedback:` trailers.
- Zero comments unless the why is non-obvious. No features beyond the task.
- Verification per task: `npx vitest run <test files>` while working; when done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test`, never a build, never `npm run db:seed*`, never any `feedback:*` script.
- Tasks 1, 2, 3, 5 and 6 run in parallel in one checkout. Commit only your own task's files by explicit path. Never `git stash`, `git checkout`, `git reset`, or `git add -A`.

## Review Focus

- A Stop's dates shift forward and carry its Unplanned Items onto future days: the mark is cleared (Task 1 test).
- The edit form's date is changed to a future day with the box ticked: the box hides and the save does not set the mark (Task 2 test; Task 1 server test).
- An Item on the Trip's today when the server clock's date differs (Trip in another zone): the mark is kept (Task 1 pure test takes `today` as an argument; the action passes `tripTodayISO`).
- A waiting row with a very long title and a failed send: it wraps, nothing overflows the card (Task 3 test asserts `break-words` on the title and that the reason renders).
- The wide-screen Today tile with nothing planned but something waiting, and on a whole-Surprise day: waiting rows show; no button on the Surprise day (Task 4 tests).

---

### Task 1: The mark is cleared by every move ahead (server, L2.1 to L2.5)

**Files:**
- Create: `lib/unplanned.ts`, `lib/unplanned.test.ts`
- Modify: `server/actions/items.ts` (`updateItem` near :506, `scheduleItem` in-place branch near :1026, `unscheduleItem` near :1150, `rescheduleItem` near :1215), `server/actions/stop-flow.ts` (the `itemShifts` loop near :150)
- Test: the existing test files for those actions (find with `ls server/actions/*.test.ts test/integration | grep -i "item\|stop-flow"`); add an integration test beside `test/integration/outbox-send.test.ts` if the action tests there are integration-style.

**Interfaces:**
- Produces: `export function staysUnplanned(unplanned: boolean, date: string | null, today: string): boolean` in `lib/unplanned.ts`. True only when `unplanned` and `date` is non-null and `date <= today`.

- [ ] **Step 1: Failing pure test** in `lib/unplanned.test.ts`:

```ts
expect(staysUnplanned(true, "2026-12-16", "2026-12-16")).toBe(true);
expect(staysUnplanned(true, "2026-12-10", "2026-12-16")).toBe(true);
expect(staysUnplanned(true, "2026-12-17", "2026-12-16")).toBe(false);
expect(staysUnplanned(true, null, "2026-12-16")).toBe(false);
expect(staysUnplanned(false, "2026-12-10", "2026-12-16")).toBe(false);
```

- [ ] **Step 2:** Run it, see it fail, implement, see it pass.

- [ ] **Step 3: Failing action tests**, in the style the existing tests for these actions use, one per writer:
  - `rescheduleItem` of an Unplanned Item to a day after the Trip's today stores `unplanned: false`; to an earlier day keeps `true`.
  - `scheduleItem` in-place reschedule to a later day stores `false`.
  - `unscheduleItem` (the `unslotted` branch) stores `false`.
  - `updateItem` with a later `date` stores `false` even when the input says `unplanned: true`; with a day of today or earlier and `unplanned: true` on an Item that has `addedById` stores `true`; with `date: null` stores `false`.
  - A Stop date shift (`stop-flow.ts`) that moves an Unplanned Item to a day after today stores `false`; one that leaves it on or before today keeps `true`.
  - An Item that is not Unplanned is written exactly as before (no `unplanned` key needed).

- [ ] **Step 4: Implement.** In each writer, when the row being written is currently Unplanned (or, in `updateItem`, the input would set it), read the Trip's today and write `unplanned: staysUnplanned(wanted, newDate, today)`. Read the today only in that case, so an ordinary move costs no extra query: load `homeTimezone` and the Trip's Stops (`id, sortOrder, arriveDate, departDate, timezone`, ordered by `sortOrder`) as `unplannedDayRefusal` in `server/actions/outbox.ts` does, and call `tripTodayISO`. Put that read in one small helper in `server/actions/items.ts` and reuse it; `stop-flow.ts` runs inside a transaction and must compute today from the Stop dates as they will be after the shift only if that is what the surrounding code already holds, otherwise from the pre-shift rows (say which in the commit body). `updateItem` keeps its existing rule that only an Item with `addedById` can have the mark set. `stops.ts` Undo restore (:1289) is deliberately untouched (spec L2.3).

- [ ] **Step 5:** Task-done verification (Global Constraints), then commit:

```bash
git add lib/unplanned.ts lib/unplanned.test.ts server/actions/items.ts server/actions/stop-flow.ts <test files>
git commit -m "fix(unplanned): a move to a later day or out of its day clears the mark"
```

---

### Task 2: The edit form's checkbox only on today or earlier (L2.5)

**Files:**
- Modify: `components/trip/item-form-dialog.tsx` (`offersUnplanned` near :601, submit near :694, checkbox near :1066), `components/trip/day-entry-link.tsx` (the `<ItemFormDialog` near :133), `components/trip/itinerary-manager.tsx` (the edit-mode `<ItemFormDialog` near :1790/:1808)
- Test: `components/trip/item-form-dialog.test.tsx` (or the file that already tests the Unplanned checkbox; grep `Unplanned`)

**Interfaces:**
- Produces: `ItemFormDialog` prop `todayISO?: string` (the Trip's own today).

- [ ] **Step 1: Failing tests:**
  - Editing an Item with `addedById`, `date: "2026-12-16"`, `todayISO: "2026-12-16"`: a checkbox labelled "Unplanned" is shown.
  - Same Item with `todayISO: "2026-12-15"`: no "Unplanned" checkbox.
  - Same Item with no date: no checkbox.
  - Checkbox shown and ticked, then the form's date changed to `2026-12-20`: the checkbox disappears and the submitted input carries no `unplanned: true`.
  - No `todayISO` passed: behaves as today (checkbox shown whenever `addedById` and a date are present).

- [ ] **Step 2: Implement.** `offersUnplanned = !!item?.addedById && date !== "" && (todayISO === undefined || date <= todayISO)` using the form's current date state. Submit sends `unplanned` only when `offersUnplanned`. Pass `todayISO` from `day-entry-link.tsx` using `tripTodayISO` over `editor.stops` and `editor.homeTimezone` exactly as its `itemToday` fallback builds the Stops (not the per-Stop zone), and from `itinerary-manager.tsx` using whatever Trip-today value that component already holds; if it holds none, compute it the same way from its Stops and home timezone.

- [ ] **Step 3:** Task-done verification, then commit only those files:

```bash
git commit -m "fix(unplanned): the Unplanned checkbox shows only on today or earlier"
```

---

### Task 3: The waiting row is a plan row; placeholder (L5, L3)

**Files:**
- Modify: `components/unplanned/waiting-unplanned.tsx`, `components/unplanned/waiting-unplanned.test.tsx`, `components/unplanned/unplanned-sheet.tsx` (:94), `components/unplanned/unplanned-sheet.test.tsx`, `components/trip/day/day-plan-card.tsx` (:36)

**Interfaces:**
- Produces: `WaitingUnplanned({ date, serverItemIds, anyTimeLabel, className })` with `anyTimeLabel?: boolean` (default `false`). When true and something is waiting, a `<p className="text-label text-muted-foreground">Any time</p>` precedes the list. Task 4 passes it from the Home.

- [ ] **Step 1: Failing tests:**
  - The row has no box: its `li[data-waiting-unplanned]` has none of `border-2`, `bg-card`, `rounded-md`.
  - The title is `text-body font-semibold` with `break-words`, not `font-display`.
  - One line holds the "Unplanned" badge, the Outbox mark and a "Discard" button; a failed item also shows "Try again" there and its reason beneath.
  - `anyTimeLabel` true with one waiting item renders the text "Any time"; false, or nothing waiting, renders none.
  - The sheet's field placeholder is "A place, or just a name".
  - Existing discard, retry and prune behaviour tests still pass unchanged.

- [ ] **Step 2: Implement.** Mirror `UntimedItemRow` and the item row body in `components/trip/timeline.tsx` (:670 to :705): title `min-w-0 break-words text-body font-semibold leading-tight text-foreground`; beneath it `mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta font-semibold text-muted-foreground` holding the badge, `OutboxChip`, `LastTry`, then the buttons (`size="sm"`, `variant="ghost"` for Discard, `variant="secondary"` for Try again). Rows are separated the way timeline rows are (a 2px dotted `border-border-soft` top rule, none on the first row under the label), with the timeline's row padding. Buttons keep a 44px tap target. `day-plan-card.tsx` passes `anyTimeLabel={data.plan.timedItems.length > 0 && data.plan.untimedItems.length === 0}`; check that `timedItems` is what the Timeline's `entries` are built from on that page and, if other timed entries (legs, stays) count, use the same test the Timeline uses for `entries.length > 0`.

- [ ] **Step 3:** Task-done verification, then commit only those files:

```bash
git commit -m "fix(unplanned): a waiting Item is drawn as a plan row; the quick add's hint says a name is enough"
```

---

### Task 4: Quick add and waiting rows on the wide-screen Today tile (L1). Runs after Task 3.

**Files:**
- Create: `components/unplanned/unplanned-button.tsx`, `components/unplanned/unplanned-button.test.tsx`
- Modify: `components/trip/home/desktop/today-tile.tsx`, `components/trip/home/desktop/today-tile.test.tsx`, `components/trip/home/phase-travelling.tsx` (`TravellingDesktop` near :394 and the phone `TodaysPlanSection` near :273), `lib/travelling-home-loader.ts` only if `unplannedAdd` is not already on `DatedTravellingHome`

**Interfaces:**
- Consumes: `WaitingUnplanned`'s `anyTimeLabel` (Task 3); `UnplannedSheet` props as `components/trip/home/quick-actions.tsx` passes them (`tripId`, `date`, `stopId`, `rankNear`, `open`, `onOpenChange`).
- Produces: `UnplannedButton({ tripId, date, stopId, rankNear })`, a client component: a secondary pill button "Something unplanned" that opens `UnplannedSheet`. `TodayTileProps` gains `unplanned?: ReactNode` (rendered in the header's right-hand group, before "Full day view") and `waiting?: ReactNode` (rendered directly under the plan, and under the empty state when `plan` is null).

- [ ] **Step 1: Failing tests:**
  - `UnplannedButton`: clicking "Something unplanned" opens a dialog titled "Something unplanned".
  - `TodayTile` with `unplanned` and `waiting` nodes renders both; with `plan: null` the `waiting` node still renders.
  - `TodayTile` without them renders exactly as before.

- [ ] **Step 2: Implement.** In `TravellingDesktop`, when `model.unplannedAdd` is set pass `unplanned={<UnplannedButton tripId={tripId} {...model.unplannedAdd} />}` and `waiting={<WaitingUnplanned date=… serverItemIds=… anyTimeLabel=… className="mt-2.5" />}`; when it is null (today outside the Trip, or a whole-Surprise day) pass neither. `serverItemIds` and `anyTimeLabel` are computed as the phone `TodaysPlanSection` computes them; give the phone call site the same `anyTimeLabel` (Task 3's rule: timed entries present and no untimed Items).

- [ ] **Step 3:** Task-done verification, then commit only those files:

```bash
git commit -m "feat(unplanned): Something unplanned and waiting rows on the wide-screen Today tile"
```

---

### Task 5: The Unplanned tag on the Plan (L4)

**Files:**
- Modify: `components/plan/day-section.tsx` (item row near :258 to :282), `components/plan/mobile/stop-sheet.tsx` (row near :281 to :288)
- Test: `components/plan/day-section.test.tsx`, `components/plan/mobile/stop-sheet.test.tsx`

- [ ] **Step 1: Failing tests:** in each list, a row whose item has `unplanned: true` shows the text "Unplanned"; a row with `unplanned: false` or absent does not; a Skipped Unplanned row still shows it; a Surprise placeholder row (the viewer is surprised) never shows it.

- [ ] **Step 2: Implement.** `<Badge variant="muted" className="shrink-0">Unplanned</Badge>` (from `@/components/ui/badge`, as `components/trip/timeline.tsx:704` uses it) after the title, outside the truncating span so the title truncates and the badge does not. In `day-section.tsx` it sits inside the edit button's baseline row after the title (and after the owner when there is one). `components/plan/types.ts` already carries `unplanned`; if the phone sheet's row type drops it, carry it through.

- [ ] **Step 3:** Task-done verification, then commit only those files:

```bash
git commit -m "feat(plan): Unplanned Items are tagged in the Plan's day lists"
```

---

### Task 6: Help guide (L6)

**Files:**
- Modify: `components/trip/help-guide.tsx` (:794, :1159, :1541), `lib/help-guide.ts` only if its term list needs a new entry
- Test: the help guide's existing test file(s) (grep `help-guide` under `components/trip` and `lib`)

- [ ] **Step 1: Failing tests** (in the existing style): the guide contains "On the last day there’s no Tomorrow, so Money takes its place."; contains "Move it to a later day and it stops being Unplanned."; the travelling passage mentions the Today tile on a laptop.

- [ ] **Step 2: Implement.**
  - After the navigation sentence ending "Plan and Money move into **More**." (:1541) add: "On the last day there&rsquo;s no Tomorrow, so Money takes its place."
  - After "an Item added that way is tagged **Unplanned**." (:796) add: "Move it to a later day and it stops being Unplanned."
  - In the travelling passage (:1163), after the sentence ending "it works even with no signal." add: "On a laptop it&rsquo;s a button on the Home&rsquo;s Today tile."

- [ ] **Step 3:** Task-done verification, then commit only those files:

```bash
git commit -m "docs(help): the last day's footer, Unplanned on a move, the laptop quick add"
```

---

## After the tasks

Whole-branch review, then once: `TZ=UTC npx vitest run -c .vitest.gates.config.ts` (alone, nothing else running), `npm run build:local`, `npm run test:integration` when the local DB is up. Then screenshots of L1, L4 and L5 for Cam.
