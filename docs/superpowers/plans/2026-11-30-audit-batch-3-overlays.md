# Audit batch 3: overlays Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone every menu a Traveller can reach is a bottom sheet with a drag handle, and every form overlay asks before throwing away what was typed.

**Architecture:** One `ResponsiveMenu` module with the same exports as `components/ui/dropdown-menu.tsx`: an anchored Radix dropdown from 768px, a `Sheet` + `DragSheetContent` below it. Converting a menu is then an import swap plus fixing what the swap exposes. For forms, the discard guard that lives inside `FormDialog` moves into `DialogContent` as an `isDirty` prop, so the plain Dialogs gain it without being rebuilt on `FormDialog`.

**Tech Stack:** Next.js, React 19, Radix (dropdown-menu, dialog), Tailwind, Vitest + Testing Library (happy-dom).

**Spec:** `docs/specs/2026-11-30-audit-rank-1-and-2.md`, decision D16. Audit: `docs/audits/2026-11-27-structure-audit.md` section 4, O-01 and O-04.

## Global Constraints

- You are a dispatched subagent. Do not run `npm run feedback:pull`, `feedback:resolve`, `feedback:accept`, or any session-start step. Do not read `.env.production.local` or `.env.vercel-prod`.
- Never open, capture, log or describe the days of the Frankfurt Stop.
- No schema change. No new dependency. No change to a menu's items, their order, or what a form submits.
- Tests: `TZ=UTC npx vitest run <files>` in the inner loop. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite or `next build` in a task.
- `test/setup.ts` stubs `matchMedia` so only `(min-width: 640px)` matches: a component that switches at 768px renders its phone form in tests unless the test calls `setMatchMedia(true)` as `components/day/day-add-menu.test.tsx:28` does.
- Commit with `git commit -m "<message>" -- <paths>`. No attribution lines. Never commit `AGENTS.md`.
- Zero comments unless the why is non-obvious. No JSDoc.
- Desktop (768px and up) must look and behave exactly as before for every menu.

## Scope rulings (from the code map)

Converted to `ResponsiveMenu` (reachable on a phone): `card-actions-menu` (`components/trip/card-actions.tsx`), `checklist-move` (`components/trip/checklist.tsx`), `day-picker` (`components/trip/day-picker-menu.tsx`), `hop-mode` (`components/trip/day/hop-mode-chooser.tsx`), `to-pay-row-menu` (`components/money/to-pay-row.tsx`), `traveller-menu` (`components/shell/account-menu.tsx` and its three hosts), `apply-template` (`components/trip/packing-templates-bar.tsx`), `share-day-picker` (`app/share/[token]/day-by-day-client.tsx`).

Converted from a Dialog to a phone sheet menu: `share-chooser` (`components/trip/share-chooser.tsx`) and `assign-chapter` (`components/trip/itinerary-manager.tsx` about line 2447). **Ruling:** neither has a trigger to anchor to (one opens on an event, the other after its parent menu has closed), so on a desktop they stay the centred Dialog they are. The spec's "anchored menus on desktop" is not built for these two; recorded in Task 5.

Left alone, with the reason:
- `day-section-add`, `idea-picker`, `more-ideas`, `trips-overflow`, `trip-switcher`: not rendered below 768px.
- `plan-switcher`: unreachable (`WHAT_IF_PLANS_HIDDEN`).
- `chapters-menu`, `wishlist-add-menu`, the Plan and Day add menus: already a sheet on a phone after batches 1 and 2. If either is still a `DropdownMenu` on a phone when this batch starts, convert it in Task 2.
- `notifications`: a feed, and its CSS reads a Radix dropdown variable.

Form overlays that get the guard: `add-stop`, `adjust-dates`, `booking-import`, `checklist-edit-item`, `cost-editor`, `file-move`, `file-title`, `globe-share`, `make-it-fit`, `marker-form`, `other-cost-editor`, `packing-save-template`, `paid-how-much`, `rate-cell`, `refund`, `sign-in`, `surprise-for`; plus `reminder-form` and `schedule-item`, which use `FormDialog` but never report changes.

Left alone: `add-from-globe` and `cover-uploader` (every change saves at once), `name-dialog` (cannot be dismissed), `fork-create` and `fork-rename` (unreachable).

