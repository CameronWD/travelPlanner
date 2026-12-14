# Outbox Unreadable Photo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Outbox item whose photo the phone can't read stops holding up the rest, can be fixed or discarded, and stops being created in the first place; the Share link's "New" pill is removed.

**Architecture:** Photos move out of the item's IndexedDB record into their own object store as raw bytes, behind a new store module whose logic runs against a tiny backend interface so it can be unit-tested without IndexedDB. That store caches each photo's Blob in memory, never rewrites a photo on a status change, reads a saved photo back before calling the save done, and converts old records on first list. An unreadable photo is represented in memory as an empty Blob; the send wrapper turns it into a refusal, which the drain already marks "Couldn't send" and steps past.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API; this version differs from training data), React 19 with the React Compiler, Vitest + Testing Library (jsdom), IndexedDB.

**Spec:** `docs/specs/2026-12-14-outbox-unreadable-photo.md` (ADR 0082 and ADR 0051 amendments of 2026-12-14 and the CONTEXT.md **Outbox** entry are already written on this branch; do not edit them).

## Global Constraints

- Branch `fix/outbox-unreadable-photo`. One commit per task. `git add` only the files you changed, by path: `.vitest.gates.config.ts`, `AGENTS.md` and `designhandover/` are untracked on purpose and must never be committed.
- Verification per task: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <the test files named in the task>` + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs in this checkout; do not use it. Never `npm test` or `next build` per task.
- Never run `npm run feedback:pull`, `feedback:resolve` or `feedback:accept`: they touch production. Never start a dev server or call any network host. No new dependencies.
- Copy is exact, with typographic apostrophes: `This phone can’t read the photo any more.`; `That photo didn’t save on this phone. Pick it again.`; `Open it to pick the photo again, or discard it.`; `Choose the photo again`. `test/copy-style.test.ts` polices copy style; run it in any task that adds copy.
- Constants: a legacy photo read gives up after `5_000` ms.
- Zero comments unless the why is non-obvious. No JSDoc. No defensive checks for impossible cases. No features beyond the spec.
- `lib/outbox/drain.ts` does not change: order, backoff and the "Couldn't send" path are as they are. The chip still says `Waiting for signal`.
- The in-memory `OutboxItem` and `OutboxPhoto` types do not change shape: `photo.file` and `photo.small` stay Blobs.

## Review Focus

1. The drain re-saves an item with only its status changed (the original fault): no photo bytes are written again. Test in Task 1.
2. An old record whose photo read gives up because the app went to the background: the stored record is left byte-for-byte alone, and a Try again on it cannot drop the photo. Test in Task 1.
3. A photo that does not read back after saving, on an item that already existed with a good photo: the old item and its old photo are both still there. Test in Task 1.
4. A Snack whose photo can't be read, saved without picking a new one: it is sent with no photo, never with an empty file. Test in Task 3.
5. Two saves of the same Journal re-pick, or a re-pick that is too big to upload: the item keeps its caption and is not sent with a bad photo. Test in Task 3.

---

### Task 1: Photos stored as bytes, apart from their items

**Files:**
- Create: `lib/outbox/photo-store.ts`, `lib/outbox/photo-store.test.ts`
- Modify: `lib/outbox/idb-store.ts`, `lib/outbox/store.ts`, `lib/outbox/types.ts`, `components/outbox/send-failure.ts` (import the constant instead of defining it; keep re-exporting it)
- Test: `lib/outbox/photo-store.test.ts`, `lib/outbox/store.test.ts`, `components/outbox/send-failure.test.ts` (must stay green untouched)

**Interfaces:**
- Produces, in `lib/outbox/types.ts`:
  - `export const UNREADABLE_PHOTO = "This phone can’t read the photo any more.";` (moved from `components/outbox/send-failure.ts`, which re-exports it)
  - `export function photoUnreadable(item: OutboxItem): boolean` — true only when the item has a photo and `photo.file.size === 0`.
- Produces, in `lib/outbox/store.ts`: `export class PhotoNotKeptError extends Error {}`.
- Produces, in `lib/outbox/photo-store.ts`:

```ts
export const PHOTO_READ_TIMEOUT_MS = 5_000;
export interface StoredPhoto { id: string; bytes: ArrayBuffer; small: ArrayBuffer | null }
// An item's record. New shape: `photo` is `{ id, name, type } | null`. Legacy shape: `photo` is an OutboxPhoto (it has `file`).
export type StoredItem = Record<string, unknown> & { id: string; userId: string; tripId: string };
export type BackendOp =
  | { op: "putItem"; record: StoredItem }
  | { op: "deleteItem"; id: string }
  | { op: "putPhoto"; photo: StoredPhoto }
  | { op: "deletePhoto"; id: string };
