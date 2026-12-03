# Journal polaroids: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inside the app, every Journal photo is shown whole in a pinned-polaroid frame, and the desktop Journal page, Day view and Home lay Journal entries out without tall towers or holes.

**Architecture:** One new presentational component, `JournalPolaroid`, used by the read-only entry view and by the editor's photo slot. Layout changes are local to the Journal page, the Day view's body and `TodaysJournal`. No data, schema or server-action changes.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using a Next API you are unsure of), React, Tailwind v4 (container queries are available as `@container` / `@[480px]:` variants; confirm in `app/globals.css` and existing usage before relying on them), Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-03-journal-polaroids.md`

**Visual reference (not code to copy):** the throwaway prototype on branch `prototype/journal-photo-whole`, variant D. Read it with `git show prototype/journal-photo-whole:components/trip/prototype-journal-photo.tsx`. It was written without tests under prototype rules; rewrite, do not paste. Nothing named `prototype`, no `?variant=` and no sample images may reach this branch.

## Global Constraints

- Branch `feat/journal-polaroids-2026-12-03`. Commit after every task. No `Resolves-Feedback:` trailer. No attribution lines in commit messages.
- You are a dispatched subagent. Never run any `npm run feedback:*` script; never read `.env.production.local`; never touch a production database.
- Inner loop: `TZ=UTC npx vitest run <test file>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>` with no warnings on changed files. Never `npm test` or `npm run build`.
- Zero comments by default; a comment only for a non-obvious why. No docstrings. No defensive checks for impossible cases. Nothing beyond the task. Where an existing comment or docstring describes behaviour you change, correct it.
- Colours come from existing tokens (`border-border`, `bg-muted`, `text-muted-foreground`, `shadow-hard-N`). The polaroid frame is `bg-white` (a polaroid is white in both themes; `bg-card` is re-scoped inside coloured cards).
- Existing tests that assert the old look are updated to the new look, not deleted.
- Text never overflows its card: a flex or grid child that holds a note has `min-w-0`, and notes have `break-words`.
- The editor's behaviour (upload, replace, remove, autosave, confirmations, "Keep off share links") must not change.

## Review Focus

1. **A very tall portrait photo and a very wide panorama.** Neither may exceed its cap or its slot; neither may distort. Pinned in Task 1.
2. **An entry with a photo and no note, beside an entry with a long note.** The first may grow only where the spec allows; the second must wrap. Pinned in Task 1.
3. **A day with three or more Travellers on the desktop Day view.** Columns get narrow; the note must drop under the polaroid instead of squeezing. Pinned in Task 4.
4. **The viewer's own entry with no photo yet.** The "Add your photo of the day" prompt renders as today, with no empty polaroid. Pinned in Task 2.
5. **Phone order on the Day view.** Moving the Journal card must not change what a phone shows, in what order. Pinned in Task 4.

---

### Task 1: `JournalPolaroid`, and other Travellers' entries use it

**Files:**
- Create: `components/trip/journal-polaroid.tsx`, `components/trip/journal-polaroid.test.tsx`
- Modify: `components/trip/journal-entry-view.tsx`, its test, and the tests of its callers if they pin old markup (`app/(app)/trips/[tripId]/journal/page.tsx`, `components/trip/day/journal-card.tsx`)

**Interfaces (produced, used by Tasks 2–4):**
- `export function JournalPolaroid(props: { src: string; alt: string; href: string; mime: string; linkLabel: string; cap: number; tilt: "left" | "right"; strip: React.ReactNode; corner?: React.ReactNode; className?: string }): JSX.Element` — the framed photo. `cap` is the photo's maximum height in px. `strip` is the content under the photo. `corner` is an optional control laid over the photo's top-right corner (Task 2's remove button). The photo is wrapped in the existing `AttachmentLink` (`components/trip/attachment-link.tsx`) so tapping opens it as today.
- `JournalEntryView` gains: `tilt?: "left" | "right"` (default `"left"`), `cap?: number` (default 360), `capWithoutNote?: number` (default: same as `cap`).

Rules:
- Frame: `data-slot="journal-polaroid"`, an inline-block box never wider than its container (`max-w-full`), `bg-white`, `border-2 border-border`, `rounded-[6px]`, `shadow-hard-2`, padding 8px with the strip below the photo, rotated 1.5deg (`tilt: "right"`) or -1.5deg (`"left"`) through a class or inline style. Its wrapper has enough padding that the tilt cannot overflow the card.
- Photo: `block h-auto w-auto max-w-full` with `style={{ maxHeight: cap }}`, `border-2 border-border`, `rounded-[3px]`, `loading="lazy"`, `decoding="async"`, no `width`/`height` attributes, no `object-cover`. Source is `smallPhotoUrl(photo.url)` as today.
- `JournalEntryView` with one photo: a `@container` root; the polaroid, then the note. Below a 480px container the note is under the polaroid; from 480px it is to the right (`@[480px]:flex-row`), in a `min-w-0 flex-1` column. The strip holds the avatar, `travellerName(author)` and the relative time (the line the entry shows under the note today moves into the strip; with no author the strip is just the time).
- No note (`body` empty after trimming): no note element at all, and the polaroid's cap is `capWithoutNote`.
- Several photos (legacy days): one polaroid per photo in a wrapping row, each with `cap`; only the first carries the author strip, the others carry just the time.
- No photo: the entry renders as it does today.
- `framed` keeps its meaning.

- [ ] **Step 1: Failing tests.** `journal-polaroid.test.tsx`: the img has `max-h` of the cap via style, tokens `h-auto w-auto max-w-full`, no `width`/`height` attributes, no `object-cover`; the frame has `data-slot="journal-polaroid"`, `bg-white`, `shadow-hard-2`; `tilt` left and right produce opposite rotations; `corner` renders inside the frame; the link has the label and href. `journal-entry-view.test.tsx`: with a note, the note follows the polaroid and the strip holds the name and time; with `body: "   "` there is no note element and the img's max height is `capWithoutNote`; with no photo the old output is unchanged; two photos give two polaroids.
- [ ] **Step 2:** run the two test files: new tests fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run again: pass.
- [ ] **Step 5:** task-done checks; commit `feat(journal): other Travellers' Journal photos are polaroids, shown whole`

