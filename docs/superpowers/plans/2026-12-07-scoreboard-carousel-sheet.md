# Scoreboard Carousel and Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The Share page's Snack scoreboard becomes one swipeable row of tiles; a tile or "See all N" opens the full scoreboard in a sheet.

**Architecture:** Split `app/share/[token]/snack-scoreboard.tsx` into the section (heading, carousel, "See all N") and a new `app/share/[token]/snack-scoreboard-sheet.tsx` holding the chips + ranked list inside the app's `Sheet` (`components/ui/sheet.tsx`, bottom side). The section owns `open` and the target Snack id.

**Tech Stack:** React client components, Radix-based `Sheet`, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-06-snacks-followups-and-photos.md` §F (tiles per §E)

## Global Constraints

- Copy, exact: heading "Snack scoreboard"; "N tried"; button "See all N" (e.g. "See all 5"); chip "All"; "Verdicts pending"; "On the way"; sheet title "Snack scoreboard".
- Share files must pass `app/share/[token]/share-style-bans.test.ts`; no em-dashes in copy (`test/copy-style.test.ts`).
- The Share page must never import server actions or `components/snacks/snack-card.tsx` (it pulls in server code); `components/ui/*` and `components/snacks/snack-photo-placeholder.tsx` are fine.
- Phone-first at 375 px; tap targets ≥ 40 px. No new dependencies. No comments unless the why is non-obvious.
- Verification per task: `TZ=UTC npx vitest run --config .vitest.gates.config.ts <test files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite or `next build`. Never feedback scripts, prisma migrate/db, or `.env.production.local`.
- Commit with `git add <specific files>` on `feat/snacks-followups-photos`.

## Review Focus

1. Back gesture: closing via back must not navigate away from the Share page, and closing via the button must not leave a stray history entry that makes the next back a no-op. Pinned in Task 2.
2. Opening from a tile scrolls that Snack's row into view even when a Stop chip filter was left set from a previous open (reset the filter to "All" on open). Pinned in Task 2.
3. No tiles (< 3 qualifying): only the heading and "See all N" render, and the sheet still opens. Pinned in Task 2.

---

### Task 1: The scoreboard sheet

**Files:** Create `app/share/[token]/snack-scoreboard-sheet.tsx`, `app/share/[token]/snack-scoreboard-sheet.test.tsx`. Move the chips + ranked list (and their row component, `placeLine` if needed) out of `snack-scoreboard.tsx` into it; leave `snack-scoreboard.tsx` compiling (it may temporarily render the sheet's list behind its existing toggle until Task 2 replaces it).

**Interfaces:**
- Produces: `SnackScoreboardSheet({ snacks, chips, open, onOpenChange, focusSnackId }: { snacks: SnackView[]; chips: ShareSnackChip[]; open: boolean; onOpenChange: (open: boolean) => void; focusSnackId: string | null })`.
- Each list row carries `data-snack-row={snack.id}`. When `open` turns true: the filter resets to "All", and if `focusSnackId` is set its row is scrolled into view (`scrollIntoView({ block: "start" })` after the sheet's content mounts).

- [ ] **Step 1: Failing tests:** closed → no list in the document; open → title "Snack scoreboard", chip "All" pressed, rows in `sortSnacks(…, "best")` order with "Verdicts pending" last; a chip filters rows; reopening after a filter shows "All" pressed again; with `focusSnackId="b"` the row `[data-snack-row="b"]` has `scrollIntoView` called (mock `Element.prototype.scrollIntoView`); pressing the sheet's close button calls `onOpenChange(false)`.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3: Implement** with `Sheet` / `SheetContent` (bottom) / `SheetTitle` from `components/ui/sheet.tsx`; the list scrolls inside the sheet.
- [ ] **Step 4:** Run the new test, `snack-scoreboard.test.tsx`, `share-style-bans.test.ts`, `test/copy-style.test.ts`; tsc; eslint.
- [ ] **Step 5: Commit** — `feat(share): the Snack scoreboard's list lives in a sheet`

### Task 2: Carousel, triggers and back gesture

**Files:** Modify `app/share/[token]/snack-scoreboard.tsx`, `app/share/[token]/snack-scoreboard.test.tsx`.

**Interfaces:** Consumes `SnackScoreboardSheet` (Task 1). `SnackScoreboard({ snacks, chips })` keeps its signature (the page is unchanged).

- Tiles: one horizontal row using the in-app highlights row's pattern (`components/snacks/snack-highlights.tsx` ~37-47: `-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 … [scrollbar-width:none]`, items `w-[78%] max-w-[300px] shrink-0 snap-start`; on `md` and up it may stay a grid). Each tile becomes a `<button>` (accessible name: the tile label + Snack name) that opens the sheet focused on its Snack.
- "See all N" button under the row (N = all snacks) opens the sheet with no focus. With no tiles, only heading + button render.
- Back gesture: on open, `history.pushState({ snackSheet: true }, "")`; a `popstate` listener closes the sheet. Closing by any other means while that entry is on top calls `history.back()` once (guarded so the popstate it triggers doesn't loop). Remove the old "All snacks" disclosure.

- [ ] **Step 1: Failing tests:** tiles are buttons inside one scroll row; clicking the "Best" tile opens the sheet focused on Best's Snack; "See all 5" opens it unfocused; with 2 qualifying Snacks there are no tiles but "See all 2" works; opening calls `history.pushState` once; dispatching `popstate` closes the sheet without calling `history.back`; closing via the close button calls `history.back` exactly once; no "All snacks" text remains.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `snack-scoreboard.test.tsx`, `snack-scoreboard-sheet.test.tsx`, `page.test.tsx` (its known time-of-day failure "T5-M1" predates the branch), `share-style-bans.test.ts`, `test/copy-style.test.ts`; tsc; eslint.
- [ ] **Step 5: Commit** — `feat(share): Snack tiles in a swipe row that open the scoreboard`

### Task 3 (controller): screenshots at 375 px — carousel, sheet opened from a tile, sheet opened from "See all" — and show Cam.