export interface OutboxBackend {
  list(userId: string, tripId: string): Promise<StoredItem[]>;
  getItem(id: string): Promise<StoredItem | undefined>;
  getPhoto(id: string): Promise<StoredPhoto | undefined>;
  commit(ops: BackendOp[]): Promise<void>; // all or nothing
}
export function createOutboxStore(backend: OutboxBackend): OutboxStore;
```

- Produces, in `lib/outbox/idb-store.ts`: `createIdbOutboxStore(): OutboxStore` keeps its name and now returns `createOutboxStore(<the IndexedDB backend>)`.

**Behaviour of `createOutboxStore`** (the store keeps a `Map` from photo id to its `{ file, small }` Blobs for the life of the store):

- `listFor`: reads the item records; for each new-shape record with a photo, uses the cached Blobs or reads the photo once with `getPhoto` and builds `new Blob([bytes], { type })` (the small copy is `image/webp`); a new-shape record whose photo has no stored bytes gets an empty Blob (`new Blob([], { type })`) and `small: null`. Sorted with `byCreatedAt`.
- `put`: writes the item record in the new shape. It writes the photo's bytes only when the cache does not already hold that photo id with the same `file` Blob object. When it wrote bytes it then reads the photo back with `getPhoto` after the commit: if the stored `bytes.byteLength` is not `file.size`, or the small copy's length is not `small.size`, it restores what was there before (the previous item record, or no record) and deletes the new photo, then throws `PhotoNotKeptError`. Only after a good read-back does it delete the item's previous photo when the photo id changed. A photo that is an empty Blob is never written.
- `remove`: deletes the item and its photo in one commit.
- Legacy records, on the first `listFor` that meets them, once per store per record:
  - status `sent`: left alone, returned with its stored Blobs.
  - both Blobs read within the timeout: one commit writes the new-shape record (status untouched) and the photo bytes.
  - a read rejects: one commit writes the new-shape record with no photo bytes; a `waiting` or `sending` item becomes `status: "failed", error: UNREADABLE_PHOTO`; a `failed` item keeps its own error. Returned with an empty Blob.
  - a read gives up after `PHOTO_READ_TIMEOUT_MS`: nothing is written. Returned as `status: "failed", error: UNREADABLE_PHOTO` with an empty Blob. A later `put` of that item still carrying the empty photo rejects with a plain `Error` and writes nothing; a `put` carrying a different photo id, and `remove`, work as normal.

**The IndexedDB backend:** database `teepee-outbox` goes to version `2`; `onupgradeneeded` creates `items` (as now) when `oldVersion < 1` and a `photos` store with `keyPath: "id"` when `oldVersion < 2`. `commit` runs its ops in one `readwrite` transaction over both stores. Keep the existing lost-connection reconnect.

- [ ] **Step 1: Write the failing tests** in `lib/outbox/photo-store.test.ts` against an in-memory `OutboxBackend` written in the test file (two `Map`s; `commit` applies ops in order; a flag lets a test make `getPhoto` return truncated bytes or `undefined`; a counter records `putPhoto` ops and `getPhoto` calls). Test names and what each asserts:
  - `"a saved Snack lists with the photo's bytes and type"`: put a snack whose `file` is `new File([new Uint8Array([1,2,3])], "a.webp", { type: "image/webp" })` and `small` `new Blob([new Uint8Array([9])])`; `listFor` gives `photo.file.size === 3`, `photo.file.type === "image/webp"`, bytes `[1,2,3]`, `photo.small!.size === 1`, and the backend's item record has no `file` key on its photo.
  - `"lists in the order things were saved"`: createdAt 2 then 1 lists as 1, 2.
  - `"hands back the same photo object each time and reads it once"`: a fresh store over a backend that already holds a new-shape item; two `listFor` calls return `photo.file` that are `toBe` equal; `getPhoto` called once.
  - `"a status change writes no photo"`: list, `put({ ...item, status: "sending" })`; `putPhoto` count unchanged.
  - `"a replaced photo removes the old one"`: put with a new photo id; backend holds the new photo and not the old.
  - `"a new item whose photo does not read back is refused and leaves nothing"`: backend truncates; `put` rejects with `PhotoNotKeptError`; no item record and no photo record remain.
  - `"a changed photo that does not read back leaves the old item and photo"`: after a good put, truncate, put with a new photo id; rejects with `PhotoNotKeptError`; `listFor` gives the old photo id with its 3 bytes.
  - `"remove takes the photo too"`.
  - `"a Verdict has no photo to store"`: round-trips; no `putPhoto`.
  - `"converts an old record whose photo reads"`: backend seeded with a legacy record (`photo: { id, file: new Blob([..3 bytes]), small: null, name, type }`, status `waiting`); after `listFor` the backend record is new-shape, the photo store holds 3 bytes, status is still `waiting`.
  - `"an old record whose photo can't be read becomes Couldn't send"`: the legacy `file` is `Object.assign(new Blob(["abc"]), { arrayBuffer: () => Promise.reject(new Error("gone")) })`; listed item has `status: "failed"`, `error: UNREADABLE_PHOTO`, `photoUnreadable(item) === true`; backend record is new-shape and `failed`; no photo bytes stored. Same for status `sending`.
  - `"an old refused record keeps its own reason"`: legacy, `status: "failed", error: "Too long."`, unreadable; error stays `"Too long."`.
  - `"an old sent record is left alone"`.
  - `"an old record whose read gives up is left exactly as stored"` (fake timers; `arrayBuffer` never settles; advance `5_000`): the backend record is the same object content as seeded (still has `photo.file`); listed as `failed` / `UNREADABLE_PHOTO` / `photoUnreadable`; a second `listFor` does not wait again.
  - `"Try again on a read that gave up cannot drop the photo"`: `put({ ...listed, status: "waiting", error: null })` rejects; backend record unchanged.
  - `"picking a new photo for a read that gave up replaces it"`: put with a new photo id resolves; record is new-shape.
  - `photoUnreadable`: false for a Verdict, a Snack with `photo: null`, a photo with bytes; true for an empty `file`.

- [ ] **Step 2: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts lib/outbox/photo-store.test.ts`
Expected: FAIL, `createOutboxStore` is not exported.

