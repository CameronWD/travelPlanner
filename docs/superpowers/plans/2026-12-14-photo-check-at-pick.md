# Photo Check At Pick Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A photo picked for a Journal entry or a Snack is read and shrunk at pick time, and refused there if the phone can't read it or it is too big.

**Architecture:** One function prepares a picked file into an `OutboxPhoto` whose bytes are held in memory, or returns a refusal message. One hook wraps it with "newest pick wins", a preview URL and a `preparing` flag. The Journal draft and the Snack form use the hook; the waiting Journal entry's re-pick, which already prepares at pick time, uses the function.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API), React 19 with React Compiler, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-14-photo-check-at-pick.md`

## Global Constraints

- Exact copy: `This phone can’t read that photo. Pick another.` (curly apostrophe) and `Getting photo ready…` (ellipsis character).
- The too-big message is whatever `oversizeUploadMessage` returns; do not reword it.
- Only three pickers change: Journal `DraftEntry`, Journal `WaitingEntry` re-pick, `SnackForm`. No other picker.
- No timeout on the check. No corrupt-image detection.
- The read-back check on Outbox save (`PhotoNotKeptError` / `PHOTO_NOT_KEPT`) stays untouched.
- Zero code comments unless a WHY is non-obvious. No features beyond the spec.
- Never run any `npm run feedback:*` command.
- Verification per task: `TZ=UTC npx vitest run <the test files worked>` then `npx tsc --noEmit` and `npx eslint <changed files>`. Do not run the full suite or a build. Do not use `vitest related` (it hangs in this checkout).
- Commit messages carry no attribution lines.

## Review Focus

- A second pick while the first is still being checked: the first's result, pass or fail, must not show.
- A refusal when a good photo was already picked: the good photo and its preview stay, and Post/Save work with it.
- Removing the photo or Cancel during a check: nothing appears afterwards and no error shows.
- A photo whose bytes become unreadable after shrinking fell back to the original: refused, not passed through.
- Unmount during a check: no state update, preview URL revoked.

---

### Task 1: Prepare at pick, and the Journal

**Files:**
- Create: `components/outbox/ready-photo.ts`, `components/outbox/ready-photo.test.ts`
- Create: `components/outbox/use-picked-photo.ts`, `components/outbox/use-picked-photo.test.tsx`
- Modify: `components/trip/journal-editor.tsx` (`readyPhoto` at ~153, `DraftEntry`, `WaitingEntry.handleRepick`)
- Test: `components/trip/journal-editor.test.tsx`

**Interfaces:**
- Produces, in `components/outbox/ready-photo.ts`:
  - `export const PICKED_PHOTO_UNREADABLE = "This phone can’t read that photo. Pick another.";`
  - `export const PHOTO_GETTING_READY = "Getting photo ready…";`
  - `export async function readyPhoto(file: File): Promise<OutboxPhoto | string>` — never throws.
- Produces, in `components/outbox/use-picked-photo.ts`:
  - `export interface PickedPhoto { photo: OutboxPhoto | null; previewUrl: string | null; preparing: boolean; error: string | null; pick(file: File): void; clear(): void }`
  - `export function usePickedPhoto(): PickedPhoto`

- [ ] **Step 1: Write failing tests for `readyPhoto`** in `ready-photo.test.ts`, mocking `@/lib/image-compress` the way `journal-editor.test.tsx` does:
  - returns an `OutboxPhoto` whose `file` and `small` are the compressed results, with `name`/`type` from the compressed file and a non-empty `id`;
  - the returned `file` and `small` are new in-memory copies: their bytes equal the compressed bytes, and they are not the same objects the compressor returned;
  - `small` is `null` when the compressor gives none, or when `oversizeUploadMessage(compressed, small)` is non-null;
  - returns `oversizeUploadMessage(compressed)` when that is non-null;
  - returns `PICKED_PHOTO_UNREADABLE` when the compressed file's `arrayBuffer()` rejects;
  - returns `PICKED_PHOTO_UNREADABLE` when the small copy's `arrayBuffer()` rejects;
  - returns `PICKED_PHOTO_UNREADABLE` when either compressor rejects.