## Review Focus

1. A menu opened from inside a Dialog (the day picker in the idea sheet, a To pay row inside All costs, a card's ··· inside the stay dialog): the sheet is menu height, not 90% of the screen, and closing it leaves the Dialog open. Test in Task 1.
2. Picking a row that opens a dialog: focus lands in the new dialog, not back on the menu's trigger. Test in Task 1.
3. A form overlay opened and closed untouched: it closes with no prompt, including overlays whose state is seeded after mount (booking import's phases, make it fit's proposed trim, add a stop's derived defaults). Tests in Task 4.
4. The X button and a Cancel built on `DialogClose`, with changes typed: both ask. Test in Task 3.
5. A stacked dialog on top of a dirty one (a confirm over the Marker form, a FormDialog over booking import): closing the top one does not prompt for the one beneath. Test in Task 3.

---

### Task 1: `ResponsiveMenu`

**Files:**
- Create: `components/ui/responsive-menu.tsx`, `components/ui/responsive-menu.test.tsx`
- Modify: `components/plan/drag-sheet-content.tsx` only to add the prop below

**Interfaces (produced):** the same six names and props as the dropdown module, so a conversion is an import swap:

```ts
export function ResponsiveMenu(props: { open?: boolean; onOpenChange?: (open: boolean) => void; children: React.ReactNode }): JSX.Element
export const ResponsiveMenuTrigger   // same props as DropdownMenuTrigger (asChild, disabled)
export function ResponsiveMenuContent(props: DropdownMenuContentProps & { title?: string }): JSX.Element
export function ResponsiveMenuItem(props: DropdownMenuItemProps): JSX.Element   // onSelect, asChild, disabled, inset, className
export function ResponsiveMenuLabel, ResponsiveMenuSeparator
```

Behaviour:
- `useMediaQuery("(min-width: 768px)")`: `false` renders the sheet form; `true` and `null` (server, hydration) render the Radix dropdown parts unchanged, passing every prop through.
- Sheet form: `Sheet` + `DragSheetContent hideCloseIcon` with `aria-label` from `title` (default `Menu`). Items are `<button>`s (or the `asChild` child) in a `role="group"`, at least 44px tall. Selecting an item closes the sheet, then calls `onSelect`; an `onSelect` that calls `event.preventDefault()` keeps it open, as Radix does. `align`, `side`, `sideOffset` and `collisionPadding` are ignored.
- Focus: when an item was picked, `onCloseAutoFocus` is prevented so a dialog opened by that item keeps focus (copy the `picked` ref from `components/day/day-add-menu.tsx`). Closing without a pick returns focus to the trigger.
- `DragSheetContent` gains `compact?: boolean`; when true it does not add `min-h-[90dvh]` even inside a `SheetDepthProvider`. `ResponsiveMenuContent` always passes it.
- The content's `className` applies to the dropdown form only, except that a `data-theme` / `light` class pair is passed to the sheet too (the public share page forces light).

- [ ] **Step 1:** Tests, phone form (default stub): trigger opens a `dialog`; items are buttons; picking one calls `onSelect` and closes; `preventDefault` keeps it open; a disabled item does nothing; inside a `SheetDepthProvider` the content has no `min-h-[90dvh]` class and an outer open Dialog stays open after the menu closes (Review Focus 1); after a pick, focus is not moved to the trigger (Review Focus 2); after Escape it is.
- [ ] **Step 2:** Tests, desktop form (`setMatchMedia(true)`): renders `role="menu"` with `menuitem`s and passes `align` through.
- [ ] **Step 3:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(ui): one menu that is a bottom sheet on a phone and an anchored menu on a desktop`.

### Task 2: Convert the reachable menus

**Files:** the eight files in the scope rulings, their tests, and the three traveller-menu hosts (`app/(app)/layout.tsx`, `components/shell/dock-extras.tsx`, `components/shell/sidebar-footer.tsx`) with `components/ui/sign-out-button.tsx`.

For each menu: swap the dropdown imports for the `ResponsiveMenu` ones, pass a `title` (`Card actions`, `Move to list`, `Pick a day`, `How you travel this hop`, `Cost actions`, `Account`, `Packing templates`, `Jump to a day`), then fix what the swap exposes:
- `apply-template`: each row is an item plus a separate delete button. In the sheet form the row is a flex row holding both; the delete button still opens its confirm and does not close the sheet first.
- `hop-mode`: keep the Check icon and `aria-current` on the chosen row; keep `disabled` while pending.
- `traveller-menu`: `AccountMenuContent`'s `asChild` Link items and `SignOutMenuItem` (async `onSelect`, may raise an offline confirm) must work in both forms. Only the phone header host (`app/(app)/layout.tsx:189`) ever renders the sheet; the Dock and Sidebar hosts are 768px and up.
- `share-day-picker`: the sheet carries the forced light theme.
- `card-actions-menu`: `MoreActionsMenu` is shared; its desktop callers must be unchanged.
- Test files that query `menuitem` for these components either call `setMatchMedia(true)` to keep testing the desktop form, or assert the phone form; each converted component gets at least one phone-form test (opens as a sheet, a pick fires the handler).
- The eight test files that `vi.mock("@/components/ui/dropdown-menu")` need the same mock for `@/components/ui/responsive-menu` where the mocked component is now a `ResponsiveMenu`.

- [ ] **Step 1:** Convert one menu (`hop-mode`) test-first as the pattern; run its tests.
- [ ] **Step 2:** Convert the other seven the same way, one commit per menu or per closely related pair.
- [ ] **Step 3:** `TZ=UTC npx vitest related --run` over every changed source file; tsc; eslint. Expected: PASS.
- [ ] **Step 4:** Commit message form: `feat(menus): <the menu> is a bottom sheet on a phone`.

### Task 3: The discard guard moves into `DialogContent`

**Files:** `components/ui/dialog.tsx` (+ test), `components/ui/form-dialog.tsx` (+ test)

**Interfaces:**
- `DialogContentProps` gains `isDirty?: boolean`.
- `components/ui/dialog.tsx` exports `useDialogDirty(values: unknown): void`: snapshots `JSON.stringify(values)` on first render and reports dirtiness to the nearest `DialogContent` through context. `useFormDirty` in `form-dialog.tsx` becomes a re-export of it, returning what it returns today.
- `FormDialog` passes its `isDirty` through and no longer owns a guard of its own.

Behaviour of a `DialogContent` that is dirty (by prop or by a descendant's `useDialogDirty`):
- Outside pointer down, Escape, the X button and any `DialogClose` inside it are intercepted: the inline `role="alertdialog"` panel shows `Discard changes?` with `Keep editing` (autofocused) and `Discard`. `Discard` closes; `Keep editing` returns to the form with its state intact.
- A programmatic `onOpenChange(false)` from the form's own successful submit closes without asking. Callers that close through `DialogClose` after saving must not prompt: the guard is skipped for a `DialogClose` whose button has `type="submit"`, and callers that close in a submit handler call `onOpenChange(false)` directly.
- Not dirty: every close path behaves as today.
- Only the topmost open dialog guards (Review Focus 5): events that originate in a dialog stacked above are ignored, as `form-dialog.test.tsx`'s stacked case already requires.

- [ ] **Step 1:** Move the existing `form-dialog.test.tsx` guard cases to run against `DialogContent isDirty` as well, and add: X asks when dirty (Review Focus 4); a `DialogClose` Cancel asks when dirty; a submit-type close does not; `useDialogDirty` with unchanged values never prompts; the stacked case.
- [ ] **Step 2:** Run (FAIL), implement, run (PASS), including the whole of `dialog.test.tsx` (90 cases) and `form-dialog.test.tsx`. Task-done checks. Commit: `feat(ui): any dialog can ask before discarding changes, from every way of closing it`.

### Task 4: Guard the form overlays

**Files:** the 19 overlays in the scope rulings (paths in the audit's code map: `components/plan/mobile/add-stop-sheet.tsx`, `components/trip/itinerary-manager.tsx` (adjust dates), `components/booking-import/booking-import-sheet.tsx`, `components/trip/checklist.tsx` (EditItemForm), `components/trip/cost-editor.tsx`, `components/trip/file-move-dialog.tsx`, `components/trip/file-title-dialog.tsx`, `components/globe/globe-invite-button.tsx`, `components/trip/make-it-fit.tsx`, `components/globe/marker-form.tsx`, `components/trip/other-cost-editor.tsx`, `components/trip/packing-templates-bar.tsx` (SaveTemplateForm), `components/money/paid-confirm.tsx`, `components/trip/rates-panel.tsx` (RateRow), `components/money/refund-dialog.tsx`, `app/landing/email-sign-in.tsx`, `components/plan/surprise-dialog.tsx`, `components/trip/add-reminder-dialog.tsx`, `components/trip/schedule-item-dialog.tsx`) and their tests.

For each: call `useDialogDirty({...the form's state values})` in the component that holds the state (it must render inside the `DialogContent`), or pass `isDirty` where the state lives outside it. Then check the three false-dirty risks:
- `booking-import`: dirty means pasted text is non-empty, or there are parsed entries not yet confirmed. The `phase` value alone is not a change.
- `make-it-fit`: the baseline is the proposed trim it opens with, so untouched means not dirty.
- `add-stop`: defaults derived after mount (nights, the rough-after Stop) are part of the baseline; if they are set in an effect, pass `isDirty` computed against those defaults instead of using the snapshot hook.
- `marker-form` renders its own confirm today: remove it in favour of the shared guard if they would double up.
- `surprise-for`: dirty is `forIds` differing from `initialForIds` as sets.

- [ ] **Step 1:** For each overlay add two tests: opened and closed untouched closes with no prompt (Review Focus 3); with one field changed, Escape shows `Discard changes?`.
- [ ] **Step 2:** Run (the dirty cases FAIL), implement overlay by overlay, run (PASS). Commit in groups by area: money, plan, files, globe, checklists and packing, the rest. Message form: `fix(<area>): closing with changes asks before discarding`.

### Task 5: Share and Assign to chapter; records; the overlay harness

**Files:** `components/trip/share-chooser.tsx` (+ test), `components/trip/itinerary-manager.tsx` (assign chapter) (+ test), `scripts/layout-audit/overlays.ts` (+ `overlays.test.ts`), `scripts/layout-audit/action.ts` if a recipe there clicks a converted menu, `CONTEXT.md`, `docs/audits/2026-11-27-structure-audit.md`

- Below 768px, Share and Assign to chapter render as a `Sheet` + `DragSheetContent compact` list of the same buttons; from 768px they stay the centred Dialog. Share keeps its async link loading and waits for `navigator.share` as now.
- Layout-audit recipes: on phone profiles a converted menu now opens as `role: "dialog"`, and `openOverlay` refuses a click while a dialog is open unless the step has `within: "dialog"`. Split the affected recipes into phone and desktop pairs the way `ADD_ITEM_RECIPES` does (`traveller-menu`, `hop-mode`, any recipe with a `menuitem` step after a converted trigger, and `action.ts`'s "Delete cost" inside All costs). Update the pinned counts in `overlays.test.ts`.
- `CONTEXT.md`, glossary only: define **Sheet** (slides up from the foot of a phone screen), **Dialog** (centred, on a desktop), **Menu** (a short list of actions: a sheet on a phone, anchored to its button on a desktop). `_Avoid_: popover, modal` as words shown to Travellers.
- Audit: mark O-01 and O-04 `Built 30 Nov, spec D16`, with one line each naming what was left alone and why (the scope rulings above), including the Share / Assign to chapter desktop ruling.

- [ ] **Step 1:** Tests for the two sheet forms; `TZ=UTC npx vitest run scripts/layout-audit`.
- [ ] **Step 2:** Implement; run; task-done checks.
- [ ] **Step 3:** Commits: `feat(menus): Share and Assign to chapter are sheets on a phone`, `docs: sheets, dialogs and menus defined, and the overlay findings marked as built`.

## Order and lanes

Task 1, then Task 2. Task 3, then Task 4. The two pairs run alongside each other (Task 2 and Task 4 both touch `components/trip/checklist.tsx` and `components/trip/packing-templates-bar.tsx`: Task 4 takes those two files only after Task 2 has committed them). Task 5 last.

## Batch checks (the orchestrator, before the push)

`npm test`, `npm run build`, `npm run test:integration`; `npm run audit:layout` on phone and desktop profiles, reading every converted menu's phone capture and one dirty-close capture per form area; a whole-branch review on the strongest model.
