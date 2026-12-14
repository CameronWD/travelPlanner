# Outbox queue chip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A waiting Outbox thing says whether it is offline, in queue or between tries; the Outbox sheet gets "Try now"; opening the app skips a leftover wait between tries.

**Architecture:** The chip's label becomes a pure function of the item's `status` and `error` plus two flags (app stale, phone online). The provider exposes `sendNow()` on the Outbox context, which is the existing `drain({ wake: true })`, and its mount drain wakes too.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API), React 19 with React Compiler, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-14-outbox-queue-chip.md`

## Global Constraints

- Exact copy: `Waiting for signal`, `Trying again soon`, `In queue`, `Sending…`, `Needs app update`, `Couldn't send`, button `Try now`.
- "Needs app update" wins over every waiting/sending label, as now.
- Zero comments unless the why is non-obvious. No JSDoc. No features beyond the spec. No new dependencies.
- Do not run any `npm run feedback:*` command. Do not run `npm test`, `next build` or `vitest related` (it hangs in this checkout).
- Task-done checks: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <test files>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- `.vitest.gates.config.ts`, `AGENTS.md` and `designhandover/` are untracked on purpose: never `git add` them. Stage files by name.
- No attribution lines in commit messages.

## Review Focus

- Offline with a failed last try: the mark is `Waiting for signal`, not `Trying again soon` (offline wins). Tested in Task 1.
- Stale app and offline together: `Needs app update`. Tested in Task 1.
- A waiting item with `error: null` at the head of the Outbox while online: `In queue`. Tested in Task 1.
- "Try now" is absent when the only things left are failed or sending. Tested in Task 1.
- A mount with a head item whose `nextAttemptAt` is in the future sends it at once. Tested in Task 1.

---

### Task 1: Honest waiting marks, Try now, and no leftover wait on open

**Files:**
- Modify: `components/outbox/outbox-chip.tsx`, `components/outbox/outbox-chip.test.tsx`
- Modify: `components/outbox/outbox-context.ts`, `components/outbox/outbox-provider.tsx`, `components/outbox/outbox-provider.test.tsx`
- Modify: `components/outbox/outbox-sheet.tsx`, `components/outbox/outbox-sheet.test.tsx`
- Modify (chip call sites): `components/trip/journal-editor.tsx`, `components/trip/home/journal-strip.tsx`, `components/snacks/pending-snack-card.tsx`, `components/snacks/snack-card.tsx`
- Modify (tests that assert the old mark or build an `Outbox` object by hand): find them with `grep -rnE "Waiting for signal|pruneSeen:" components app`
- Modify: `lib/release-notes.ts`, `CONTEXT.md`

**Interfaces:**
- `type Marked = Pick<OutboxItem, "status" | "error">`
- `outboxStatusLabel(item: Marked, opts?: { stale?: boolean; online?: boolean }): string | null` — `online` defaults to `true`, `stale` to `false`.
- `OutboxChip({ item, className, plain }: { item: Marked; className?: string; plain?: boolean })` — reads `useAppStale()` and `useOnlineStatus()` (`components/ui/use-online-status.ts`) itself.
- `Outbox` gains `sendNow(): void`.

- [ ] **Step 1: Write the failing label tests** in `components/outbox/outbox-chip.test.tsx`, replacing the old `outboxStatusLabel("waiting")` assertions:

```ts
const waiting = { status: "waiting", error: null } as const;
const retrying = { status: "waiting", error: "Load failed" } as const;

expect(outboxStatusLabel(waiting)).toBe("In queue");
expect(outboxStatusLabel(retrying)).toBe("Trying again soon");
expect(outboxStatusLabel(waiting, { online: false })).toBe("Waiting for signal");
expect(outboxStatusLabel(retrying, { online: false })).toBe("Waiting for signal");
expect(outboxStatusLabel(retrying, { stale: true, online: false })).toBe("Needs app update");
expect(outboxStatusLabel({ status: "sending", error: null }, { online: false })).toBe("Sending…");
expect(outboxStatusLabel({ status: "failed", error: "x" }, { stale: true })).toBe("Couldn't send");
expect(outboxStatusLabel({ status: "sent", error: null })).toBeNull();
```

  Add one rendered test: with `navigator.onLine` stubbed `false`, `<OutboxChip item={waiting} />` shows `Waiting for signal`; restore the stub after.

