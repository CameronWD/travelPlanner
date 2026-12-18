# Sideways scroll and Waiting on you Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Trip page can no longer be panned sideways on a phone, and a Traveller sees the Snacks and Journal days waiting on them: a dot on More, counts on the rows, a link on Today and a line in the evening Digest.

**Architecture:** Part 1 is class changes plus one clip on the Trip's content area. Part 2 has one server module (`lib/waiting-on-me.ts`) that answers "which Snacks and which Journal dates wait on this Traveller" as lists of ids and dates; a small route serves it to a client provider in the Trip layout, which removes whatever the phone's Outbox already holds and hands counts to the tab bar, the More rows and Today. The Digest and the wide sidebar read the same module on the server.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before using any Next API), React, Tailwind, Prisma/Postgres, Vitest.

**Spec:** `docs/specs/2026-12-18-sideways-scroll-and-waiting-nudges.md` (S1–S4, W1–W12). Glossary: `CONTEXT.md` **Waiting on you**.

## Global Constraints

- No schema change, no migration, no new dependency.
- No new push, bell entry, Next steps row or "skip this day" (W11).
- Copy, verbatim: "N waiting on you"; "N to catch up"; "N days to catch up" / "1 day to catch up"; Digest "N Snacks waiting on your Verdict" / "1 Snack waiting on your Verdict", "N Journal days to catch up" / "1 Journal day to catch up", joined by " · ". Never "rating", "unrated", "missed", "notification" in UI copy.
- Today's server render gains no database read (W12). The Trip layout's server render gains none either.
- Code style: zero comments unless the why is non-obvious; no docstrings; no defensive checks for impossible cases; no features beyond the task.
- Never run `npm run db:seed*`, any `feedback:*` script, or any script importing `scripts/load-env.ts`. Never run `npm test`, `next build` or a dev server inside a task.
- Task verification: inner loop `npx vitest run <test file>`; task done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- Commit only your own task's paths. Never `git stash`, `git checkout`, `git reset` or amend. No `Co-Authored-By` line.

## Review Focus

1. A Trip with no dates, or before its first day: nothing waits in the Journal, no dot, no Digest line (W6). Test in Task 2.
2. The phone is offline or the request fails: no dot, no count, no error shown, and the page still works. Test in Task 3.
3. A Verdict or Journal entry sitting in this phone's Outbox for this user: not counted; another user's Outbox item on the same phone: still counted (W4). Test in Task 3.
4. A day where only the other Traveller posted: still a day to catch up for the viewer (W5). Test in Task 2.
5. After the Trip's last day: the app still counts every missed day (W2), the Digest says nothing (W10); MORNING never reads or mentions it. Tests in Tasks 2 and 5.

---

### Task 1: Trip pages cannot slide sideways

