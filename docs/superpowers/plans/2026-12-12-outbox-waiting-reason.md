# Outbox Waiting Reason Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A waiting Outbox item says why its last try failed, on the phone and in the server log, so a send that fails for a reason other than signal can be diagnosed.

**Architecture:** The drain stops discarding a thrown send's error and stores a short reason in the item's existing `error` field. The send wrapper, which is the only place that knows about photos and the network, checks whether the stored photo is still readable, swaps in a plain reason when it is not, and reports the failure once to the existing `/api/client-error` sink. The waiting Snack card and the Outbox sheet print the reason.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API; this version differs from training data), React 19 with the React Compiler, Vitest + Testing Library, IndexedDB behind `lib/outbox/store.ts`.

**Spec:** `docs/specs/2026-12-12-outbox-waiting-reason.md`

## Global Constraints

- Branch `fix/outbox-waiting-reason`. Commit after each task. No `Resolves-Feedback:` trailer.
- Verification per task: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <the test files named in the task>` + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs in this checkout; do not use it. Never `npm test` or `next build` per task.
- Never run `npm run feedback:pull`, `feedback:resolve` or `feedback:accept`: they touch production. Never start a dev server or call any network host.
- Copy is exact, with a typographic apostrophe: `This phone can’t read the photo any more.`; `Last try: {reason}`; fallback reason `Unknown error`. `test/copy-style.test.ts` polices copy style.
- Constants: a reason is at most `200` characters.
- Zero comments unless the why is non-obvious. No JSDoc. No defensive checks for impossible cases. No features beyond the spec.
- Retry timing, order, backoff and the "Couldn't send" path do not change. The chip still says `Waiting for signal`.

## Review Focus

1. A thrown value that is not an Error (a string, `undefined`, an object with an empty message): the item still gets a reason and still waits. Test in Task 1.
2. The item was discarded while its send was failing: it is not brought back just to carry a reason. Already covered by "does not bring back an item discarded while its send was failing"; Task 1 must keep it green.
3. Reading the photo itself rejects or the report's `fetch` rejects: the send still rejects with a reason and nothing else surfaces. Test in Task 2.
4. The same item fails for the same reason on every retry: one report, not one per try. Test in Task 2.
5. The app is out of date and an item carries an old reason: the card and the sheet show `Needs app update` and no `Last try:` line. Test in Task 3.

---

### Task 1: The drain keeps the reason

**Files:**
- Create: `lib/outbox/failure-reason.ts`
- Create: `lib/outbox/failure-reason.test.ts`
- Modify: `lib/outbox/drain.ts` (the `try { result = await send(sending) } catch {}` block and the `if (!result)` branch)
- Test: `lib/outbox/drain.test.ts`

**Interfaces:**
- Produces: `export const REASON_MAX = 200` and `export function failureReason(error: unknown): string` in `lib/outbox/failure-reason.ts`. It returns the error's `message` when it is a non-empty string, else its `name` when that is a non-empty string, else the value itself when it is a non-empty string, else `"Unknown error"`; trimmed and cut to `REASON_MAX` characters.

- [ ] **Step 1: Write the failing tests for `failureReason`** in `lib/outbox/failure-reason.test.ts`

```ts
it("uses the message", () => expect(failureReason(new TypeError("Load failed"))).toBe("Load failed"));
it("falls back to the name", () => expect(failureReason(new TypeError(""))).toBe("TypeError"));
it("takes a thrown string", () => expect(failureReason("nope")).toBe("nope"));
it("says Unknown error for anything else", () => {
  expect(failureReason(undefined)).toBe("Unknown error");
  expect(failureReason({ message: "" })).toBe("Unknown error");
});
it("cuts a long message to 200 characters", () => expect(failureReason(new Error("x".repeat(500)))).toHaveLength(200));
```

- [ ] **Step 2: Write the failing drain tests** in `lib/outbox/drain.test.ts`, using the file's own `setup` and `verdict` helpers

  - "keeps the reason a send threw on the waiting item": send rejects with `new TypeError("Load failed")`; the stored item has `status: "waiting"`, `attempts: 1`, `error: "Load failed"`, `nextAttemptAt: NOW + backoffMs(1)`.
  - "clears the reason once the item is sent": item starts with `error: "Load failed"`; send resolves `{ ok: true }`; stored `error` is `null`.
  - "a stale answer leaves the reason alone": item starts with `error: "Load failed"`; send resolves `{ ok: false, stale: true }`; stored `error` is still `"Load failed"` and `attempts` is unchanged.

- [ ] **Step 3: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts lib/outbox/failure-reason.test.ts lib/outbox/drain.test.ts`
Expected: FAIL (module not found; `error` is `null`).

- [ ] **Step 4: Implement `failureReason`, and in `drainOutbox` capture the thrown error and store `error: failureReason(thrown)` in the `if (!result)` branch's `store.put`.** Nothing else in the drain changes.

