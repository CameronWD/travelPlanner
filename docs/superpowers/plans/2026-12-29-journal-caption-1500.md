# Journal caption 1500 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Journal caption may be 1500 characters, and the "Saved · n / 1500" status line sits under the caption box.

**Architecture:** One constant, `JOURNAL_NOTE_MAX` in `lib/journal-window.ts`, already drives the editor, the server action and the Outbox; Task 1 changes it and every word that quotes it. Task 2 moves the existing `CaptionStatus` element out of `EntryLayout`'s header slot to directly beneath `CaptionField` in the three entry components of `components/trip/journal-editor.tsx`.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before touching framework APIs; neither task should need to), React, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-29-journal-caption-1500.md`

## Global Constraints

- The limit is exactly `1500` characters. Never write the number in component or server code: read `JOURNAL_NOTE_MAX`.
- No schema change, no migration, no new dependency.
- No clamp, truncation or "read more" on any caption. Do not touch `app/share/**`.
- Zero new code comments unless a WHY is non-obvious; no JSDoc. Existing comments that quote 500 are corrected, not expanded.
- Do not add tests beyond the ones this plan names; update existing ones.
- You are a subagent, not a session: never run `npm run feedback:*`, `npm run db:seed*`, `npm test`, or `next build`.
- Per-task verification: `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- Commit with an explicit pathspec: `git commit -m "…" -- <paths>`. Branch is `feat/journal-caption-1500`; never push.

## Review Focus

1. A caption of exactly 1500 characters saves; 1501 is refused, by both `server/actions/journal.ts` and the Journal branch of `server/actions/outbox.ts`. (Task 1)
2. A stored caption between 501 and 1500 characters (over the old limit) now edits freely: no "Shorten to under …" note, Save enabled after a change. (Task 1)
3. A paste far over the limit is not truncated: the count reads e.g. `5000 / 1500` in destructive colour and Post/Save is disabled. (Task 1, existing over-limit tests at the new number)
4. With the caption box closed on a posted entry, no count shows anywhere. (Task 2)
5. The status line stays one `role="status"` element carrying label and count together, e.g. `Saved · 12 / 1500`. (Task 2)

---

### Task 1: The limit is 1500, and every word that quoted 500 follows

**Files:**
- Modify: `lib/journal-window.ts` (constant at line 18; docblock near line 71)
- Modify: `lib/journal-window.test.ts` (the `JOURNAL_NOTE_MAX` describe near line 124, and any boundary cases built on 500/501)
- Modify: `components/trip/journal-editor.test.tsx` (about 25 assertions and titles quoting 500, 501, 600; the `counter` helper regex at line 110)
- Modify: any other test that hardcodes the old limit. Find them: `grep -rn -E "\b(500|501|600)\b" --include=*.test.ts --include=*.test.tsx server lib components app tests | grep -i -E "journal|caption|outbox"`
- Modify: `server/actions/journal.ts` (comment near line 57), `lib/validations/journal.ts` (comment near line 7)
- Modify: `components/trip/help-guide.tsx:1154` ("up to 500 characters" → "up to 1500 characters")
- Modify: `docs/adr/0081-a-journal-entry-is-its-photo.md:22-23` (the aside becomes "still up to `JOURNAL_NOTE_MAX` characters, 1500 since 2026-12-29")
- Commit as-is (already edited or written, do not change): `CONTEXT.md`, `docs/specs/2026-12-29-journal-caption-1500.md`, `docs/superpowers/plans/2026-12-29-journal-caption-1500.md`

**Interfaces:**
- Produces: `JOURNAL_NOTE_MAX === 1500`. Task 2's tests match the counter text `/ \/ 1500/`.

- [ ] **Step 1: Make the constant's own test fail**

In `lib/journal-window.test.ts`:

```ts
describe("JOURNAL_NOTE_MAX", () => {
  it("is 1500", () => {
    expect(JOURNAL_NOTE_MAX).toBe(1500);
  });
});
```

Run: `npx vitest run lib/journal-window.test.ts` — Expected: FAIL, received 500.

- [ ] **Step 2: Move every existing limit test to the new number**

In each test found by the grep above and in `components/trip/journal-editor.test.tsx`: the limit 500 becomes 1500, the just-over value 501 becomes 1501, and a "legacy over the cap" fixture of 600 characters becomes 1600. Test titles follow. The `counter` helper matches `/ \/ 1500/`. Prefer `JOURNAL_NOTE_MAX` and `JOURNAL_NOTE_MAX + 1` where the test already imports from `@/lib/journal-window`; otherwise use the literals.

Add these two cases (Review Focus 1 and 2), in the style of their neighbours:

- `server/actions/journal.test.ts` (or wherever `saveJournalEntry`'s length test lives): "saves a caption of exactly 1500 characters" — body `"a".repeat(1500)` over an existing shorter body succeeds; the existing 1501 case stays the refusal, expecting `Journal entry must be 1500 characters or fewer`.
- `components/trip/journal-editor.test.tsx`: "a stored caption of 600 characters edits freely" — render a posted entry with `initialBody = "a".repeat(600)`, open the caption box, expect `screen.queryByText(/shorten to under/i)` to be null and the counter to read `600 / 1500` without the destructive class.

Run: `npx vitest run lib/journal-window.test.ts components/trip/journal-editor.test.tsx <other changed test files>` — Expected: FAIL on the limit assertions.

- [ ] **Step 3: Change the constant**

`lib/journal-window.ts`: `export const JOURNAL_NOTE_MAX = 1500;`. Correct the three comments that say 500 (`lib/journal-window.ts`, `server/actions/journal.ts`, `lib/validations/journal.ts`) to 1500.

Run the same vitest command — Expected: PASS.

- [ ] **Step 4: Words**

Help guide and ADR 0081 as listed under Files. Then confirm nothing user-facing still says 500 about the Journal:

Run: `grep -rn -E "\b500\b" --include=*.ts --include=*.tsx components app server lib | grep -i -E "journal|caption"` — Expected: no output.

- [ ] **Step 5: Task-done checks**

Run: `npx vitest related --run lib/journal-window.ts server/actions/journal.ts lib/validations/journal.ts components/trip/help-guide.tsx` then `npx tsc --noEmit` then `npx eslint <changed files>` — Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add CONTEXT.md docs/specs/2026-12-29-journal-caption-1500.md docs/superpowers/plans/2026-12-29-journal-caption-1500.md
git commit -m "feat(journal): a caption can be 1500 characters" -- <every changed path, plus the three above>
```

