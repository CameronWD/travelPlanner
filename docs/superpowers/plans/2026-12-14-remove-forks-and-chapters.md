# Remove Forks and Chapters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete Forks, then Chapters, from TEEPEE: UI, actions, reads, MCP, schema, tests and docs, with no change to what any existing Trip shows.

**Architecture:** A removal, worked from the outside in so `tsc` stays green after every task: surfaces first, then props, then action parameters, then read filters, then the Prisma schema, where the compiler proves nothing is left. Each stage's code branch carries a migration that deletes rows only; a second branch per stage carries the migration that drops tables and columns and is held back.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 7 on Postgres, Vitest, Playwright (layout audit), MCP SDK.

**Spec:** `docs/specs/2026-12-14-remove-forks-and-chapters.md`

## Global Constraints

- **Branches.** Stage 1: `chore/remove-forks` (from `main`), then `chore/remove-forks-drop-columns` (from it). Stage 2: `chore/remove-chapters` (from `chore/remove-forks`), then `chore/remove-chapters-drop-columns` (from it). Never commit to `main`, never push, never merge, never deploy.
- **Production is off limits.** Never run `npm run db:seed*`, `feedback:*`, `usage:report`, or any script that imports `scripts/load-env.ts`: it forces `.env.production.local` over the shell's environment. Every `prisma` CLI command is prefixed with `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip`. Never run `prisma migrate dev` or `prisma db push`; migrations are written by hand and applied with `prisma migrate deploy`.
- **Read `node_modules/next/dist/docs/` before touching a route, layout or page convention.** This Next.js differs from older versions.
- **`tsc` stays green after every task.** Where a callee that a later task owns still requires a `forkId` (or Chapter) argument, pass `null` (or `[]` / `false`) literally and leave it for that task. Do not make a parameter optional as a stepping stone.
- **Delete, do not hide.** No feature flag, no dead parameter, no `_unused` name, no "removed" comment. Delete tests whose subject is the removed feature; update tests that only carried `forkId: null`, `chapterId`, `chapters: []` or `chaptersEnabled` as fixture noise.
- **Behaviour of everything else is unchanged.** If removing a filter or parameter would change what a query returns for a Trip with no Forks and no Chapters, stop and report it.
- **Keep the Activity vocabulary.** `"FORK"` and `"CHAPTER"` stay in `ACTIVITY_ENTITY_TYPES` in `lib/activity.ts` with their labels ("what-if plan", and the existing Chapter label), because old Activity rows carry them. Add one comment there saying so.
- **Code style:** no new comments beyond that one, no docstrings, no defensive checks, no clean-up outside the removal.
- **Per-task verification:** `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and builds run once per branch (Tasks 8 and 15).
- **Commits:** one per task, on the stage's branch, message `chore(forks): …` or `chore(chapters): …`. No `Resolves-Feedback` trailer.

## Review Focus

1. **An old link with `?plan=<fork id>`** (a bookmark, or a page saved for offline) must open the Plan with no error. Pinned in Task 1.
2. **An Activity row whose entity type is `FORK` or `CHAPTER`** must still render with its label. The local database holds two `FORK` rows. Pinned in Task 6 and Task 13.
3. **Wishlist ideas and plan placements must not bleed into each other** once `forkId: null` leaves the queries: an idea has no Stop and no date; a placement has one or the other. Pinned in Task 4.
4. **Duplicating a Trip** must copy every Stop, Transport, Accommodation, Item and Cost exactly once. Pinned in Task 4 and Task 12.
5. **A rough Trip's Stops** (no dates) must keep their order once `chapterSortOrder` is gone: ordered by `sortOrder` alone, as a Trip with no Chapters is today. Pinned in Task 12.

---

# Stage 1: Forks — branch `chore/remove-forks`

### Task 0: Baseline captures

**Files:** none in the repo. Output: `<scratchpad>/captures/before/{real,demo}/`.

- [ ] **Step 1:** In the worktree at the `main` commit, start `next dev` with `GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT= ALLOW_DEV_LOGIN=true DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip`. Read the header of `scripts/layout-audit.ts` for its prerequisites and environment variables first.
- [ ] **Step 2:** Run the audit twice with `LAYOUT_AUDIT_SETS=deep LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440`: once with `LAYOUT_AUDIT_DEEP_TRIP="Christmas in Europe 2026"` and `LAYOUT_AUDIT_OUT=<scratchpad>/captures/before/real`, once with the default deep trip ("EU Christmas 2026") and `LAYOUT_AUDIT_OUT=<scratchpad>/captures/before/demo`.
- [ ] **Step 3:** Record, from the local database, per Trip, the count of rows with `"forkId" IS NULL` in `Stop`, `Transport`, `Accommodation`, `Item`, `Cost`, and the count of `Chapter` rows, into `<scratchpad>/captures/before/counts.txt` (`docker exec travelplanner-db-1 psql -U trip -d trip -c …`).
- [ ] **Step 4:** Stop the dev server (by its process id). Report the two output folders and the number of PNGs in each. Nothing to commit.

### Task 1: Fork surfaces and entry points

**Files:**
- Delete: `app/(app)/trips/[tripId]/compare/` (whole folder), `components/trip/compare-table.tsx`, `components/trip/fork-switcher.tsx`, `components/trip/fork-switcher-lazy.tsx`, `components/trip/promote-fork-dialog.tsx`, `components/trip/variant-banner.tsx`, `server/actions/forks.ts`, `lib/compare.ts`, `lib/fork-plan.ts`, `lib/fork-reads.ts`, `lib/what-if.ts`, and each one's tests.
- Modify: `lib/plan-scope.ts` (delete `WHAT_IF_PLANS_HIDDEN` re-export, `resolvePlan`, `firstSearchParam`), `lib/plan-reads.ts` (delete `resolvePlanParam`, `readFork`), every page under `app/(app)/trips/[tripId]/` and `app/(app)/globe/page.tsx` that reads `searchParams.plan` or calls `resolvePlanParam`, `app/(app)/trips/[tripId]/layout.tsx`, `components/trip/trip-header-trailing.tsx`, `components/trip/trip-header-frame.tsx`, `components/trip/trip-nav.tsx`, `components/ui/page-header.tsx`, `components/shell/app-paths.ts` (drop `"compare"` from `PAGE_HEADER_ROUTES`), `components/money/money-header.tsx`, `components/plan/plan-header-actions.tsx`, `components/trip/day-entry-link.tsx`, `components/navigation/use-app-router.ts` (comment only), `components/trip/settings/trip-details-form.tsx` and `app/(app)/trips/[tripId]/settings/page.tsx` (the what-if plans setting), `server/actions/trips.ts` (the `forksEnabled` write), `lib/server-action-exports.test.ts` (delete the `"forks.ts"` entry), `lib/mcp/vocab.ts` / `lib/mcp/prompts.ts` if they name the Compare screen.

**Interfaces:**
- Produces: no page reads `?plan`; every page passes `null` wherever a component or loader still takes a `forkId`. `forksEnabled` is no longer read or written by any page, component or action (the column and `readTripShell`'s field go in Task 6).

- [ ] **Step 1: Write the failing test.** In the Plan page's existing test file (`app/(app)/trips/[tripId]/plan/page.test.tsx`; create it beside the page only if none exists, following a sibling page test's mocks), add `it("opens the Plan when the address carries an old ?plan= value")`: render the page with `searchParams: Promise.resolve({ plan: "old-fork-id" })` and assert it renders the same Stops as with `searchParams: Promise.resolve({})`, and that no loader mock received `"old-fork-id"`.
- [ ] **Step 2:** Run `npx vitest run "app/(app)/trips/[tripId]/plan/page.test.tsx"`. Expected: the new test fails or passes only because of `WHAT_IF_PLANS_HIDDEN`; either way it must pass after Step 3 with that constant deleted.
- [ ] **Step 3:** Make the deletions and modifications above.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rnE "forks\"|fork-plan|fork-reads|lib/compare|what-if\"|resolvePlan|WHAT_IF" app components lib server --include='*.ts' --include='*.tsx'` prints nothing.
- [ ] **Step 5:** Commit `chore(forks): remove the Fork screens, actions and the ?plan= switch`.