- [ ] **Step 5: Run the tests, `npx tsc --noEmit`, and `npx eslint lib/outbox/failure-reason.ts lib/outbox/failure-reason.test.ts lib/outbox/drain.ts lib/outbox/drain.test.ts`**

Expected: all pass, every earlier drain test still green.

- [ ] **Step 6: Commit**

```bash
git add lib/outbox/failure-reason.ts lib/outbox/failure-reason.test.ts lib/outbox/drain.ts lib/outbox/drain.test.ts
git commit -m "fix(outbox): a send that throws keeps its reason on the waiting item"
```

---

### Task 2: The send checks the photo and reports the failure

**Files:**
- Create: `components/outbox/send-failure.ts`
- Create: `components/outbox/send-failure.test.ts`
- Modify: `components/outbox/send.ts` (`sendOutboxItem`)
- Test: `components/outbox/send.test.ts`

**Interfaces:**
- Consumes: `failureReason(error: unknown): string` from `@/lib/outbox/failure-reason` (Task 1).
- Produces, in `components/outbox/send-failure.ts`:
  - `export const UNREADABLE_PHOTO = "This phone can’t read the photo any more."`
  - `export async function explainSendFailure(item: OutboxItem, error: unknown, opts?: { checkPhoto?: boolean }): Promise<Error>`: returns the Error the caller must throw. `checkPhoto` defaults to `true`.

**Behaviour of `explainSendFailure`:**
- The photo is `item.photo` for a `snack` or `journal` item; a `verdict` item has none.
- When `checkPhoto` is true and the item has a photo, read the first byte of `photo.file`, and of `photo.small` when it is not null (`blob.slice(0, 1).arrayBuffer()`); a read that rejects or throws means unreadable.
- The returned Error is `new Error(UNREADABLE_PHOTO)` when a read failed; otherwise the original `error` when it is an Error, else `new Error(failureReason(error))`.
- It reports with `fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true, body })`, never awaited for its result and with rejections swallowed. `body` is JSON with:
  - `message`: `` `Outbox send failed: ${reason}` `` where `reason = failureReason(returned Error)`;
  - `route`: `window.location.pathname`;
  - `stack`: these lines joined with `\n`, in this order: `kind: {item.kind}`, `attempts: {item.attempts}`, `error: {name}: {message}` of the original error (`failureReason(error)` alone when it is not an Error), `photo: {size} bytes, readable|unreadable|not checked` (or `photo: none`), `small: {size} bytes, readable|unreadable|not checked` (or `small: none`), `online: {navigator.onLine}`.
- One report per `` `${item.id}:${reason}` `` per page load, kept in a module-level `Set`. Export `resetReportedSendFailures()` for tests only if the tests cannot use distinct item ids; prefer distinct ids.

**Change to `sendOutboxItem`:**
- A dispatch throw that `noteStaleApp` does not claim: `throw await explainSendFailure(item, error)`.
- The wait-for-author refusal (thrown today inside `toSendResult`) also reports: catch it in `sendOutboxItem` and `throw await explainSendFailure(item, error, { checkPhoto: false })`. Its message stays the server's.
- A stale answer reports nothing.

- [ ] **Step 1: Write the failing tests** in `components/outbox/send-failure.test.ts` (stub `fetch` with `vi.stubGlobal`; build a snack item with `photo: { id: "p1", file: new Blob(["abc"]), small: null, name: "a.jpg", type: "image/jpeg" }`; an unreadable blob is `Object.assign(new Blob(["abc"]), { slice: () => ({ arrayBuffer: () => Promise.reject(new Error("gone")) }) })`)

  - "returns the original error when the photo reads": result is the same Error object; the report's `message` is `Outbox send failed: Load failed`; its `stack` contains `kind: snack`, `photo: 3 bytes, readable`, `small: none`, `error: TypeError: Load failed`.
  - "says the phone can't read the photo when the read fails": `result.message` is `UNREADABLE_PHOTO`; the report's `stack` contains `photo: 3 bytes, unreadable` and still carries `error: TypeError: Load failed`.
  - "an unreadable small copy counts too".
  - "a verdict has no photo to check": `stack` contains `photo: none`.
  - "does not read the photo when told not to": with `{ checkPhoto: false }` and the unreadable blob, the result is the original error and `stack` contains `photo: 3 bytes, not checked`.
  - "reports the same item and reason once": two calls, `fetch` called once; a third call with a different reason calls it again.
  - "a rejected report changes nothing": `fetch` rejects; the call still resolves with the Error and no unhandled rejection.
  - "wraps a thrown non-Error": `explainSendFailure(item, "nope")` resolves to an Error whose message is `nope`.

