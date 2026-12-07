# On the road Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Trip home the one screen for today while Travelling, make Activity's "Mark all read" answer at once, put new Snacks / Journal entries / Verdicts through an on-device Outbox, and fix the Journal and Share layout nits from the 2026-12-07 Feedback.

**Architecture:** Small, independent UI fixes land first (Tasks 1–7). The Outbox is a client-side IndexedDB store per user and Trip, drained in order by a provider mounted in the trip layout, sending each item through one idempotent server action keyed on phone-chosen cuid-shaped ids (Tasks 8–10). Snacks, then the Journal, are switched onto it and every list merges waiting items in on the client (Tasks 11–12). Trip home's new Journal & Snacks block is built last on top of both (Task 13).

**Tech Stack:** Next 16.4.6 (App Router, server actions, `experimental.staleTimes`), React 19 (+ compiler), Prisma/Postgres, Tailwind, Vitest (node for `*.test.ts`, happy-dom for `*.test.tsx`), raw IndexedDB (no wrapper library).

**Spec:** `docs/specs/2026-12-07-on-the-road.md` (with CONTEXT.md **Now / next**, **Today view**, **Outbox**; ADR 0063 amended).

## Global Constraints

- No new runtime dependency. No new dev dependency without Cam's OK (see Task 8 note on `fake-indexeddb`).
- No Prisma migration: Snack, SnackVerdict, JournalEntry, Attachment ids stay `String @id @default(cuid())`; the client supplies ids of the same shape.
- Client id shape: `/^c[a-z0-9]{24}$/` (25 chars, like Prisma's `cuid()`).
- Copy, verbatim: "Nothing else scheduled", "Tomorrow HH:MM · <route>", "All caught up ✓", "Couldn't mark as read. Try again.", "Sending…", "Waiting for signal", "Couldn't send", "Try again", "Discard", "N waiting to send" / "N couldn't send" (singular "1 waiting to send", "1 couldn't send"), "Post", "Save", "Unsaved changes", "Saved", "Add your photo of the day".
- `experimental.staleTimes.dynamic` = 300.
- Never touch production: no `feedback:*` script, no `.env.production.local`, no script importing `scripts/load-env.ts`. Integration tests and `next build` run with `DATABASE_URL` and `DIRECT_URL` pinned to `postgresql://trip:trip@localhost:5432/trip?schema=public`.
- Never look up or report anything inside a Surprise.
- Verification tiers: inner loop `npx vitest run <test files>`; task done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and build never run per task.
- Each work commit carries a `Resolves-Feedback: <id>` trailer for every note it closes (listed per task). Never run `feedback:resolve`; never edit `docs/feedback/inbox.md`.
- The Snack form sheet and the Journal editor stay statically imported (no `next/dynamic`/`lazy`), so their chunks are in the offline cache with the page (`public/sw.js` caches `/_next/static` cache-first).
- Zero comments unless the WHY is non-obvious. No JSDoc.
- Leave untracked `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/` alone.

## Review Focus

1. **A retry after a lost reply** (the server created the Snack/entry but the phone never heard): the retry must report success, never "You already have a photo for this day." — Task 9 `idempotent replay` tests.
2. **An Outbox item for another user or Trip on the same phone** (Xanni signs in on Cam's phone): she must never see or send Cam's items — Task 8 `listFor keys by user and trip` and Task 10 provider test.
3. **The phone goes offline mid-drain** (fetch throws): the item returns to waiting with backoff and later items are not sent ahead of it — Task 8 `stops at the first retryable failure`.
4. **A waiting Snack the server later refuses** (the day's Journal window moved, or the Traveller was removed): it stays as "Couldn't send" with the reason, never vanishes — Task 8 `refusal marks failed and continues` + Task 10 sheet test.
5. **Sent items flickering out before the refreshed server list contains them**: a sent item stays rendered until the server data shows its id — Task 10 `pruneSeen` test and Task 11/12 merge tests.

---

### Task 1: "Mark all read" answers at once

Closes `cmxdfoi9c000108kz63h277e1`, `cmxdfth3e000308kzklnwc98h`.

**Files:**
- Modify: `components/trip/notification-bell.tsx`
- Modify: `server/actions/activity.ts`
- Test: `components/trip/notification-bell.test.tsx`

**Interfaces:**
- Produces: `markAllRead(tripId: string): Promise<{ ok: boolean }>` (catches its own DB failure, returns `{ ok: false }`).

- [ ] **Step 1: Write the failing tests**
  - `it("clears the badge and dots and shows All caught up at once")`: render with `unreadCount=3`, `markAllRead` mocked to a never-resolving promise; click "Mark all read"; expect no element with the badge text "3", the button text `All caught up ✓` and `disabled`, the menu still open.
  - `it("restores unread state and says so when marking fails")`: `markAllRead` resolves `{ ok: false }`; after click, badge "3" is back and `Couldn't mark as read. Try again.` is shown.
  - `it("restores unread state when the action throws")`: rejects → same as above.
- [ ] **Step 2: Run** `npx vitest run components/trip/notification-bell.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** with `useOptimistic` (or local state) over `unreadCount`; unread dots read from the optimistic "read at" instant; keep `router.refresh()` after success; on failure revert and show the message inside the menu header. `markAllRead` wraps the update in try/catch, returns `{ ok }`.
- [ ] **Step 4: Run** the test — Expected: PASS. Task-done checks.
- [ ] **Step 5: Commit** `fix(activity): Mark all read answers at once` with both trailers.

### Task 2: Tonight in lilac; no Paid so far on the phone Today view

Closes `cmxdflfcx000008l09pnsuvks`, `cmxdfn5re000008kz0w1y7te3`.

**Files:**
- Modify: `components/trip/home/tonight-compact-card.tsx`
- Modify: `components/trip/home/phase-travelling.tsx` (remove the phone `<SpendSoFarCard compact …/>`; desktop `SpendSoFarTile` stays)
- Test: `components/trip/home/tonight-compact-card.test.tsx`, `components/trip/home/phase-travelling.test.tsx`

- [ ] **Step 1: Failing tests**
  - `it("wears the stay lilac")`: the card root (`data-testid="tonight-compact-card"`) has class `bg-hue-lilac/15`, the Day view's Tonight treatment (`components/trip/day/tonight-card.tsx:215`).
  - `it("shows no Paid so far on the phone while Travelling")`: phone tree has no text "Paid so far".
  - `it("keeps the spend tile on desktop")`: `layout="desktop"` still renders `SpendSoFarTile`.
- [ ] **Step 2: Run** both test files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `fix(home): Tonight in lilac, no Paid so far on the phone while travelling` with both trailers.

### Task 3: Now / next is about today only

Closes `cmxdfkp92000608k5etaj9g4w`.

**Files:**
- Modify: `lib/now-next.ts`, `lib/travelling-home-loader.ts` (build `tomorrows`, pass `today`)
- Modify: `components/trip/home/now-next-card.tsx`, `components/trip/home/phase-travelling.tsx` (tile de-dupe)
- Test: `lib/now-next.test.ts`, `components/trip/home/now-next-card.test.tsx`, `components/trip/home/phase-travelling.test.tsx`

**Interfaces:**
- `NowNextInput` gains `today: string` (the effective date, YYYY-MM-DD) and `tomorrows: NowNextTimed[]` (tomorrow's timed Items and check-in/out times, built like `todays`).
- `NowNext` `"nothing"` becomes `{ kind: "nothing"; tomorrow: { transportId: string; mode: TransportMode; routeLabel: string; departsAt: string; departsZone: string } | null }`.
- `"next-departure"` is returned only for a departure whose local date (in its departure zone) is `today`.
- Produces: `nowNextTransportId(n: NowNext): string | null` — the leg the card names (`in-transit`, `next-departure`, or `nothing.tomorrow`).

- [ ] **Step 1: Failing tests** in `lib/now-next.test.ts` (Europe/Berlin Stop, `today = "2026-12-07"`, now = 16:33 local):
  - `it("never leads with a departure three days out")`: only leg departs 2026-12-10 06:51 → `{ kind: "nothing", tomorrow: null }`.
  - `it("names a departure tomorrow before tomorrow's first timed thing")`: leg 2026-12-08 06:51, tomorrows item at 09:00 → `nothing.tomorrow.transportId` is that leg.
  - `it("leaves tomorrow's departure off when something is planned before it")`: tomorrows item 06:00, leg 06:51 → `tomorrow: null`.
  - `it("names tomorrow's departure when tomorrow has nothing timed")` → set.
  - `it("still leads with a departure later today")`: leg 2026-12-07 19:00 → `next-departure`.
  - Existing in-transit and next-thing tests stay green.
- [ ] **Step 2: Failing tests** in `now-next-card.test.tsx`:
  - `it("says Nothing else scheduled with Back to stay and Day map")`.
  - `it("adds the tomorrow line")`: expects text `Tomorrow 06:51 · Munich to Strasbourg` (time via `instantToZonedTime`, route via the existing `routeLabel`).
  - `it("offers the Day map alone when there is no stay tonight")`.
- [ ] **Step 3: Failing test** in `phase-travelling.test.tsx`: `it("hides the Next-transport tile when Now / next names the same leg")`.
- [ ] **Step 4: Run** the three files — FAIL.
- [ ] **Step 5: Implement.** Departure zone via the existing `zones(t).depTz`; local date via `instantToZonedDateISO`. Tomorrow = `addDays(today, 1)`. In the loader, `tomorrows` comes from `items` rows with `date === addDays(effectiveDate, 1)` and a `startTime`, plus accommodations checking in/out that day with a time (same mapping as `todays`). The tile renders only when `nextTransportCard.id !== nowNextTransportId(nowNext)`.
- [ ] **Step 6: Run** — PASS. Task-done checks.
- [ ] **Step 7: Commit** `fix(home): Now / next is about today only` with the trailer.

### Task 4: Trip home comes back quickly

Closes `cmxdg19v3000308lbowb37qp4`.

Read first: `node_modules/next/dist/docs/01-app/02-guides/prefetching.md` (staleTimes) and the streaming/Suspense guide under `node_modules/next/dist/docs/01-app/`.

**Files:**
- Modify: `next.config.ts` (`staleTimes: { dynamic: 300 }`, comment updated to "5 minutes")
- Modify: `app/(app)/trips/[tripId]/page.tsx`
- Modify: `components/trip/home/phase-travelling.tsx`
- Test: `next.config.test.ts`, `app/(app)/trips/[tripId]/page.test.tsx`, `components/trip/home/phase-travelling.test.tsx`

**Interfaces:**
- Produces: `PhaseTravelling` prop `nextSteps?: ReactNode | Promise<ReactNode>`; an internal async `Awaited` slot renders it inside `<Suspense fallback={<HomeSectionSkeleton />}>`.
- Produces: `HomeSectionSkeleton` in `components/trip/home/home-section-skeleton.tsx` (one card-shaped placeholder, `data-testid="home-section-skeleton"`).

- [ ] **Step 1: Failing tests**
  - `next.config.test.ts`: `it("keeps visited dynamic pages for 5 minutes")` → `experimental.staleTimes.dynamic === 300`.
  - `page.test.tsx`: `it("does not wait for Next steps or the desktop tree before the phone lead renders")` — with `loadHomeNextSteps` and the desktop loader mocked to never resolve during Travelling, the page resolves and its tree contains the day line and Now / next; Next steps and the desktop grid sit behind Suspense boundaries.
  - `phase-travelling.test.tsx`: `it("streams Next steps, ideas and What's around behind their own fallbacks")` — those sections are children of Suspense boundaries whose fallback is `HomeSectionSkeleton`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** In `page.tsx`, stop `await Promise.all([nextStepsElPromise, renderDesktopHome(...)])` for the Travelling phase: pass `nextStepsElPromise` down unawaited and render the desktop tree through an async component inside `<Suspense>`. Other phases may keep their current awaits. In `PhaseTravelling`, the lead (day line, weather, Now / next, Next-transport/Tonight, Today's plan) stays on the loader; Next steps, `DayIdeas`/`NearbyWishlist` and What's around each go behind a Suspense boundary. No `loading.tsx` (ADR 0063).
- [ ] **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `perf(home): keep pages 5 minutes and stream Trip home below the lead` with the trailer.

### Task 5: Share page layout — centred polaroids, a pile that peeks, one scroll in the scoreboard sheet

Closes `cmxdfzmsj000108lb7q573cbr`, `cmxdfywq5000008lbx13zqs3s`, `cmxdg0dw5000208lbl390vs6p`.

**Files:**
- Modify: `app/share/[token]/day-by-day.tsx` (~L460: polaroid row gets `justify-center`)
- Modify: `app/share/[token]/journal-polaroids.tsx` (~L265–283: pile width and back-card offsets)
- Modify: `app/share/[token]/snack-scoreboard-sheet.tsx`
- Test: `day-by-day.test.tsx`, `journal-polaroids.test.tsx`, `snack-scoreboard-sheet.test.tsx` (same folder)

- [ ] **Step 1: Failing tests**
  - `it("centres a day's polaroids")`: `[data-slot="share-day-polaroids"]` has `justify-center`.
  - `it("lets the cards behind the pile show")`: pile link has `w-[min(calc(100%-96px),270px)]`; back card 1 has `-translate-x-9` and `-rotate-[8deg]`, card 2 `translate-x-9` and `rotate-[8deg]`.
  - `it("scrolls in one place")`: within the sheet there is exactly one element with `overflow-y-auto` (the sheet body from `components/ui/sheet.tsx`), and the list wrapper adds no bottom padding.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** The scoreboard `SheetBody` drops its own scroll wrapper and horizontal padding so the bottom sheet's body scrolls and pads once.
- [ ] **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `fix(share): centred polaroids, pile peeks, one scroll in the scoreboard sheet` with the three trailers.

### Task 6: The Feedback composer sits on the keyboard

Closes `cmxdftuyo000408kz698r0i6n`.

Use superpowers:systematic-debugging. The screenshot shows ~68 CSS px between the Send row and the keyboard's accessory bar with the docked sheet open. Known facts: `components/ui/sheet.tsx` gives a docked sheet `height = kb.visibleHeight`, `bottom = calc(100% - (vv.height + vv.offsetTop))`, and replaces the caller's `pb-[calc(1.5rem+env(safe-area-inset-bottom))]` with `pb-6` while the keyboard is open; the log above the composer is `flex-1`, so any space below the composer is coming from something under it (padding, a trailing element in `FeedbackPicturePicker`, or the frame height exceeding the visible area).

**Files:**
- Modify: whichever of `components/ui/sheet.tsx`, `components/feedback/feedback-launcher.tsx`, `components/feedback/feedback-pictures.tsx` holds the cause
- Test: the matching `*.test.tsx`, with `window.visualViewport` stubbed open (see existing tests of `use-keyboard-viewport`)

- [ ] **Step 1: Find the cause** — render the launcher with a stubbed open keyboard and list every element and padding between the composer's last row and the sheet frame's bottom edge.
- [ ] **Step 2: Failing test** `it("puts nothing under the composer but pb-2 while the keyboard is open")`: the docked frame's class has `pb-2`, and the composer block is the frame's last in-flow child with no trailing spacer.
- [ ] **Step 3: Run** — FAIL. **Step 4: Fix** — the keyboard-open docked padding becomes `pb-2`, plus whatever Step 1 found. **Step 5: Run** — PASS. Task-done checks.
- [ ] **Step 6: Commit** `fix(feedback): the composer sits on the keyboard` with the trailer. Note in the report that Cam confirms on the phone.

### Task 7: In-app polaroids are centred

Closes `cmxdfv063000108l0qgefz2r7`.

**Files:**
- Modify: `components/trip/journal-polaroid.tsx` (outer wrapper centres its `inline-block`: `flex justify-center`)
- Modify: `components/trip/journal-editor.tsx` (~L388: `items-start` → `items-center` for the photo column below 480px), `components/trip/journal-entry-view.tsx` (~L91: same), `components/trip/day/journal-card.tsx` (entries stay stacked, each centred)
- Test: `components/trip/journal-polaroid.test.tsx`, `components/trip/day/journal-card.test.tsx`

- [ ] **Step 1: Failing tests** `it("centres the polaroid")` (wrapper has `justify-center`) and `it("stacks two Travellers' entries, centred, with alternating tilt")`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `fix(journal): centre polaroids in the app` with the trailer.

### Task 8: Outbox foundation — ids, store, drain

No trailer (foundation).

**Files:**
- Create: `lib/outbox/client-id.ts`, `lib/outbox/types.ts`, `lib/outbox/store.ts` (interface + memory store), `lib/outbox/idb-store.ts`, `lib/outbox/drain.ts`
- Create: `docs/adr/0082-the-outbox-writes-new-snacks-journal-entries-and-verdicts-on-the-phone-first.md`; amend ADR 0041's "the app's only offline write" line to point at 0082; update the header comment of `lib/feedback/queue.ts` likewise.
- Test: `lib/outbox/client-id.test.ts`, `lib/outbox/store.test.ts`, `lib/outbox/drain.test.ts`

**Interfaces (Produces):**
```ts
// client-id.ts
export const CLIENT_ID = /^c[a-z0-9]{24}$/;
export function newClientId(): string;            // crypto.getRandomValues, base36
export function isClientId(id: unknown): id is string;

// types.ts
export type OutboxStatus = "waiting" | "sending" | "failed" | "sent";
export interface OutboxPhoto { id: string; file: Blob; small: Blob | null; name: string; type: string }
interface Base { id: string; userId: string; tripId: string; createdAt: number; status: OutboxStatus;
  error: string | null; attempts: number; nextAttemptAt: number }
export type OutboxItem =
  | (Base & { kind: "snack"; snack: { date: string; name: string; where: string; stopId: string | null };
      photo: OutboxPhoto | null; verdict: { score: number; comment: string } | null })
  | (Base & { kind: "journal"; date: string; caption: string; hiddenFromShares: boolean; photo: OutboxPhoto })
  | (Base & { kind: "verdict"; snackId: string; score: number; comment: string });   // id = `verdict-${snackId}`
export type SendResult = { ok: true } | { ok: false; retry: false; message: string };

// store.ts
export interface OutboxStore {
  listFor(userId: string, tripId: string): Promise<OutboxItem[]>;   // createdAt order
  put(item: OutboxItem): Promise<void>;
  remove(id: string): Promise<void>;
}
export function createMemoryOutboxStore(): OutboxStore;

// idb-store.ts — DB "teepee-outbox" v1, store "items" keyPath "id", index "owner" on ["userId","tripId"]
export function createIdbOutboxStore(): OutboxStore;

// drain.ts
export function backoffMs(attempts: number): number;  // min(5_000 * 2 ** (attempts - 1), 300_000)
export async function drainOutbox(opts: {
  store: OutboxStore; userId: string; tripId: string; now: () => number;
  send: (item: OutboxItem) => Promise<SendResult>;   // a throw means "retry later"
}): Promise<{ sent: string[]; failed: string[]; blocked: boolean }>;
```

- [ ] **Step 1: Failing tests**
  - client-id: `it("makes 25-char cuid-shaped ids")` (1,000 ids all match `CLIENT_ID`, all distinct); `it("rejects other shapes")` (`"x"`, `"C123…"`, 26 chars, non-string).
  - store (memory): `it("listFor keys by user and trip")` — items for (u1,t1), (u2,t1), (u1,t2): `listFor("u1","t1")` returns only the first; `it("lists in createdAt order")`; `it("put replaces by id")`.
  - drain: `it("sends waiting items in order and marks them sent")`; `it("skips items whose nextAttemptAt is in the future")`; `it("stops at the first retryable failure")` (send throws on item 1 → item 1 `waiting`, `attempts` 1, `nextAttemptAt = now + 5000`, item 2 not sent, `blocked: true`); `it("refusal marks failed and continues")` (`{ok:false,retry:false,message:"m"}` → `failed`, `error "m"`, next item sent); `it("never resends failed or sent items")`; `backoffMs` values 1→5000, 2→10000, 7→300000.
- [ ] **Step 2: Run** `npx vitest run lib/outbox` — FAIL.
- [ ] **Step 3: Implement.** `idb-store.ts` is a thin promise wrapper; it is not unit-tested (happy-dom has no IndexedDB). If Cam OKs `fake-indexeddb` as a dev dependency later, add `lib/outbox/idb-store.test.ts` running the same `listFor` / order / replace cases. Write ADR 0082 (Status Accepted 2026-12-07; Decision: new Snacks, new Journal entries and Verdicts are written to an on-device Outbox and sent by one idempotent action per item with phone-chosen ids; a repeat of the same id by the same author is success, checked before any other refusal; edits/deletes of server-held records stay online-only; Why: Feedback `cmxdfjwrk000508k5s2qbdy56`, patchy travel connections, no Background Sync on iPhone Safari; Consequences: ids are client-chosen and validated by shape and ownership, other Travellers see a thing only once sent, ADR 0016's refusal to queue edits to shared plan state still stands).
- [ ] **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `feat(outbox): ids, store and in-order drain` (no trailer).

### Task 9: Idempotent send actions

No trailer.

**Files:**
- Modify: `lib/attachment-create.ts` (`createAttachmentFromFile` accepts `id?: string`, used as the row id when given)
- Create: `server/actions/outbox.ts`
- Test: `test/integration/outbox-send.test.ts` (pattern: `test/integration/feedback-pictures.test.ts` for storage and DB setup)

**Interfaces (Produces):**
```ts
"use server";
export async function sendOutboxSnack(fd: FormData): Promise<SendResult>;
// fields: tripId, id, date, name, where, stopId?, photoId?, file?, small?, score?, comment?
export async function sendOutboxJournal(fd: FormData): Promise<SendResult>;
// fields: tripId, id, date, caption, hiddenFromShares ("1"|"0"), photoId, file, small?
```
Verdict items use the existing `saveVerdict(tripId, snackId, { score, comment })` (an upsert, idempotent by nature); the client maps its `ActionResult` failure to `{ ok:false, retry:false, message }`.

Rules (both actions): `requireTripAccess` first; ids must pass `isClientId` else refuse "That didn't send. Discard it and add it again."; infrastructure errors throw (the client retries). Order for Snack: (1) a Snack with this id exists → same Trip and `addedById` = user: skip create; otherwise refuse; (2) else `checkedSnackFields` (move it out of `server/actions/snacks.ts` into `lib/snack-fields.ts` — a "use server" file cannot share a non-action helper) and create with the id; (3) photo: an Attachment with `photoId` exists and is this user's SNACK photo for this Snack → skip; else image-check, `createAttachmentFromFile({ id: photoId, … })`, `saveSmallCopy`; (4) verdict upsert when `score` present; (5) `revalidateTrip(tripId, "journal", "snacks")`. Journal: (1) entry with this id exists → same author and Trip: success; else refuse; (2) another entry for (trip, date, author) → refuse "You already have a photo for this day."; (3) window check, image check, quota (`checkQuota`) ; (4) Attachment `photoId` exists as this user's JOURNAL photo → reuse; else create with the id; (5) create the entry `{ id, photoId, body: caption, hiddenFromShares }`; a P2002 on (trip, date, author) → delete the just-made attachment (as `uploadAttachment` does) and refuse as (2); (6) `recordActivity` as `uploadAttachment` does, `revalidateTrip(tripId, "journal")`.

- [ ] **Step 1: Failing integration tests** (local DB):
  - `it("creates a Snack with the phone's id, its photo and verdict")`.
  - `it("idempotent replay: a second send of the same Snack is ok and creates nothing")` (row counts unchanged).
  - `it("finishes a Snack whose photo failed last time")` (Snack row exists, no photo → photo created).
  - `it("refuses an id owned by someone else")`.
  - `it("creates a Journal entry with the phone's ids")`.
  - `it("idempotent replay: a second send of the same Journal entry is ok")` — must not return "You already have a photo for this day."
  - `it("refuses a second entry for the same day with a different id")` → message `You already have a photo for this day.`
  - `it("refuses a malformed id")`.
- [ ] **Step 2: Run** `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip?schema=public DIRECT_URL=$DATABASE_URL TZ=UTC npx vitest run --config vitest.integration.config.ts test/integration/outbox-send.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS. Task-done checks, plus `npx vitest run server/actions/snacks.test.ts` (helper move).
- [ ] **Step 5: Commit** `feat(outbox): idempotent send actions for Snacks and Journal entries`.

### Task 10: Outbox provider, drain triggers, the Outbox line and sheet

No trailer.

**Files:**
- Create: `components/outbox/outbox-provider.tsx`, `components/outbox/outbox-line.tsx`, `components/outbox/outbox-sheet.tsx`, `components/outbox/outbox-chip.tsx`, `lib/outbox/send.ts`
- Modify: `app/(app)/trips/[tripId]/layout.tsx` (mount `<OutboxProvider userId tripId>`), `components/trip/home/phase-travelling.tsx` (the line beside `OfflineLine` in the day line)
- Test: `components/outbox/outbox-provider.test.tsx`, `components/outbox/outbox-line.test.tsx`, `components/outbox/outbox-sheet.test.tsx`

**Interfaces (Produces):**
```ts
// send.ts — builds FormData and calls the Task 9 actions / saveVerdict
export function sendOutboxItem(item: OutboxItem): Promise<SendResult>;
// outbox-provider.tsx
export function OutboxProvider(props: { userId: string; tripId: string; store?: OutboxStore; children: ReactNode }): JSX.Element;
export function useOutbox(): {
  items: OutboxItem[];
  enqueue(item: OutboxItem): Promise<void>;     // put + drain now
  update(item: OutboxItem): Promise<void>;      // only while waiting/failed
  discard(id: string): Promise<void>;
  retry(id: string): Promise<void>;             // failed → waiting, attempts 0, drain
  pruneSeen(serverIds: readonly string[]): void; // drop "sent" items the server data now contains
};
export function OutboxChip(props: { status: OutboxStatus }): JSX.Element;
// "Sending…" for sending; "Waiting for signal" for waiting while offline or backing off; "Couldn't send" for failed
```
Drain triggers: on mount, on `window` `online`, after `enqueue`/`update`/`retry`, and a timer to the earliest `nextAttemptAt`. Only one drain at a time. After any item is sent, `router.refresh()`. Sent items remain (status `sent`) until `pruneSeen` sees their id, or 2 minutes pass.

- [ ] **Step 1: Failing tests** (memory store injected; `sendOutboxItem` mocked):
  - provider: `it("shows only this user's items for this trip")`; `it("drains on mount and on online")`; `it("refreshes after a send")`; `it("keeps a sent item until pruneSeen sees it")`; `it("retry puts a failed item back and sends it")`.
  - line: `it("says 2 waiting to send")`, `it("says 1 couldn't send")` (failed wins when both), `it("is absent when empty")`, `it("opens the Outbox sheet")`.
  - sheet: `it("lists items with Try again and Discard on failed ones")` with the error text shown; Discard confirms first.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (store defaults to `createIdbOutboxStore()`). **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `feat(outbox): provider, drain triggers and the Outbox line`.

### Task 11: Snacks go through the Outbox

No trailer (Task 12 closes the upload note).

**Files:**
- Modify: `components/snacks/snack-form-sheet.tsx` (add mode → `enqueue` a `snack` item with `newClientId()` ids and the already-compressed photo blobs, close at once; new prop `pending?: Extract<OutboxItem,{kind:"snack"}>` edits the waiting copy via `update`, Delete → `discard` with the existing confirm)
- Modify: `components/snacks/snack-card.tsx` (`VerdictArea.give` → `enqueue`/`update` a `verdict` item, or the waiting Snack's own `verdict` when the Snack is itself waiting; shows the pending score with `OutboxChip`)
- Modify: `components/snacks/snack-offline.ts` (drop `add` and `verdict`; `edit`, `delete`, `removeVerdict` stay)
- Create: `components/snacks/pending-snack-card.tsx`, `lib/outbox/merge.ts`
- Modify: `components/trip/day/snacks-card.tsx` (renders when server list or waiting list is non-empty; waiting first), `components/snacks/snacks-board.tsx` (`/snacks`)
- Test: `components/snacks/snack-form-sheet.test.tsx`, `components/snacks/snack-card.test.tsx`, `components/snacks/pending-snack-card.test.tsx`, `lib/outbox/merge.test.ts`, `components/snacks/snacks-board.test.tsx`

**Interfaces (Produces):**
```ts
// merge.ts
export function waitingSnacks(items: OutboxItem[], date?: string): Extract<OutboxItem,{kind:"snack"}>[];
export function waitingVerdict(items: OutboxItem[], snackId: string): { score: number; comment: string; status: OutboxStatus } | null;
export function waitingJournal(items: OutboxItem[], date: string): Extract<OutboxItem,{kind:"journal"}> | null;
// each excludes items whose id is in a given serverIds set: (items, …, serverIds?: ReadonlySet<string>)
export function PendingSnackCard(props: { item: Extract<OutboxItem,{kind:"snack"}>; tripId: string; dates: readonly string[]; stopOptionsByDate: Record<string, SnackStopOption[]> }): JSX.Element;
```

- [ ] **Step 1: Failing tests**
  - form: `it("adding closes at once and puts the Snack in the Outbox")` (no `createSnack` call; `enqueue` called with `kind:"snack"`, cuid-shaped ids, the verdict); `it("adds while offline")`; `it("edits a waiting Snack's copy")`; `it("editing a sent Snack offline still refuses")`.
  - card: `it("gives a verdict offline and shows it waiting")`; `it("removing a verdict offline still refuses")`.
  - pending card: `it("shows name, photo preview and the chip")`; `it("opens the form on the waiting copy")`.
  - merge: `it("waitingSnacks filters by date and hides ids the server has")`; `it("waitingVerdict reads a standalone verdict or a waiting Snack's own")`.
  - board/day card: `it("lists waiting Snacks first")`; `it("calls pruneSeen with the server ids")`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `feat(snacks): add and score through the Outbox`.

### Task 12: The Journal is posted

Closes `cmxdfjwrk000508k5s2qbdy56`, `cmxdfhcd0000308k5x24qm48v`.

**Files:**
- Modify: `components/trip/journal-editor.tsx`
- Modify: `components/trip/day/journal-card.tsx`, `components/trip/todays-journal.tsx`, the `/journal` page's client list (find it from `app/(app)/trips/[tripId]/journal/page.tsx`)
- Test: `components/trip/journal-editor.test.tsx`, `components/trip/day/journal-card.test.tsx`, the journal page test

Behaviour:
- No entry yet: picking a photo shows it as a local preview on the polaroid (no upload); caption `Textarea` `rows={3}` and grows with content (`field-sizing: content` or the repo's auto-grow helper if one exists); **Post** compresses (`compressImage`, `compressJournalSmall`, `oversizeUploadMessage` as now) and `enqueue`s a `journal` item; Cancel discards the draft, with a confirm when the caption is non-empty.
- A waiting entry renders as the polaroid from the local blob with `OutboxChip`; tapping it edits the waiting copy (caption, hidden-from-shares).
- A sent entry: caption edits use an explicit **Save**, enabled only when the caption differs from the saved one; status reads `Unsaved changes` until saved, then `Saved`; no save-on-blur; the textarea is never disabled while saving. Photo replace/delete on a sent entry stays as today (online).

- [ ] **Step 1: Failing tests**
  - `it("picking a photo uploads nothing")`; `it("Post puts the entry in the Outbox and shows it waiting")`; `it("Cancel asks before throwing away a typed caption")`; `it("the caption box starts at 3 rows")`.
  - `it("says Unsaved changes until Save, then Saved")`; `it("does not save on blur")`; `it("keeps the textarea enabled while saving")`.
  - journal card: `it("shows my waiting entry and hides it once the server has it")`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `feat(journal): post through the Outbox; explicit Save for captions` with both trailers.

### Task 13: Today's Journal & Snacks on Trip home

Closes `cmxdfqb7t000208kzvp520s3o`, `cmxdfi3fx000408k56qwcnkux`.

**Files:**
- Create: `components/trip/home/todays-journal-snacks.tsx` (async server component: loads today's journal via `loadTodaysJournal` and today's Snacks via `loadSnacks(tripId, userId, { dates: [date] })`), `components/trip/home/journal-strip.tsx` (client: side-by-side compact polaroids, Share-timeline layout — one centred, two side by side ~150px with slight overlap and alternating tilt; mine first; waiting entry merged), `components/trip/journal-editor-sheet.tsx` (bottom sheet wrapping `JournalEditor`)
- Modify: `components/trip/home/phase-travelling.tsx` (phone: replace the bare `TodaysSnacks` with the block, inside its own Suspense with `HomeSectionSkeleton`)
- Test: `components/trip/home/journal-strip.test.tsx`, `components/trip/home/todays-journal-snacks.test.tsx`, `components/trip/home/phase-travelling.test.tsx`

**Interfaces:**
- Consumes: `useOutbox`, `waitingJournal`, `waitingSnacks`, `PendingSnackCard`, `OutboxChip`, `SnackCard`, `TodaysSnacks`, `HomeSectionSkeleton`.
- Produces: `TodaysJournalSnacks(props: { tripId: string; slug: string; userId: string; date: string; stopOptions: SnackStopRef[]; waiting: number })`.

- [ ] **Step 1: Failing tests**
  - strip: `it("offers Add your photo of the day when I have none")` → opens the editor sheet; `it("shows two polaroids side by side")`; `it("opens my polaroid in the editor sheet and another's to view")`; `it("shows my waiting entry with its chip")`.
  - block: `it("lists today's Snacks under the Journal with the Add a snack pill")`; `it("lists waiting Snacks first")`.
  - phase: `it("the phone Today view has the Journal & Snacks block after Today's plan")`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. Task-done checks.
- [ ] **Step 5: Commit** `feat(home): today's Journal and Snacks on Trip home` with both trailers.

### Task 14: Branch verification and screenshots

- [ ] **Step 1:** `TZ=UTC npx vitest run --config .vitest.gates.config.ts` — all pass (`app/share/[token]/page.test.tsx` T5-M1 is known time-of-day flaky; re-run once before treating it as real).
- [ ] **Step 2:** `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip?schema=public DIRECT_URL=postgresql://trip:trip@localhost:5432/trip?schema=public npm run build` — succeeds.
- [ ] **Step 3:** With the local DB up, same env: `npm run test:integration` — all pass.
- [ ] **Step 4: Screenshots at 375px** (memory: screenshots before going far; no paid APIs — blank Maps/Anthropic/Nominatim keys): `rm -rf .next/dev`, `next dev -p 3123` with local DB URLs; dev login POST `/api/auth/dev-login` `{"email":"you@example.com"}`; Playwright `waitUntil: "load"`. Capture: Now / next at "Nothing else scheduled" with a tomorrow line; the Journal & Snacks block with one and with two polaroids; lilac Tonight; Outbox line + sheet (one waiting, one couldn't send — set `navigator.onLine` false / block the action route); Journal draft → Post; Share pile and centred day polaroid on `/share/blue-mountains-by-rail-snackdemo234`. Save under the session scratchpad and hand the paths to Cam.