- [ ] **Step 3: Implement** `UNREADABLE_PHOTO` and `photoUnreadable` in `lib/outbox/types.ts`, `PhotoNotKeptError` in `lib/outbox/store.ts`, `createOutboxStore` in `lib/outbox/photo-store.ts`, and turn `lib/outbox/idb-store.ts` into the backend plus `createIdbOutboxStore`. `components/outbox/send-failure.ts` imports `UNREADABLE_PHOTO` from `@/lib/outbox/types` and re-exports it.

- [ ] **Step 4: Run the tests**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts lib/outbox components/outbox && npx tsc --noEmit && npx eslint lib/outbox components/outbox/send-failure.ts`
Expected: PASS, no type or lint errors.

- [ ] **Step 5: Commit**

```bash
git add lib/outbox/photo-store.ts lib/outbox/photo-store.test.ts lib/outbox/idb-store.ts lib/outbox/store.ts lib/outbox/types.ts components/outbox/send-failure.ts
git commit -m "fix(outbox): photos are stored as bytes apart from their items, and a save reads its photo back"
```

---

### Task 2: An unreadable photo is "Couldn't send", and a waiting item can be discarded

**Files:**
- Modify: `components/outbox/send.ts`, `components/outbox/outbox-sheet.tsx`
- Test: `components/outbox/send.test.ts`, `components/outbox/outbox-sheet.test.tsx`, `lib/outbox/drain.test.ts` (stays green untouched)

**Interfaces:**
- Consumes: `UNREADABLE_PHOTO`, `photoUnreadable(item)` from `@/lib/outbox/types`.
- Produces: `sendOutboxItem` resolves `{ ok: false, retry: false, message: UNREADABLE_PHOTO }` for an unreadable photo. The drain already turns that into `status: "failed"` and carries on (`"refusal marks failed and continues"`).

- [ ] **Step 1: Write the failing tests**

In `components/outbox/send.test.ts`:
  - `"an item whose photo is empty is refused without asking the server"`: a snack with `photo.file = new Blob([])`; result `toEqual({ ok: false, retry: false, message: UNREADABLE_PHOTO })`; `sendOutboxSnack` not called; no `fetch`.
  - `"a thrown send whose photo can't be read is a refusal, not a wait"`: the action rejects with `new TypeError("Load failed")` and `explainSendFailure` (mocked as the file already mocks it, or the real one with an unreadable Blob, whichever the file does today) answers `new Error(UNREADABLE_PHOTO)`; `sendOutboxItem` resolves the same refusal object.
  - Keep `"rejects with the explained error for any other thrown send"` green: any other reason still rejects.

In `components/outbox/outbox-sheet.test.tsx`:
  - `"a waiting item can be discarded, after confirming"`: a waiting item shows a `Discard` button; clicking it then `Discard it` removes it from the store.
  - `"an item being sent offers no Discard"`: hold the mocked `send` open so the item is `sending`; no `Discard` button.
  - `"an item whose photo can't be read says how to fix it and offers no Try again"`: a `failed` item with `error: UNREADABLE_PHOTO` and an empty `photo.file`; shows `This phone can’t read the photo any more.` and `Open it to pick the photo again, or discard it.`; no `Try again`; `Discard` present.
  - `"lists items with Try again and Discard on failed ones"` stays green.

- [ ] **Step 2: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/outbox/send.test.ts components/outbox/outbox-sheet.test.tsx`
Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement.** In `sendOutboxItem`: return the refusal first when `photoUnreadable(item)`; in the dispatch `catch`, return the refusal when the explained error's message is `UNREADABLE_PHOTO`, otherwise throw it as now. In `OutboxSheet`: a `waiting` item gets a `Discard` button (`size="sm" variant="ghost"`, calling the existing `confirmDiscard`); a `failed` item for which `photoUnreadable(item)` is true shows the hint line in `text-meta text-muted-foreground` and no `Try again`.