**Files:**
- Modify: `components/trip/attachment-links.tsx:12-14`
- Modify: `components/trip/home/heading-classes.ts:3`
- Modify: `components/trip/timeline.tsx:430-433`
- Modify: `app/(app)/trips/[tripId]/layout.tsx:168` (the `data-trip-content` div's className only)
- Modify: `lib/demo/phase-trips.ts` (Travelling trip, from line 295)
- Test: `components/trip/attachment-links.test.tsx`, `components/trip/timeline.test.tsx` if it exists (else the nearest existing Timeline test), the existing test for `lib/demo/phase-trips.ts` if there is one

**Interfaces:**
- Produces: nothing other tasks use.

- [ ] **Step 1: Failing tests.** In `attachment-links.test.tsx`: render one attachment named `Eurostar_eTicket_9014_LONDON-PARIS_2026-12-18_CONFIRMED.pdf`; assert the name sits in its own element inside the link and that element's class list contains `min-w-0` and `[overflow-wrap:anywhere]`. In the Timeline test: a transport with `reference: "GORSHUTTLE-2026-12-000417-NONREFUNDABLE"`; assert the pill's class list contains `max-w-full` and `[overflow-wrap:anywhere]`. Add `expect(LEAD_HEADLINE).toContain("[overflow-wrap:anywhere]")` beside whichever existing test imports `heading-classes`, or in a new `components/trip/home/heading-classes.test.ts`.
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3: Implement.**
  - `attachment-links.tsx`: wrap `{attachmentName(a)}` in `<span className="min-w-0 [overflow-wrap:anywhere]">`. The Paperclip gets `shrink-0`.
  - `heading-classes.ts`: append ` [overflow-wrap:anywhere]` to `LEAD_HEADLINE`.
  - `timeline.tsx` reference pill: add `min-w-0 max-w-full [overflow-wrap:anywhere]` and change `rounded-full` to `rounded-xl` so a wrapped pill keeps its shape.
  - `layout.tsx`: add `overflow-x-clip` to the `data-trip-content` div. `clip`, not `hidden`: sticky headers inside must keep working.
- [ ] **Step 4: Audit fixture (S3).** In `lib/demo/phase-trips.ts`, give the Travelling trip ("Great Ocean Road, right now") one Attachment on a timed Item of the Trip's today, `filename: "Great_Ocean_Road_Helicopter_Tour_Booking_Confirmation_GOR-2026-000417.pdf"`, `mime: "application/pdf"`, `targetType` the Item's. Follow however the builder creates its other rows. The file need not exist in storage: the audit only renders the link. If the builder's shape cannot express an Attachment without real stored bytes, stop and report BLOCKED with what you found; do not invent storage.
- [ ] **Step 5:** Run the tests; expect PASS. Then the task-done verification on the changed files.
- [ ] **Step 6: Commit** `fix(layout): a long file name, headline or booking reference can't push a Trip page sideways` with the trailer `Resolves-Feedback: cmxsv0exn000008jvvwg8cup4`.

---

### Task 2: What is waiting on a Traveller, on the server

**Files:**
- Create: `lib/waiting-on-me.ts`, `lib/waiting-on-me.test.ts`
- Create: `app/api/trips/[tripId]/waiting/route.ts`
- Create: `test/integration/waiting-on-me.test.ts`
- Modify: `app/api/trips/[tripId]/nav-counts/route.ts`
- Modify: `components/shell/sidebar-nav.tsx:20` (type) and `:~125` (which rows show a count)
- Test: the existing `sidebar-nav` test

**Interfaces:**
- Consumes: `loadJournalWindow(tripId)` and `JournalWindowInput` from `lib/journal-window-loader.ts` / `lib/journal-window.ts`; `journalWritableDates(input)`.
- Produces:
  ```ts
  export interface WaitingOnMe { snackIds: string[]; journalDates: string[] }
  export function journalDatesToCatchUp(window: JournalWindowInput, mine: readonly string[], opts?: { includeToday?: boolean }): string[]
  export function loadWaitingOnMe(tripId: string, viewerId: string, opts?: { includeToday?: boolean }): Promise<WaitingOnMe>
  ```
  `loadWaitingOnMe` trusts its caller to have access-checked `tripId`. `GET /api/trips/[tripId]/waiting` returns `WaitingOnMe` as JSON with `Cache-Control: private, no-store`. `SidebarNavCounts` becomes `Partial<Record<"Plan" | "Wishlist" | "Money" | "Journal" | "Snacks", number>>`.

- [ ] **Step 1: Failing unit tests** for `journalDatesToCatchUp` in `lib/waiting-on-me.test.ts`:
  - start `2026-12-10`, end `2026-12-20`, today `2026-12-14`, mine `["2026-12-11"]` → `["2026-12-10","2026-12-12","2026-12-13"]`.
  - same with `{ includeToday: true }` → those plus `"2026-12-14"`.
  - today `2026-12-25` (after the end), mine `[]` → all eleven dates `2026-12-10`..`2026-12-20`, with or without `includeToday`.
  - today `2026-12-09` (before the start) → `[]`; `startDate: null` → `[]`.
  - today `2026-12-10` (day 1), mine `[]` → `[]`; with `includeToday` → `["2026-12-10"]`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3: Implement `journalDatesToCatchUp`:** `journalWritableDates(window)`, minus `mine`, and minus `window.today` unless `includeToday`.
- [ ] **Step 4: Implement `loadWaitingOnMe`:** one `Promise.all` of three reads: `db.snack.findMany({ where: { tripId, verdicts: { none: { authorId: viewerId } } }, select: { id: true } })`, `db.journalEntry.findMany({ where: { tripId, authorId: viewerId }, select: { date: true } })`, `loadJournalWindow(tripId)`.
- [ ] **Step 5: Integration test** `test/integration/waiting-on-me.test.ts`, in the style of `test/integration/journal-entry-photo.test.ts` (real local DB, its helpers): a Trip with two Travellers A and B, dated so the Trip's today is its third day; Snack S1 with a Verdict from A only, S2 with a Skipped Verdict (`score: null`) from A, S3 added by A with no Verdict; a Journal entry by B on day 1 and by A on day 2. Assert for A: `snackIds` is exactly `[S3]`, `journalDates` is exactly `[day1]`. Assert for B: `snackIds` holds S1, S2, S3; `journalDates` is exactly `[day2]`. Run with `npm run test:integration -- waiting-on-me` when the local DB is up; if it is not, say so in your report.
- [ ] **Step 6: Route** `app/api/trips/[tripId]/waiting/route.ts`: same guard order as the nav-counts route (`requireUser()`, then `requireTripAccess(tripId)`), then `loadWaitingOnMe(tripId, user.id)`.
- [ ] **Step 7: Sidebar.** nav-counts route: add `loadWaitingOnMe` to its `Promise.all` and return `Journal: journalDates.length, Snacks: snackIds.length`. `sidebar-nav.tsx`: the Journal and Snacks rows show their count the way Plan, Wishlist and Money do (hidden at 0). Extend the existing sidebar-nav test: `counts={{ Journal: 3, Snacks: 2 }}` shows 3 on Journal and 2 on Snacks; 0 shows nothing.
- [ ] **Step 8:** Task-done verification. **Commit** `feat(waiting): what a Traveller has left to do, for the sidebar and the phone`.

---

### Task 3: The phone knows what is waiting, and More says so

**Files:**
- Create: `lib/outbox/merge-waiting.ts`, `lib/outbox/merge-waiting.test.ts`
- Create: `components/trip/waiting/waiting-context.tsx`, `components/trip/waiting/waiting-context.test.tsx`
- Modify: `app/(app)/trips/[tripId]/layout.tsx:262-272`
- Modify: `components/trip/mobile-tab-bar.tsx`, `components/trip/mobile-tab-bar.test.tsx`

**Interfaces:**
- Consumes: `WaitingOnMe` and `GET /api/trips/[tripId]/waiting` (Task 2); `useOutbox()` from `components/outbox/outbox-context.ts` (`{ userId, items }`); `OutboxItem` from `lib/outbox/types.ts`.
- Produces:
  ```ts
  // lib/outbox/merge-waiting.ts
  export function stillWaiting(waiting: WaitingOnMe, items: readonly OutboxItem[], userId: string, tripId: string): WaitingOnMe
  // components/trip/waiting/waiting-context.tsx ("use client")
  export function WaitingProvider(props: { tripId: string; stamp: number; children: React.ReactNode }): React.ReactElement
  export function useWaiting(): { snacks: number; journalDays: number }
  ```
  `useWaiting()` outside a provider returns `{ snacks: 0, journalDays: 0 }`.

- [ ] **Step 1: Failing tests for `stillWaiting`.** Given `{ snackIds: ["s1","s2"], journalDates: ["2026-12-12","2026-12-13"] }`:
  - a `verdict` item for `s1` by this user and trip → `snackIds: ["s2"]`.
  - a `journal` item dated `2026-12-13` by this user and trip → `journalDates: ["2026-12-12"]`.
  - the same two items with a different `userId`, or a different `tripId` → nothing removed.
  - an item with `status: "failed"` still removes its entry (it is on the phone and the Outbox already shows it).
  - `snack` and `unplanned` items change nothing.
- [ ] **Step 2:** Run; FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Failing tests for the provider** (`waiting-context.test.tsx`, fetch mocked, wrapped in an `OutboxContext.Provider` with a stub Outbox):
  - fetch resolves `{ snackIds: ["a","b"], journalDates: ["2026-12-12"] }` → a consumer reads `{ snacks: 2, journalDays: 1 }`.
  - before it resolves, and when it rejects or returns a non-OK response → `{ snacks: 0, journalDays: 0 }`, and nothing throws.
  - a new `stamp` fetches again; the same `stamp` does not.
  - an Outbox `verdict` item for `a` → `snacks: 1` without another fetch.
- [ ] **Step 6: Implement `WaitingProvider`:** fetch `/api/trips/${encodeURIComponent(tripId)}/waiting` in an effect keyed on `tripId` and `stamp`, aborting on cleanup, the way `components/shell/use-nav-counts.ts` does; keep the last good answer for the same Trip while a refetch is in flight; apply `stillWaiting` with `useOutbox()`'s `items` and `userId` on every render.
- [ ] **Step 7: Layout.** In `app/(app)/trips/[tripId]/layout.tsx`, `OutboxProvider` today wraps only the page content and `MobileTabBar` sits outside it. Lift `OutboxProvider` so it wraps both the `data-trip-content` div and `MobileTabBar`, and put `<WaitingProvider tripId={trip.id} stamp={renderedAt}>` directly inside it. Nothing else in the layout moves, and the layout gains no read. Run the layout's existing tests.
- [ ] **Step 8: Failing tab bar tests** (`mobile-tab-bar.test.tsx`, wrapped in a `WaitingProvider` stub or a mocked `useWaiting`):
  - `{ snacks: 0, journalDays: 0 }` → no element with `data-testid="more-waiting-dot"`; the More button's accessible name is unchanged.
  - `{ snacks: 2, journalDays: 0 }` → the dot is present and `aria-hidden`; the More button's accessible name ends with "things waiting on you" (and still carries "…, Journal selected" style text when a sheet route is current).
  - sheet open with `{ snacks: 2, journalDays: 3 }` → the Journal row shows "3 to catch up", the Snacks row shows "2 waiting on you"; no other row shows a count; at 0 the row shows no count text.
- [ ] **Step 9: Implement.** The dot: a `span` inside the More button, `aria-hidden`, `data-testid="more-waiting-dot"`, styled like `components/shell/admin-queue-dot.tsx` (`pointer-events-none absolute size-3 rounded-full border-2 border-background bg-destructive`), positioned at the top-right of the icon. Row counts: the row becomes `justify-between`, the count in `text-meta font-semibold text-muted-foreground`.
- [ ] **Step 10:** Task-done verification. **Commit** `feat(waiting): a dot on More and counts on Journal and Snacks when something waits on you` with the trailer `Resolves-Feedback: cmxsufdym000608jul6zbt0dn`.

---

### Task 4: The More page and Today say it too

**Files:**
- Create: `components/trip/waiting/waiting-count.tsx`, `components/trip/waiting/waiting-count.test.tsx`
- Modify: `app/(app)/trips/[tripId]/more/page.tsx`
- Modify: `components/trip/home/todays-journal-snacks.tsx`
- Modify: `lib/release-notes.ts`
- Test: `components/trip/todays-journal.test.tsx` or whichever existing test renders `TodaysJournalSnacks`

**Interfaces:**
- Consumes: `useWaiting()` (Task 3).
- Produces:
  ```ts
  // "use client"
  export function WaitingCount(props: { kind: "journal" | "snacks"; className?: string }): React.ReactElement | null
  export function JournalCatchUpLink(props: { slug: string }): React.ReactElement | null
  ```

- [ ] **Step 1: Failing tests** (`waiting-count.test.tsx`, `useWaiting` mocked):
  - `WaitingCount kind="journal"` with `journalDays: 3` → text "3 to catch up"; with 0 → renders nothing.
  - `WaitingCount kind="snacks"` with `snacks: 2` → "2 waiting on you"; with 0 → nothing.
  - `JournalCatchUpLink` with `journalDays: 3` → a link "3 days to catch up" to `tripPath(slug, "/journal")`; with 1 → "1 day to catch up"; with 0 → nothing.
- [ ] **Step 2:** FAIL. **Step 3:** implement both in `waiting-count.tsx`; the link uses the classes of the "N waiting on you" link in `components/trip/todays-snacks.tsx:32-38` and `prefetch={false}`. **Step 4:** PASS.
- [ ] **Step 5: More page.** In `more/page.tsx`, the Journal and Snacks tiles show `<WaitingCount kind=… />` under their description, in `text-meta font-extrabold text-foreground`. The page stays a server component and gains no read.
- [ ] **Step 6: Today.** In `todays-journal-snacks.tsx`, put `<JournalCatchUpLink slug={slug} />` at the right of the "Today's journal" heading row (the row becomes `justify-between` with the icon and heading grouped at the left). `TodaysJournalSnacks` gains no read and no prop. Extend its existing test: with `useWaiting` mocked to `journalDays: 2`, the card shows "2 days to catch up".
- [ ] **Step 7: Release note.** Add at the top of `RELEASE_NOTES` in `lib/release-notes.ts`: `publishedAt: "2026-12-18T12:00:00Z"`, text `"More now shows a dot when Snacks are waiting on your Verdict or Journal days need catching up, and the evening digest mentions them."`
- [ ] **Step 8:** Task-done verification. **Commit** `feat(waiting): the More page and Today's journal show what is waiting on you`.

---

### Task 5: The evening Digest mentions it

**Files:**
- Modify: `lib/digest.ts` (`DigestInput`, `collectLines`), `lib/digest.test.ts`
- Modify: `lib/digest-dispatch.ts` (the input builder around lines 95-336), `lib/digest-dispatch.test.ts`

**Interfaces:**
- Consumes: `loadWaitingOnMe(tripId, userId, { includeToday: true })` (Task 2).
- Produces: `DigestInput` gains a required field `waiting: { snacks: number; journalDays: number }`.

- [ ] **Step 1: Failing tests in `lib/digest.test.ts`** (extend the file's existing input builder with `waiting: { snacks: 0, journalDays: 0 }` as the default):
  - EVENING, `waiting: { snacks: 2, journalDays: 3 }`, nothing else → body is exactly `"2 Snacks waiting on your Verdict · 3 Journal days to catch up"`, title `"Coming up"`.
  - `{ snacks: 1, journalDays: 0 }` → `"1 Snack waiting on your Verdict"`; `{ snacks: 0, journalDays: 1 }` → `"1 Journal day to catch up"`.
  - `{ snacks: 0, journalDays: 0 }` and nothing else → `buildDigest` returns `null`.
  - EVENING with a transport, a reminder and `waiting: { snacks: 2, journalDays: 0 }` → the waiting line is the last line.
  - EVENING with seven other lines and waiting → the waiting line is cut and counted in `+N more`.
  - MORNING with a departure and `waiting: { snacks: 2, journalDays: 3 }` → no waiting line.
  - a waiting-only Digest is not "payment only": its `url` is the Trip's home.
- [ ] **Step 2:** FAIL. **Step 3: Implement** in `collectLines`: EVENING only, after the Checklist lines.
- [ ] **Step 4: Failing tests in `lib/digest-dispatch.test.ts`**, in that file's existing mocking style, with `loadWaitingOnMe` mocked:
  - EVENING, `localDate` inside `[startDate, endDate]` → called once with `(tripId, userId, { includeToday: true })`, and its lengths land in `waiting`.
  - EVENING, `localDate` the day after `endDate`, and the day before `startDate` → not called; `waiting` is zeros.
  - MORNING → not called; zeros.
  - a deleted or missing Trip → the early-return input carries `waiting: { snacks: 0, journalDays: 0 }`.
- [ ] **Step 5: Implement** in the input builder: the gate is `slot === "EVENING" && tripStart && localDate >= tripStart && localDate <= tripEnd` (the exact Trip, not the one-day-wider schedule window). Add the read to the existing `Promise.all` of evening content so it costs no extra round of waiting.
- [ ] **Step 6:** Fix every other `DigestInput` literal `tsc` reports. Task-done verification. **Commit** `feat(digest): the evening Digest mentions Snacks and Journal days waiting on you`.
