# Scoreboard Tile Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Share scoreboard tiles have an even shape and bounded text, without a repeated favourite. In-app Verdict names stop colliding with the score.

**Architecture:** Two local UI changes: `app/share/[token]/snack-scoreboard.tsx` (tiles) and `components/snacks/snack-card.tsx` (`VerdictTile`, plus exporting the placeholder for reuse).

**Tech Stack:** React, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-06-snacks-followups-and-photos.md` §E

## Global Constraints

- Verification per task: `TZ=UTC npx vitest run --config .vitest.gates.config.ts <test files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite or `next build`.
- New Share UI must pass `app/share/[token]/share-style-bans.test.ts`. No em-dashes in Traveller copy (`test/copy-style.test.ts`).
- No comments unless the why is non-obvious. No new dependencies. Commit with `git add <specific files>`, on `feat/snacks-followups-photos`.
- Never run feedback scripts, prisma migrate/db, or anything touching `.env.production.local`.

## Review Focus

1. A favourite that differs from Best must still show; only an identical Snack id is dropped. Pinned in Task 1.
2. A name that is one long unbroken word longer than the tile must not overflow the tile (it may break as a last resort). Pinned in Task 2 by class assertions; checked by eye in the controller's screenshot.

---

### Task 1: Share scoreboard tiles

**Files:** Modify `app/share/[token]/snack-scoreboard.tsx`, `app/share/[token]/snack-scoreboard.test.tsx`; Modify `components/snacks/snack-card.tsx` (export the no-photo placeholder as `SnackPhotoPlaceholder({ tile }: { tile: boolean })`, used by `SnackPhoto` and the scoreboard).

- [ ] **Step 1: Failing tests** in `snack-scoreboard.test.tsx`:
  - With Best = Snack A and both favourites also A, no tile is labelled "…'s favourite"; with one favourite = Snack B (≠ Best), exactly that favourite tile shows.
  - A tile for a Snack without a photo renders the placeholder (e.g. `data-snack-photo-placeholder` attribute on it); a tile with a photo renders the photo, not the placeholder.
  - The tile's name element has `line-clamp-2`, its place element `line-clamp-1` (or `truncate`), and the label pill has `truncate` / `whitespace-nowrap` with `max-w-full`.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3: Implement.** Filter `highlights.favourites` by `f.snack.id !== highlights.best.id` in the scoreboard only (do not change `snackHighlights` in `lib/snacks.ts`, which the in-app page uses).
- [ ] **Step 4:** Run tests (plus `share-style-bans.test.ts`, `components/snacks/snack-card.test.tsx`), tsc, eslint.
- [ ] **Step 5: Commit** — `fix(share): even scoreboard tiles, short text, no repeated favourite`

### Task 2: In-app Verdict name and score

**Files:** Modify `components/snacks/snack-card.tsx` (`VerdictTile`, ~213), `components/snacks/snack-card.test.tsx`.

The name span must size to its content so `flex-wrap` can move the score to the next line. `flex-1` sets flex-basis 0, which stops the wrap from ever triggering: replace it with `grow basis-auto`. Keep `min-w-0` and add `break-words`, so a single word wider than the whole tile can still shrink and break instead of overflowing.

- [ ] **Step 1: Failing test:** the name element has classes `grow`, `basis-auto`, `min-w-0` and `break-words`, and has neither `flex-1` nor `truncate`; its row has `flex-wrap`.
- [ ] **Step 2:** Run, see it fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `components/snacks` tests, tsc, eslint.
- [ ] **Step 5: Commit** — `fix(snacks): a Verdict's score drops below a long name instead of covering it`

### Task 3 (controller): screenshots

- [ ] Re-shoot the Share scoreboard and the in-app tiles at 375px on the local demo (Share token `blue-mountains-by-rail-snackdemo234`) and show Cam.
