# Phone dialogs and the portrait cover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A portrait cover is never cropped to a strip below 1024px; on a phone a dialog's Save/Cancel scrolls with the form, a form does not open the keyboard by itself, and time fields stay inside their column.

**Architecture:** Four independent changes. A is breakpoint changes (`sm` to `lg`) in three files. B and C both live in `components/ui/dialog.tsx` (B first, then C) so every dialog inherits them. D is in the shared `components/ui/input.tsx`.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using a Next API you are unsure of), React 19, Tailwind 4, Radix Dialog, Vitest + Testing Library (jsdom).

**Spec:** `docs/specs/2026-12-03-phone-dialogs-and-portrait-cover.md`

## Global Constraints

- "Phone" for dialogs means below `sm` (640px): `DESKTOP_QUERY` in `lib/viewport.ts`, read through `useIsDesktopDialog()` in `components/ui/dialog.tsx`. Do not invent another breakpoint.
- From `sm` up, dialogs behave exactly as today (docked footer, first field focused). From `lg` up, the Trip Home is untouched.
- Zero comments by default; comment only a non-obvious WHY. When a changed line makes an existing comment false, fix that comment. No JSDoc on new code unless the neighbouring code has it.
- No features beyond the spec. No refactors.
- You are a subagent: do NOT run `npm run feedback:pull` or any `feedback:*` script, and do not run session-start steps from `CLAUDE.md`.
- Verification per task (never the full suite, never `next build`):
  `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- Commit at the end of each task. No attribution lines in commit messages. No `Resolves-Feedback:` trailer.

## Review Focus

1. A dialog whose content is shorter than the sheet on a phone: the footer must still sit directly under the content with its own padding as the only space beneath it (Task 2 keeps the existing padding tests green).
2. A field focused near the bottom of a phone sheet while the in-flow footer is off-screen below: `revealFocusedField` must not measure against an off-screen footer (Task 2 test).
3. A dialog that opts in to the keyboard (`keyboardOnOpen`) on a phone must still focus its `autoFocus` field (Task 3 test).
4. On a phone, a non-text `autoFocus` (the "Keep editing" / confirm buttons) must keep focus: only text-entry elements are refused (Task 3 test).
5. A `datetime-local` `Input` given its own `className` (Transport's boxes) must still carry the shrink classes (Task 4 test).

---

### Task 1: Portrait cover uses the phone treatment below `lg`

**Files:**
- Modify: `components/trip/home/countdown-hero.tsx` (the `data-testid="countdown-cover"` div and the `phoneCover` prop comment)
- Modify: `components/trip/home/portrait-cover-frame.tsx`
- Modify: `app/(app)/trips/[tripId]/page.tsx` (lines ~183-216, ~289)
- Modify: `app/(app)/trips/[tripId]/layout.tsx` (comment at ~182 only)
- Test: `components/trip/home/countdown-hero.test.tsx`, `components/trip/home/portrait-cover-frame.test.tsx`, `app/(app)/trips/[tripId]/page.test.tsx`

- [ ] **Step 1: Update the tests to the new breakpoints (they fail)**

  - `countdown-hero.test.tsx` "is a small tilted polaroid, phones only": expect classes `["lg:hidden", "w-24", "sm:w-32", "rotate-[4deg]"]` and `not.toContain("sm:hidden")`. Rename to "is a small tilted polaroid below lg".
  - `portrait-cover-frame.test.tsx`: expect `["shrink-0", "lg:hidden"]`, `not.toContain("sm:hidden")`.
  - `page.test.tsx`: the three assertions on `"max-sm:hidden"` (band card, `data-cover-class`, and the `not.toContain` in the `it.each`) become `"max-lg:hidden"`; rename "below sm" to "below lg" in those test names.

- [ ] **Step 2: Run** `npx vitest run components/trip/home/countdown-hero.test.tsx components/trip/home/portrait-cover-frame.test.tsx "app/(app)/trips/[tripId]/page.test.tsx"` — the edited tests FAIL.

- [ ] **Step 3: Implement**

  - `countdown-hero.tsx`: on the polaroid div, `sm:hidden` → `lg:hidden`, add `sm:w-32` after `w-24`; `CoverPhotoImage` `sizes="(min-width: 640px) 128px, 96px"`.
  - `portrait-cover-frame.tsx`: wrapper `sm:hidden` → `lg:hidden`.
  - `page.tsx`: both `"max-sm:hidden"` → `"max-lg:hidden"` (the `cover` band and `coverClassName`).
  - Correct the comments in these files and in `layout.tsx` that say "phones only", "below sm", "sm:hidden", "from sm the band returns" so they say below `lg`.

- [ ] **Step 4: Run the Step 2 command** — PASS. Then the Global Constraints verification for the changed source files.

- [ ] **Step 5: Commit** — `fix(home): a portrait cover keeps its polaroid and frame up to lg, not a cropped band`

---

### Task 2: The dialog footer scrolls with the form on a phone

**Files:**
- Modify: `components/ui/dialog.tsx` (`DialogFooter` ~495-520, `revealFocusedField` ~99-123, the scroll body's class list ~335-345, and the comments around them)
- Test: `components/ui/dialog.test.tsx`

**Interfaces:**
- Produces: `DialogFooter` with unchanged props; `data-slot="dialog-footer"` unchanged.

- [ ] **Step 1: Write/adjust tests in `dialog.test.tsx`**

  In `describe("DialogFooter")`:
  - Replace "pins to the bottom of the scroll body so actions stay reachable on tall forms" with:

    ```tsx
    it("docks from sm only: on a phone it is the last thing in the scroll body", () => {
      // render as the old test did
      const classes = footer.className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(["sm:sticky", "sm:bottom-0", "bg-background"]));
      expect(classes).not.toContain("sticky");
      expect(classes).not.toContain("bottom-0");
    });
    ```
  - "scroll body carries scroll-pb-24 beside its sticky footer": expect the body to contain `sm:scroll-pb-24` and not `scroll-pb-24`.
  - In "Scroll-aware edges", the footer's shadow test: the `more-below` shadow class must be `sm:`-prefixed (`sm:group-data-[more-below]/dialog-body:shadow-[...]`); assert the unprefixed class is absent.
  - Add to the focus-reveal group (uses the existing `renderForm`/`rect` helpers):

    ```tsx
    it("an in-flow footer below the visible body is not an edge: the body's bottom is", () => {
      const { footer, scrollBy } = renderForm();
      footer.getBoundingClientRect = () => rect(1200, 1278); // scrolled out of view below
      const notes = screen.getByRole("textbox", { name: "Notes" });
      notes.getBoundingClientRect = () => rect(800, 896); // runs past the body's bottom (844)
      fireEvent.focus(notes); // or however the neighbouring tests focus
      expect(scrollBy).toHaveBeenCalledWith({ top: 896 - 844 + 16 });
    });
    ```
  - Any other existing assertion that names `sticky`/`bottom-0` on the footer (e.g. ~line 592) becomes `sm:sticky`/`sm:bottom-0`.

- [ ] **Step 2: Run** `npx vitest run components/ui/dialog.test.tsx` — the new/edited tests FAIL.

- [ ] **Step 3: Implement in `dialog.tsx`**

  - `DialogFooter`: `sticky bottom-0 z-10` → `sm:sticky sm:bottom-0 sm:z-10`; prefix the `group-data-[more-below]/dialog-body:shadow-[...]` class with `sm:`. Keep padding, `group-data-[keyboard=open]/dialog:pb-3`, and the flex classes as they are.
  - Scroll body: `scroll-pb-24` → `sm:scroll-pb-24`. Keep `has-[[data-slot=dialog-footer]]:pb-0`.
  - `revealFocusedField`: `footerEdge = footer ? Math.min(footer.getBoundingClientRect().top, bodyBox.bottom) : bodyBox.bottom`.
  - Update the comments on `DialogFooter`, `revealFocusedField` and the keyboard block so they describe: docked from sm; in the flow below it (spec 2026-12-03-phone-dialogs-and-portrait-cover §B).

- [ ] **Step 4: Run** `npx vitest run components/ui/dialog.test.tsx` — PASS (whole file). Then the Global Constraints verification for `components/ui/dialog.tsx`. If a test in another file asserted the footer is `sticky`, update it to `sm:sticky`.

- [ ] **Step 5: Commit** — `fix(dialog): on a phone Save and Cancel scroll with the form instead of docking`

---

### Task 3: A dialog does not open the keyboard by itself on a phone

**Files:**
- Modify: `components/ui/dialog.tsx` (`DialogContentProps`, `DialogSheet`, and wherever `DialogContent` forwards props)
- Modify: `components/plan/mobile/add-stop-sheet.tsx` (pass `keyboardOnOpen`)
- Modify: `components/command-palette.tsx` (pass `keyboardOnOpen`)
- Test: `components/ui/dialog.test.tsx`

**Interfaces:**
- Consumes: `useIsDesktopDialog()`, `contentRef`/`setContent` already in `DialogSheet`.
- Produces: `DialogContent` prop `keyboardOnOpen?: boolean` (default `false`): "On a phone, let this dialog focus a text field as it opens. For a dialog whose only job is typing (search)."

**Behaviour to build (phone = `!isDesktop`, and `keyboardOnOpen` false):**
1. Radix `onOpenAutoFocus`: call `event.preventDefault()` and focus the content frame (`contentRef.current?.focus({ preventScroll: true })`); the caller's own `onOpenAutoFocus` is NOT called. (Radix would otherwise focus the first tabbable element, often the first input. The frame already has `tabIndex={-1}` from Radix.)
2. A React `autoFocus` field inside the content focuses during commit, before Radix asks, and Radix then skips `onOpenAutoFocus` altogether. So, in a `useLayoutEffect` that runs once on mount: if `document.activeElement` is inside the content frame and is a text-entry element, focus the content frame instead (`preventScroll: true`). Text-entry = `<textarea>`, a `contenteditable` element, or an `<input>` whose type is not one of `button, submit, reset, checkbox, radio, file, range, color, image, hidden`. Write this as a small module-level function `opensKeyboard(el: Element): boolean` in `dialog.tsx`.
3. Desktop, or `keyboardOnOpen`: nothing changes; the caller's `onOpenAutoFocus` is passed through untouched.

Read `components/feedback/feedback-launcher.tsx` ~600-700 before starting: it passes its own `onOpenAutoFocus` that focuses its write box. Check which component it passes it to. If it is this file's `DialogContent`, rule 1 applies to it on a phone (Feedback is on the spec's "stops grabbing focus" list) and its tests may need a phone/desktop split; if it is a different primitive (a Sheet), leave Feedback alone and say so in your report.

- [ ] **Step 1: Write the failing tests** in a new `describe("no keyboard on open on a phone (spec 2026-12-03-phone-dialogs-and-portrait-cover §C)")` in `dialog.test.tsx`, using the file's existing `setMatchMedia(false|true)` helper and a trigger-opened dialog like `KeyboardExample`:

  ```tsx
  it("phone: an autoFocus text field does not keep focus; the sheet itself has it", ...)
  //   <input aria-label="Title" autoFocus />  → expect(screen.getByRole("dialog")).toHaveFocus()
  it("phone: with no autoFocus, the first field is not focused either", ...)
  //   <input aria-label="Title" />            → expect(screen.getByLabelText("Title")).not.toHaveFocus(); dialog has focus
  it("phone: a textarea with autoFocus is refused too", ...)
  it("phone: an autoFocus button keeps focus (confirmations)", ...)
  //   <button autoFocus>Keep</button>         → button has focus
  it("phone: keyboardOnOpen lets the autoFocus field keep focus", ...)
  //   <DialogContent keyboardOnOpen>          → Title has focus
  it("phone: the caller's onOpenAutoFocus is not called; with keyboardOnOpen it is", ...)
  it("desktop: the autoFocus field keeps focus", ...)   // setMatchMedia(true)
  it("phone: tapping a field after open focuses it", ...) // user.click(Title) → Title has focus
  ```

- [ ] **Step 2: Run** `npx vitest run components/ui/dialog.test.tsx` — new tests FAIL.

- [ ] **Step 3: Implement** the behaviour above in `dialog.tsx`; pass `keyboardOnOpen` on `DialogContent` in `add-stop-sheet.tsx` and `command-palette.tsx`. One short comment above the layout effect saying why `onOpenAutoFocus` alone is not enough (React `autoFocus` lands first and Radix then never asks).

- [ ] **Step 4: Run** `npx vitest run components/ui/dialog.test.tsx` — PASS. Then the Global Constraints verification for the three changed source files (`vitest related` will run every dialog-using form's tests: a form test that asserted the Title has focus on open under a phone viewport must now assert it under a desktop viewport, or assert no focus on a phone; fix those tests, do not weaken the rule).

- [ ] **Step 5: Commit** — `fix(dialog): a form does not open the keyboard by itself on a phone`

---

### Task 4: Time fields stay inside their column

**Files:**
- Modify: `components/ui/input.tsx`
- Test: `components/ui/input.test.tsx`

- [ ] **Step 1: Write the failing tests**

  ```tsx
  it.each(["date", "time", "datetime-local"])("a %s field gives up the native minimum width", (type) => {
    render(<Input type={type} aria-label="f" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f").className.split(/\s+/)).toEqual(expect.arrayContaining(["appearance-none", "min-w-0", "text-left"]));
  });
  it.each(["time", "datetime-local"])("marks an empty %s field, and not one with a value", (type) => {
    const value = type === "time" ? "09:30" : "2026-12-04T09:30";
    const { rerender } = render(<Input type={type} aria-label="f" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f")).toHaveAttribute("data-empty");
    rerender(<Input type={type} aria-label="f" value={value} onChange={() => {}} />);
    expect(screen.getByLabelText("f")).not.toHaveAttribute("data-empty");
  });
  it("a datetime-local field with its own classes still gives up the native minimum width", () => {
    render(<Input type="datetime-local" aria-label="f" className="h-auto border-0 p-0" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f").className.split(/\s+/)).toEqual(expect.arrayContaining(["appearance-none", "min-w-0"]));
  });
  it("a text field keeps its native appearance", () => {
    render(<Input aria-label="t" />);
    expect(screen.getByLabelText("t").className.split(/\s+/)).not.toContain("appearance-none");
  });
  ```

- [ ] **Step 2: Run** `npx vitest run components/ui/input.test.tsx` — new tests FAIL.

- [ ] **Step 3: Implement** in `input.tsx`: one `const native = type === "date" || type === "time" || type === "datetime-local"`; `empty` and the existing date class string key off `native`; add `min-w-0` to that class string. One short comment: iOS Safari gives these inputs a minimum width of their own unless appearance is none (spec 2026-12-03-phone-dialogs-and-portrait-cover §D).

- [ ] **Step 4: Run** `npx vitest run components/ui/input.test.tsx` — PASS. Then the Global Constraints verification for `components/ui/input.tsx`.

- [ ] **Step 5: Commit** — `fix(input): time fields no longer run off the side of a phone sheet`
