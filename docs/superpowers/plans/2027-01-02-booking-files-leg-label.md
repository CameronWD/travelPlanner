# Booking files leg label Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A file listed under "Rest of this booking" shows its name on one line and the leg it is filed on underneath, so a long leg label no longer squeezes the name to one letter per line.

**Architecture:** One shared component, `AttachmentLinks`, renders these rows everywhere (Day view, Today view, Transport form, Tonight card, stay dialog). Its link becomes a column: a first row holding the paperclip and the name, and, only for a booking partner's file, a second row holding the leg label, which wraps.

**Tech Stack:** React, Tailwind classes, Vitest + Testing Library (jsdom).

**Spec:** Agreed in session on 2027-01-02, restated here in full:

- Problem: in "Rest of this booking" the leg label (`filedOn`, e.g. "ROME FIUMICINO Terminal: 3 → DOHA HAMAD INTERNATIONAL") is `shrink-0 whitespace-nowrap`, takes the whole row and overflows the screen; the name beside it is `min-w-0 [overflow-wrap:anywhere]` and collapses to one character per line.
- The leg label sits on its own line under the file name and wraps.
- The file name gets the full row width beside the paperclip.
- The link stays one tap target, with the accessible name "<file name> on <leg label>".
- Unchanged: a leg's own files (no `filedOn`) look exactly as before; the "Rest of this booking" heading and all wording; `components/trip/details-sheet.tsx`; `components/trip/transport-countdown.tsx`.

## Global Constraints

- Touch only `components/trip/attachment-links.tsx` and `components/trip/attachment-links.test.tsx`.
- No comments, no new props, no new files, no new dependencies.
- Every existing test in `attachment-links.test.tsx` keeps passing unchanged, except the one this plan replaces.
- Do not run `npm test`, `next build`, or any `feedback:*` script. Do not start a session, interview anyone, or touch the database.
- Commit on the current branch `fix/booking-files-leg-label`. Do not push.

## Review Focus

- A long leg label with no spaces at a break point (e.g. "ROME FIUMICINO Terminal: 3 → DOHA HAMAD INTERNATIONAL" at 320px): it wraps inside the row and never widens the page. Pinned by the `break-words` assertion in Task 1.
- A long unbroken file name on a partner file: still breaks inside the row. Pinned by the existing "lets a long unbroken file name wrap" test.
- A leg's own file (no `filedOn`): one row, paperclip centred on the name, 32-point touch height, as before. Pinned by the existing touch-height test plus the new "no second row" assertion.
- Screen reader name stays "eticket.pdf on Denpasar → Bangkok" (with the spaces). Pinned by the existing "labels a booking partner's file" test.
- jsdom cannot see layout, so the real proof is a 390px-wide screenshot, which the main session takes after Task 1.

---

### Task 1: Leg label on its own line

**Files:**
- Modify: `components/trip/attachment-links.tsx:12-16` (the `AttachmentLink` inside `FileList`)
- Test: `components/trip/attachment-links.test.tsx` (replace the last test, "keeps the filed-on date whole beside a long file name")

- [ ] **Step 1: Replace the last test with the failing one**

Delete `it("keeps the filed-on date whole beside a long file name", …)` and add:

```tsx
it("puts a booking partner's leg on its own line under the name, free to wrap", () => {
  const name = "Eurostar_eTicket_9014_LONDON-PARIS_2026-12-18_CONFIRMED.pdf";
  const leg = "ROME FIUMICINO Terminal: 3 → DOHA HAMAD INTERNATIONAL";
  render(<AttachmentLinks attachments={[att, { ...att, id: "a2", filename: name, filedOn: leg }]} />);
  const link = screen.getByRole("link", { name: `${name} on ${leg}` });
  const label = within(link).getByText(name);
  const legLabel = within(link).getByText(leg);
  expect(link.className).toMatch(/flex-col/);
  expect(label.parentElement).not.toBe(link);
  expect(label.parentElement).not.toContainElement(legLabel);
  expect(legLabel.className).toContain("break-words");
  expect(legLabel.className).not.toContain("shrink-0");
  expect(legLabel.className).not.toContain("whitespace-nowrap");
});

it("keeps a leg's own file to a single row", () => {
  render(<AttachmentLinks attachments={[att]} />);
  expect(screen.getByRole("link", { name: "boarding.pdf" }).children).toHaveLength(1);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run components/trip/attachment-links.test.tsx`
Expected: the two new tests FAIL; every other test passes.

- [ ] **Step 3: Restructure the link in `FileList`**

The exact shape (class lists are the decision; copy them):

```tsx
<AttachmentLink href={a.url} mime={a.mime}
  className="inline-flex w-full flex-col justify-center pointer-coarse:min-h-8 text-meta text-muted-foreground hover:text-foreground underline">
  <span className="flex min-w-0 items-center gap-1">
    <Paperclip className="size-3 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{attachmentName(a)}</span>
  </span>
  {a.filedOn ? <>{" "}<span className="break-words pl-4 text-muted-foreground/80"><span className="sr-only">on </span>{a.filedOn}</span></> : null}
</AttachmentLink>
```

`pl-4` lines the leg label up with the name (12px paperclip + 4px gap). The `{" "}` text node keeps the accessible name's space between name and "on".

- [ ] **Step 4: Run the file's tests**

Run: `npx vitest run components/trip/attachment-links.test.tsx`
Expected: all PASS.

- [ ] **Step 5: Task-done checks**

Run: `npx vitest related --run components/trip/attachment-links.tsx` — all PASS.
Run: `npx tsc --noEmit` — no errors.
Run: `npx eslint components/trip/attachment-links.tsx components/trip/attachment-links.test.tsx` — no errors.

- [ ] **Step 6: Commit**

```bash
git add components/trip/attachment-links.tsx components/trip/attachment-links.test.tsx
git commit -m "fix(files): a booking partner's leg sits under the file name instead of squeezing it"
```