- [ ] **Step 2: Run** `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/outbox/outbox-chip.test.tsx` — expected: FAIL.

- [ ] **Step 3: Implement** the new `outboxStatusLabel` and `OutboxChip` signatures above. Styling is unchanged and still keyed on `status`.

- [ ] **Step 4: Update the four call sites** to pass the item. `snack-card.tsx` currently threads an `OutboxStatus` prop down to the chip: thread the item (or a `Marked`) instead. `journal-strip.tsx` builds an aria label with `outboxStatusLabel`: pass it the same `online` value the chip uses (`useOnlineStatus()`), so the label and the chip agree.

- [ ] **Step 5: Write the failing provider tests** in `components/outbox/outbox-provider.test.tsx`:
  - `"sends a backing-off item straight away when the app opens"`: store holds one waiting item with `attempts: 3` and `nextAttemptAt: Date.now() + 300_000`; mount; expect the send to have been called with that item.
  - `"sendNow wakes a backing-off item and sends it"`: mount with a send that throws once so the item is left backing off; call `sendNow()` from the context; expect a second send without advancing timers.

  The existing `"drains again when the backoff runs out"` and `"arms no retry timer once unmounted"` tests seed a backing-off item before mount; reseed them so the backoff comes from a failed send after mount, keeping what they prove.

- [ ] **Step 6: Run** the provider test file — expected: the two new tests FAIL.

- [ ] **Step 7: Implement.** In `outbox-provider.tsx` the mount effect calls `drain({ wake: true })`, and the context value gains `sendNow: () => drain({ wake: true })` (stable identity via `useCallback`). Add `sendNow(): void` to `Outbox` in `outbox-context.ts`.

- [ ] **Step 8: Write the failing sheet tests** in `components/outbox/outbox-sheet.test.tsx`:
  - `"Try now sends what is waiting"`: one waiting item; click the `Try now` button; expect the Outbox's `sendNow` to have been called (follow how this file already observes `retry`).
  - `"offers no Try now when nothing is waiting"`: only a failed item and a sending item; `queryByRole("button", { name: "Try now" })` is null.
  - `"offers no Try now offline"`: `navigator.onLine` stubbed `false`, one waiting item; no button.
  - `"offers no Try now when the app is out of date"`: stale app, one waiting item; no button.

- [ ] **Step 9: Implement** in `outbox-sheet.tsx`: above the list, `<Button size="sm" variant="secondary" onClick={sendNow}>Try now</Button>` when `useOnlineStatus()` is true, `useAppStale()` is false and some shown item is `waiting`. Left-aligned (`self-start`), the list's existing gap below it.

- [ ] **Step 10: Fix the remaining tests.** Every other test asserting `Waiting for signal` runs online in jsdom, so its expected text becomes `In queue` (or `Trying again soon` where the item under test has an `error`). Hand-built `Outbox` objects gain `sendNow: vi.fn()`. Do not weaken any assertion beyond the text.

- [ ] **Step 11: Release note.** Add at the top of the list in `lib/release-notes.ts`, same shape as its neighbours:
  - `publishedAt: "2026-12-14T11:00:00Z"`
  - text: `The Outbox now says In queue or Trying again soon when you have signal, and has a Try now button. Thanks Cam.`

- [ ] **Step 12: CONTEXT.md**, **Outbox** entry only. Replace the sentence `Until it is sent, a thing shows only on that phone, marked as sending or waiting for signal, and the other Travellers cannot see it or give a Verdict on it.` with: `Until it is sent, a thing shows only on that phone, marked as sending, in queue, trying again soon or, when the phone is offline, waiting for signal, and the other Travellers cannot see it or give a Verdict on it. The Traveller can ask the Outbox to try now instead of waiting, and opening the app tries straight away.` Change nothing else in the file.

- [ ] **Step 13: Run the task-done checks**

```bash
TZ=UTC npx vitest run -c .vitest.gates.config.ts components/outbox components/snacks components/trip "app/(app)/trips" lib/release-notes.test.ts
npx tsc --noEmit
npx eslint <every file you changed>
```

Expected: all pass, no type or lint errors.

- [ ] **Step 14: Commit**, staging by name:

```bash
git commit -m "fix(outbox): a waiting thing says whether it is in queue, trying again or offline; Try now; opening the app tries straight away"
```