- [ ] **Step 2: Extend `components/outbox/send.test.ts`** (mock `@/components/outbox/send-failure` with a hoisted `explainSendFailure` that resolves to `new Error("explained")`)

  - Replace "still rejects for any other thrown send": it now rejects with `explained`, and `explainSendFailure` was called with the item and the original error.
  - "a stale answer explains and reports nothing": `explainSendFailure` not called.
  - "a wait-for-author refusal is reported without reading the photo": `sendOutboxVerdict` resolves `formFail("Waiting for its author to sign in.", WAIT_FOR_AUTHOR)` (import both from their real modules); the call rejects, and `explainSendFailure` was called with a third argument `{ checkPhoto: false }`.

- [ ] **Step 3: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/outbox/send-failure.test.ts components/outbox/send.test.ts`
Expected: FAIL (module not found; rejects with the original message).

- [ ] **Step 4: Implement `components/outbox/send-failure.ts` and the two changes to `sendOutboxItem`.**

- [ ] **Step 5: Run the tests plus `components/outbox/outbox-provider.test.tsx` and `components/outbox/outbox-sheet.test.tsx`, then `npx tsc --noEmit` and `npx eslint components/outbox/send.ts components/outbox/send.test.ts components/outbox/send-failure.ts components/outbox/send-failure.test.ts`**

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add components/outbox/send.ts components/outbox/send.test.ts components/outbox/send-failure.ts components/outbox/send-failure.test.ts
git commit -m "fix(outbox): a failed send checks the stored photo and reports why it failed"
```

---

### Task 3: The card and the sheet say why, and the glossary

**Files:**
- Create: `components/outbox/last-try.tsx`
- Modify: `components/snacks/pending-snack-card.tsx` (directly under its `<OutboxChip … />`)
- Modify: `components/outbox/outbox-sheet.tsx` (in each `<li>`, directly after the title row `<div>`)
- Modify: `CONTEXT.md` (the **Outbox** entry)
- Test: `components/snacks/pending-snack-card.test.tsx`, `components/outbox/outbox-sheet.test.tsx`

**Interfaces:**
- Consumes: `useAppStale()` from `@/components/stale-app/use-app-stale`; `OutboxItem` from `@/lib/outbox/types`.
- Produces: `export function LastTry({ item, className }: { item: OutboxItem; className?: string })` in `components/outbox/last-try.tsx`. It renders `<p className={cn("min-w-0 break-words text-meta text-muted-foreground", className)}>Last try: {item.error}</p>` only when `item.status` is `waiting` or `sending`, `item.error` is set, and the app is not stale; otherwise `null`.

- [ ] **Step 1: Write the failing tests**

  In `components/snacks/pending-snack-card.test.tsx`, with the file's own item builder and render helper:
  - "says why the last try failed while it waits": a `waiting` item with `error: "This phone can’t read the photo any more."` shows `Last try: This phone can’t read the photo any more.` and still shows `Waiting for signal`, with no Try again button.
  - "says nothing about a last try that never failed": `error: null` shows no text matching `/Last try/`.
  - "a refused Snack shows its reason once": a `failed` item with an error shows no `/Last try/` text.

  In `components/outbox/outbox-sheet.test.tsx`, following how its stale tests set the stale signal:
  - "a waiting item says why its last try failed": a waiting item with `error: "Load failed"` shows `Last try: Load failed`.
  - "when the app is out of date, a waiting item shows no last try": same item with the stale signal set shows `Needs app update` and no `/Last try/` text.

- [ ] **Step 2: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/snacks/pending-snack-card.test.tsx components/outbox/outbox-sheet.test.tsx`
Expected: FAIL (text not found).

- [ ] **Step 3: Implement `LastTry` and mount it in the two places named above.**

- [ ] **Step 4: Glossary.** In `CONTEXT.md`'s **Outbox** entry, after the sentence ending "and the other Travellers cannot see it or give a Verdict on it.", add: "A thing whose last try to send failed says why beneath that mark, and keeps trying."

- [ ] **Step 5: Run the tests plus `test/copy-style.test.ts`, then `npx tsc --noEmit` and `npx eslint components/outbox/last-try.tsx components/snacks/pending-snack-card.tsx components/snacks/pending-snack-card.test.tsx components/outbox/outbox-sheet.tsx components/outbox/outbox-sheet.test.tsx`**

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add components/outbox/last-try.tsx components/snacks/pending-snack-card.tsx components/snacks/pending-snack-card.test.tsx components/outbox/outbox-sheet.tsx components/outbox/outbox-sheet.test.tsx CONTEXT.md
git commit -m "feat(outbox): a waiting Snack and the Outbox sheet say why the last try failed"
```

---

## Once for the branch

After Task 3 and the final review: `TZ=UTC npx vitest run -c .vitest.gates.config.ts` (the whole suite, without the stray worktree copies), `npm run build`, and `npm run test:integration` when the local database is up.