- [ ] **Step 4: Run the tests**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/outbox lib/outbox test/copy-style.test.ts && npx tsc --noEmit && npx eslint components/outbox`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/outbox/send.ts components/outbox/send.test.ts components/outbox/outbox-sheet.tsx components/outbox/outbox-sheet.test.tsx
git commit -m "fix(outbox): a photo the phone can't read is Couldn't send and no longer holds up the rest; a waiting item can be discarded" -m "Resolves-Feedback: cmxn1g7po000008jgix964ojd"
```

---

### Task 3: Pick the photo again, and say so when a photo didn't save

**Files:**
- Modify: `components/snacks/snack-offline.ts`, `components/snacks/snack-form-sheet.tsx`, `components/snacks/pending-snack-card.tsx`, `components/trip/journal-editor.tsx`, `lib/release-notes.ts`
- Test: `components/snacks/snack-form-sheet.test.tsx`, `components/snacks/pending-snack-card.test.tsx`, `components/trip/journal-editor.test.tsx`

**Interfaces:**
- Consumes: `photoUnreadable`, `UNREADABLE_PHOTO` from `@/lib/outbox/types`; `PhotoNotKeptError` from `@/lib/outbox/store`; `outbox.update`, `outbox.retry`, `outbox.enqueue` (they reject with `PhotoNotKeptError` when the store does).
- Produces: `export const PHOTO_NOT_KEPT = "That photo didn’t save on this phone. Pick it again.";` in `components/snacks/snack-offline.ts`, used by both forms.