---

### Task 2: A posted Journal entry looks posted

Spec items 5 to 10.

**Files:**
- Modify: `components/trip/journal-editor.tsx` (`PostedEntry` only; `DraftEntry`, `WaitingEntry`, `PostedPhoto`, `HiddenSwitch` and `EntryLayout` keep their behaviour)
- Modify: `components/trip/journal-editor.test.tsx`
- Modify: `lib/release-notes.ts`, `CONTEXT.md` only if its **Journal entry** text says the caption is always editable in place (leave it alone otherwise)
- Other tests that type into a posted entry's caption: find them with `grep -rnE "JournalEditor|JournalCard" --include=*.test.tsx components app`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: no exported signature changes. `PostedEntry` gains internal state `editing: boolean`, initially `true` only when `carried` brings a caption that differs from `initialBody`.

**Exact copy:** `Edit`, `Add a caption`, `Cancel`, `Save`. The read-view caption uses the same classes `WaitingEntry` already uses for its caption text (`whitespace-pre-wrap break-words text-body font-semibold leading-relaxed text-foreground text-pretty`).

**Review focus for this task:**
- A legacy caption over 500 characters shows whole in the posted view; the "Shorten to under 500 to edit" line shows only in the box.
- A save refused by the server keeps the box open with the reason and the typed text.
- Cancel after typing restores the saved caption, and a later Edit starts from the saved caption, not the abandoned text.
- Removing the entry from its photo while the box is open still works and still waits for a save in flight.
- Toggling the switch in the posted view does not open the box.

- [ ] **Step 1: Write the failing tests** in `components/trip/journal-editor.test.tsx`, in a new `describe("a posted entry looks posted")`:
  - `"shows the caption as text, with no caption box, counter or Save"`: render with a photo and body `"Mama Bubbele"`; `getByText("Mama Bubbele")`; `queryByRole("textbox", { name: "Caption" })` null; `queryByRole("button", { name: "Save" })` null; `queryByRole("status")` null; `getByRole("button", { name: "Edit" })`.
  - `"an entry with no caption offers Add a caption"`: body `""`; `getByRole("button", { name: "Add a caption" })`; no `Edit` button.
  - `"Edit opens the caption box with the counter, Save and Cancel"`.
  - `"Save returns to the posted view with the new caption"`.
  - `"a refused save keeps the box open with the reason"`.
  - `"Cancel puts the caption back and a later Edit starts from the saved one"`.
  - `"the Share links switch is on the posted view and toggling it does not open the box"`.
  - `"a caption over 500 characters shows whole, and says to shorten it only in the box"`.

- [ ] **Step 2: Run** `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/trip/journal-editor.test.tsx` — expected: the new tests FAIL.

- [ ] **Step 3: Implement** in `PostedEntry`. Read view: `EntryLayout` with no `status`; caption text when `baseline` is non-empty; a `ghost`/`sm` button `Edit` or `Add a caption`; then `HiddenSwitch` and its error. Edit view: what `PostedEntry` renders today, plus an `outline`/`sm` `Cancel` before `Save`. A successful save sets `editing` false. Cancel sets `body` back to `baseline`, clears `saveError`, sets `editing` false. Whatever tracks unsaved changes for the leave-page guard keeps working in the box and reports nothing in the posted view.

- [ ] **Step 4: Update existing tests** that type into, or assert on, the posted caption box, counter or Save: they click `Edit` (or `Add a caption`) first. Keep what each one proves. A test whose point no longer exists (for example "says Saved" in the posted view) is rewritten to the new behaviour, not deleted, and listed in the report.

- [ ] **Step 5: Release note** at the top of `lib/release-notes.ts`: `publishedAt: "2026-12-14T11:01:00Z"`, text `Your posted Journal entry now reads as posted, with an Edit button for the caption. Thanks Cam.`

- [ ] **Step 6: Run the task-done checks**

```bash
TZ=UTC npx vitest run -c .vitest.gates.config.ts components/trip "app/(app)/trips" lib/release-notes.test.ts
npx tsc --noEmit
npx eslint <every file you changed>
```

- [ ] **Step 7: Commit**, staging by name:

```bash
git commit -m "fix(journal): a posted entry reads as posted, with Edit for its caption"
```
