# Snacks Follow-ups, Snacks on Share Links, Photo Caching — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Photos stop re-downloading on every visit, Item thumbnails load a small copy, Share links with the Journal on show a Snack scoreboard, and the Snacks MVP follow-ups SN-01..SN-11 are closed.

**Architecture:** Attachment presigning signs with a time rounded down to the UTC day so a photo's URL is stable for the day (one pure helper, `lib/presign-window.ts`, used by `lib/attachment-serve.ts`). Item photos reuse the Journal/Snack small-copy path, factored into `lib/small-copy.ts`. Share Snacks get their own server-only loader (`lib/share/snacks.ts`) that builds `SnackView`s with Share masking, so the existing `snackHighlights` / `sortSnacks` work unchanged; the Share photo route checks a Snack photo against that same loader. The follow-ups are local fixes in the existing Snacks files.

**Tech Stack:** Next.js (this repo's version — read `node_modules/next/dist/docs/` first), React server components + server actions, Prisma/Postgres, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-06-snacks-followups-and-photos.md` (glossary: `CONTEXT.md` **Snack**, **Verdict**, **Share link**, **Surprise**). Follow-up detail: `docs/open.md` § Snacks.

## Global Constraints

- Before writing code, read the relevant guide in `node_modules/next/dist/docs/`; this Next.js has breaking changes.
- Words in UI copy and identifiers: **Snack**, **Verdict**. Never "review", "rating", "vote", "food", "meal".
- Presign: signing time = start of the current UTC day; `expiresIn` = 172800 s; redirect `Cache-Control: private, max-age=<seconds until next UTC midnight>` (at least 1); object `Cache-Control: private, max-age=86400, immutable`. Applies to `/api/attachments/[id]` and `/share/[token]/journal-photo/[attachmentId]` only. The cover route, the avatar route and the offline `?offline=1` streamed path are unchanged.
- Small copy: ~480 px WebP from `compressJournalSmall` (`lib/image-compress.ts`), stored at `${storageKey}-sm` in `Attachment.smallKey`, best-effort (a failure leaves the full copy serving).
- Share Snacks appear only when the link's `includeJournal` is on. A Snack's Verdicts appear only once every current Trip member (`TripMember`) has given one; until then none of its Verdicts (score, comment or author) leave the server. Snacks whose Stop is inside a live Surprise (Share viewer = `loadSurpriseVisibility(tripId, null)`) are left out entirely.
- Share copy, exact: section heading "Snack scoreboard"; count "N tried" ("1 tried"); list toggle "All snacks"; chip "All"; Gap-day place "On the way"; pending row "Verdicts pending"; tiles "Best", "Worst", "Most divisive", "{name}'s favourite".
- Share Snack attribution: Traveller display name (`travellerName`) always; avatar photos only when the link's `showTravellers` is on, exactly as the Journal does (`shareTraveller`, `lib/share/share-traveller.ts`).
- The Share page's visual rules are enforced by `app/share/[token]/share-style-bans.test.ts`; new Share components must pass it.
- A hidden Verdict's `score` and `comment` must never leave the server (unchanged rule from the Snacks MVP).
- Phone-first: everything works at 375 px wide; tap targets at least 40 px. No new dependencies.
- No comments or docstrings unless the why is non-obvious. No features beyond the spec.
- Verification per task: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Inner loop: `TZ=UTC npx vitest run <test file>`. Never run the full suite or `next build` per task.
- Never run `feedback:pull`, `feedback:resolve` or `feedback:accept`, never touch `.env.production.local`, never run a script that imports `scripts/load-env.ts`, never run `prisma migrate` / `prisma db`. No schema change is needed in this plan.
- Cam is the surprised Traveller on the real trip: never look up or report anything inside a Surprise.
- Commit at the end of each task on `feat/snacks-followups-photos`. Leave the untracked `.vitest.gates.config.ts`, `AGENTS.md` and `designhandover/` alone.

## Review Focus

1. **Two presigns of one photo on the same day differ** (e.g. a signing time with milliseconds left in, or query params in a different order) — the whole caching fix silently does nothing. Pinned in Task 1 by presigning twice with a real S3 client and fake credentials and asserting identical URLs.
2. **The redirect outliving its URL near midnight** — at 23:59:59 UTC the redirect max-age must be 1, never 0 or negative, and never longer than the time left to midnight. Pinned in Task 1.
3. **A Share viewer peeking at a pending Verdict** — on a 2-member Trip with one Verdict given, the Share payload for that Snack carries no Verdicts at all (no score, comment or author). A 3-member Trip with two Verdicts is still pending. Pinned in Task 3.
4. **A Snack photo fetched through the Share route when it shouldn't be** — Journal off, Snack inside a live Surprise, an older replaced photo of the Snack, another trip's Snack photo: each 404s. Pinned in Task 4.
5. **An Item photo uploaded from a browser that can't make the small copy** (HEIC outside Safari, `compressJournalSmall` returns null) — the upload still succeeds and the thumbnail serves the full copy. Pinned in Task 2.

---

### Task 1: Stable presigned photo URLs

**Files:**
- Create: `lib/presign-window.ts`, `lib/presign-window.test.ts`
- Modify: `lib/storage.ts` (`PresignDownloadOptions` gains `signingDate?: Date`, passed to `getSignedUrl`'s options)
- Modify: `lib/storage.test.ts`
- Modify: `lib/attachment-serve.ts`, `lib/attachment-serve.test.ts`
- Modify: `lib/presign-redirect.ts` (keep the constant for the cover and avatar routes; update its comment to say attachments now use `lib/presign-window.ts`)
- Modify: `app/share/[token]/journal-photo/[attachmentId]/route.ts` and its `route.test.ts` (drop the shorter `cacheControl` override and its rationale comment)
- Modify: `app/api/attachments/[id]/route.ts` docblock lines about 300 s / 240 s

**Interfaces:**
- Produces: `presignWindow(now: Date): { signingDate: Date; expiresIn: number; redirectCacheControl: string }` in `lib/presign-window.ts`.
- Produces: `PresignDownloadOptions.signingDate?: Date` on `Storage.presignDownload`.
- Produces: `PHOTO_OBJECT_CACHE_CONTROL = "private, max-age=86400, immutable"` exported from `lib/attachment-serve.ts` (the default `cacheControl`).

- [ ] **Step 1: Write the failing tests** in `lib/presign-window.test.ts`:

```ts
it("signs at the start of the UTC day and stays valid for two days", () => {
  const w = presignWindow(new Date("2026-12-06T14:23:45.678Z"));
  expect(w.signingDate.toISOString()).toBe("2026-12-06T00:00:00.000Z");
  expect(w.expiresIn).toBe(172800);
  expect(w.redirectCacheControl).toBe(`private, max-age=${9 * 3600 + 36 * 60 + 15}`);
});
it("never caches the redirect for less than a second", () => {
  expect(presignWindow(new Date("2026-12-06T23:59:59.900Z")).redirectCacheControl).toBe("private, max-age=1");
});
it("gives the same window all day", () => {
  expect(presignWindow(new Date("2026-12-06T00:00:00.000Z")).signingDate).toEqual(presignWindow(new Date("2026-12-06T23:59:00.000Z")).signingDate);
});
```

In `lib/storage.test.ts`, add a test that builds the R2 storage with fake env vars (`STORAGE_DRIVER=r2`, dummy account id / bucket / keys — no network is touched by presigning), calls `presignDownload("trips/t/a.webp", { expiresIn: 172800, signingDate, contentType: "image/webp", cacheControl: PHOTO_OBJECT_CACHE_CONTROL })` twice with the same `signingDate`, asserts the two URLs are identical and contain `X-Amz-Date=20261206T000000Z`; and that a different `signingDate` gives a different URL. (If the existing file mocks the SDK, put this in a new `lib/storage.presign.test.ts` that does not.)

In `lib/attachment-serve.test.ts`, with the clock pinned (`vi.setSystemTime(new Date("2026-12-06T14:00:00Z"))`): the presign is called with `signingDate` 2026-12-06T00:00Z, `expiresIn: 172800`, `cacheControl: "private, max-age=86400, immutable"`; the 302 carries `Cache-Control: private, max-age=36000`. The local-disk 200 path also sends `private, max-age=86400, immutable`.

- [ ] **Step 2: Run them to verify they fail**

Run: `TZ=UTC npx vitest run lib/presign-window.test.ts lib/storage.test.ts lib/attachment-serve.test.ts`
Expected: FAIL (module missing / old 300 s values).

- [ ] **Step 3: Implement** `presignWindow` (truncate to `Date.UTC(y, m, d)`; seconds to next midnight via `Math.max(1, Math.ceil(...))`), pass `signingDate` through `makeS3Storage().presignDownload`, and use `presignWindow(new Date())` in `serveAttachment`'s presigned branch. Remove `PRESIGN_EXPIRY_SECONDS` from `lib/attachment-serve.ts`. Update the Share route and its test so it no longer passes its own `cacheControl`.

- [ ] **Step 4: Run them to verify they pass**, then the task-done tier on the changed files.

- [ ] **Step 5: Commit** — `fix(photos): a photo keeps the same link all day, so the phone caches it`

---

### Task 2: Item photos get a small copy

**Files:**
- Create: `lib/small-copy.ts`, `lib/small-copy.test.ts`
- Modify: `server/actions/attachments.ts` (move `acceptJournalSmall` out to `lib/small-copy.ts` as `acceptSmallCopy`; replace the inline save block ~395-405 with `saveSmallCopy`)
- Modify: `server/actions/item-photo.ts` + its test (`setItemPhoto` accepts a `small` FormData field)
- Modify: `components/trip/item-form-dialog.tsx` (~274-283: append `small` from `compressJournalSmall(file)` when non-null)
- Modify: `app/api/attachments/[id]/route.ts` (`?size=sm` also for `targetType === "ITEM"`) + its test
- Modify: `components/trip/item-photo-thumb.tsx` + its test (tile `<img>` uses the small URL only when `src` is a `/api/attachments/<id>` path — never for a `blob:`, `data:` or other URL; the lightbox keeps `src`)
- Modify: `lib/item-photo-copy.ts` + its test (copy `smallKey` too)

**Interfaces:**
- Produces: `acceptSmallCopy(entry: unknown): Promise<Buffer | null>` — same checks `acceptJournalSmall` has today (moved verbatim, not rewritten).
- Produces: `saveSmallCopy(opts: { attachmentId: string; storageKey: string; small: Buffer; route: string }): Promise<void>` — saves to `${storageKey}-sm`, sets `smallKey`; on failure schedules the blob for deletion and `reportError`s, never throws.
- `lib/small-copy.ts` is a plain server lib module (`import "server-only"`), never `"use server"`.

- [ ] **Step 1: Write the failing tests**
  - `lib/small-copy.test.ts`: `saveSmallCopy` saves `"<key>-sm"` with `"image/webp"` and updates the row's `smallKey`; when `storage.save` rejects it resolves (does not throw), schedules `["<key>-sm"]` for deletion and leaves `smallKey` unset.
  - `server/actions/item-photo.test.ts`: with a `small` WebP in the FormData, the created Attachment gets `smallKey === storageKey + "-sm"`; without `small` the upload succeeds and `smallKey` stays null (Review Focus 5); a `small` the validator rejects is ignored, not an error.
  - `app/api/attachments/[id]/route.test.ts`: an ITEM attachment with a `smallKey` and `?size=sm` serves the small key as `image/webp`; an ITEM attachment without a `smallKey` and `?size=sm` serves the full key.
  - `components/trip/item-photo-thumb.test.tsx`: the tile image's `src` is `"/api/attachments/a1?size=sm"` for `src="/api/attachments/a1"`; the opened lightbox image's `src` is `"/api/attachments/a1"`; for `src="data:image/png;base64,AAAA"` and `src="blob:http://x/1"` the tile's `src` is unchanged.
  - `lib/item-photo-copy.test.ts`: a source with `smallKey` gets `copy(smallKey, destKey + "-sm")` and the new row has `smallKey: destKey + "-sm"`; a source without one copies only the main key; a failing small-copy copy still returns the new id with `smallKey` null.
- [ ] **Step 2: Run them to verify they fail**

Run: `TZ=UTC npx vitest run lib/small-copy.test.ts server/actions/item-photo.test.ts "app/api/attachments/[id]/route.test.ts" components/trip/item-photo-thumb.test.tsx lib/item-photo-copy.test.ts`

- [ ] **Step 3: Implement.** Include `small?.length` in `setItemPhoto`'s quota check, as `uploadAttachment` does. `setItemPhoto` must finish `saveSmallCopy` **before** it points `Item.photoAttachmentId` at the new Attachment and revalidates: the redirect is now cached until midnight, so a thumbnail fetched before `smallKey` exists would keep the full copy all day (assert the order in the action test). `uploadAttachment` behaviour must not change — its existing tests stay green.
- [ ] **Step 4: Run them to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `feat(photos): Item thumbnails load a small copy`

---

### Task 3: Share Snacks loader

**Files:**
- Create: `lib/share/snacks-view.ts`, `lib/share/snacks-view.test.ts` (pure)
- Create: `lib/share/snacks.ts` (server-only loader), `lib/share/snacks.test.ts`

**Interfaces:**
- Consumes: `SnackView`, `snackStop`, `type StopSpan`, `type SnackPerson` from `lib/snacks.ts`; `readSnackStopContext`-style Stop query (dated real-plan Stops, `REAL_PLAN`) and `loadSurpriseVisibility(tripId, null)`.
- Produces (pure, `lib/share/snacks-view.ts`):

```ts
export interface ShareSnackRaw {
  id: string; date: string; name: string; where: string; stopId: string | null; createdAt: string;
  photoId: string | null;
  verdicts: { author: SnackPerson; score: number; comment: string }[];
}
export function shareSnackViews(
  raw: readonly ShareSnackRaw[],
  ctx: { token: string; memberIds: readonly string[]; stops: readonly StopSpan[]; hiddenStopIds: readonly string[] },
): SnackView[];
export interface ShareSnackChip { key: string; label: string; count: number } // key = Stop id, or "on-the-way"
export function shareSnackChips(snacks: readonly SnackView[], stops: readonly StopSpan[]): ShareSnackChip[];
```

- Avatars: when `showPhoto` is true an author's `image` comes from `shareTraveller` / `avatarInput` (`lib/share/share-traveller.ts`, the share-scoped `traveller-photo` route), **never** `travellerImageUrl` (the session-gated `/api/avatars/:userId`, broken on the public page). Test: no `/api/avatars/` string anywhere in the loader's output.
- Produces (server, `lib/share/snacks.ts`): `loadShareSnacks(tripId: string, token: string, opts: { showPhoto: boolean }): Promise<{ snacks: SnackView[]; chips: ShareSnackChip[] }>`.

`shareSnackViews` rules: drop a Snack whose resolved Stop (`snackStop(date, stopId, stops)`) is in `hiddenStopIds`. "All in" = every id in `memberIds` has a Verdict (`memberIds.length > 0`). All in → `verdicts` are all `{ hidden: false, mine: false, … }`, `qualifies: true`, `combined` (mean, one decimal, same rounding as `viewVerdicts`) and `spread`; not all in → `verdicts: []`, `qualifies: false`, `combined: null`, `spread: null`. Always `myVerdict: null`, `waitingOnMe: false`, `stopOptions: []`, `addedBy: null`. Photo → `{ id, url: "/share/<token>/journal-photo/<id>", smallUrl: "…?size=sm" }`. `opts.showPhoto` false → each author's `image` is null.

`shareSnackChips`: one chip per Stop that has at least one Snack, in the Stops' `sortOrder`, then `{ key: "on-the-way", label: "On the way" }` when any Snack has no Stop. "All" is not a chip here (the UI adds it).

- [ ] **Step 1: Write the failing tests** in `lib/share/snacks-view.test.ts`:
  - 2 members, 1 Verdict → that Snack's view has `verdicts: []` and `JSON.stringify(view)` contains neither the score's comment text nor the author's name (Review Focus 3).
  - 3 members, 2 Verdicts → still pending; 3 Verdicts → all visible, `combined` 7.3 for scores 7, 7, 8, `spread` 1.
  - A Snack on a day whose Stop is hidden → absent; on a Changeover day where the *chosen* Stop is visible and the other hidden → present.
  - A Gap-day Snack → `stop: null`, counted under the "On the way" chip, which comes last.
  - `snackHighlights(shareSnackViews(...))` with three all-in Snacks returns best/worst/divisive and one favourite per member.
  - `lib/share/snacks.test.ts` (DB-mocked like the other `lib/share/*.test.ts`): reads only the latest SNACK attachment per Snack as its photo; queries members from `TripMember` for the trip.
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run lib/share/snacks-view.test.ts lib/share/snacks.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `feat(share): load a Trip's Snacks for a Share link`

---

### Task 4: Share photo route serves Snack photos

**Files:**
- Modify: `app/share/[token]/journal-photo/[attachmentId]/route.ts`, `route.test.ts`

**Interfaces:**
- Consumes: `loadShareSnacks` (Task 3).

For `targetType === "SNACK"`: after the token / `includeJournal` / same-trip / `image/*` checks, serve only if `loadShareSnacks(tripId, token, { showPhoto: false })` returns a Snack whose `photo.id === attachmentId`. `?size=sm` serves the `smallKey` when present (same as Journal). JOURNAL handling is unchanged. Update the docblock's list of 404 conditions.

- [ ] **Step 1: Write the failing tests:** a visible Snack's photo → served; `?size=sm` → its small key; Journal off → 404; Snack inside a live Surprise → 404; an older (replaced) photo row of a Snack → 404; another trip's Snack photo → 404. All 404s carry `Cache-Control: no-store`.
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run "app/share/[token]/journal-photo/[attachmentId]/route.test.ts"`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `feat(share): Snack photos through the Share link's photo route`

---

### Task 5: Snack scoreboard on the Share page

**Files:**
- Create: `app/share/[token]/snack-scoreboard.tsx` (client component), `snack-scoreboard.test.tsx`
- Modify: `lib/share/view.ts` + `view.test.ts` (new `"snacks"` section)
- Modify: `docs/specs/2026-12-06-snacks-followups-and-photos.md` §C (the tiles' three-Snack minimum)
- Modify: `app/share/[token]/page.tsx` (load when `shareLink.includeJournal`; render the section) + `page.test.tsx`

**Interfaces:**
- Consumes: `loadShareSnacks` (Task 3), `snackHighlights`, `sortSnacks` from `lib/snacks.ts`.
- Produces: `ShareSection` gains `"snacks"`; `shareSections(stage, has)` takes `has.snacks: boolean`. Order: during `["hero", "right-now", "recent", "snacks", "map", "route", "days", "cta"]`; after `["hero", "journal", "snacks", "tally", "route", "days", "cta"]`; never in before.
- Produces: `SnackScoreboard({ snacks, chips }: { snacks: SnackView[]; chips: ShareSnackChip[] })`.

Decision made in planning (record it in the spec's §C in this task's commit): the tiles reuse `HIGHLIGHTS_MIN = 3`, so until three Snacks have all their Verdicts the scoreboard shows the count and the list only.

Behaviour: heading "Snack scoreboard" with "N tried" (N = all snacks). Highlight tiles from `snackHighlights(snacks)` — trip-wide, shown only when it is non-null (it already needs 3 qualifying Snacks): Best, Worst, Most divisive (showing both scores, e.g. "9 vs 2"), then one "{name}'s favourite" per favourite. Each tile: small photo when present, name, place line, score. Place line everywhere = Stop name, then " · " + Where when Where is non-empty; a Gap-day Snack shows "On the way" in place of a Stop name. Below: an "All snacks" disclosure, collapsed by default, holding chips ("All" first and selected, then `chips` with counts) and the list `sortSnacks(filtered, "best")` — qualifying first by combined score, pending ones ("Verdicts pending") after. Each all-in row lists each Verdict: author name, score, comment when non-empty. Filtering changes the list only, never the tiles. Match the look of the neighbouring Share sections (`journal-polaroids.tsx`, `lately.tsx`) and the Share motion helpers; pass `share-style-bans.test.ts`.

- [ ] **Step 1: Write the failing tests:**
  - `lib/share/view.test.ts`: "snacks" sits after "recent" during and after "journal" after; absent when `has.snacks` is false; never in before.
  - `snack-scoreboard.test.tsx`: "3 tried"; tiles absent with 2 qualifying Snacks, present with 3; list hidden until "All snacks" is pressed; pressing the "Munich (2)" chip leaves only Munich rows and the tiles unchanged; a pending Snack shows "Verdicts pending" and no score; a Gap-day Snack's place reads "On the way"; "Munich · Viktualienmarkt stall" when Where is set.
  - `page.test.tsx`: with `includeJournal` off, `loadShareSnacks` is not called and no "Snack scoreboard" renders; with it on and no Snacks, no section renders.
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run lib/share/view.test.ts "app/share/[token]/snack-scoreboard.test.tsx" "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass** (also `"app/share/[token]/share-style-bans.test.ts"`), then the task-done tier.
- [ ] **Step 5: Commit** — `feat(share): a Snack scoreboard on Share links that show the Journal`

---

### Task 6: Snacks UI fixes — SN-01, SN-02, SN-04

**Files:**
- Modify: `components/snacks/snacks-board.tsx` (~147-160) + test
- Modify: `components/snacks/snack-highlights.tsx` + test
- Modify: `components/snacks/snack-card.tsx` (~178-186) + test

- [ ] **Step 1: Write the failing tests:** the sort option shows "Divisive" below the `sm` breakpoint and "Most divisive" from `sm` up (two spans with responsive classes; assert both texts present with the right classes, keeping one accessible name "Most divisive" via `aria-label`); the highlight card's person label has no `truncate` class (it wraps under the score); the verdict button reads "Give verdict" with no Verdict and "Update verdict" when `myVerdict` is set.
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run components/snacks`
- [ ] **Step 3: Implement.** Scoring stays two taps.
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `fix(snacks): sort pill, highlight names and the verdict button fit the phone`

---

### Task 7: Snack form — SN-03, SN-07, SN-06 (form half)

**Files:**
- Modify: `components/snacks/snack-form-sheet.tsx` (~83-85, ~199, ~239-245) + test
- Modify: `lib/snacks.ts` (~119-135) + test

**Interfaces:**
- Produces: `defaultSnackStop(date: string, stops: readonly StopSpan[]): SnackStopRef | null` in `lib/snacks.ts` — the server's existing rule (the arriving Stop first). `snackStop` uses it for the null-`stopId` case, and the form uses it for its default; delete the form's own "last option" default.

- [ ] **Step 1: Write the failing tests:**
  - `lib/snacks.test.ts`: three Stops covering one date → `defaultSnackStop` returns the one arriving that date, matching `snackStop(date, null, stops)`.
  - `snack-form-sheet.test.tsx`: in add mode with more than one arrived day the Day picker shows, defaulting to today, or to the last day once the Trip has ended; with one arrived day it does not show; the default Stop on a three-Stop date is the arriving one; offline in edit mode the message does not say "Add this snack" (use wording that fits edit, e.g. "You're offline — this snack can't be saved right now.").
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run lib/snacks.test.ts components/snacks/snack-form-sheet.test.tsx`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `fix(snacks): pick the day when adding, and default to the arriving Stop`

---

### Task 8: Snack actions — SN-05, SN-08, SN-09, SN-06 (offline checks)

**Files:**
- Modify: `server/actions/snacks.ts` (~29-32, ~69, ~78-86) + test
- Modify: `server/actions/attachments.ts` (the SNACK photo replacement path ~332-345 and ~386-391) + test
- Modify: `components/snacks/snack-card.tsx` (Delete, Give/Update verdict, Remove my verdict) + test

- [ ] **Step 1: Write the failing tests:**
  - SN-05: `updateSnack` with an unchanged date and no `stopId` in the input (the form had no Stop options because of a Surprise) keeps the stored `stopId`; with a changed date it is reset as today.
  - SN-08: `updateSnack` renaming a Snack whose date is now outside the Trip, date unchanged, succeeds; moving it to a day that has not arrived is still refused.
  - SN-09: `deleteSnack` runs the photo deletion and the Snack deletion in one `db.$transaction` (assert a failure inside rolls both back, or that both calls go through the same `tx`); replacing a Snack photo when the new upload fails leaves the old photo row and blob in place; when it succeeds the old one is scheduled for deletion and removed.
  - SN-06: with `navigator.onLine` false, Delete, Give/Update verdict and Remove my verdict show the offline message and call no action.
- [ ] **Step 2: Run to verify they fail** — `TZ=UTC npx vitest run server/actions/snacks.test.ts server/actions/attachments.test.ts components/snacks/snack-card.test.tsx`
- [ ] **Step 3: Implement.** Use the same offline check and message helper the add form already uses.
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `fix(snacks): edits keep the chosen Stop, deletes are all-or-nothing, offline is checked everywhere`

---

### Task 9: Tidy-ups and the Help guide — SN-10, SN-11

**Files:**
- Modify: `lib/snack-loader.ts` (`import "server-only"`), add `lib/snack-loader.test.ts` case for `loadSnacks(…, { stopContext })` (uses the passed context and does not query Stops)
- Modify: the Day view's Snacks card (heading id per day, e.g. `snacks-heading-${date}`) + test
- Modify: `app/(app)/trips/[tripId]/snacks/error.tsx` (remove the comments copied from the Journal's)
- Modify: `travelling-home-loader.ts` (reuse the Journal gate result instead of repeating it for Snacks) + test
- Modify: `phase-travelling.test.tsx` ~110 (title says what the test checks)
- Modify: `app/(app)/help/page.tsx` and/or `lib/help-guide.ts` (wherever the Journal's guide text lives) + `app/(app)/help/page.test.tsx`

Help paragraph, exact copy, placed after the Journal's:

> **Snacks** — Add something you ate or drank to any day that has arrived, with a photo if you like, from More → Snacks or the Today view. Each of you gives it a Verdict: a score out of 10 and an optional comment. You only see the other Traveller's Verdict once you've given your own.

If `lib/help-guide.ts`'s label guards (`GUIDE_NAV_LABELS` asserted against the real nav) need "Snacks", add it the way the others are added.

- [ ] **Step 1: Write the failing tests:** the `stopContext` loader test; the per-day heading id (two days → two different ids); the Help page renders "Snacks" and "You only see the other Traveller's Verdict once you've given your own."
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass**, then the task-done tier.
- [ ] **Step 5: Commit** — `chore(snacks): small tidy-ups, and Snacks in the Help guide`

---

### Task 10 (controller): Close out

- [ ] Update `docs/open.md` § Snacks: remove SN-01..SN-11 and SN-13, keep SN-12 (Cam checks on a real iPhone after deploy), add a post-deploy check that the caching fix works (open Snacks, come back more than 10 minutes later, and confirm in Safari Web Inspector that photos come from cache with no `/api/attachments` requests — local disk never presigns, so this can only be proven on production), and add one line noting the photo caching change and that Item photos uploaded before it keep full-size thumbnails.
- [ ] Branch-level verification: `TZ=UTC npx vitest run --config .vitest.gates.config.ts` (the full unit suite without stale worktrees), `npm run build` with `DATABASE_URL`/`DIRECT_URL` pinned to `postgresql://trip:trip@localhost:5432/trip?schema=public`, `npm run test:integration` when the local DB is up.
- [ ] (Controller, right after Task 5 is reviewed: take the scoreboard screenshots below and send them to Cam then, so he can steer while Tasks 6–9 run.)
- [ ] Screenshots at 390 px of the Share page scoreboard (during and after, collapsed and expanded with a chip selected) and the Snacks page fixes, from the local demo trip `blue-mountains-by-rail-14`, with Maps/Anthropic keys blanked. Show Cam before reporting done.
- [ ] Commit — `docs(snacks): follow-ups done`
