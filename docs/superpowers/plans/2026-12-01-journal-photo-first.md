# Journal photo-first + share polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a Journal entry a photo with an optional caption, enforced by the database, and polish the share page: no strikethroughs, a polaroid pile, one-row day polaroids, a story page grouped by day, and a transit card and clock that match where the Travellers are.

**Architecture:** `JournalEntry` gains a required, unique `photoId` FK (cascade on Attachment delete). A data migration brings existing rows into line. Uploading a Journal photo is now what creates an entry; the caption save only edits one. Every reader stops joining Attachments to entries by `(date, uploader)` and reads `entry.photo`. Share page changes are presentational, plus one pure helper for the transit rows.

**Tech Stack:** Next.js (repo's version: read `node_modules/next/dist/docs/` before touching routing/data APIs), Prisma + Postgres, React server components, Tailwind, Vitest (happy-dom for `.test.tsx`), integration tests under `test/integration/`.

**Spec:** `docs/specs/2026-12-01-journal-photo-first-and-share-polish.md` (J1–J6, S1–S6). ADR 0081. CONTEXT.md **Journal**.

## Global Constraints

- Caption max stays `JOURNAL_NOTE_MAX` = 500 (`lib/journal-window.ts`). The existing grandfathering (`journalBodyExceedsLimit(body, baseline)`) stays.
- One entry per Traveller per day: the `@@unique([tripId, date, authorId])` key stays (ADR 0058).
- Journal photos stay Attachments with `targetType: "JOURNAL"`, `targetId: <date>`, `uploadedById: <author>`, so Files, the share photo route and MCP attachment reads keep working.
- Privacy floor unchanged: the Home timezone never reaches the browser, `hiddenFromShares` entries are never *selected* for a share link (filter in the query `where`, ADR 0051 amendment).
- Share copy: "Add your photo of the day"; remove confirm title "Remove your entry for this day?", description "Your photo and caption go."; statuses `landed HH:MM`, `in the air`, `departs in Xh Ym`, `departs HH:MM`; closing row `Lands {place}` / `Lands home`.
- 24-hour times. No strikethrough anywhere on `/share/**`.
- Verification tiers (CLAUDE.md): inner loop `npx vitest run <files>`; task done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`; never the full suite or `next build` per task. Bare vitest needs `TZ=UTC`.
- Never commit `AGENTS.md`. No attribution lines in commits. Path-scoped `git add`, never `git add -A`.
- Scratch DB `teepee-audit-db` (port 5433, database `trip_travelling`) holds a revealed Frankfurt Surprise: never screenshot full pages or the route from it.

## Review Focus

1. **Replacing a photo must keep the caption.** With `onDelete: Cascade`, deleting the old Attachment before repointing `photoId` deletes the entry. Owned by Task 1 (integration test).
2. **A caption save with no entry** (stale tab: photo removed in another tab, caption blurred here) must fail cleanly with `JOURNAL_NO_PHOTO` and never create a row. Owned by Task 1.
3. **A co-Traveller can't remove or replace someone else's entry** through `deleteJournalEntry` or a Journal upload. Owned by Task 1.
4. **The share photo route serves only a visible entry's photo.** A Journal Attachment that isn't any entry's photo, or whose entry is `hiddenFromShares`, gets a 404. Owned by Task 4.
5. **A layover whose landed leg has no `arrTimezone`** falls back to the destination's clock, and a journey whose legs have no times still renders rows without crashing. Owned by Task 6.

## Lanes

- **Task 1 runs alone first** (it changes the schema and runs `prisma generate` on the shared checkout, which breaks other lanes' `tsc` mid-task).
- **Then Lane A (Journal):** Task 2 → Task 3, **alongside Lane B (Right now):** Task 5 → Task 6. No file overlap.
- **Then:** Task 4 (after Task 1 and Task 6, since it edits `app/share/[token]/page.tsx`), then Task 7 ∥ Task 8.
- **Task 9** (added mid-run, feedback) runs once Task 3 and Task 4 are done, in parallel with Task 7/8 (it touches `share-leg.ts`, `itinerary-manager.tsx`, `lib/mcp/reads/`, `lib/leg-order.ts`; none of those are Task 7's or Task 8's).

---

### Task 1: Schema, migration and write path (J1–J4 server side, J6)

**Files:**
- Modify: `prisma/schema.prisma` (`JournalEntry`, `Attachment`)
- Create: `prisma/migrations/20261201120000_journal_entry_is_its_photo/migration.sql`
- Modify: `server/actions/journal.ts`, `server/actions/attachments.ts` (JOURNAL branch of `uploadAttachment`)
- Modify: `prisma/demo/persist.ts`, `lib/demo/types.ts`, and the demo trip data that declares `journal:` entries (`lib/demo/eu-trip.ts`, `lib/demo/phase-trips.ts`)
- Test: `server/actions/journal.test.ts`, `server/actions/attachments.test.ts`, Create `test/integration/journal-entry-photo.test.ts`

**Interfaces:**
- Produces (schema): `JournalEntry.photoId String @unique`, `JournalEntry.photo Attachment @relation(fields: [photoId], references: [id], onDelete: Cascade)`, `Attachment.journalEntry JournalEntry?`. `body` stays `String`; empty string = no caption.
- Produces (actions):
  - `uploadAttachment(fd)` with `targetType=JOURNAL`: the "already has a photo" check looks for the caller's **entry** for `(tripId, date)`, not for a matching Attachment. Order: the blob and Attachment are written first, as now (a blob write can't sit inside a DB transaction). Then, inside `db.$transaction`, either create the entry (`body: ""`, `hiddenFromShares: false`, `photoId` = new id) or, with an existing entry and `replace=1`, repoint `entry.photoId` to the new id and delete the old Attachment (its key goes to `scheduleBlobDeletion` first, as now). Without `replace=1` it still fails `JOURNAL_PHOTO_EXISTS`. If the entry create hits the `(tripId, date, authorId)` unique key (Prisma `P2002`, a double-tap), delete the just-created Attachment (and schedule its blob) and return `JOURNAL_PHOTO_EXISTS`, so no orphan photo is left in Files.
  - `saveJournalEntry(tripId, date, body, opts?)`: updates only the caller's existing entry. No entry → `formFail("Add your photo first.", "JOURNAL_NO_PHOTO")`. Empty body sets `body: ""` and never deletes.
  - `deleteJournalEntry(tripId, date)`: deletes the caller's entry **and** its photo Attachment (blob via `scheduleBlobDeletion`), records the same activity `deleteAttachment` records.
  - `setJournalShareHidden(tripId, date, hidden)`: update-only. No entry → `JOURNAL_NO_PHOTO`.
  - `deleteAttachment(id)` on a Journal photo: unchanged code; the cascade removes the entry.

- [ ] **Step 1: Write the migration SQL**, in order:
  1. `ALTER TABLE "JournalEntry" ADD COLUMN "photoId" TEXT;`
  2. Rank each Traveller's Journal photos per day: `ROW_NUMBER() OVER (PARTITION BY "tripId", "targetId", "uploadedById" ORDER BY "createdAt", id)` over `"Attachment" WHERE "targetType" = 'JOURNAL'`. Rank 1 is the keeper.
  3. `UPDATE "JournalEntry"` set `photoId` = the keeper matching `(tripId, date = targetId, authorId = uploadedById)`.
  4. `INSERT INTO "JournalEntry"` (id, tripId, date, body '', authorId = uploadedById, hiddenFromShares false, createdAt = photo createdAt, updatedAt = now()) for keepers with no entry. Use `gen_random_uuid()::text` or an existing cuid-like expression for `id`; check what earlier migrations in `prisma/migrations/` used for generated ids.
  5. `INSERT INTO "DeletedBlob" ("id", "storageKey", "deletedAt")` for the non-keepers' non-null `storageKey`, `ON CONFLICT ("storageKey") DO NOTHING`; then `DELETE` the non-keepers.
  6. `DELETE FROM "JournalEntry" WHERE "photoId" IS NULL;`
  7. `ALTER COLUMN "photoId" SET NOT NULL`, `CREATE UNIQUE INDEX "JournalEntry_photoId_key"`, and add FK `JournalEntry_photoId_fkey` → `Attachment(id)` `ON DELETE CASCADE ON UPDATE CASCADE`.
  Then update `schema.prisma` to match and run `npx prisma generate`.

- [ ] **Step 2: Rehearse on the scratch DB.** First `pg_dump` `trip_travelling` to the SDD workspace so a failed attempt can be restored and re-run on the original data. Before applying, record counts on `trip_travelling` (port 5433): entries total, text-only entries, Journal photos total, (trip, date, uploader) groups with >1 photo, photo-only groups. Apply with `DATABASE_URL=<scratch url> npx prisma migrate deploy`. Check after: entries = (old entries with a photo) + (photo-only groups); every entry has a photo; Journal photos = number of groups; `DeletedBlob` grew by the extras that had a storage key. Paste the before/after numbers into the task report. Also apply to the local dev DB (`npx prisma migrate dev` must report no drift).

- [ ] **Step 3: Write the failing integration tests** in `test/integration/journal-entry-photo.test.ts` (use the fixtures/helpers the other files in `test/integration/` use):
  - `upload creates the entry`: a JOURNAL upload on an open day → one `JournalEntry` with `photoId` = new attachment, `body ""`.
  - `replace keeps the caption`: entry with body "Market day", upload with `replace=1` → same entry id, new `photoId`, body still "Market day", old attachment gone, its key in `DeletedBlob`.
  - `caption without a photo fails`: `saveJournalEntry` with no entry → `{ success: false }` with code `JOURNAL_NO_PHOTO`, and no row created.
  - `empty caption keeps the entry`: `saveJournalEntry(…, "")` on an entry → entry still exists, `body ""`.
  - `deleteJournalEntry removes photo and caption`: entry and attachment gone, key in `DeletedBlob`.
  - `deleting the photo removes the entry`: `deleteAttachment(photoId)` → no entry left.
  - `a co-Traveller can't remove another's entry`: `deleteJournalEntry` as Traveller B deletes only B's own (none) and leaves A's intact; `deleteAttachment(A's photo)` as B fails as today.
  - `a second first-upload loses cleanly`: two JOURNAL uploads for the same day without `replace`, the second hitting the unique key → one entry, and only its photo left among that Traveller's Journal attachments for the day.
  - `the database refuses an entry without a photo`: `db.journalEntry.create` without `photoId` throws (type-cast to bypass TS).

- [ ] **Step 4: Run them, expect FAIL** — `TZ=UTC npx vitest run --config vitest.integration.config.ts test/integration/journal-entry-photo.test.ts`.

- [ ] **Step 5: Implement the action changes** listed under Interfaces. Update `server/actions/journal.test.ts` and `server/actions/attachments.test.ts` mocks/expectations to the new behaviour (they are unit tests with a mocked `db`; keep them that way).

- [ ] **Step 6: Demo seed (J6).** `DemoJournalEntry` gains `photo: { filename: string; mime: string; body: string }` (same shape as `DemoAttachment`'s file fields). `persist.ts` saves the photo through `saveAttachment` with `targetType "JOURNAL"`, `targetId` = date, uploader = the entry's author, then creates the entry with that `photoId`. Give every demo `journal:` entry an image; reuse an existing demo image body if `lib/demo` already has one, otherwise one small generated PNG shared by all. Run `npx vitest run lib/demo`.

- [ ] **Step 7: Run the integration file and the task-done tier**; expect PASS. `npx tsc --noEmit` must be clean (readers still compile: they don't create entries).

- [ ] **Step 8: Commit** — `git add prisma/ server/actions/journal.ts server/actions/journal.test.ts server/actions/attachments.ts server/actions/attachments.test.ts lib/demo test/integration/journal-entry-photo.test.ts` then `git commit -m "feat(journal): an entry is its photo; the text is its caption (ADR 0081)"`.

---

### Task 2: In-app readers read the entry's photo (J5, app side)

**Files:**
- Modify: `lib/journal-authors.ts`, `lib/journal-loader.ts`, `lib/day-view-loader.ts`, `lib/travelling-home-loader.ts`, `app/(app)/trips/[tripId]/journal/page.tsx`, `components/trip/todays-journal.tsx`, `components/trip/day/journal-card.tsx`
- Test: `lib/journal-authors.test.ts` (or the existing test file for it), `test/integration/day-view-loader.test.ts`, plus the existing tests of the touched loaders/pages

**Interfaces:**
- Consumes: Task 1's `JournalEntry.photo` relation.
- Produces:
  - `groupJournalDayByAuthor<E extends { authorId: string }>({ entries, viewerId, includeViewerSlot }): { authorId: string; entry: E | null; isViewer: boolean }[]`. Viewer first when `includeViewerSlot` or they have an entry; every other author with an entry follows in `entries` order. `isMeaningfulJournalEntry` and the `photos` parameter are deleted: every entry is meaningful now.
  - Loaders select entries with `photo: { select: { id, filename, mime, size, url, createdAt } }` (the `AttachmentView` fields) and stop querying `attachment` for Journal photos.
  - `JournalEditor` props: `photo: AttachmentView | null` stays; `extraPhotos` is removed from every caller (Task 3 removes it from the component).
  - `TodaysJournalData.others[]` keeps `{ traveller, body, photo }`, with `photo: AttachmentView` (non-null now).

- [ ] **Step 1: Rewrite the `groupJournalDayByAuthor` tests** to the new signature: viewer slot ordering, `includeViewerSlot` false with no viewer entry → no viewer slot, others in entry order.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the new `groupJournalDayByAuthor` and move every caller to `entry.photo`. Drop the "blank switch-only row" handling (that row can no longer exist without a photo).
- [ ] **Step 4: Update `test/integration/day-view-loader.test.ts`** fixtures to create photo-backed entries; add a case that a day with two Travellers' entries returns both with their photos.
- [ ] **Step 5: Task-done tier**, expect PASS.
- [ ] **Step 6: Commit** — `feat(journal): readers take the photo from the entry`.

---

### Task 3: Photo-first editor (J4, UI)

**Files:**
- Modify: `components/trip/journal-editor.tsx`, `components/trip/day/journal-compose.tsx` (only if its copy assumes text-first)
- Test: `components/trip/journal-editor.test.tsx` (existing, extend)

**Interfaces:**
- Consumes: Task 1's action results (`JOURNAL_NO_PHOTO`), Task 2's props (`photo`, no `extraPhotos`).

Behaviour:
- No `photo`: render only the photo slot with the label **"Add your photo of the day"**. No textarea, no "Keep off Share links" switch, no Remove.
- After a successful upload (`router.refresh()` already brings `photo` back), the caption textarea appears, labelled "Caption" with placeholder "Say something about it (optional)", autosaving as today, 500 cap as today.
- Replace photo: the existing replace confirm, unchanged; the caption stays.
- The remove control on the photo becomes **remove the entry**: confirm title "Remove your entry for this day?", description "Your photo and caption go.", calls `deleteJournalEntry`. The separate text "Remove" button goes.
- "Keep off Share links" shows only when there's a photo.
- The legacy extra-photos list and the `extraPhotos` prop are deleted.

- [ ] **Step 1: Write failing tests**: no photo → `getByText("Add your photo of the day")` and no `textbox`; with photo → caption `textbox` present; clicking remove → confirm with the copy above → `deleteJournalEntry` called with `(tripId, date)`; with photo, clearing the caption and blurring calls `saveJournalEntry` with `""` and never `deleteJournalEntry`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done tier**, expect PASS.
- [ ] **Step 5: Commit** — `feat(journal): the editor starts from the photo`.

---

### Task 4: Share Journal reads entries with their photo (J5, share side)

**Files:**
- Modify: `lib/share/journal.ts`, `lib/share/journal-view.ts`, `app/share/[token]/journal-polaroids.tsx` (data builders only: `buildJournalDays`, `buildJournalCards`, props), `app/share/[token]/page.tsx` (journal props only), `app/share/[token]/journey/page.tsx`, `app/share/[token]/journal-photo/[attachmentId]/route.ts`
- Test: the existing tests of these files (`journal-polaroids.test.tsx`, `journey/page.test.tsx`, `page.test.tsx`, route test if present)

**Interfaces:**
- Consumes: Task 1's relation.
- Produces:
  - `loadShareJournal(tripId, dates): Promise<ShareJournalEntryRow[]>` (where `hiddenFromShares: false`), each row `{ date, authorId, body, createdAt, author, photoId }`. `ShareJournalPhotoRow` is deleted.
  - `JournalPolaroidsProps` loses `photos`; `buildJournalDays` loses its `photos` parameter. `JournalCard.photoUrl` becomes `string` (never null): `/share/${token}/journal-photo/${photoId}`. `createdAt` = the entry's `createdAt`.
  - The photo route serves an attachment only if a `JournalEntry` with `photoId` = that id, `hiddenFromShares: false`, on the link's trip and on an arrived date exists (keep the route's existing link/scope/date checks and swap the "hidden pair" check for this lookup).

- [ ] **Step 1: Update tests to the new shapes and add**: route returns 404 for a JOURNAL attachment that is no entry's photo; route returns 404 for a hidden entry's photo; `buildJournalCards` gives every card a `photoUrl` ending in the entry's `photoId`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done tier**, expect PASS.
- [ ] **Step 5: Commit** — `feat(share): the share Journal reads each entry with its photo`.

---

### Task 5: No strikethrough on the share pages (S1)

**Files:**
- Modify: `app/share/[token]/share-rows.tsx`, `app/share/[token]/page.tsx` (`rowsHHMMOn`, `homeZone`/`homeDateISO`, every `nowHHMM` passed to `buildShareRows`), `lib/share/view.ts` (`isDoneAt` if nothing else uses it), `app/globals.css` (`.tp-strike` if nothing else uses it), `app/share/[token]/share-route-list.tsx` / `day-by-day.tsx` / `day-by-day-client.tsx` if they pass or read `done`, `MOTION.md` (drop S6's strike if it documents it), and `SHARE.md` §4 if it states the done rule
- Test: `share-rows.test.tsx`, `page.test.tsx`, `day-by-day.test.tsx`, `share-style-bans.test.ts`

**Interfaces:**
- Produces: `ShareRowModel` without `done`; `buildShareRows(plan, { withAddress })` without `nowHHMM`; `ShareRows({ rows, dense })` without the done-index stagger. Task 6 builds on `ShareRowModel` as it stands after this task.

- [ ] **Step 1: Add a test** to `share-style-bans.test.ts` (it already bans styles by scanning share sources): no `tp-strike` and no `line-through` anywhere under `app/share/`. Turn existing tests that assert struck rows into assertions that the row reads plainly (no `data-done`).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**: remove the done machinery and the Home-again strike-by-Home's-clock logic. Keep `moment.kind === "home"` itself (the "Home again" headline).
- [ ] **Step 4: Task-done tier**, expect PASS.
- [ ] **Step 5: Commit** — `feat(share): rows read plainly; nothing is struck through`.

---

### Task 6: In transit, Right now shows the journey and the clock where they are (S5, S6)

**Files:**
- Create: `lib/share/transit-rows.ts`, `lib/share/transit-rows.test.ts`
- Modify: `app/share/[token]/page.tsx` (Right now section), `app/share/[token]/right-now-card.tsx` only if the card needs to drop the day title in transit
- Test: `page.test.tsx` (or the Right now tests it delegates to), `right-now-card.test.tsx`

**Interfaces:**
- Consumes: `ShareRowModel` after Task 5; `MODE_LABELS` from `share-rows.tsx`.
- Produces:
  ```ts
  export interface TransitLeg {
    id: string; mode: string;
    toName: string | null;        // arrival Stop name, else arrPlace; null when home
    toHome: boolean;
    depAt: Date | null; arrAt: Date | null;
    depHHMM: string | null; arrHHMM: string | null;  // already in each end's local zone
  }
  export function transitRows(legs: TransitLeg[], now: Date): ShareRowModel[]
  ```
  One row per leg: `time` = `depHHMM`, `title` = `${MODE_LABELS[mode] ?? "Transport"} to ${toName}` (or `… home`), `kind: "transport"`, `mode`, `sub` = status:
  - `arrAt <= now` → `landed ${arrHHMM}` (for non-flight modes: `arrived ${arrHHMM}`)
  - `depAt <= now < arrAt` → `in the air` (non-flight: `under way`)
  - `now < depAt`, less than 6 hours away → `departs in ${h}h ${m}m` (`departs in ${m}m` under an hour)
  - otherwise `departs ${depHHMM}`; no `depAt` → `sub: null`
  Then one closing row: `time` = last leg's `arrHHMM`, `title` = `Lands ${toName}` / `Lands home`, `sub: null`, keyed `transit-lands`.

- [ ] **Step 1: Write `transit-rows.test.ts`** pinning the gallery case: legs Bali→Bangkok (dep 11:00Z, arr 14:30Z, "19:00"/"21:30") and Bangkok→Munich (dep 17:50Z, arr 04:10Z+1, "00:50"/"05:10"), now 16:00Z → rows `["19:00 Flight to Bangkok · landed 21:30", "00:50 Flight to Munich · departs in 1h 50m", "05:10 Lands Munich"]`. Also: mid-flight → `in the air`; a train leg → `arrived …`/`under way`; legs with null times → rows with `time: null`, `sub: null`, no throw.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `transitRows`.**
- [ ] **Step 4: Wire it in `page.tsx`.** When `moment.kind` is `"leg"` or `"layover"`, `rightNowRows` = `transitRows(<that journey's legs>, now)` (the journey containing `legId`/`nextLegId`), and the card shows no day title. Delete the old prepend-the-departure-row block. Times use `zoneOfEnd(...)` as the code does today.
- [ ] **Step 5: Clock (S6).** On `"layover"`, the landed leg is the one before `nextLegId` in its journey. If its arrival end has `arrTimezone`, `clock` = `{ timeZone: arrTimezone, initial, localDateISO, placeName: arrPlace with a trailing " (XXX)" code removed, lead: "its", sleepCue: false }`; otherwise keep today's `clockAt(moment.toStopId, "its", false)`. `"leg"` is unchanged.
- [ ] **Step 6: Page tests**: with the link's `includeTransport` off, a time mid-journey shows no transit rows (transports are `[]`, so the moment is never leg/layover; pin it). A journey into a Surprise Stop shows nothing the route list doesn't: the Stop shell name only, never anything from inside it. Layover at the gallery instant renders "It's 23:00 in Bangkok" and the three transit rows and not "Reset Day"; layover whose landed leg has no `arrTimezone` renders the Munich clock; once arrived (`moment.kind === "stop"`), the Stop's day rows are back.
- [ ] **Step 7: Task-done tier**, expect PASS.
- [ ] **Step 8: Commit** — `feat(share): in transit, Right now shows the journey and the clock where they are`.

---

### Task 7: The pile and one-row day polaroids (S2, S3)

**Files:**
- Modify: `app/share/[token]/journal-polaroids.tsx` (components only), `app/share/[token]/day-by-day.tsx` (polaroid block)
- Test: `journal-polaroids.test.tsx`, `day-by-day.test.tsx`

**Interfaces:**
- Consumes: Task 4's `JournalCard` (`photoUrl: string`).
- Produces: `JournalPolaroidCard` gains `asLink?: boolean` (default `true`); with `false` it renders the same card with no `<Link>`, for use inside a pile that is itself one link.

Behaviour:
- **S2, `stage === "during"`, below `lg`:** replace the sideways scroller with a pile: the first up to 3 of `cards` (already newest first), absolutely stacked in one `relative` box, newest on top and un-offset, the second and third offset a few px and tilted the opposite way (`-6deg`, `+5deg`-ish), each `asLink={false}`. The whole pile is one `<Link href={cards[0].href} aria-label="Open the journey at the latest entry">`. "Last entry …", `NewCount` and "See the journey so far" stay. At `lg` and up the existing scroller is unchanged (`max-lg:` / `lg:` split). `stage === "after"` is unchanged on every width.
- **S3, `day-by-day.tsx`:** the polaroid block becomes one `flex flex-nowrap` row. Below `lg`, each card is `min-w-0 flex-1 basis-0` with a capped width, alternating tilt, the second onwards pulled left (`-ml-3` for two, `-ml-8` for three or more) so they overlap and never wrap. At `lg` and up keep `compact` 160px cards, still no wrap. Each card stays a link to its own anchor.

- [ ] **Step 1: Failing tests**: during + 3 cards → one link wrapping three `share-polaroid` articles with no nested links; during + 5 cards → only 3 in the pile; after stage → unchanged grid markup; day block → container has `flex-nowrap`, not `flex-wrap`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done tier**, expect PASS.
- [ ] **Step 5: Commit** — `feat(share): How it's going is a pile on a phone; a day's polaroids sit in one row`.

---

### Task 8: The story page, by Stop then by day (S4)

**Files:**
- Modify: `app/share/[token]/journey/journey-story.tsx`, `app/share/[token]/journey/page.tsx` (load Day titles when `scope.includeDailyPlans`, the same way `app/share/[token]/page.tsx` loads `dayTitles`)
- Test: `journey/journey-story.test.tsx`, `journey/page.test.tsx`

**Interfaces:**
- Consumes: Task 4's `JournalCard`; `groupJourney` (already groups by Stop then day).
- Produces: `JourneyStoryProps` gains `dayTitles: Record<string, string>` (date → title; empty when the link doesn't share daily plans).

Behaviour: oldest first (as now). For each Stop group: the existing heading. For each day: `<h3 id={`day-${dateISO}`}>` with `formatDayLabel(dateISO)` and, when present, the Day title. Then that day's polaroids: one column below `lg`, `lg:grid-cols-2` at `lg` and up. Each card keeps `id={card.anchor}`, shows the avatar, **name only** (no date) and `NewTag`, then the caption. The photo is wrapped in `<a href={card.photoUrl} target="_blank" rel="noopener">` (first confirm the photo route sends no `Content-Disposition: attachment`, so it opens rather than downloads) with `aria-label="Open {name}'s photo full size"`. "Jump to latest" stays.

- [ ] **Step 1: Failing tests**: two days in one Stop render two `h3`s in date order, each followed by its own cards; a card's meta line has the name and not the date; the photo is a link to its `photoUrl`; a Day title shows when `dayTitles` has it and doesn't otherwise.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done tier**, expect PASS.
- [ ] **Step 5: Commit** — `feat(share): the story page reads by Stop, then by day`.

---

### Task 9: Legs in a gap list in time order (F1, feedback cmx4fehl9000108jv7o8gqfmi)

**Files:**
- Create: `lib/leg-order.ts`, `lib/leg-order.test.ts`
- Modify: every place that lists one gap's legs in stored `sortOrder`. Known: `lib/mcp/reads/trip-plan.ts` (and `lib/mcp/reads/plan-shapes.ts` if it groups legs), `components/trip/itinerary-manager.tsx` (the Plan overview), `app/share/[token]/share-leg.ts` (`shareJourneys`). Find any others with `resolveTransportSlot` / per-gap grouping and list them in the report.
- Test: `lib/leg-order.test.ts`, plus each touched surface's existing tests

**Interfaces:**
- Produces: `orderLegsInGap<T extends { sortOrder: number; depAt: Date | string | null; arrAt: Date | string | null }>(legs: readonly T[]): T[]`. Input in any order. It sorts by `sortOrder` first, then the positions held by legs with a `depAt` are refilled with those legs sorted by `depAt` instant, ties by `arrAt` instant (null last), then `sortOrder`. Legs with no `depAt` keep their positions.

- [ ] **Step 1: Failing tests** in `lib/leg-order.test.ts`:
  - the feedback case: VA 83 (sortOrder 0, dep 2026-12-04T07:50Z) and drive to OOL (sortOrder 1, dep 2026-12-04T04:45Z) → `[drive, VA 83]`
  - the return case: drive BNE→Home (sortOrder 0, dep later) after Doha→BNE flight (sortOrder 1, dep earlier) → `[flight, drive]`
  - an untimed leg at position 1 of 3 stays at position 1 while the two timed legs swap around it
  - equal `depAt` → earlier `arrAt` first; both equal → `sortOrder`
  - returns a new array; input untouched
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `orderLegsInGap`.
- [ ] **Step 4: Apply it** at each surface, per gap (not across the whole trip): after legs are grouped into their gap/slot, order each group with `orderLegsInGap`. In `itinerary-manager.tsx`, check what dragging a timed leg does. If a drag could now reorder two timed legs, they snap back to time order; record what you found in the report. Don't change the drag code unless it breaks.
- [ ] **Step 5: Surface tests**: for the MCP trip plan and the share route, a gap with the feedback's two legs lists the drive first. Add an itinerary-manager test only if a cheap one exists nearby.
- [ ] **Step 6: Task-done tier**, expect PASS.
- [ ] **Step 7: Commit** with the trailer, as in the repo's CLAUDE.md:
  ```
  fix(plan): legs between two Stops list in time order

  Resolves-Feedback: cmx4fehl9000108jv7o8gqfmi
  ```
  Do NOT run `feedback:resolve`.

---

## Branch finish (main session, not a task)

1. Once per branch: `npm test`, `npm run build`, `npm run test:integration` (local DB up).
2. Whole-branch review (subagent-driven-development's final review).
3. Merge to `main`, push `main`, confirm the Vercel deploy is live (the migration runs in the build), then `git push origin main:beta`.
4. Reshoot the gallery (`~/teepee-audit/2026-12-01/`, element shots only) and republish https://claude.ai/artifact/HHKnEjN4KZzGfTcbV6Q5D2.