---

### Task 2: The viewer's own entry is a polaroid

**Files:** `components/trip/journal-editor.tsx` (the `PhotoSlot` function and the editor's layout around it), its test(s).

**Interfaces:** consumes `JournalPolaroid` from Task 1. `JournalEditor` gains `tilt?: "left" | "right"` (default `"right"`) and `cap?: number` (default 360).

Rules:
- With a saved photo, `PhotoSlot` renders `JournalPolaroid` (the 96px thumbnail goes). The existing remove control becomes the polaroid's `corner`, keeping its accessible name, its confirm flow and its pending state. The strip reads the viewer's name and "saved <relative time>" when the editor knows the saved time, otherwise just the name. Use whatever the editor already has for the viewer's identity; if it has none, the strip reads "You".
- The control that replaces the photo stays reachable and keeps its accessible name; place it directly under the polaroid.
- Layout: a `@container` root; polaroid first, then the text box with its counter and the "Keep off share links" toggle. Under the polaroid below a 480px container, to its right from 480px, in a `min-w-0 flex-1` column. The text box is at least 4 rows tall.
- With no photo yet, the "Add your photo of the day" prompt and everything else render exactly as today: no polaroid.
- No behaviour change: every existing behaviour test must pass with at most selector updates.

- [ ] **Step 1: Failing tests:** with a photo, a `[data-slot="journal-polaroid"]` exists, the remove button is inside it, the img is not `object-cover` and has no `h-24`; with no photo there is no `[data-slot="journal-polaroid"]` and the add prompt is present; the note's text box follows the polaroid in the DOM.
- [ ] **Step 2–4:** red, implement, green (run the editor's whole test file: all prior behaviour tests still pass).
- [ ] **Step 5:** task-done checks; commit `feat(journal): your own Journal photo is a polaroid`

---

### Task 3: The desktop Journal page packs its days, and "Today's journal" is a row

**Files:** `app/(app)/trips/[tripId]/journal/page.tsx` and its test; `components/trip/todays-journal.tsx` and its test.

**Interfaces:** consumes `JournalEntryView`'s `tilt`, `cap`, `capWithoutNote` and `JournalEditor`'s `tilt`, `cap`.

Rules:
- Journal page: the list of day Cards is a single column below `lg` (as now) and, from `lg`, CSS columns: `lg:columns-2 lg:gap-[18px]`, each day Card `break-inside-avoid` with a bottom margin equal to the gap; remove the grid classes that put days two to a row. Day order in the DOM is unchanged (newest first).
- Inside a day Card the slot grid (`grid grid-cols-1 gap-3 sm:grid-cols-2`) is unchanged. Pass `tilt` alternating by slot index (`"right"` for the first slot, `"left"` for the second) to both the editor and the entry view. Caps stay at the default 360.
- `TodaysJournal`: from `md` the viewer's editor and each other Traveller's entry sit in a wrapping row (`md:flex md:flex-wrap md:gap-x-6 md:gap-y-4`), each item `min-w-[300px] flex-1`. Pass `cap={200}` to both, and `capWithoutNote={260}` to the entry view; alternate `tilt` by index. Below `md` they stack as now. The 96px thumbnail markup for other Travellers' photos in this file goes: they render through `JournalEntryView`.

- [ ] **Step 1: Failing tests:** Journal page: the days container has `lg:columns-2` and each day Card `break-inside-avoid`; the two slots of a day receive opposite tilts. `TodaysJournal`: the row container has `md:flex`, `md:flex-wrap`; another Traveller's photo is inside a `[data-slot="journal-polaroid"]` with max height 200px when the entry has a note and 260px when it has none; no `h-24 w-24` thumbnail remains.
- [ ] **Step 2–4:** red, implement, green.
- [ ] **Step 5:** task-done checks; commit `feat(journal): the Journal page packs its days and Today's journal is a row`

---

### Task 4: The desktop Day view's Journal card spans the width

**Files:** `components/trip/day/day-slot.tsx` (the `data-day-body` block: a two-column grid whose right column, `data-day-side`, ends with `<JournalCard …/>`), `components/trip/day/journal-card.tsx`, and their tests.

**Interfaces:** consumes `JournalEntryView`'s and `JournalEditor`'s `tilt`, `cap`, `capWithoutNote`.

Rules:
- `JournalCard` moves out of `data-day-side` to be the next child of `data-day-body` after the two-column grid, at every width. First confirm it is the LAST child of `data-day-side` today; if it is, a phone (single column) shows the same things in the same order after the move. If it is not last, stop and report NEEDS_CONTEXT.
- Inside `JournalCard` the entries are a row from `lg`: a container `flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:gap-x-8`, each entry `min-w-0 lg:min-w-[360px] lg:flex-1`. The viewer's own editor comes FIRST, then the other Travellers (today the others come first): from `lg` only if reordering on a phone would change what a phone shows; otherwise at every width. Say which you did and why.
- Caps on this card: `cap={300}` for the editor and the entries, `capWithoutNote={360}` for the entries. Alternate `tilt` by position.
- The future-date state ("Opens on the day") and the heading are unchanged.
- The sticky behaviour of `data-day-side` (`lg:sticky … lg:data-tall:static`) must still work with one fewer child; do not change it.

- [ ] **Step 1: Failing tests:** in `day-slot`'s test the `[data-journal]` section is not inside `[data-day-side]` and is a later sibling of the grid inside `[data-day-body]`; in `journal-card`'s test the entries container has `lg:flex-row`, the editor precedes the other Travellers' entries, an entry's polaroid img has max height 300px with a note and 360px without; with three other Travellers each entry still has `lg:min-w-[360px]` and `min-w-0`.
- [ ] **Step 2–4:** red, implement, green.
- [ ] **Step 5:** task-done checks; commit `feat(days): the Day view's Journal card spans the width, one column per Traveller`

---

### After Task 4 (controller)

Phone and desktop screenshots of the Journal page, Day view and Home sent to Cam; whole-branch review; `npm test` + `npm run build` + `npm run test:integration`.
