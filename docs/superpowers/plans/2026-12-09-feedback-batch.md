# Feedback batch 2026-12-09 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship eight Feedback notes, the Day-view swipe overflow bug and three environment-dependent tests.

**Architecture:** Mostly independent UI fixes in disjoint files, plus two vertical features with a schema change each: **Didn't have it** (a `SnackVerdict` with a null score) and **Skipped** (an `Item.skipped` flag) with a phone "Didn't do it" action.

**Tech Stack:** Next.js (this repo's version — read `node_modules/next/dist/docs/` before touching routing/server APIs), React, Prisma/Postgres, Tailwind, vitest + happy-dom.

**Spec:** `docs/superpowers/specs/2026-12-09-feedback-batch.md`. Glossary: `CONTEXT.md` **Connection**, **Verdict** (incl. Didn't have it), **Skipped**.

## Global Constraints

- Subagents: never run `npm run feedback:*` or anything against production; never run session-start steps from CLAUDE.md.
- Ignore `.claude/worktrees/` entirely. Tests run as `TZ=UTC npx vitest run -c .vitest.gates.config.ts <files>` (do not stage `.vitest.gates.config.ts`; `npx vitest related` hangs in this checkout — run the changed files' own test files plus their direct importers' tests instead).
- Task-done check: those tests + `npx tsc --noEmit` + `npx eslint <changed files>`. Other tasks run in parallel in the same tree: only errors in *your* files count; if tsc reports errors in files you did not touch, note them and move on.
- Commit only your own paths: `git add <paths> && git commit -m … -- <paths>`. If `index.lock` exists, wait a few seconds and retry; never delete it.
- Commit trailer `Resolves-Feedback: <id>` on the commit that does a note's work (ids per task). Conventional-commit subjects in the repo's style (`fix(share): …`).
- Zero comments unless the WHY is non-obvious. No new features beyond the task. No new dependencies.
- Copy is exact as written here: "Rest of this booking", "Didn't have it", "Didn't do it", "Skipped", "Not today", "Back to things to do", "Un-skip", "N nights" / "1 night" / "~N nights".
- Migrations are hand-written SQL in `prisma/migrations/<YYYYMMDDHHMMSS>_<snake>/migration.sql`, then `npx prisma generate`. Never run `prisma migrate` against any non-local database.

## Review Focus

1. A Snack where **every** answer is Didn't have it: no combined score, never Best/Worst/Divisive, no crash on `combined!` (Task 6, 8).
2. An old Outbox item queued before this ships (verdict with numeric `score`, no `didntHaveIt` field) still sends as a score; a snack item with no verdict still means "no verdict" (Task 6).
3. A Skipped Item that is then moved to another day or back to things to do is no longer Skipped (Task 9).
4. Didn't do it never offered for a future day, a surprised Traveller, or an unscheduled Item; the server refuses the same cases even if called directly (Task 9, 10).
5. A Connection leg with partner files but none of its own shows only the "Rest of this booking" group, not an empty own list (Task 2).

## Execution waves

Tasks in one wave touch disjoint files and may run in parallel.

- **Wave 1:** Tasks 1, 2, 3, 4, 5, 6 (Task 5 edits `transport-form-dialog.test.tsx`; Task 2 must not)
- **Wave 2:** Task 7 (needs 6), Task 9 (needs 6 done, for the schema file)
- **Wave 3:** Task 8 (needs 6, 7), Task 10 (needs 2, 9)

---

### Task 1: Day heading never widens the page

**Files:** Modify `components/trip/day/day-carousel.tsx` (`DayHeadingTrack`, area div ~:834; `HEADING_CLIP` :670). Test: `components/trip/day/day-carousel.test.tsx`.

- [ ] **Step 1: Failing test** `"the heading area clips sideways overflow below lg"`: render the carousel at phone width (follow the file's existing render helpers); `const area = container.querySelector("[data-day-heading-area]")`; assert its class list contains `[overflow-x:clip]` and `[overflow-clip-margin:0.75rem]`, and that from lg (existing desktop helper) it contains `lg:[overflow-x:visible]`.
- [ ] **Step 2: Run, see it fail.**
- [ ] **Step 3: Implement.** Add `[overflow-x:clip] [overflow-clip-margin:0.75rem] lg:[overflow-x:visible]` to the area div. Not `overflow-hidden` (would make a scroll container and cut the `-1rem` top bleed). If the repo's class-ban lint rejects arbitrary properties, use the nearest allowed equivalent and say so in the report.
- [ ] **Step 4: Run, pass. Task-done check.**
- [ ] **Step 5: Commit** `fix(day): the day heading clips sideways so a swipe never widens the page`.

### Task 2: A leg's own files first, then "Rest of this booking"

`Resolves-Feedback: cmx9r9mha000008ig17fx4yt8`

**Files:** Modify `components/trip/attachment-links.tsx`, `components/trip/details-sheet.tsx:96-109`. Tests: `components/trip/attachment-links.test.tsx`, `components/trip/details-sheet.test.tsx`; `components/trip/transport-form-dialog.test.tsx:2016-2021` and `components/trip/itinerary-manager.test.tsx:4246-4256` must keep passing unchanged.

**Interfaces:** Produces `splitBookingFiles<A extends { filedOn?: string | null }>(files: readonly A[]): { own: A[]; partner: A[] }` in `lib/booking-files.ts` (test in `lib/booking-files.test.ts`). Data producers (`filesForLeg`, plan page, day-view-model) unchanged.

- [ ] **Step 1: Failing tests.**
  - `splitBookingFiles` keeps order and splits on `filedOn`.
  - `AttachmentLinks`: given `[own.pdf, {pass.pdf, filedOn:"BKK → MUC"}]`, the own link comes before a heading with text exactly `Rest of this booking`, and `pass.pdf` sits under it with `BKK → MUC` visible beside it. Given partner files only: no empty own list (`queryAllByRole("list")` length 1), heading present. Given own only: no heading.
  - `DetailsSheet`: same three cases on `view.files`.
- [ ] **Step 2: Run, fail.**
- [ ] **Step 3: Implement** with `splitBookingFiles` in both renderers. The heading is the quieter meta style already used for sub-labels in each file (`text-meta font-semibold text-muted-foreground`); each partner file shows its leg (`filedOn`) as muted text; the word "on " before it stays as `sr-only` text so every existing accessible name (`"eticket.pdf on Denpasar → Bangkok"` etc.) is unchanged — do not edit `transport-form-dialog.test.tsx` or `itinerary-manager.test.tsx` (Task 5 owns the former this wave). `TransportFormDialog` already renders partner files through `AttachmentLinks`, so it gets the heading for free — check its test still reads right.
- [ ] **Step 4: Run all five test files, pass. Task-done check.**
- [ ] **Step 5: Commit** `fix(files): a leg lists its own files, then the rest of its booking apart`.

### Task 3: Share pile photos load at once; a strip of more under it

`Resolves-Feedback: cmxgcl3z8000008k1ll6hvznw` and `cmxgcredr000008ii02rd96uh` (two commits)

**Files:** Modify `app/share/[token]/journal-polaroids.tsx` (pile :259-279; `JournalPolaroids` :241). Test: `app/share/[token]/journal-polaroids.test.tsx` (pile describe :394, `pileOf(n, stage)` :395).

- [ ] **Step 1: Failing test** `"every pile photo loads eagerly"`: `pileOf(3, "during")`; every `img` inside `[data-slot=share-journal-pile]` has no `loading` attribute.
- [ ] **Step 2: Fail. Step 3:** pass `eager` for all pile cards. **Step 4: Pass. Commit** `fix(share): the pile's back photos load with the front one`.
- [ ] **Step 5: Failing tests** for a strip `data-slot="share-journal-strip"` (phone only: `lg:hidden`), rendered between the pile and the "See the journey so far" link, not rendered `after`:
  - `allCards` length 3 → no strip.
  - length 5 → 2 square thumbs (entries 4–5 in `cards` order after the pile), no "+N".
  - length 7 → 4 thumbs, none dimmed, no "+N".
  - length 12 → 4 thumbs; the 4th shows `+5` (12 − 3 pile − 4 strip) over a dimmed photo.
  - The strip is one link to `/share/${token}/journey`, `aria-label="See more of the journey"`; thumbs are `alt=""`, `loading="lazy"`.
  Note `cards` is capped by `latestJournalCards(allCards)` (5) — the strip draws from `allCards` after the pile's three, and N counts `allCards`.
- [ ] **Step 6: Fail. Step 7: Implement** using `PolaroidPhoto` for each thumb (keeps the pulse placeholder), `grid grid-cols-4 gap-2`, square. **Step 8: Pass; task-done check. Commit** `feat(share): a strip of more journey photos under the pile`.

### Task 4: "3 nights", not "3n"

`Resolves-Feedback: cmxgcmpky000208k18mo41v03`

**Files:** `components/plan/mobile/mobile-stop-row.tsx:80`, `app/share/[token]/day-by-day.tsx:376`, `components/trip/home/phase-sketching.tsx:86`; tests `mobile-stop-row.test.tsx:50,99,119`, `day-by-day.test.tsx:102,120,129` (+ its snapshot), `phase-sketching.test.tsx:110,113`.

- [ ] **Step 1:** Change those assertions to `"5 nights"`, `"~5 nights"`, `"~3 nights"`, add a `"1 night"` case to the stop row; the `"0n"` absence check becomes `"0 nights"`.
- [ ] **Step 2: Fail. Step 3:** use `formatNights(nights, { rough })` from `lib/dates.ts:55` (check its output matches "~N nights"/"1 night"; if not, `plural` from `lib/plural.ts`). Compare table/text untouched. Check the pill doesn't wrap: keep `whitespace-nowrap` on it.
- [ ] **Step 4: Pass; update the day-by-day snapshot with `-u` for that file only and read the diff. Task-done check. Commit** `fix(plan): say nights in full on stop rows, the share days and sketching home`.

### Task 5: Environment-proof the three failing tests

**Files:** `app/share/[token]/page.test.tsx:913`, `components/trip/transport-form-dialog.test.tsx:59-71`.

- [ ] **Step 1:** Reproduce: run both files without `TZ=UTC` and with `TZ=Pacific/Kiritimati`, record failures.
- [ ] **Step 2:** T5-M1: pin the clock like its siblings (:860-903): `vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(at(0, "06:00")))` in try/finally `vi.useRealTimers()` — pick the instant the test's story means (the leaving day, morning, before the flight).
- [ ] **Step 3:** `existingTransport` fixture dates get a `Z` (`"2026-07-10T09:00:00Z"`, `"2026-07-10T12:15:00Z"`), so the stored instant no longer depends on process TZ.
- [ ] **Step 4:** Both files pass under `TZ=UTC`, no TZ, and `TZ=Pacific/Kiritimati`. **Commit** `test: pin the clock and time zone in three environment-dependent tests`.

### Task 6: Didn't have it — data, rules and Outbox

`Resolves-Feedback: cmxfu4c6j000207l369lrb5n0` (on Task 7's commit; this one carries no trailer)

**Files:** `prisma/schema.prisma:1244-1257`; create `prisma/migrations/20261209120000_verdict_didnt_have_it/migration.sql` and `prisma/verdict-didnt-have-it-migration.test.ts` (pattern: `prisma/share-show-travellers-migration.test.ts`); `lib/validations/snacks.ts:14-17`; `lib/verdict-write.ts`; `lib/snacks.ts` (`VerdictView`, `RawVerdict`, `viewVerdicts`, `sortSnacks`, `snackHighlights`); `lib/share/snacks-view.ts`; `lib/outbox/types.ts:23-31`; `components/outbox/send.ts:39-58`; `server/actions/outbox.ts:115-197, 300`; `server/actions/snacks.ts:61`. Tests alongside each.

**Interfaces (produces):**
- `SnackVerdict.score Int?` — null means Didn't have it.
- `verdictSchema`: `score: z.number().int().min(1).max(10).nullable()`.
- `RawVerdict.score: number | null`; visible `VerdictView.score: number | null`.
- `SnackView.combined`: mean of non-null scores to 1 dp, `null` when none. `SnackView.spread`: `null` when fewer than two non-null scores.
- Highlights/sorting: a Snack with `combined === null` is never best/worst/favourite; one with `spread === null` is never divisive.
- `saveVerdict(tripId, snackId, input: { score: number | null; comment: string })`.
- Outbox: `kind:"verdict"` → `score: number | null`; `kind:"snack"` → `verdict: { score: number | null; comment } | null`. FormData: Didn't have it sends `didntHaveIt=1` and no `score`; server reads a verdict as present when `score` is non-empty **or** `didntHaveIt === "1"`.
- `shareSnackViews`: a verdict with null score counts as given for `allIn`; its own combined/spread follow the same null rules.

- [ ] **Step 1: Failing tests:**
  - migration test: SQL drops NOT NULL on `"SnackVerdict"."score"`; schema has `score Int?`.
  - `verdictSchema` accepts `{score:null, comment:""}`, still rejects 0 and 11.
  - `viewVerdicts`: [7, null] → combined 7, spread null; [null, null] → combined null; [4, 9, null] → combined 6.5, spread 5; hidden-until-yours still masks a null verdict the same way.
  - `snackHighlights` with three qualifying Snacks where one is all-null: it is never best/worst/divisive; with only all-null snacks qualifying → behaves as too few.
  - outbox server: `didntHaveIt=1` without score upserts `score: null`; no score and no flag on an existing Snack still deletes the verdict (unchanged); `sendOutboxVerdict` with `didntHaveIt=1` writes null; with `score=7` writes 7 (old items).
  - `send.ts`: a verdict item with `score: null` puts `didntHaveIt=1` and no `score`.
- [ ] **Step 2: Fail. Step 3: Implement** (no raw SQL reads `SnackVerdict.score` — checked; re-grep `queryRaw|executeRaw` if you add any); migration SQL `ALTER TABLE "SnackVerdict" ALTER COLUMN "score" DROP NOT NULL;`; `npx prisma generate`. Remove the combined/spread duplicate in `snacks-view.ts` by calling a shared `combinedOf(scores: readonly (number|null)[]): { combined: number | null; spread: number | null }` exported from `lib/snacks.ts`.
- [ ] **Step 4: Pass. Fix every `tsc` error your type change causes in UI files with the minimum to compile** (e.g. `ScoreChip score={x!}` → render nothing for null for now); Task 7/8 do the real UI. **Task-done check. Commit** `feat(snacks): a Verdict can be Didn't have it, a score of none`.

### Task 7: Didn't have it — in-app UI

`Resolves-Feedback: cmxfu4c6j000207l369lrb5n0`

**Files:** `components/snacks/verdict-buttons.tsx`, `components/snacks/score-chip.tsx`, `components/snacks/snack-card.tsx` (give ~149-176, display), `components/snacks/snack-form-sheet.tsx:351`, `components/snacks/snack-highlights.tsx`. Tests alongside.

**Interfaces:**
- Consumes Task 6.
- Produces `VerdictChip({ score: number | null, size?: "sm" | "md" })` in `score-chip.tsx`: a number renders `ScoreChip`; null renders a muted dashed pill reading `Didn't have it`. Task 8 uses it.
- `VerdictButtons({ value: number | "didnt-have-it" | null, onChange: (v: number | "didnt-have-it") => void, disabled? })`.

- [ ] **Step 1: Failing tests:** VerdictButtons shows a `Didn't have it` button after 10, pressed state when value is `"didnt-have-it"`, arrow keys still move 1–10 only; snack-card giving Didn't have it enqueues a verdict item with `score: null`; a Traveller's null verdict renders `Didn't have it` beside the other's score (not omitted); changing from Didn't have it to 6 works; new-snack sheet can save with Didn't have it.
- [ ] **Step 2: Fail. Step 3: Implement. Step 4: Pass; task-done check. Commit** `feat(snacks): give Didn't have it in place of a score`.

### Task 8: Share snacks — answered by everyone, each person's score

`Resolves-Feedback: cmxfu1z5u000508jn517rzllu` and `cmxgclxf2000108k1vx4grkuj` (two commits)

**Files:** `lib/share/snacks-view.ts:14-45`; `app/share/[token]/snack-tiles.tsx`; `app/share/[token]/snacks/snack-board.tsx`; `app/share/[token]/snack-scoreboard.tsx`. Tests alongside (and `app/share/[token]/page.test.tsx` snack assertions if any break).

- [ ] **Step 1: Failing test** (`snacks-view`): Snacks not answered by every member are left out of the returned list entirely; a Snack with one score and one null is included; chips count only included Snacks.
- [ ] **Step 2: Fail. Step 3:** filter in `shareSnackViews`. This flows to both "N tried" counts, "See all N", the board and the photo route (`journal-photo/[attachmentId]/route.ts:90` — confirm its test still passes; a non-listed Snack's photo now 404s, which is intended). Remove the now-dead "Verdicts pending" branch in `recentTiles`. **Commit** `fix(share): a Snack shows on a share only once every Traveller has answered`.
- [ ] **Step 4: Failing tests:** every share snack tile (scoreboard highlights + recent, board rows and its highlights) shows one avatar + `VerdictChip` per Traveller, in member order, and no combined number; a null shows `Didn't have it`; Best/Worst still chosen by combined (pick a fixture where the order differs from any single person's).
- [ ] **Step 5: Fail. Step 6: Implement** with `TravellerAvatar` (as used in `journal-polaroids.tsx`) + `VerdictChip`. **Step 7: Pass; task-done check. Commit** `feat(share): snack tiles show each Traveller's score`.

### Task 9: Skipped — data, action, share, MCP

**Files:** `prisma/schema.prisma` (`model Item` :836); create `prisma/migrations/20261209130000_item_skipped/migration.sql` + `prisma/item-skipped-migration.test.ts`; `server/actions/items.ts` (new action; `scheduleItem` dated branch :1033-1065, `unscheduleItem` :1151, `rescheduleItem` :1199); `lib/activity.ts:252-268` (`FIELD_SPECS.ITEM`); `lib/duplicate-trip.ts:224`; `lib/fork-plan.ts:122-168, 395-413`; `lib/mcp/tools/plan-write.ts:136-196`; `lib/mcp/reads/plan-shapes.ts` (`MCP_THING_TO_DO_SELECT` :298, `McpDayItem` :108, `McpItem` :247, `toMcp*` :418-456); `app/share/[token]/page.tsx:263-335, 586-621`; `lib/share/lately.ts:60-74`. Tests alongside.

**Interfaces (produces):**
- `Item.skipped Boolean @default(false)`.
- `setItemSkipped(itemId: string, skipped: boolean): Promise<ActionResult>` in `server/actions/items.ts`: `requireItemAccess` (refuses a surprised Traveller), refuses an Item with no `date` and one whose `date` is after today (`todayISOInZone` of its Stop's timezone, else `tripTodayISO(stops, homeTimezone)` from `lib/trip-today.ts:24`) with error copy `Only a day that has come can be skipped.`; records via `recordUpdate("ITEM", …)`.
- `FIELD_SPECS.ITEM` gains `{ key: "skipped", label: "Skipped", format: yes/no as `refundable` does }`.
- Any date change through `scheduleItem` (dated), `rescheduleItem`, `unscheduleItem` (unslotted) sets `skipped: false`.
- Copies: `ideaCopyData` leaves it out (default false); duplicate-trip sets false; fork copy carries it; not an item-family field.
- MCP: `itemPatchShape` gains `skipped: z.boolean().optional()` (describe: "Mark a thing on today or an earlier day as Skipped — it did not happen. false un-skips."); the handler calls `setItemSkipped` for that key; read shapes expose `skipped: boolean` on dated items.
- Share: `skipped` selected at page.tsx:269 and carried into itinerary items/rows; `buildLately` and `rightNowRows` (and the transit-rows plan count :621) leave skipped Items out; day-by-day still lists them, struck through (`line-through text-muted-foreground`).

- [ ] **Step 1: Failing tests:** migration SQL adds `"skipped" BOOLEAN NOT NULL DEFAULT false`; `setItemSkipped` happy path records Activity with change `{field:"skipped", from:"No", to:"Yes"}` (match `refundable`'s format), refuses future date, undated, and a surprised viewer; `rescheduleItem` on a skipped Item clears it; duplicate clears, fork keeps; MCP `update_thing_to_do` with `skipped:true` on a future item returns the refusal; share lately/right-now omit a skipped Item that day-by-day still shows struck through.
- [ ] **Step 2: Fail. Step 3: Implement; `npx prisma generate`. Step 4: Pass; task-done check. Commit** `feat(items): an Item on a day that has come can be Skipped`.

### Task 10: "Didn't do it" on the phone

`Resolves-Feedback: cmxgcsgyj000008l5z15n9vyh`

**Files:** `components/trip/details-sheet.tsx` (footer `data-row="edit"` :201-207); `components/trip/day-entry-link.tsx:45-114`; `components/trip/timeline.tsx` (`DayItemBody` :645, title ~:670); `components/trip/unschedule-item-button.tsx` (extract its persist/undo into a hook); item view types that feed the Timeline (`lib/day-view-model.ts`, `lib/travelling-home-loader.ts`, `lib/plan-entity-views.ts:150`) to carry `skipped` and the Stop's remaining days. Tests alongside.

**Interfaces:**
- Consumes `setItemSkipped`, `unscheduleItem`, `rescheduleItem`, `scheduleItem`.
- Produces `useUnscheduleItem()` in `components/trip/use-unschedule-item.ts` (the exact persist/undo `UnscheduleItemButton` has now; the button then uses it — behaviour unchanged, its tests still pass).
- `DetailsSheet` new optional prop `didntDo?: { itemId: string; skipped: boolean; laterDays: { iso: string; label: string }[] }`.

Behaviour:
- `DayEntryLink` passes `didntDo` only for an Item with a `date` ≤ today, not `surprise?.youAreSurprised`, when the editor allows edits. `laterDays` = the owning Stop's days after the Item's date and ≥ today, labelled like the Day strip ("Thu 10 Dec").
- Footer, beside Edit: when not skipped, a `Didn't do it` button opens a small choice (same sheet/menu primitive the app uses for choices elsewhere): `Skipped`, `Not today` → which shows `Back to things to do` plus one button per `laterDays`. When skipped, the button reads `Un-skip`.
- Skipped / Un-skip: `setItemSkipped` via `useUndoableAction` with `toastWithUndo` ("Skipped" / "Un-skipped"), optimistic.
- Back to things to do → `useUnscheduleItem` (a placed Wishlist copy is removed and its idea stays on the Wishlist — existing behaviour, keep it). A later day → `rescheduleItem` with Undo back to the original date.
- `DayItemBody`: a skipped Item's title is `line-through text-muted-foreground`, plus visually-hidden ` (skipped)`.

- [ ] **Step 1: Failing tests:** sheet shows `Didn't do it` for today's item, not for tomorrow's, not for a surprised Traveller; Skipped calls `setItemSkipped(id, true)` and the toast's Undo calls it with false; Not today lists Back to things to do + later days only; picking a day calls `rescheduleItem(id, iso)`; a skipped item shows `Un-skip`; Timeline renders a skipped title struck through with the sr text; `UnscheduleItemButton` tests unchanged and green.
- [ ] **Step 2: Fail. Step 3: Implement. Step 4: Pass; task-done check. Commit** `feat(day): Didn't do it — skip a thing or move it off today`.

---

## Branch finish (main session)

`npm test` + `npm run build` + `npm run test:integration` if the local DB is up.

Day-heading real-layout check (moved out of Task 1 so it never runs against other agents' half-written files): after all waves land, from a scratch `git worktree add` (or the finished tree with nothing in flight), `npm run dev` with Maps/Anthropic keys blanked, then a throwaway Playwright **WebKit** script with `devices["iPhone 14"]`: open a Day view, scroll the body scroller to 40% of a panel, read `document.documentElement.scrollWidth`. Precondition: with the Task 1 classes temporarily removed it must exceed the viewport width (else the diagnosis is unconfirmed — report it); with them it equals the viewport width. Also screenshot at `md` to see whether WebKit honours `overflow-clip-margin` by the arrows.

Deploy: both migrations are additive (`Item.skipped` defaulted; `SnackVerdict.score` loses NOT NULL, which old code never meets until new code writes a null) and run via `prisma migrate deploy` in the production Vercel build (`vercel.json`). No manual step.

Screenshots of the share strip, per-person snack tiles, Didn't have it picker, Didn't do it sheet and the files group at phone width for Cam before merge.