### Task 2: Components stop carrying a fork id

**Files:** Modify every file under `components/` and `app/` that still mentions `forkId`, `PlanId` or `activeFork` (find them with `grep -rlE "forkId|PlanId|activeFork" components app --include='*.tsx' --include='*.ts'`), and their tests. As of the inventory: `components/booking-import/{booking-import-sheet,proposal-editor}.tsx`, `components/plan/{plan-add-sheet,plan-header-actions,stay-dialog,use-plan-editor}.ts(x)`, `components/plan/mobile/add-stop-sheet.tsx`, `components/trip/{accommodation-card,accommodation-form-dialog,accommodation-row,chapter-form-dialog,cost-editor,delete-stop-dialog,item-card,item-form-dialog,itinerary-manager,schedule-item-dialog,stop-form-dialog,transport-card,transport-form-dialog,wishlist-board,wishlist-idea-sheet}.tsx`, the pages under `app/(app)/trips/[tripId]/`, `app/share/[token]/{page,opengraph-image}.tsx`.

**Interfaces:**
- Consumes: Task 1 (pages pass `null`).
- Produces: no component has a `forkId` prop; components call actions without a fork argument (the actions' parameter is still optional until Task 3).

- [ ] **Step 1:** Remove the prop from each component's props type, its destructuring, its JSX call sites and every action call's fork argument. Remove any branch that only ran for a non-null fork id (for example a "you are editing a what-if plan" line), keeping the real-plan branch.
- [ ] **Step 2:** Update component tests: drop `forkId` from rendered props; delete tests whose subject is a Fork.
- [ ] **Step 3:** Run the per-task verification. Expected: green; the grep above prints nothing under `components/` and `app/`.
- [ ] **Step 4:** Commit `chore(forks): components no longer carry a fork id`.

### Task 3: Actions and guards stop taking a fork id

**Files:** Modify `server/actions/{accommodation,ai,booking-import,chapters,costs,day-titles,drive-time,item-photo,items,notes,reminders,reviews,search,stop-flow,stops,surprise,transport,trip-window,trips,votes}.ts`, `lib/activity-guard.ts`, `lib/activity-record.ts`, `lib/guards.ts`, `lib/surprise-stamp.ts`, `lib/booking-import/{confirm,load-context}.ts`, and their tests.

**Interfaces:**
- Consumes: Task 2 (no caller passes a fork).
- Produces: no exported action has a `forkId` parameter. `recordPlanActivity` and `recordUpdate` in `lib/activity-guard.ts` lose their `forkId` parameter and always record (keep the file and both names; only the parameter and its early return go). `requireRowAccess`/`ROW_SELECT` in `lib/guards.ts` no longer select or return `forkId`. `requirePlanAccess` keeps its name and loses any fork argument.

- [ ] **Step 1:** In `lib/activity-guard.test.ts`, delete the "a Fork edit records nothing" cases and keep the "records on the Plan" cases, rewritten to the new signatures.
- [ ] **Step 2:** Remove the parameter from every action signature and body, and from the guards. In writes, stop setting `forkId`. In reads inside actions, drop `forkId` from `where` (Task 4 covers `lib/` reads).
- [ ] **Step 3:** Update `lib/server-action-exports.test.ts` only if an export name changed (none should).
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rnE "forkId|PlanId" server/actions lib/guards.ts lib/activity-guard.ts lib/booking-import` prints nothing.
- [ ] **Step 5:** Commit `chore(forks): actions and guards no longer take a fork id`.

### Task 4: Reads and loaders stop filtering by fork

**Files:** Modify every remaining file under `lib/` (outside `lib/mcp/` and `lib/demo/`) that mentions `forkId`, `PlanId`, `planScope` or `REAL_PLAN` (`grep -rlE "forkId|PlanId|planScope|REAL_PLAN" lib --include='*.ts' | grep -v -e '^lib/mcp/' -e '^lib/demo/'`), plus `lib/plan-scope.ts`, `lib/duplicate-trip.ts`, `scripts/preview-trip.ts`, and their tests.

**Interfaces:**
- Consumes: Tasks 1–3 (callers pass `null` or nothing).
- Produces: no loader has a plan/fork parameter. `lib/plan-scope.ts` exports exactly `PLAN_PLACEMENT_WHERE`, `WISHLIST_IDEA_WHERE`, `THINGS_TO_DO_WHERE`, `isPlanPlacement` (the `PlanId` type, `REAL_PLAN` and `planScope` are deleted). `lib/revalidate.ts` keeps `revalidateTrip` and drops any Compare path.

- [ ] **Step 1: Keep the pins.** Before editing, find the existing tests that pin Wishlist ideas against plan placements (`lib/plan-scope.test.ts` and the wishlist/plan read tests) and the `lib/duplicate-trip` test that counts copied rows. They must survive this task with their assertions intact; only fixture `forkId` fields change. If `lib/duplicate-trip`'s test does not assert that each of Stop, Transport, Accommodation, Item and Cost is copied exactly once, add that assertion.
- [ ] **Step 2:** Remove the parameters and the `forkId` filters. Callers updated in the same commit drop their `null` arguments.
- [ ] **Step 3:** Run the per-task verification. Expected: green; the grep above prints nothing.
- [ ] **Step 4:** Commit `chore(forks): reads no longer filter by fork`.

### Task 5: The MCP loses its real-plan guard

**Files:** Delete `lib/mcp/real-plan.ts` and its test. Modify `lib/mcp/reads/{attachment-content,attachments,costs,day,entities,lists,owners,plan-shapes,stop-changes,trip-plan}.ts`, `lib/mcp/tools/{bookings-write,lists-write,make-it-fit,plan-write,reads,trips-read,trips-stops-write}.ts`, `lib/mcp/vocab.ts`, `lib/mcp/prompts.ts`, `docs/connect-claude.md` if it mentions what-if plans, and their tests (including `test/integration/mcp.test.ts`).

**Interfaces:**
- Produces: no MCP tool or read mentions a Fork; `requireRealPlanRow`/`requireRealPlanRows` are gone and each former call site relies on the access guard it already calls. Tool names and input schemas are unchanged in this task.

- [ ] **Step 1:** Delete tests named for "refuses a row on a what-if plan"; keep each tool's access-refusal tests.
- [ ] **Step 2:** Make the removals. Where `requireRealPlanRow` was the only thing loading a row's `tripId` for the access check, replace it with the `requireRowAccess` call the app's own action uses for that kind.
- [ ] **Step 3:** Run the per-task verification. Expected: green; `grep -rniE "fork|real.?plan" lib/mcp` prints nothing.
- [ ] **Step 4:** Commit `chore(forks): the MCP no longer knows about Forks`.

### Task 6: Schema, row-deleting migration, fixtures

**Files:**
- Modify: `prisma/schema.prisma` (delete `model Fork`, the `forkId` field, `fork` relation and fork indexes on `Stop`, `Chapter`, `Transport`, `Accommodation`, `Item`, `Cost`; replace `@@index([tripId, forkId, sortOrder])` with `@@index([tripId, sortOrder])` on `Stop`, `Transport`, `Item`; delete `Trip.forksEnabled`, `Trip.forks`, `User`'s `"ForkCreatedBy"` relation), `lib/trip-shell-reads.ts`, `lib/trip-phase.ts`, `lib/plan-reads.ts`, `lib/travel-times/refresh.ts`, `server/actions/{costs,notes,surprise}.ts` (remaining `forksEnabled` reads), `lib/demo/{types,eu-trip}.ts` and whatever persists the demo Trip, `test/builders/{index,plan-rows}.ts`, `test/helpers/surprise-visibility.ts`, `lib/activity.ts` (the one comment), `app/landing/` is not touched (its "fork" is a card's name, not the feature).
- Create: `prisma/migrations/20261215120000_delete_fork_rows/migration.sql`:

```sql
-- Forks are removed (ADR 0085). Deleting a Fork cascades to its Stops,
-- Transport, Accommodation, Items, Costs and Chapters. The tables and
-- columns are dropped by a later migration, after this code is live.
DELETE FROM "Fork";
```

**Interfaces:**
- Produces: the Prisma client has no `fork`, `forkId` or `forksEnabled`; the database still has them. The new composite indexes are NOT created by this migration (they arrive with the column drop in Task 9).

- [ ] **Step 1: Write the failing test.** In `lib/activity.test.ts` add `it("still labels an old Activity entry about a what-if plan")`: assert the label helper for entity type `"FORK"` returns `"what-if plan"` and that `ACTIVITY_ENTITY_TYPES` includes `"FORK"`.
- [ ] **Step 2:** Run it. Expected: PASS already; it is a pin against this task deleting the label.
- [ ] **Step 3:** Edit the schema, run `npx prisma generate`, then fix every `tsc` error by deletion. Any error outside the files listed means an earlier task missed a reference: fix it here.
- [ ] **Step 4:** Apply the migration locally with the prefixed `npx prisma migrate deploy`. Then re-run Task 0 Step 3's counts query without the `"forkId" IS NULL` condition, into `<scratchpad>/captures/after-forks/counts.txt`; every per-Trip count must equal its `before` value.
- [ ] **Step 5:** Run the per-task verification, plus `npx prisma validate` and `grep -rnE "forkId|forksEnabled" app components lib server prisma/schema.prisma test scripts --include='*.ts' --include='*.tsx' --include='*.prisma'`. Expected: green; the grep prints nothing.
- [ ] **Step 6:** Commit `chore(forks): the schema forgets Forks; a migration deletes their rows`.

### Task 7: Decision record, glossary, Help

**Files:**
- Create: `docs/adr/0085-forks-and-chapters-are-removed-a-feature-must-be-worth-building-twice.md`.
- Modify: `docs/adr/0020-forks-as-nullable-discriminator-on-plan-entities.md` (add, directly under the title, `> **Superseded by ADR 0085 (2026-12-14).** Forks are removed.`), `CONTEXT.md`, `components/trip/help-guide.tsx`, `lib/help-guide.ts`, `components/trip/help-legend.tsx`, `docs/ai-features.md` / `docs/modelling-a-new-trip.md` / `docs/connect-claude.md` where they instruct a reader to use a what-if plan.

- [ ] **Step 1:** Write ADR 0085 in the house format (`# 0085 — …`, `## Status`, `## Context`, `## Decision`, `## Alternatives`, `## Consequences`). Status: `Accepted (2026-12-14). Supersedes ADRs 0008, 0020, 0021, 0034, 0035 and 0036.` It must state: the production counts from the spec; that every Traveller feature will exist on the site and in a Swift app, so the test for keeping a feature is "worth building twice and keeping in step"; that Forks and Chapters fail it; the two-deploy database shape and why (migrations run before the new code serves); that old Activity entries keep their `FORK` and `CHAPTER` labels; and, under Alternatives, "switch them off and keep the code" (rejected: the fork id and Chapter logic stay in every planning action and would still have to be carried into the API). Under Consequences: to try a different arrangement a Traveller duplicates the Trip.
- [ ] **Step 2:** `CONTEXT.md`: delete the **Fork**, **Promote** and **Compare** entries; rewrite **Plan** so a Trip has exactly one; replace "real plan" with "the Plan" (or "Plan") everywhere; remove Fork clauses from other entries (**Owner** lists "a Fork promoted"; **Chapter**, **Review**, **Flag** and others mention Forks). Glossary only: no implementation detail.
- [ ] **Step 3:** Remove Help copy about what-if plans and Compare, and any link to the Compare screen.
- [ ] **Step 4:** Run the per-task verification on the changed source files. Expected: green; `grep -niE "\bforks?\b|what-if|real plan" CONTEXT.md components/trip/help-guide.tsx lib/help-guide.ts` prints nothing.
- [ ] **Step 5:** Commit `docs(forks): ADR 0085, glossary and Help without Forks`.

### Task 8: Stage 1 branch verification and captures

- [ ] **Step 1:** `npm test`. Expected: all pass. (If the count of test files is in the thousands, stale worktrees under `.claude/worktrees` are being picked up: run `npx vitest run -c .vitest.gates.config.ts` from the main checkout's copy of that untracked config instead, and say so.)
- [ ] **Step 2:** `npm run build:local`. Expected: builds.
- [ ] **Step 3:** `npm run test:integration`. Expected: all pass.
- [ ] **Step 4:** Repeat Task 0 Steps 1–2 on this branch into `<scratchpad>/captures/after-forks/{real,demo}`.
- [ ] **Step 5:** Compare every PNG in `after-forks` with its `before` namesake (same relative path). Write `<scratchpad>/captures/after-forks/diff.md` listing: files identical by pixel, files that differ (with the differing region's bounding box), files present on one side only. Expected: `real` has no differences except content that depends on the clock; `demo` differs only where the Fork switcher or what-if setting was drawn, if anywhere. For each differing file, produce a side-by-side PNG.
- [ ] **Step 6:** Report the three command results, the diff summary and the side-by-side paths. Do not merge.

### Task 9: The Fork column drop — branch `chore/remove-forks-drop-columns`

**Files:** Create `prisma/migrations/20261222120000_drop_fork_columns/migration.sql`.

- [ ] **Step 1:** Branch from `chore/remove-forks`. Write the migration: for each of `Stop`, `Transport`, `Accommodation`, `Item`, `Cost`, `Chapter`: `ALTER TABLE IF EXISTS "<T>" DROP COLUMN IF EXISTS "forkId";` (this drops the column's indexes and foreign key with it); `ALTER TABLE "Trip" DROP COLUMN IF EXISTS "forksEnabled";` `DROP TABLE IF EXISTS "Fork";` then `CREATE INDEX IF NOT EXISTS` for the three `(tripId, sortOrder)` indexes using the names Prisma would generate (`Stop_tripId_sortOrder_idx`, `Transport_tripId_sortOrder_idx`, `Item_tripId_sortOrder_idx`). `IF EXISTS` on `Chapter` matters: the Chapter drop may ship first.
- [ ] **Step 2:** Prove the migrations and the schema agree on a throwaway database, leaving the shared local one alone: `docker exec travelplanner-db-1 createdb -U trip trip_dropcheck`, then `prisma migrate deploy` with both URLs pointing at `…/trip_dropcheck`, then `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` with the same URLs (check `npx prisma migrate diff --help` for this Prisma version's flag names). Expected: exit 0, empty diff. Then `docker exec travelplanner-db-1 dropdb -U trip trip_dropcheck`.
- [ ] **Step 3:** Commit `chore(forks): drop the Fork table and columns`. Report that this branch must not merge until `chore/remove-forks` has been live on main for a few quiet days.

---

# Stage 2: Chapters — branch `chore/remove-chapters` (from `chore/remove-forks`)

### Task 10: Chapter surfaces, actions and MCP tools

**Files:**
- Delete: `server/actions/chapters.ts`, `components/trip/{chapters-manager,chapter-form-dialog,chapter-chip}.tsx`, `components/trip/settings/chapters-switch.tsx`, `components/plan/chapter-divider.tsx`, `lib/chapter-suggest.ts`, `lib/suggest-toast.ts`, `lib/validations/chapter.ts`, and each one's tests.
- Modify: `app/(app)/trips/[tripId]/{plan,settings,summary}/page.tsx`, `components/plan/{plan-body,plan-dnd,plan-editor-state,plan-header-actions,plan-add-sheet,jump-list,stop-actions,types,use-plan-editor}.ts(x)`, `components/plan/mobile/add-stop-sheet.tsx`, `components/trip/{itinerary-manager,stop-form-dialog}.tsx`, `server/actions/{stops,stop-flow,trips}.ts` (the `chaptersEnabled` write, `chapterId`/`chapterSortOrder` writes), `lib/validations/stop.ts`, `lib/stop-patch.ts`, `lib/mcp/tools/{plan-write,trips-stops-write,reads}.ts`, `lib/mcp/vocab.ts`, `lib/mcp/prompts.ts`, `lib/server-action-exports.test.ts` (delete the `"chapters.ts"` entry), `scripts/layout-audit/overlays.ts` (recipes that open the Chapter form or manager).

**Interfaces:**
- Produces: no screen, action or MCP tool creates, edits, reorders, assigns or suggests a Chapter. The MCP no longer registers `add_chapter`, `update_chapter`, `assign_stop_to_chapter`. Components that still receive `chapters`/`chaptersEnabled` from a loader ignore nothing: pages pass `[]`/`false` literally until Task 11 removes the props.

- [ ] **Step 1: Write the failing test.** In the MCP server's tool-list test (`lib/mcp/server.test.ts` or wherever the registered names are asserted; `test/integration/mcp.test.ts` if only there), assert the registered tool names do not include `add_chapter`, `update_chapter` or `assign_stop_to_chapter`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Make the deletions and modifications. The Plan editor renders one flat list of Stops with no dividers and no Chapter drop targets.
- [ ] **Step 4:** Run the per-task verification. Expected: green.
- [ ] **Step 5:** Commit `chore(chapters): remove the Chapter screens, actions and MCP tools`.

### Task 11: Trip home, Money, Summary and the map stop grouping by Chapter

**Files:** Modify `app/(app)/trips/[tripId]/{(home),budget,summary}/page.tsx`, `components/trip/home/{phase-past,phase-planning,phase-sketching,phase-travelling}.tsx`, `components/trip/home/desktop/{countdown-tile,home-header,route-map-tile}.tsx`, `components/money/{breakdown-card,breakdown-switch}.tsx`, `components/trip/route-map.tsx`, `lib/money/{breakdown,budget,budget-loader}.ts`, `lib/{day-reads,day-view-loader,day-view-model,desktop-home-loader,home-next-steps-loader,home-stats,next-steps,next-steps-builder,past-home-loader,travelling-home-loader,route-map,feedback/view}.ts`, `lib/map/{pins,palette}.ts`, `lib/{hues,stop-colours}.ts` (comments that explain a hue by reference to Chapters), and their tests.

**Interfaces:**
- Consumes: Task 10.
- Produces: no component has a `chapters` or `chaptersEnabled` prop. Money's breakdown offers every grouping it had except by Chapter; if only one grouping is left, the switch (`breakdown-switch.tsx`) is deleted and the card shows that grouping. Map pins and route lines take the colour they take today on a Trip with no Chapters. `homeStats` and the home header's meta line lose their Chapter count.

- [ ] **Step 1:** For each changed module with a test, delete the "with Chapters" cases and keep the "no Chapters" cases; their expected values must not change. That is the pin: a Trip with Chapters off renders exactly as before.
- [ ] **Step 2:** Make the removals.
- [ ] **Step 3:** Run the per-task verification. Expected: green; `grep -rlE "[Cc]hapter" components app --include='*.tsx' --include='*.ts'` lists only `app/privacy/page.tsx` and Help files (Task 13).
- [ ] **Step 4:** Commit `chore(chapters): home, Money, Summary and the map no longer group by Chapter`.

### Task 12: Reads, ordering, schema and the row-deleting migration

**Files:**
- Delete: `lib/chapters.ts`, `lib/chapter-span.ts`, `lib/chapter-colours.ts`, and their tests.
- Modify: `prisma/schema.prisma` (delete `model Chapter`, `Trip.chaptersEnabled`, `Trip.chapters`, `Stop.chapterId`, `Stop.chapterSortOrder`, `Stop.chapter`, `@@index([chapterId])`), `lib/{plan-reads,sketch-reads,reorder,duplicate-trip,guards,trip-shell-reads,revalidate}.ts`, `lib/new-trip/rough-stops.ts`, `lib/mcp/reads/{entities,plan-shapes,stop-changes,trip-plan}.ts`, `lib/demo/{types,eu-trip,alpine-trip,phase-trips}.ts`, `lib/real-trip/christmas-europe-2026.ts`, `prisma/real/persist.ts` if it writes Chapters, `test/builders/{index,plan-rows}.ts`, `test/fixtures/review/sample-plan.ts`, `scripts/preview-trip.ts`, `lib/activity.ts` (the comment from the Global Constraints now names both), and their tests.
- Create: `prisma/migrations/20261216120000_delete_chapter_rows/migration.sql`:

```sql
-- Chapters are removed (ADR 0085). The table and columns are dropped by a
-- later migration, after this code is live.
UPDATE "Stop" SET "chapterId" = NULL WHERE "chapterId" IS NOT NULL;
DELETE FROM "Chapter";
UPDATE "Trip" SET "chaptersEnabled" = false WHERE "chaptersEnabled";
```

**Interfaces:**
- Produces: the Prisma client has no `chapter`, `chapterId`, `chapterSortOrder` or `chaptersEnabled`. Rough Stops are ordered by `sortOrder` alone. The MCP's Trip plan and Stop shapes have no Chapter fields.

- [ ] **Step 1: Write the failing tests.** (a) In `lib/sketch-reads.test.ts` (or the test of whichever module orders rough Stops), `it("orders rough Stops by sortOrder alone")`: three dateless Stops with `sortOrder` 2, 0, 1 come back as 0, 1, 2. (b) In `lib/activity.test.ts`, `it("still labels an old Activity entry about a Chapter")`, asserting `"CHAPTER"` is in `ACTIVITY_ENTITY_TYPES` and has the label it has today. (c) In `lib/duplicate-trip`'s test, keep the exactly-once assertions from Task 4.
- [ ] **Step 2:** Run them. Expected: (a) fails if ordering still consults `chapterSortOrder`; (b) and (c) pass as pins.
- [ ] **Step 3:** Edit the schema, run `npx prisma generate`, fix every `tsc` error by deletion.
- [ ] **Step 4:** Before applying the migration, record each local Trip's Stop ids in Plan order (`ORDER BY "sortOrder"` for the real rows) to `<scratchpad>/captures/after-chapters/stop-order-before.txt`. Apply the migration with the prefixed `npx prisma migrate deploy`.
- [ ] **Step 5:** Run the per-task verification, `npx prisma validate`, and `grep -rnE "[Cc]hapter" app components lib server prisma/schema.prisma test scripts --include='*.ts' --include='*.tsx' --include='*.prisma'`. Expected: green; the grep shows only `lib/activity.ts` (entity type, label, comment), Help files and `app/privacy/page.tsx`.
- [ ] **Step 6:** Commit `chore(chapters): the schema forgets Chapters; a migration deletes their rows`.

### Task 13: Docs, Help, privacy copy, Release note

**Files:** Modify `docs/adr/{0008,0021,0034,0035,0036}-*.md` (add under each title `> **Superseded by ADR 0085 (2026-12-14).** Chapters are removed.`), `CONTEXT.md`, `components/trip/help-guide.tsx`, `lib/help-guide.ts`, `components/trip/help-legend.tsx`, `app/privacy/page.tsx` (line 123's list becomes "transport, accommodation or cost"), `docs/modelling-a-new-trip.md` and `docs/connect-claude.md` where they tell a reader to use Chapters, `lib/release-notes.ts`.

- [ ] **Step 1:** Add at the top of `RELEASE_NOTES`: `{ publishedAt: "2026-12-15T12:00:00Z", text: "Chapters are gone: a trip now reads as one plan, start to finish." }`. If a newer note already sits above that instant, use an instant one minute after the newest.
- [ ] **Step 2:** `CONTEXT.md`: delete the **Chapter** entry (and any "chapters toggle" entry); remove Chapter clauses from other entries (the per-Chapter roll-ups of Itinerary, Budget and Summary).
- [ ] **Step 3:** Remove Help and legend copy about Chapters.
- [ ] **Step 4:** Run the per-task verification (`lib/release-notes.test.ts` included). Expected: green; `grep -niE "chapter" CONTEXT.md components/trip/help-guide.tsx lib/help-guide.ts components/trip/help-legend.tsx app/privacy/page.tsx` prints nothing.
- [ ] **Step 5:** Commit `docs(chapters): glossary, Help, privacy copy and a Release note without Chapters`.

### Task 14: Stage 2 branch verification and captures

- [ ] **Step 1:** `npm test`, `npm run build:local`, `npm run test:integration`. Expected: all pass (same note as Task 8 Step 1).
- [ ] **Step 2:** Captures into `<scratchpad>/captures/after-chapters/{real,demo}` as in Task 0, and the same comparison as Task 8 Step 5, against `after-forks`. Expected: `real` unchanged; `demo` differs only where Chapter bands, dividers, chips, counts and the by-Chapter breakdown were drawn, and its Stops appear in the order recorded in `stop-order-before.txt`.
- [ ] **Step 3:** Report results, the diff summary and side-by-side paths. Do not merge.

### Task 15: The Chapter column drop — branch `chore/remove-chapters-drop-columns`

**Files:** Create `prisma/migrations/20261223120000_drop_chapter_columns/migration.sql`.

- [ ] **Step 1:** Branch from `chore/remove-chapters`. Write: `ALTER TABLE "Stop" DROP COLUMN IF EXISTS "chapterId", DROP COLUMN IF EXISTS "chapterSortOrder";` `ALTER TABLE "Trip" DROP COLUMN IF EXISTS "chaptersEnabled";` `DROP TABLE IF EXISTS "Chapter";`
- [ ] **Step 2:** Repeat Task 9 Step 2 on this branch. Task 9's migration is not on this branch, so the expected diff is not empty: it must list only the Fork table, the `forkId` columns, `Trip.forksEnabled` and the three `(tripId, sortOrder)` indexes that Task 9's migration handles, and nothing about Chapters.
- [ ] **Step 3:** Commit `chore(chapters): drop the Chapter table and columns`. Report that this branch must not merge until `chore/remove-chapters` has been live on main for a few quiet days.