**Behaviour:**
- Snack form `keep()`: a `PhotoNotKeptError` from `enqueue` or `update` shows `PHOTO_NOT_KEPT` and keeps the sheet open; any other error shows `NOT_KEPT_ON_PHONE` as now. A waiting Snack for which `photoUnreadable(live)` is true shows no photo preview (the picker reads `Choose a photo`), and saving it without picking sends `photo: null`.
- Pending Snack card: shows `SnackPhotoPlaceholder` instead of the photo when `photoUnreadable(item)`.
- Journal `handlePost`: a `PhotoNotKeptError` shows `PHOTO_NOT_KEPT`; anything else the existing message.
- Journal `WaitingEntry`, when `photoUnreadable(item)`: no polaroid; the caption as now; the item's error; a photo picker labelled `Choose the photo again` (the same picker component the Journal draft uses); no `Try again`; a `Discard` button calling the existing `handleDiscard`. Picking a photo compresses it exactly as `handlePost` does (large and small copy, the oversize check, the same error messages), then `outbox.update({ ...item, photo: <new photo with a new id from newClientId()> })` and, when `item.status === "failed"`, `outbox.retry(item.id)`. Caption and `hiddenFromShares` are passed through unchanged. A `PhotoNotKeptError` shows `PHOTO_NOT_KEPT`. The picker is disabled while a pick is being saved.
- `lib/release-notes.ts`: add at the top `{ publishedAt: "2026-12-14T12:00:00Z", text: "The Outbox no longer gets stuck behind a photo your phone can't read: it says so, lets you pick the photo again, and sends the rest. Thanks Cam." }`, matching the apostrophe style the file already uses.

- [ ] **Step 1: Write the failing tests**

`components/snacks/snack-form-sheet.test.tsx`:
  - `"says the photo didn't save and keeps the sheet open"`: `outbox.enqueue` rejects with `new PhotoNotKeptError()`; the text `That photo didn’t save on this phone. Pick it again.` shows; `onOpenChange` not called.
  - `"a waiting Snack whose photo can't be read is saved without it"`: `pending` with `status: "failed"`, `error: UNREADABLE_PHOTO`, `photo.file = new Blob([])`; Save; `outbox.update` called with `photo: null`; `outbox.retry` called with its id.
  - `"a waiting Snack whose photo can't be read takes a new one"`: upload via `Choose a photo`; `outbox.update` called with a photo whose `id` differs from the old one and whose `file.size > 0`; `outbox.retry` called.

`components/snacks/pending-snack-card.test.tsx`:
  - `"shows no picture for a photo the phone can't read"`: no `img` in the card.

