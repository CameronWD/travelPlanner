# Share Snacks page: tap a photo to see it bigger — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/share/[token]/snacks`, tapping a row's photo expands that row in place with the full-size photo; ✕ or tapping the photo again collapses it.

**Architecture:** `SnackBoard` (client) owns `openSnackId: string | null` and passes `open` + `onToggle` to `SnackRow`. `SnackRow` renders either today's thumbnail (now a button) or a full-width expanded photo above the existing header/Verdicts.

**Tech Stack:** React client component, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-07-share-snacks-page.md` — section "Addendum: tap a Snack's photo to see it bigger".

## Global Constraints

- Expanded photo: `photo.url` (not `smallUrl`), `object-contain`, height `h-[44svh]` phone / `lg:h-[min(70vh,640px)]`, full card width, above the name/score header.
- Close control: button `aria-label="Close photo"` with lucide `X` icon (as `journey-photo-grid.tsx` OpenPhoto).
- Thumbnail button accessible name: `Open photo of {snack.name}`; the expanded photo is also a button `Close photo of {snack.name}` (tap again to collapse), with `aria-expanded` on the thumbnail button.
- One row open at a time. Filter/sort changes do not close an open row. Hash arrival (`#snack-<id>`) does not open a row. Rows without a photo unchanged.
- Tests: `TZ=UTC npx vitest run --config .vitest.gates.config.ts <files>`; task-done adds `npx tsc --noEmit` + `npx eslint <changed>`.
- Zero comments unless the why is non-obvious; no Previous/Next.

## Review Focus

1. **Opening a second row closes the first** — test in Task 1.
2. **Filter change keeps an open row open when it is still listed** — test in Task 1.
3. **Hash arrival doesn't auto-expand** — test in Task 1.
4. **Row without a photo shows no open button** — test in Task 1.
5. **Expanded photo uses the full-size URL, not smallUrl** — test in Task 1.

---

### Task 1: Expandable Snack photo on the Snacks page

**Files:**
- Modify: `app/share/[token]/snacks/snack-board.tsx` (`SnackBoard` state; `SnackRow` ~lines 110-143)
- Test: `app/share/[token]/snacks/snack-board.test.tsx`

**Interfaces:**
- Produces: `SnackRow({ snack, open, onToggle }: { snack: SnackView; open: boolean; onToggle: () => void })` (file-local).
- `SnackBoard` adds `const [openSnackId, setOpenSnackId] = useState<string | null>(null)`; `onToggle` = `setOpenSnackId(openSnackId === s.id ? null : s.id)`.

Collapsed: the thumbnail `PolaroidPhoto` (smallUrl, `size-14`) wrapped in a `<button type="button" aria-expanded={false} aria-label="Open photo of {name}">`. Expanded: thumbnail hidden; at the top of the `<li>` a `relative` block with a `<button aria-label="Close photo of {name}">` wrapping a plain `<img src={photo.url} alt={name}>` (`block w-full object-contain h-[44svh] lg:h-[min(70vh,640px)] rounded-xl border-2 border-border bg-muted`, eslint-disable `@next/next/no-img-element` line as journey does), plus the absolute top-right ✕ button `aria-label="Close photo"` (journey's classes); header and Verdicts follow below, unchanged.

- [ ] **Step 1: Write failing tests** in `snack-board.test.tsx`:
  - `tapping a Snack's photo opens it bigger with the full-size photo` — click `Open photo of Pretzel` → an `img` named `Pretzel` with `src` equal to the fixture's `photo.url`; the Pretzel row still shows its Verdicts list.
  - `the close button and tapping the photo again both collapse it` — open → click `Close photo` → `Open photo of Pretzel` back with `aria-expanded="false"`; open → click `Close photo of Pretzel` → collapsed.
  - `opening another Snack's photo closes the first`.
  - `an open photo stays open when the filter still lists it` — open Pretzel (Munich), click `Munich (n)` chip → `Close photo` still present.
  - `arriving at #snack-<id> scrolls but does not open the photo` — hash set → no `Close photo` button.
  - `a Snack without a photo has no open button`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run, expect PASS**; task-done checks.
- [ ] **Step 5: Commit** — `feat(share): tap a Snack's photo to see it bigger`

### Branch finish (main session)

`npm test` + `npm run build` (DB pinned to localhost) + `npm run test:integration`; phone screenshots of a row collapsed and expanded on `snackdemo234` for Cam.
