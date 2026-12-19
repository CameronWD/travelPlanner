# Second Round of Cuts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete Print, Search, What's around, Summary, "suggest activities", Reviews and Booking import from TEEPEE, slim the Weather card to one size, and put every Flag behind "See all" in Travelling Next steps, with no other change to what a Trip shows.

**Architecture:** A removal in three stacked branches, each worked from the outside in so `tsc` stays green after every task: entry points and screens first, then the actions and libraries only they used, then the MCP, then the Prisma schema, where the compiler proves nothing is left. No migration is written on the code branches: the database keeps every table, column and row. Two held branches carry the migrations that drop them. One small build (Task 6) comes before Summary is deleted so no Flag is ever unreachable.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 7 on Postgres, Vitest, Playwright (layout audit), MCP SDK.

**Spec:** `docs/specs/2026-12-19-second-round-of-cuts.md`. Precedent: `docs/superpowers/plans/2026-12-14-remove-forks-and-chapters.md`, ADR 0085.

## Global Constraints

- **Branches.** Stage 1: `chore/cut-leaves` (from `main`), then `chore/cut-leaves-drop-columns` (from it). Stage 2: `chore/cut-summary` (from `chore/cut-leaves`). Stage 3: `chore/cut-ai` (from `chore/cut-summary`), then `chore/cut-ai-drop-columns` (from it). Never commit to `main`, never push, never merge, never deploy.
- **Production is off limits.** Never run `npm run db:seed*`, `feedback:*`, `usage:report`, or any script that imports `scripts/load-env.ts`: it forces `.env.production.local` over the shell's environment. Every `prisma` CLI command is prefixed with `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip`. Never run `prisma migrate dev` or `prisma db push`.
- **You are not a session.** Do not run the session-start steps in `CLAUDE.md`. Do not stash, checkout another branch, reset or amend. Commit only the paths your task changed.
- **Read `node_modules/next/dist/docs/` before touching a route, layout or page convention.** This Next.js differs from older versions.
- **`tsc` stays green after every task.** Where something a later task owns still needs a value, pass `null`, `[]` or `false` literally and leave it for that task. Do not make a parameter optional as a stepping stone.
- **Delete, do not hide.** No feature flag, no dead parameter, no `_unused` name, no "removed" comment.
- **Tests.** Before deleting a test file, read its `describe`/`it` names. Delete it only if every case is about the removed feature. A case about something that stays (a form's ordinary save, Duplicate Trip, the budget, a PDF read) is kept, moved to the test file of the thing it covers if its own file goes. Say in the report which cases you kept and where.
- **Behaviour of everything else is unchanged.** If a deletion would change what any remaining screen, action or MCP tool does, stop and report it.
- **Usage names stay.** `lib/usage/lists.ts`, `lib/usage/labels.ts` and `lib/usage/screens.ts` keep `print`, `summary`, `reviews`, `search-opened`, `booking-import-started`, `review-started`, `weather-detail-opened` and `REVIEW_KINDS`, because stored records carry them. `lib/feedback/context.ts` keeps its labels for removed pages for the same reason. Only the code that *records* them goes.
- **No migration on a code branch.** `schema.prisma` loses models and fields; the database keeps them. After a schema edit run `npx prisma generate` and `npx prisma validate`.
- **Similar names that stay.** Day ideas and Wishlist-near-the-day (`lib/nearby.ts`, `components/trip/nearby-wishlist.tsx`, `components/trip/day-ideas.tsx`, `components/plan/ideas-box.tsx`), place typeahead (`components/places/*`), the Files filter, Booking confirmation (`lib/booking-confirmation.ts`), Snack Verdicts, the Feedback "Needs review" status, the Help page's own print stylesheet, the MCP prompts `review-plan`, `plan-day`, `check-day`, `pack-for`.
- **Code style:** no new comments, no docstrings, no defensive checks, no clean-up outside the removal.
- **Per-task verification:** `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and builds run once per branch (Tasks 5, 8, 15).
- **Commits:** one per task, on the stage's branch, message `chore(cuts): …` (Task 6: `feat(next-steps): …`). No `Resolves-Feedback` trailer.

## Review Focus

1. **A stored Usage record named for a removed screen or action** (`print`, `summary`, `reviews`, `search-opened`, `booking-import-started`, `review-started`, `weather-detail-opened`) must still render with its label on Admin → Usage. Pinned in Task 1.
2. **A Travelling Trip whose only Flags are info-level and undated** (a missing connection between Stops): the Next steps card must still show, with "See all", and the count must not include them. Pinned in Task 6.
3. **Deleting a Trip that has `Review`, `Finding` and `AiUsage` rows in the database** after the schema forgets those tables must succeed and leave no `Review` or `Finding` row for it. Pinned in Task 14.
4. **Adding and editing through the Stop, Accommodation, Transport and Item forms** must send exactly what it sends today once Proposal mode is out, including the Booking state and cost fields. Pinned in Task 12.
5. **A stored `OperatorNotice` whose key is `booking-import-key`** must not break the Admin page once nothing knows that key. Pinned in Task 12.

---

# Stage 1: Leaves — branch `chore/cut-leaves`

### Task 0: Baseline captures

**Files:** none in the repo. Output: `<scratchpad>/captures/before/{real,demo}/` and `<scratchpad>/captures/before/forms/`.

- [ ] **Step 1:** At the `main` commit, start `next dev -p 3100` with `GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT= ALLOW_DEV_LOGIN=true DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip`. Read the header of `scripts/layout-audit.ts` for its prerequisites first.
- [ ] **Step 2:** Run the audit twice with `LAYOUT_AUDIT_SETS=deep LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440`: once with `LAYOUT_AUDIT_DEEP_TRIP="Christmas in Europe 2026"` into `before/real`, once with the default deep trip ("EU Christmas 2026") into `before/demo`.
- [ ] **Step 3:** With Playwright (maps and AI hosts blocked; sign in with "Sign in" then "Continue as You"), on the demo Trip's Plan page capture the add and the edit dialog of each of Stop, Accommodation, Transport and Item at 402px and 1440px wide into `before/forms/<kind>-<add|edit>-<width>.png` (16 files).
- [ ] **Step 4:** Stop the dev server by its process id. Report the folders and PNG counts. Nothing to commit.

### Task 1: Print

**Files:**
- Delete: `app/(app)/trips/[tripId]/print/` (whole folder).
- Modify: `lib/revalidate.ts` and `lib/revalidate.test.ts` (the `/print` path), `scripts/layout-audit/config.ts` and `scripts/layout-audit/config.test.ts` (the "print" capture set), `scripts/contrast-audit.ts`, `app/(app)/trips/[tripId]/layout.tsx` and `layout.test.tsx` (the hook the print page used to hide the trip header: delete it only if the print page was its sole user), `docs/modelling-a-new-trip.md`, `docs/mobile-pwa-checklist.md`, `docs/DEPLOY.md` (the line saying a Print view uses the Static Maps quota), comments in `lib/plan-reads.ts` and `lib/money/budget.ts` that name Print.
- Test: `lib/usage/labels.test.ts` (create beside `labels.ts` if absent).

**Interfaces:**
- Produces: `/trips/<trip>/print` is not a route. The shell's `print:` classes and `HELP_PRINT_STYLE` are untouched.

- [ ] **Step 1: Write the pin test.** `it("keeps a label for every name a stored Usage record may carry")`: for each of the screens `print`, `summary`, `reviews` assert `SCREEN_LABELS[name]` is a non-empty string, and for each of the actions `search-opened`, `booking-import-started`, `review-started`, `weather-detail-opened` assert the action label map has a non-empty string (use the export names `labels.ts` has).
- [ ] **Step 2:** Run it. Expected: PASS. It is a pin for every later task.
- [ ] **Step 3:** Make the deletions and modifications.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rn "/print\b\|print-button\|print-map-image" app components lib scripts --include='*.ts' --include='*.tsx'` prints only the Usage and Feedback label lines.
- [ ] **Step 5:** Commit `chore(cuts): remove the Print page`.

### Task 2: Search

**Files:**
- Delete: `components/command-palette.tsx`, `components/command-palette-results.tsx`, `components/command-palette-mount.tsx`, `components/command-palette-trigger.tsx`, `components/shell/search-field.tsx`, `components/shell/search-focus.ts`, `server/actions/search.ts`, their tests, and `components/trip/add-item-from-url.tsx` with its test if `grep -rn "add=item"` shows Search was its only producer.
- Modify: `app/(app)/layout.tsx` (the mount and the trigger), `components/shell/sidebar.tsx`, `components/account/phone-extras.tsx` (the card keeps its other rows; if its heading named finding, it becomes "Settings"), `components/shell/dock-extras.tsx` (delete `DockSearchButton`), `components/shell/app-shell-rail.tsx`, `components/trip/trip-nav.tsx`, `components/ui/dock.tsx` (the `search` slot), `eslint.config.mjs` (the `server/actions/search.ts` entry in `SURPRISE_VISIBILITY_READERS`), `lib/server-action-exports.test.ts`, the three tests that mock `@/server/actions/search` (`app/not-found-boundaries.test.tsx`, `app/(app)/trips/error.test.tsx`, `components/app-rail.test.tsx`), `components/trip/help-guide.tsx` and `lib/help-guide.ts` (the "Search" section and its id), `CONTEXT.md` (delete the **Search** entry and any clause naming it).

**Interfaces:**
- Produces: nothing listens for ⌘K / Ctrl+K. `OPEN_SHARE_EVENT` and `?add=stop` are untouched.

- [ ] **Step 1:** Make the deletions and modifications. Do not call `recordUsageAction("search-opened")` anywhere.
- [ ] **Step 2:** Run the per-task verification. Expected: green; `grep -rniE "command-palette|search-field|search-focus|actions/search|DockSearchButton" app components lib server eslint.config.mjs` prints nothing.
- [ ] **Step 3:** Commit `chore(cuts): remove Search`.

### Task 3: What's around

**Files:**
- Delete: `components/trip/whats-around-sheet.tsx`, `components/trip/settings/whats-around-switch.tsx`, `server/actions/whats-around.ts`, `lib/nearby/search.ts`, `lib/nearby/cache.ts`, `lib/nearby/kinds.ts`, `lib/nearby/open-status.ts`, and their tests. (`lib/nearby.ts` stays.)
- Modify: `components/trip/day/day-plan-card.tsx`, `components/trip/home/phase-travelling.tsx`, `components/trip/home/desktop/today-tile.tsx`, `app/(app)/trips/[tripId]/settings/page.tsx`, `server/actions/trips.ts` (delete `setWhatsAroundEnabled`), `lib/day-view-model.ts` and `lib/day-view-loader.ts` and `lib/travelling-home-loader.ts` (`nearbyStartPoints`, deleted only if What's around was its sole consumer), `lib/day-reads.ts`, `lib/trip-shell-reads.ts`, `scripts/preview-trip.ts` (the `whatsAroundEnabled` selects), `lib/google-budget.ts` (the `nearby-search` quota; keep whatever label Admin shows for stored `GoogleUsage` rows with that sku), `lib/server-action-exports.test.ts`, `prisma/schema.prisma` (delete `Trip.whatsAroundEnabled` and `model NearbyCache`), test fixtures that carry `whatsAroundEnabled`, `app/privacy/page.tsx` (the nearby-places sentence in the Google paragraph), `docs/adr/0076-*.md` (under the 2026-11-06 amendment add `> Since 2026-12-19 What's around is removed (ADR 0085's test). Nearby Search is no longer called.`), `CONTEXT.md` (delete the **What's around** entry and its clauses in other entries).

**Interfaces:**
- Produces: the Prisma client has no `whatsAroundEnabled` and no `nearbyCache`. `GOOGLE_MAPS_SERVER_KEY` is still used by geocoding, Routes, Place Details and venue-status.

- [ ] **Step 1:** Make the deletions; edit the schema; `npx prisma generate`; fix every `tsc` error by deletion.
- [ ] **Step 2:** Run the per-task verification and `npx prisma validate`. Expected: green; `grep -rniE "whats.?around|nearbyCache|NearbyCache|searchNearby" app components lib server prisma/schema.prisma test scripts` prints nothing.
- [ ] **Step 3:** Commit `chore(cuts): remove What's around`.

### Task 4: One Weather card size

**Files:**
- Modify: `components/weather/WeatherCard.tsx`, `components/weather/WeatherCardSkeleton.tsx`, `components/weather/scenes.tsx` and `components/weather/daylight-arc.tsx` (only where they branch on size), `components/trip/day/day-slot.tsx`, `components/trip/day/day-weather.tsx`, `app/globals.css` and `app/globals.weather-motion.test.ts` (rules only the large or `mini` size used), their tests. `CONTEXT.md` already carries the reworded **Weather card** entry, uncommitted: commit it with this task.

**Interfaces:**
- Produces: `WeatherCard` and `WeatherCardSkeleton` have no `size` prop. Every caller renders what `size="compact"` renders today.

- [ ] **Step 1: Write the failing test.** In `components/trip/day/day-slot.test.tsx` (create beside it following a sibling test's mocks if absent): `it("shows the same Weather card on a wide screen as on a phone")`: render the slot for a day with weather and assert exactly one weather card is in the document and that its markup carries no size-specific marker the large card had (assert on the attribute or class `WeatherCard` uses to tell sizes apart today, which must be gone).
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Delete the `regular` and `mini` branches and the prop; the desktop Day view's right column renders the card in the slot the large one had.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rnE "size=\"(regular|mini|compact)\"" components app` prints nothing.
- [ ] **Step 5:** Commit `chore(cuts): the Weather card has one size`.

### Task 5: Stage 1 Release note, verification, captures

**Files:** Modify `lib/release-notes.ts`, `docs/DEPLOY.md`.

- [ ] **Step 1:** Add at the top of `RELEASE_NOTES`: `{ publishedAt: "<one minute after the newest note's instant, or 2026-12-19T12:00:00Z if later>", text: "Search, Print and What's around are gone, and the weather card is now one size on every screen." }`.
- [ ] **Step 2:** In `docs/DEPLOY.md` add a section after §4q in the same form: the code deploy leaves `Trip.whatsAroundEnabled` and `NearbyCache` in the database on purpose; `chore/cut-leaves-drop-columns` drops them and merges only after this has been live for a few quiet days and beta and every preview run the new code; the Release note is re-dated at merge.
- [ ] **Step 3:** `TZ=UTC npx vitest run -c .vitest.gates.config.ts` (the untracked config in the main checkout; it skips stale worktrees), `npm run build:local`, `npm run test:integration`. Expected: all pass.
- [ ] **Step 4:** Repeat Task 0 Steps 1–2 into `<scratchpad>/captures/after-leaves/{real,demo}`. Compare each PNG with its `before` namesake; write `after-leaves/diff.md` listing identical files, differing files with the differing region, and files on one side only; make a side-by-side PNG for each differing file. Expected differences only: no search field or button, no What's around entry on the Day and Today views, the compact Weather card on the 1440 Day view, no Print captures.
- [ ] **Step 5:** Commit `chore(cuts): Release note and deploy notes for the first cuts`. Report the three results, the diff summary and the side-by-side paths. Do not merge.

### Task 5b: The leaves column drop — branch `chore/cut-leaves-drop-columns`

**Files:** Create `prisma/migrations/20261229120000_drop_whats_around/migration.sql`; modify `docs/restore-runbook.md` (remove `NearbyCache` from the table list, with the same positional-load warning the Fork drop branch adds).

- [ ] **Step 1:** Branch from `chore/cut-leaves`. Write: `ALTER TABLE "Trip" DROP COLUMN IF EXISTS "whatsAroundEnabled";` `DROP TABLE IF EXISTS "NearbyCache";`
- [ ] **Step 2:** On a throwaway database (`docker exec travelplanner-db-1 createdb -U trip trip_dropcheck`), run `prisma migrate deploy` with both URLs at `…/trip_dropcheck`, then `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` (check `--help` for this version's flag names). Expected: the diff lists only what the two held Fork and Chapter drop branches handle, and nothing about What's around. Then `dropdb`.
- [ ] **Step 3:** Commit `chore(cuts): drop the What's around column and cache`. Return to `chore/cut-leaves` is the controller's job; report that this branch must not merge without Cam's yes.

---

# Stage 2: Summary — branch `chore/cut-summary` (from `chore/cut-leaves`)

### Task 6: "See all" opens every Flag while Travelling

**Files:**
- Modify: `lib/home-next-steps.ts`, `lib/home-next-steps-loader.ts`, `components/trip/home/next-steps-list.tsx`, `components/trip/home/home-next-steps.tsx`.
- Test: `lib/home-next-steps.test.ts`, `lib/home-next-steps-loader.test.ts`, `components/trip/home/next-steps-list.test.tsx`.

**Interfaces:**
- Produces: `BuildHomeNextStepsInput` gains `moreFlags: NextStep[]`. `HomeNextSteps` gains `more: HomeStepRow[]`: one row per `moreFlags` entry, built as a `"flag"` row (so a Flag that can be Marked fine carries `fine`), never in `rows` or `all`, never counted in `total`. `stepsFor` is unchanged; the loader passes `moreFlags` = the Travelling Trip's steps with `source === "flag"` that `travellingStep` rejects, and `[]` in every other phase.

- [ ] **Step 1: Write the failing tests.**
  - `lib/home-next-steps.test.ts`: `it("keeps the Flags behind See all out of the list and the count")`: build with one warning Flag in `steps` and one info Flag (id `missing-connection-a-b`, severity `info`, source `flag`) in `moreFlags`; assert `all` has 1 row, `total` is 1, `more` has 1 row with that id and kind `"flag"`.
  - `lib/home-next-steps-loader.test.ts`: `it("while Travelling, puts info Flags behind See all")`: planning data with a warning Flag, an info Flag and a nudge, phase `travelling`; assert the built input's `steps` holds only the warning and `moreFlags` only the info Flag. `it("has nothing behind See all while Planning")`: same data, phase `planning`; `moreFlags` is `[]`.
  - `next-steps-list.test.tsx`: `it("offers See all when the only Flags are behind it")`: `steps = { rows: [], all: [], total: 0, more: [oneInfoFlagRow] }`; assert the card renders, shows "Nothing to sort out right now.", shows no count badge, and that clicking "See all" opens a dialog listing that Flag's title under the heading "Also flagged". `it("lists the road rows first, then Also flagged")`: one row in `all`, one in `more`; the dialog shows both, the `all` row first.
- [ ] **Step 2:** Run them. Expected: FAIL (`more` and `moreFlags` do not exist).
- [ ] **Step 3:** Implement. In `NextStepsList`: render the card when `steps.all.length > 0 || steps.more.length > 0`; "See all" shows when `hasMore || steps.more.length > 0`; the dialog lists `all`, then, when `more` is non-empty, an `h3` "Also flagged" and the `more` rows with the same `StepRow` (Mark fine works there as it does while Planning). `home-next-steps.tsx` renders the list when `all`, `more` or the review line has anything.
- [ ] **Step 4:** Run the tests and the per-task verification. Expected: PASS, green. Existing Planning-phase tests are unchanged apart from `more: []` / `moreFlags: []` in fixtures.
- [ ] **Step 5:** Commit `feat(next-steps): See all opens every Flag while Travelling`.

### Task 7: Summary

**Files:**
- Delete: `app/(app)/trips/[tripId]/summary/` (whole folder), `components/trip/flag-list.tsx`, `lib/flag-days.ts`, and `lib/money/summary-lines.ts`, each only if the Summary page was its sole importer, with their tests.
- Modify: `components/trip/trip-nav.tsx`, `components/trip/mobile-tab-bar.tsx`, `app/(app)/trips/[tripId]/more/page.tsx`, `components/trip/nav-icons.ts`, `lib/offline.ts` (`tripOfflinePaths`) and the tests that mirror the list, `lib/revalidate.ts`, `components/shell/app-paths.ts`, `scripts/layout-audit/config.ts`, `components/plan/plan-editor-copy.ts` ("Heads up: a pinned stop no longer fits (see flags)" becomes "Heads up: a pinned stop no longer fits (see Next steps)"), `components/trip/help-guide.tsx`, `lib/help-guide.ts` (`GUIDE_NAV_LABELS` and the "something-off" section: Flags are in Next steps on the Trip's Home and on the day they touch; "See all" lists every one), `components/trip/help-legend.tsx`, `app/privacy/page.tsx` (the phrase naming the Summary), `CONTEXT.md` (delete the **Summary** entry; remove its clauses elsewhere, including "The Summary, Checklists and Reviews keep their own counts" in **Next steps**, which becomes "Checklists and Reviews keep their own counts"; the **Flag** and **Next steps** entries already carry the new wording, uncommitted: commit them here).

**Interfaces:**
- Consumes: Task 6 (every Flag is reachable without Summary).
- Produces: `/trips/<trip>/summary` is not a route and no nav lists it. `lib/flags-loader.ts`, `components/trip/make-it-fit.tsx`, `components/trip/marked-fine.tsx`, `lib/nav-counts.ts` and the MCP's `get_flags` are untouched.

- [ ] **Step 1: Write the failing test.** In `lib/offline.test.ts`: `it("does not save a Summary page for offline")`: no path from `tripOfflinePaths(base)` ends in `/summary`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Make the deletions and modifications.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rnE "/summary\b|FlagList|flag-days" app components lib scripts --include='*.ts' --include='*.tsx'` prints only Usage and Feedback label lines and anything named for the Past Home's recap card.
- [ ] **Step 5:** Commit `chore(cuts): remove Summary`.

### Task 8: Stage 2 Release note, verification, captures

**Files:** Modify `lib/release-notes.ts`.

- [ ] **Step 1:** Add at the top of `RELEASE_NOTES`, one minute after the newest: `"Summary is gone. The plan and Budget cover what it showed, and every Flag is under See all in Next steps."`
- [ ] **Step 2:** The three branch commands from Task 5 Step 3. Expected: all pass.
- [ ] **Step 3:** Captures into `<scratchpad>/captures/after-summary/{real,demo}`, compared against `after-leaves` as in Task 5 Step 4. Expected differences only: no Summary row in the nav, More and tab bar; no Summary captures; "See all" on Travelling Next steps where the Trip has an info Flag. Also capture, at 402px, the Travelling Home of the local Trip `eu-christmas-2026-15` with the "See all" dialog open.
- [ ] **Step 4:** Commit `chore(cuts): Release note for Summary`. Report results, the diff summary and paths. Do not merge.

---

# Stage 3: AI — branch `chore/cut-ai` (from `chore/cut-summary`)

### Task 9: "Suggest activities"

**Files:**
- Delete: `components/trip/ai-activity-suggestions.tsx`, `components/trip/ai-suggest-button.tsx`, `server/actions/ai.ts`, their tests.
- Modify: `components/trip/wishlist-add-menu.tsx` (the "Suggest some for a Stop" row and the dialog), `app/(app)/trips/[tripId]/wishlist/page.tsx` (`aiConfigured`), `lib/ai.ts` (delete `suggestActivities` and what only it used), `lib/server-action-exports.test.ts`.

**Interfaces:**
- Produces: the Wishlist add menu has every row it has today except that one. `lib/ai.ts` still exports what Reviews and Booking import use.

- [ ] **Step 1:** In the Wishlist add menu's test, delete the suggestion cases and keep every other row's case unchanged.
- [ ] **Step 2:** Make the deletions.
- [ ] **Step 3:** Run the per-task verification. Expected: green; `grep -rniE "suggestActivities|ai-activity|ai-suggest|actions/ai\b" app components lib server` prints nothing.
- [ ] **Step 4:** Commit `chore(cuts): remove suggested activities`.

### Task 10: Reviews leave the app

**Files:**
- Delete: `app/(app)/trips/[tripId]/reviews/` (whole folder), `components/trip/reviews/` (whole folder), `components/trip/home/review-home-line.tsx`, `server/actions/reviews.ts`, `server/actions/review-permission.ts`, `app/(app)/admin/review-permissions.tsx`, their tests.
- Modify: `components/trip/trip-nav.tsx`, `components/trip/mobile-tab-bar.tsx`, `app/(app)/trips/[tripId]/more/page.tsx`, `components/trip/nav-icons.ts`, `components/trip/help-legend.tsx`, `components/trip/home/home-next-steps.tsx` and `components/trip/home/next-steps-list.tsx` (the `reviewLine` prop and everything that fed it), `app/(app)/trips/[tripId]/(home)/page.tsx`, the Tomorrow view if it passes a review line, `app/(app)/admin/page.tsx` (the "Reviews — who can start a Review" section only; the "Feedback needing review" panel stays), `lib/revalidate.ts` (the `reviews` scope), `components/shell/app-paths.ts`, `lib/offline.ts` if it lists `/reviews`, `scripts/layout-audit/config.ts`, `lib/server-action-exports.test.ts`, `lib/help-guide.ts` (`GUIDE_NAV_LABELS`).

**Interfaces:**
- Produces: no page, component or Server Action imports `lib/review/*`, `lib/review-reads.ts`, `lib/review-store.ts` or `lib/review-permission*.ts`. `NextStepsList` takes `{ tripId, steps }`. Nothing calls `recordUsageAction("review-started")`.

- [ ] **Step 1:** In `next-steps-list.test.tsx` and the Home page tests, delete the review-line cases; Task 6's cases stay with their assertions intact.
- [ ] **Step 2:** Make the deletions and modifications.
- [ ] **Step 3:** Run the per-task verification. Expected: green; `grep -rlE "@/lib/review|review-home-line|actions/review" app components server` prints nothing.
- [ ] **Step 4:** Commit `chore(cuts): remove the Reviews tab, its Home line and its Admin section`.

### Task 11: The MCP loses its Review tools; the Review libraries go

**Files:**
- Delete: `lib/mcp/tools/reviews.ts`, `lib/mcp/reads/reviews.ts`, `lib/review/` (whole folder), `lib/review-reads.ts`, `lib/review-store.ts`, `lib/review-permission.ts`, `lib/review-permission-reads.ts`, `scripts/review-smoke.ts`, `test/fixtures/review/`, their tests.
- Modify: `lib/mcp/server.ts` (the Reviews paragraph of `MCP_INSTRUCTIONS`, `REVIEW_RUN_INSTRUCTION`, `McpCaller`'s permission field, `listsReviewTrip`, the tool registration), `app/api/mcp/route.ts` (`reviewPermissionOf`), `lib/mcp/vocab.ts` (the Review and Finding lines), `lib/mcp/reads/trip-plan.ts` (the null-viewer branch, only if `lib/review/input.ts` was its sole caller), `lib/ai.ts` (the `ReviewKind` import, `REVIEW_MODEL_*`), `knip.json` and `eslint.config.mjs` entries naming deleted files, `docs/connect-claude.md` where it lists the three tools, `test/integration/mcp.test.ts`.

**Interfaces:**
- Consumes: Task 10.
- Produces: the MCP registers no `review_trip`, `list_reviews` or `get_review`; its prompts still include `review-plan`, `plan-day`, `check-day`, `pack-for`; `get_flags`, `mark_flag_fine`, `unmark_flag_fine` are unchanged. `lib/ai.ts` exports only what Booking import uses.

- [ ] **Step 1: Write the failing test.** In the test that asserts the MCP's registered names (`lib/mcp/server.test.ts`, or `test/integration/mcp.test.ts` if only there): `it("offers the review-plan prompt and no Review tool")`: the tool names include none of `review_trip`, `list_reviews`, `get_review` for a caller of any standing; the prompt names include `review-plan`; the instructions text does not contain "review_trip".
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Make the deletions. The `from-flags` drift test goes with `lib/review/`; no Flag test changes.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rniE "review_trip|list_reviews|get_review|reviewPermission|lib/review" app components lib server scripts test` prints only `prisma`-generated references that Task 14 removes, if any.
- [ ] **Step 5:** Commit `chore(cuts): the MCP no longer runs Reviews; the Review libraries are gone`.

### Task 12: Booking import

**Files:**
- Delete: `components/booking-import/` (whole folder), `lib/booking-import/` (whole folder), `server/actions/booking-import.ts`, `scripts/booking-import-smoke.ts`, their tests, and `test/fixtures/booking-import/` after moving `tiny-pdf` to `test/fixtures/pdf/tiny-pdf.ts` and repointing `lib/mcp/reads/attachment-content.unpdf.test.ts`.
- Modify: `components/trip/stop-form-dialog.tsx`, `components/trip/accommodation-form-dialog.tsx`, `components/trip/transport-form-dialog.tsx`, `components/trip/item-form-dialog.tsx` (Proposal mode: the props, the Proposal types, every branch that ran only for a Proposal), `lib/money/cost-form-state.ts` (`ProposalCostFields`), `components/trip/booking-state-field.tsx` (`seedFromProposal`), `components/plan/plan-header-actions.tsx`, `components/plan/plan-add-sheet.tsx`, `app/(app)/trips/[tripId]/plan/page.tsx`, the Admin component that lists `OperatorNotice` rows, `lib/server-action-exports.test.ts`, `lib/server-only-boundary.test.ts`, `eslint.config.mjs`, `knip.json`, `package.json` and the lockfile (`npm uninstall postal-mime`; `unpdf` stays), `components/trip/help-guide.tsx` and `lib/help-guide.ts` (the Booking import text and its drift-list label), `docs/adr/0030-*.md` (beside the date-only booking import rule add `> Since 2026-12-19 Booking import is removed (ADR 0087).`).

**Interfaces:**
- Produces: the four form dialogs have no Proposal prop and import nothing from `lib/booking-import`. Nothing calls `recordUsageAction("booking-import-started")`. `lib/ai.ts` has no importer left (Task 13 deletes it).

- [ ] **Step 1: Write the pin tests before deleting anything.**
  - For each of the four form dialogs, in its existing test file, make sure there is a case that fills the form the ordinary way and asserts the exact arguments its save action receives, for add and for edit. Where one is missing, add it now, against today's code. These eight cases must pass before and after with their assertions unchanged.
  - In `components/trip/booking-state-field.test.tsx`: `it("starts from the saved Booking state")` asserting the field's initial value for a row with each stored state, with no Proposal.
  - In the Admin notices test (create beside the component if absent): `it("ignores a stored notice it no longer knows")`: given `OperatorNotice` rows keyed `booking-import-key` and the storage-ceiling key, the list renders the storage one and does not throw.
- [ ] **Step 2:** Run them. Expected: the form and Booking state pins PASS; the notice pin passes or fails depending on today's code and must pass after Step 3.
- [ ] **Step 3:** Make the deletions and modifications.
- [ ] **Step 4:** Run the per-task verification. Expected: green; `grep -rniE "booking-import|bookingImport|Proposal|postal-mime" app components lib server scripts test eslint.config.mjs knip.json package.json` prints only the Usage label line and unrelated words.
- [ ] **Step 5:** Commit `chore(cuts): remove Booking import and Proposal mode`.

### Task 13: The app calls no model

**Files:**
- Delete: `lib/ai.ts`, `lib/ai-usage.ts`, `lib/ai-pricing.ts`, `lib/ai-limits.ts`, their tests.
- Modify: `package.json` and the lockfile (`npm uninstall @anthropic-ai/sdk`), `.env.example` (`ANTHROPIC_API_KEY`, `AI_MODEL`, `REVIEW_MODEL_STANDARD`, `REVIEW_MODEL_DEEP`), `lib/usage/report.ts`, `lib/usage/report-text.ts`, `app/(app)/admin/usage.tsx` (the AI spend figures), `scripts/usage-report.ts` if it prints them, `app/privacy/page.tsx` (the Anthropic section and its entry in the list of services), `README.md` (the "AI (optional, paid)" step), `docs/ai-features.md` (delete it if nothing it describes is left; otherwise cut it to what is), `docs/DEPLOY.md` (steps that set the Anthropic key), `lib/server-only-boundary.test.ts`, `knip.json`.

**Interfaces:**
- Produces: no file imports `@anthropic-ai/sdk`; nothing reads `ANTHROPIC_API_KEY`. The rest of Admin → Usage is unchanged.

- [ ] **Step 1:** In the Usage report tests, delete the AI spend cases; every other figure's assertions stay unchanged.
- [ ] **Step 2:** Make the deletions.
- [ ] **Step 3:** Run the per-task verification. Expected: green; `grep -rniE "anthropic|ANTHROPIC_API_KEY|AI_MODEL|aiUsage|recordAiUsage" app components lib server scripts package.json .env.example` prints nothing.
- [ ] **Step 4:** Commit `chore(cuts): TEEPEE calls no model`.

### Task 14: The schema forgets Reviews and AI spend

**Files:**
- Modify: `prisma/schema.prisma` (delete `model AiUsage`, `model Review`, `model Finding`, `User.reviewPermission`, `User.reviewsStarted`, `User.findingsActedOn`, `Trip.reviews`, `Trip.findings`), `test/builders/*` and fixtures that set those fields, `lib/demo/*` and `prisma/demo/persist.ts` / `prisma/real/persist.ts` if they write them.
- Test: `test/integration/trip-delete-with-old-rows.test.ts` (new).

**Interfaces:**
- Produces: the Prisma client has no `aiUsage`, `review`, `finding` or `reviewPermission`. The database still has all of them, rows untouched. No migration.

- [ ] **Step 1: Write the test.** Integration test, following a sibling's setup: create a Trip and a User through the builders; with `db.$executeRaw` insert one row into `"Review"` (`id`, `tripId`, `kind`, `model`), one into `"Finding"` for it (`id`, `reviewId`, `tripId`, `key`, `severity`, `category`, `targetType`, `title`, `detail`, `origin`) and one into `"AiUsage"` (`id`, `tripId`, `userId`, `model`, `outcome`); delete the Trip with the function the app's delete-Trip action calls; assert it resolves, and that `SELECT count(*)` from `"Review"` and from `"Finding"` for that `tripId` is 0. Then delete the User the way Account deletion does and assert it resolves.
- [ ] **Step 2:** Edit the schema; `npx prisma generate`; fix every `tsc` error by deletion.
- [ ] **Step 3:** Run `npx vitest run -c <the integration config> test/integration/trip-delete-with-old-rows.test.ts`, the per-task verification and `npx prisma validate`. Expected: PASS, green; `grep -nE "AiUsage|model Review|model Finding|reviewPermission" prisma/schema.prisma` prints nothing.
- [ ] **Step 4:** Commit `chore(cuts): the schema forgets Reviews and AI spend; the rows stay`.

### Task 15: Decision record, glossary, Help, Release note; branch verification

**Files:**
- Create: `docs/adr/0087-teepee-calls-no-model-the-claude-connection-is-the-assistant.md`.
- Modify: `CONTEXT.md`, `components/trip/help-guide.tsx`, `lib/help-guide.ts`, `lib/release-notes.ts`, `docs/DEPLOY.md`, `docs/adr/0085-*.md`, `docs/adr/0072-*.md`, `docs/adr/0078-*.md`.

- [ ] **Step 1:** Write ADR 0087 in the house format (`# 0087 — …`, `## Status`, `## Context`, `## Decision`, `## Alternatives`, `## Consequences`). Status: `Accepted (2026-12-19).` It must state: this is the second round under ADR 0085's test, naming all eight cuts (Print, Search, the weather detail slimmed to one card, What's around, Summary, "suggest activities", Reviews, Booking import); that TEEPEE itself now calls no model, and why (no key to hold, no spend to meter, nothing to build twice, and the Traveller's own Claude does the work through the Claude connection, whose `review-plan` prompt and attachment reads cover checking a plan and reading a booking); that Flags are surfaced in Next steps and on the day they touch, with "See all" while Travelling; that no row was deleted and two held branches drop the tables; that Usage names are kept for stored records. Alternatives: keep Reviews as the one AI feature (rejected: it alone would keep the SDK, key, metering, permission and an Admin section alive on both platforms); switch the features off and keep the code (rejected in ADR 0085). Consequences: adding an AI feature back means reintroducing all of that, so it needs a new decision; a Traveller without a Claude account has no assistant.
- [ ] **Step 2:** `docs/adr/0085-*.md`: add under Consequences `> The second round of cuts is ADR 0087 (2026-12-19).` `docs/adr/0072-*.md`: add `> Since ADR 0087 (2026-12-19) Search and Print are removed; the list of readers is shorter.` `docs/adr/0078-*.md`: add `> Since ADR 0087 (2026-12-19) some names in the closed list belong to removed features and are kept so stored records still read.`
- [ ] **Step 3:** `CONTEXT.md`: delete the **Review**, **Finding**, **Booking import** and **Proposal** entries; remove their clauses elsewhere (the **Today view** and **Tomorrow view** and **Next steps** entries name the line about the latest Review; **Next steps** ends "Checklists keep their own count, and it is not called Next steps"; **Flag** and **Marked fine** if they name a Finding; the **Claude connection** entry if it names "the in-app assistant"). Glossary only.
- [ ] **Step 4:** Help: delete the Reviews section and the Booking import text; in the Claude connection section add exactly: "To have Claude check a plan or read a booking, use the Claude connection."
- [ ] **Step 5:** Add at the top of `RELEASE_NOTES`, one minute after the newest: `"Reviews, Booking import and suggested activities are gone. To have Claude check a plan or read a booking, use the Claude connection."` In `docs/DEPLOY.md` add the stage's section in the same form as Task 5 Step 2: the tables `Review`, `Finding`, `AiUsage` and the column `User.reviewPermission` are left on purpose; `chore/cut-ai-drop-columns` drops them; the Anthropic environment variables can be removed from Vercel after the deploy.
- [ ] **Step 6:** Per-task verification, then the three branch commands from Task 5 Step 3. Expected: all pass; `grep -niE "\breviews?\b|finding|booking import|proposal" CONTEXT.md` prints only Feedback "Needs review" lines and unrelated words.
- [ ] **Step 7:** Captures into `<scratchpad>/captures/after-ai/{real,demo}` compared against `after-summary`, and Task 0 Step 3's sixteen form captures into `after-ai/forms/`, each placed side by side with its `before/forms` namesake. Expected differences: no Reviews row in nav, More and tab bar; no review line under Next steps; no "Import a booking" on Plan; no "Suggest some for a Stop" on the Wishlist add menu; the sixteen form captures identical.
- [ ] **Step 8:** Commit `docs(cuts): ADR 0087, glossary, Help and a Release note without AI`. Report results, the diff summary and paths. Do not merge.

### Task 16: The AI column drop — branch `chore/cut-ai-drop-columns`

**Files:** Create `prisma/migrations/20261230120000_drop_reviews_and_ai_usage/migration.sql`; modify `docs/restore-runbook.md` (remove `Review`, `Finding`, `AiUsage` from the table list, with the positional-load warning).

- [ ] **Step 1:** Branch from `chore/cut-ai`. Write: `DROP TABLE IF EXISTS "Finding";` `DROP TABLE IF EXISTS "Review";` `DROP TABLE IF EXISTS "AiUsage";` `ALTER TABLE "User" DROP COLUMN IF EXISTS "reviewPermission";`
- [ ] **Step 2:** Repeat Task 5b Step 2 on this branch. Expected: the diff lists only what the Fork, Chapter and What's around drop branches handle, and nothing about Reviews or AI spend.
- [ ] **Step 3:** Commit `chore(cuts): drop the Review, Finding and AiUsage tables`. Report that this branch deletes every stored Review and must not merge without a fresh yes from Cam.