---

### Task 2: The status line sits under the caption box

**Files:**
- Modify: `components/trip/journal-editor.tsx` — `EntryLayout` (line 63), `CaptionStatus` (line 90), and the three callers: `PostedEntry` (status at 412, field at 417), `DraftEntry` (606, 631), `WaitingEntry` (762, 821)
- Test: `components/trip/journal-editor.test.tsx`

**Interfaces:**
- Consumes: `JOURNAL_NOTE_MAX === 1500` from Task 1; the test file's `counter()` helper.

- [ ] **Step 1: Write the failing tests**

Add one describe, "status line sits under the caption box", with a case for each of the three components, built from the file's existing render helpers for a draft, a posted entry with its box open, and a waiting Outbox item in edit:

```ts
const box = screen.getByRole("textbox", { name: "Caption" });
const status = counter();
expect(box.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
expect(box.parentElement).toBe(status.parentElement);
expect(status.className).toContain("text-right");
```

For the posted entry also assert the whole line: `expect(status.textContent).toBe("Saved · 12 / 1500")` for a 12-character stored caption (Review Focus 5). The existing tests that the counter is absent while the box is closed (`queryByText(/ \/ 1500/)` is null) stay as they are and must keep passing (Review Focus 4).

If `Textarea` wraps its `<textarea>` in an element of its own, compare against that wrapper's parent instead and say so in your report.

Run: `npx vitest run components/trip/journal-editor.test.tsx` — Expected: the three new cases FAIL (status precedes the box).

- [ ] **Step 2: Move the line**

- In each of the three callers, replace the lone `<CaptionField … />` with:

```tsx
<div className="space-y-1">
  <CaptionField … />
  <CaptionStatus … />
</div>
```

passing `CaptionStatus` exactly the props that caller passes today (`label={savedLabel}` only in `PostedEntry`). It renders whenever the field renders; the `boxOpen` / `edit` conditions already guard the field.
- Add `text-right` to `CaptionStatus`'s `<p>` classes.
- Remove the `status` prop from all three `<EntryLayout>` calls, then from `EntryLayout` itself, whose header row becomes just the date label (drop the now-pointless `justify-between`). If any other caller of `EntryLayout` passes `status`, stop and report instead.
- The "Shorten to under … to edit" note, `HiddenSwitch`, errors and buttons keep their order after the new wrapper.

Run: `npx vitest run components/trip/journal-editor.test.tsx` — Expected: PASS, whole file.

- [ ] **Step 3: Task-done checks**

Run: `npx vitest related --run components/trip/journal-editor.tsx` then `npx tsc --noEmit` then `npx eslint components/trip/journal-editor.tsx components/trip/journal-editor.test.tsx` — Expected: all pass. If `scripts/design-drift.baseline.test.ts` exists, also run `npx vitest run scripts/design-drift.baseline.test.ts`; if it fails on a count this change moved, report it and do not edit the baseline.

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(journal): the caption's status line sits under the box" -- components/trip/journal-editor.tsx components/trip/journal-editor.test.tsx
```

---

## After the tasks (orchestrator)

1. Whole-branch review, one fix wave if needed.
2. Screenshots at phone width (375px) per the spec's Proof section: local dev server on port 3100 with the local database and blank Maps/Anthropic/Nominatim keys, Google hosts blocked.
3. Gates once: `TZ=UTC npx vitest run -c .vitest.gates.config.ts`, `npm run build:local`, `npm run test:integration` when the local database is up.