`components/trip/journal-editor.test.tsx` (use the file's existing way of supplying a waiting Journal item):
  - `"a waiting entry whose photo can't be read offers to pick it again"`: shows `This phone can’t read the photo any more.` and `Choose the photo again`; no `Try again`.
  - `"picking again keeps the caption and the off-Share-links setting, and sends it"`: item with `caption: "Bus pillow"`, `hiddenFromShares: true`, `status: "failed"`; upload; `outbox.update` called once with the same `id`, `caption: "Bus pillow"`, `hiddenFromShares: true`, a photo `id` different from the old; then `outbox.retry(item.id)`.
  - `"a re-picked photo that didn't save says so"`: `outbox.update` rejects with `new PhotoNotKeptError()`; `PHOTO_NOT_KEPT` shows; `outbox.retry` not called.
  - `"a re-picked photo too big to upload is not saved"`: `compressImage` resolves a 5 MB file; the oversize message shows; `outbox.update` not called.
  - `"a new entry whose photo didn't save says so"`: `outbox.enqueue` rejects with `new PhotoNotKeptError()`; `PHOTO_NOT_KEPT` shows.

- [ ] **Step 2: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/snacks/snack-form-sheet.test.tsx components/snacks/pending-snack-card.test.tsx components/trip/journal-editor.test.tsx`
Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement** the behaviour above.

- [ ] **Step 4: Run the tests**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts components/snacks components/trip/journal-editor.test.tsx components/trip/home/journal-strip.test.tsx components/trip/day/journal-card.test.tsx test/copy-style.test.ts lib/release-notes.test.ts && npx tsc --noEmit && npx eslint components/snacks components/trip/journal-editor.tsx lib/release-notes.ts`
Expected: PASS (drop `lib/release-notes.test.ts` from the command if no such file exists).

- [ ] **Step 5: Commit**

```bash
git add components/snacks/snack-offline.ts components/snacks/snack-form-sheet.tsx components/snacks/snack-form-sheet.test.tsx components/snacks/pending-snack-card.tsx components/snacks/pending-snack-card.test.tsx components/trip/journal-editor.tsx components/trip/journal-editor.test.tsx lib/release-notes.ts
git commit -m "feat(outbox): pick the photo again on a Snack or Journal entry the phone can't read, and say so when a photo didn't save"
```

---

### Task 4: The Share link's "New" pill is removed

**Files:**
- Modify: `app/share/[token]/share-visit.tsx`, `app/share/[token]/journal-polaroids.tsx`, `app/share/[token]/journey/journey-photo-grid.tsx`, `lib/release-notes.ts`
- Test: `app/share/[token]/share-visit.test.tsx`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `share-visit.tsx` no longer exports `NewTag`. `NewCount`, `ShareVisitProvider` and `ShareRefresh` are unchanged.

- [ ] **Step 1: Rewrite the tests.** In `app/share/[token]/share-visit.test.tsx` remove `NewTag` from every test; where a test used `NewTag` to observe the baseline, observe it with `NewCount` instead (`<NewCount createdAts={[...]} />` renders `data-slot="share-new-count"` text or nothing). Every behaviour the file tests about the baseline (first visit shows nothing, a visit after the 30 minute gap counts later entries, the count's wording, a kept visit) must still be asserted. Add `"nothing on the page is tagged New"`: after a baseline exists, `document.querySelector('[data-slot="share-new"]')` is `null`.

- [ ] **Step 2: Run them and see them fail**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts "app/share/[token]/share-visit.test.tsx"`
Expected: FAIL only if a test still imports `NewTag` after Step 3; before Step 3 the rewritten tests pass and the import check below fails. Check: `grep -rn "NewTag\|share-new\"" app components` lists `share-visit.tsx`, `journal-polaroids.tsx`, `journey-photo-grid.tsx`.

- [ ] **Step 3: Implement.** Delete `NewTag` from `share-visit.tsx`. Remove its import and each use in `journal-polaroids.tsx` (with its positioning `span`) and `journey-photo-grid.tsx` (the positioning `span` in the grid, and the bare use in the photo card). Add at the top of `RELEASE_NOTES`: `{ publishedAt: "2026-12-14T12:01:00Z", text: "Shared links no longer put a New tag on Journal photos. Thanks Cam." }`.

- [ ] **Step 4: Run the tests**

Run: `TZ=UTC npx vitest run -c .vitest.gates.config.ts "app/share" test/copy-style.test.ts && npx tsc --noEmit && npx eslint "app/share/[token]" lib/release-notes.ts && ! grep -rn "NewTag\|share-new\"" app components`
Expected: PASS, and the grep finds nothing.

- [ ] **Step 5: Commit**

```bash
git add "app/share/[token]/share-visit.tsx" "app/share/[token]/share-visit.test.tsx" "app/share/[token]/journal-polaroids.tsx" "app/share/[token]/journey/journey-photo-grid.tsx" lib/release-notes.ts
git commit -m "fix(share): Journal photos on a Share link are no longer tagged New" -m "Resolves-Feedback: cmxlrggvm000008lelfyu4r4u"
```

---

## Once, at the end of the branch (main session)

`npm test` (filter out `.claude/worktrees`), `npm run build:local`, `npm run test:integration` when the local database is up, and a real-browser check of the IndexedDB backend (WebKit and Chromium through the installed Playwright): save, re-save, reload, list; and an old-format database opened by the new code.
