# Expanded Snack photo in a hugging polaroid frame — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The expanded photo on the share Snacks page uses the `PolaroidPhoto` frame, hugging the photo at its own aspect ratio (no letterbox bars, no crop), capped by card width and `44svh` / `lg:min(70vh,640px)`, centred.

**Architecture:** Give `PolaroidPhoto` an optional `imgClassName` (merged after its defaults via `cn`/twMerge) so a caller can size the `<img>` intrinsically. `SnackRow`'s expanded branch swaps its plain `<img>` for `PolaroidPhoto` sized to hug, wrapped in a centring container; the ✕ sits on the frame's corner.

**Tech Stack:** React, Tailwind (twMerge), Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-07-share-snacks-page.md` — "Addendum: tap a Snack's photo to see it bigger" (first bullet, amended).

## Global Constraints

- Expanded `src` stays `photo.url`; alt stays `{snack.name}`; button labels unchanged (`Close photo of {name}`, `Close photo`, `Open photo of {name}`).
- Sizing (exact classes): frame `inline-block w-auto max-w-full` (overrides PolaroidPhoto's `w-full`); img `h-auto w-auto max-w-full max-h-[44svh] lg:max-h-[min(70vh,640px)] object-contain` (overrides `size-full object-cover`). No `bg-muted` box around it, no fixed height. Centring wrapper: `relative mx-auto w-fit max-w-full mb-3`, inside a `flex justify-center` row.
- ✕ button stays `absolute right-2 top-2` relative to the hugging wrapper (so it sits on the photo's corner, not the card's).
- `PolaroidPhoto` default output must not change for existing callers (no `imgClassName` → identical classes).
- Tests: `TZ=UTC npx vitest run --config .vitest.gates.config.ts <files>`; task-done adds `npx tsc --noEmit` + `npx eslint <changed>`.

## Review Focus

1. **Existing PolaroidPhoto callers unchanged** — test in Task 1 (no `imgClassName` → img has `size-full object-cover`).
2. **Expanded photo not letterboxed/cropped** — test in Task 1 asserts img lacks `object-cover`/fixed `h-[44svh]` and has `max-h-[44svh]`, `w-auto`.
3. **Polaroid loading pulse still applies** (frame has `data-slot="polaroid-photo"`) — test in Task 1.
4. **✕ positioned on the hugging wrapper** — test asserts its parent has `w-fit`.
5. Collapse/open behaviour unchanged — existing snack-board tests stay green.

---

### Task 1: Hugging polaroid for the expanded Snack photo

**Files:**
- Modify: `app/share/[token]/polaroid-photo.tsx` (add `imgClassName?: string`)
- Modify: `app/share/[token]/polaroid-photo.test.tsx`
- Modify: `app/share/[token]/snacks/snack-board.tsx` (expanded branch of `SnackRow`)
- Modify: `app/share/[token]/snacks/snack-board.test.tsx`

**Interfaces:**
- Produces: `PolaroidPhoto({ src, alt, eager, className?, imgClassName? })` — img class = `cn("block size-full object-cover", styles.img, imgClassName)`.

- [ ] **Step 1: Failing tests.**
  - `polaroid-photo.test.tsx`: `imgClassName overrides the image sizing` — with `imgClassName="w-auto h-auto object-contain"` the img has `w-auto`, `object-contain` and not `size-full` / `object-cover`; and `without imgClassName the image keeps size-full object-cover`.
  - `snack-board.test.tsx`: `the open photo sits in a polaroid that hugs it` — after `Open photo of Pretzel`, the `img` named `Pretzel` (src = full url) is inside `[data-slot="polaroid-photo"]`, has classes `w-auto`, `max-h-[44svh]`, `object-contain`, and not `object-cover` / `h-[44svh]`; the `Close photo` button's parent element has class `w-fit`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** per Global Constraints.
- [ ] **Step 4: Run, expect PASS** (both test files, plus `snack-tiles.test.tsx` and `snack-scoreboard.test.tsx` as other PolaroidPhoto callers); task-done checks.
- [ ] **Step 5: Commit** — `fix(share): open Snack photo hugs its polaroid frame`

### Branch finish (main session)

`npm test` + `npm run build` + `npm run test:integration`; phone screenshot of the expanded Hot chocolate row on `snackdemo234`.