- [ ] **Step 2: Run them, expect failure** (module not found).
- [ ] **Step 3: Implement `readyPhoto`.** Compress with `compressImage` and `compressJournalSmall` in parallel, apply the oversize rules exactly as the current `readyPhoto` in `journal-editor.tsx` does, then read each kept file fully with `arrayBuffer()` and rebuild it as `new File([bytes], name, { type })`. Any throw becomes `PICKED_PHOTO_UNREADABLE`.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Write failing tests for `usePickedPhoto`** in `use-picked-photo.test.tsx` (mock `./ready-photo`'s `readyPhoto` with controllable promises; stub `URL.createObjectURL`/`revokeObjectURL`):
  - starts `{ photo: null, previewUrl: null, preparing: false, error: null }`;
  - `pick` sets `preparing` true and clears `error`; on success `photo` is set, `previewUrl` is an object URL made from `photo.small ?? photo.file`, `preparing` false;
  - on a refusal `error` is the message, `preparing` false, and a previously prepared `photo` and `previewUrl` are unchanged;
  - two picks in a row: the first resolving late (success or refusal) changes nothing; only the second's outcome shows;
  - `clear()` during a check: when the check resolves nothing changes; state is the initial state;
  - `clear()` after success resets to the initial state and revokes the preview URL;
  - replacing a photo revokes the old preview URL; unmount revokes the current one and a check resolving after unmount sets no state.
- [ ] **Step 6: Run, expect failure. Step 7: Implement `usePickedPhoto`** with a pick counter in a ref to drop stale results. **Step 8: Run, expect pass.**
- [ ] **Step 9: Write failing Journal tests** in `journal-editor.test.tsx`, in a new `describe("a photo is checked when it is picked")`:
  - draft: after picking, `Getting photo ready…` shows (in an element with `role="status"`), no `Your photo` image shows, and once ready the photo shows and the text is gone;
  - draft: Post is disabled while the check runs (pick a second photo over a ready one to see the Post button);
  - draft: an unreadable pick with nothing picked before shows `This phone can’t read that photo. Pick another.` and the `Add your photo of the day` picker, and no photo;
  - draft: an oversize pick shows the `oversizeUploadMessage` text at pick time, before any Post;
  - draft: a refused second pick keeps the first photo showing and the typed caption, and Post enqueues the first photo;
  - draft: Post enqueues the prepared photo without calling `compressImage` again (call count stays at 1);
  - draft: Cancel during a check leaves the empty picker and no error after the check resolves;
  - waiting entry with an unreadable photo: a re-pick that can't be read shows `This phone can’t read that photo. Pick another.`; `Getting photo ready…` shows while the re-pick runs.
- [ ] **Step 10: Run, expect failure.**
- [ ] **Step 11: Change `journal-editor.tsx`.**
  - Delete the local `readyPhoto`; import `readyPhoto`, `PHOTO_GETTING_READY` from `@/components/outbox/ready-photo`.
  - `DraftEntry`: replace the `file`/`preview`/`previewRef`/`showPreview` state with `usePickedPhoto()`. `handlePick` calls `picked.pick(file)` and clears the post error. `reset` calls `picked.clear()`. `handlePost` enqueues `picked.photo` directly. Render three photo-area states: nothing picked and not preparing → the existing `Add your photo of the day` picker; preparing → `<p role="status">` with `PHOTO_GETTING_READY` in place of the polaroid (the form below stays when a photo was already picked, so the caption is not lost; when none was, show the status where the picker label was); ready → the existing polaroid with `picked.previewUrl` and `picked.photo.type`. Show `picked.error` in a `FormError` by the photo area in both the empty and the picked layout. Post is `disabled` when `picked.preparing` or `picked.photo === null`, as well as on the existing caption rule. `useDialogDirty` keeps a stable value: `picked.photo?.id ?? null`.
  - `WaitingEntry`: `handleRepick` keeps its shape; while `busy` from a re-pick, render `<p role="status">` with `PHOTO_GETTING_READY` beside the `Choose the photo again` label.
- [ ] **Step 12: Run the three test files, fix existing tests the new timing breaks** (a test that picked then asserted synchronously now awaits the ready photo; a test that expected `Couldn’t get that photo ready. Try again.` now expects `PICKED_PHOTO_UNREADABLE`). Keep each existing test proving what its name says.
- [ ] **Step 13:** `npx tsc --noEmit`, `npx eslint` on changed files.
- [ ] **Step 14: Commit** `fix(journal): a photo is checked when it is picked, not at Post`.

### Task 2: The Snack form, and the Release note

**Files:**
- Modify: `components/snacks/snack-form-sheet.tsx` (`uploadSnackPhoto`, `outboxPhoto`, `SnackForm`)
- Modify: `lib/release-notes.ts`
- Test: `components/snacks/snack-form-sheet.test.tsx`

**Interfaces:**
- Consumes: `usePickedPhoto`, `PickedPhoto` from `@/components/outbox/use-picked-photo`; `PHOTO_GETTING_READY` from `@/components/outbox/ready-photo`.

- [ ] **Step 1: Write failing tests** in a new `describe("a photo is checked when it is picked")`:
  - adding a Snack: after picking, `Getting photo ready…` shows in a `role="status"` element with no preview image, Save is disabled; once ready the preview shows and Save is enabled;
  - an unreadable pick shows `This phone can’t read that photo. Pick another.` in the photo section, shows no preview, keeps the typed name, and Save then enqueues the Snack with `photo: null`;
  - an oversize pick shows the `oversizeUploadMessage` text at pick time;
  - a refused second pick keeps the first preview and Save enqueues the first photo;
  - Save enqueues the prepared photo and `compressImage` was called once in total;
  - `Remove photo` during a check: when the check resolves no preview and no error show;
  - editing a posted Snack: Save uploads the prepared photo's `file` and `small` in the `uploadAttachment` FormData, with `compressImage` called once in total;
  - editing a posted Snack that has a photo: a refused pick keeps the posted photo showing.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Change `snack-form-sheet.tsx`.** Delete `outboxPhoto`. `uploadSnackPhoto(tripId, snackId, photo: OutboxPhoto)` builds the FormData from `photo.file` and `photo.small` with no compressing or oversize check. `SnackForm` replaces `file`/`previewUrl`/`previewRef` with `usePickedPhoto()`: `pickPhoto` calls `picked.pick(file)` and `setRemovePhoto(false)`; `clearPhoto` calls `picked.clear()` when `picked.photo` or `picked.preparing`, otherwise `setRemovePhoto(true)`; `submit` and `keep` use `picked.photo`. While `picked.preparing`, the photo section shows `<p role="status">` with `PHOTO_GETTING_READY` and no preview of any kind. `picked.error` shows as a `FormError` inside the photo section. The Save button is also disabled while `picked.preparing`. `useDialogDirty` uses `picked.photo?.id ?? null` where it used `file?.name`.
- [ ] **Step 4: Run, fix existing tests the new timing breaks**, keeping each proving what its name says.
- [ ] **Step 5: Add the Release note** at the top of `RELEASE_NOTES`: `publishedAt: "2026-12-14T12:00:00Z"`, `text: "A photo your phone can’t read is now caught when you pick it, not when you post. Thanks Cam."`. If a test pins the newest note or the count, update it.
- [ ] **Step 6:** `npx tsc --noEmit`, `npx eslint` on changed files, and run `lib/release-notes` tests if any exist.
- [ ] **Step 7: Commit** `fix(snacks): a Snack photo is checked when it is picked; Release note`.
