# Four follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Check-in/out rows read in order around that day's Transport; new Share links get readable addresses; Right now links down to today's day in Day by day; the Share page decides where the Trip is by the clock on Changeover days.

**Architecture:** One ordering change in `orderDayEntries`, which feeds every plan list (Day view, Timeline, Share rows, print, MCP). One new pure module `lib/share/address.ts` that owns how a Share address is built and parsed; `findShareLink` parses through it, so every share route accepts both old and new addresses. The Share page swaps its calendar-owned current Stop for `whereYouAre` (the Today view's rule), falling back to the calendar only when the clock gives no answer.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching routing or `redirect`), Prisma, Vitest, React Testing Library.

**Spec:** `docs/specs/2026-12-02-four-followups.md`

## Global Constraints

- Verification tiers (CLAUDE.md): inner loop `npx vitest run <test files>`; task done `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test` or `npm run build` per task.
- Zero comments unless the WHY is non-obvious. No JSDoc.
- ADR 0051 floor: never read Transport rows when the link's `includeTransport` is off (the page already passes `transports = []` then; do not add another query).
- Never show a route or page screenshot containing the Frankfurt Stop (a Surprise).
- A `Resolves-Feedback:` trailer is not needed; no Feedback note is involved.

## Review Focus

1. A Trip name with no Latin letters or digits (emoji, Japanese) must still give a valid address: the slug falls back to `trip`. (Task 2 test.)
2. A Trip name that ends in a word-and-digits run ("Rome 2027") must not confuse the parser: the code is always the text after the last hyphen. (Task 2 test.)
3. An old UUID link must open and must **not** be redirected to a readable address. (Tasks 2 and 3 tests.)
4. A same-day Transport arriving at a *different* Stop (a day trip) must not move that Stop's check-in. (Task 1 test.)
5. A Changeover day on a link with Transport off hands over at midday, not midnight. (Task 4 test.)

---

### Task 1: Check-in and check-out read in order around that day's Transport

**Files:**
- Modify: `lib/itinerary.ts` (`timedKey`, `orderDayEntries`, about lines 549–617)
- Test: the existing `orderDayEntries` tests (find with `grep -rln orderDayEntries lib/*.test.ts`)

**Interfaces:**
- Produces: `orderDayEntries(day: DayPlan): OrderedDay`, signature unchanged.

- [ ] **Step 1: Write the failing tests** (build `DayPlan`s with the existing test helpers):
  - `timed check-in sits after a later same-day arrival into its Stop`: check-in `10:00` at stop `s2`, departure entry `s1→s2` with `depTimeLabel "18:00"`, `arrivesSameDay: true`, `arrTimeLabel "22:00"`. Expect the order `[transport-departure, accommodation-checkin]`.
  - `timed check-in uses a separate arrival entry's time`: same, but the arrival is a `transport-arrival` entry (`arrTimeLabel "22:00"`, `toStopId: "s2"`) and a timed item at `15:00`. Expect `[item 15:00, transport-arrival, accommodation-checkin]`.
  - `timed check-in earlier than nothing keeps its time`: check-in `15:00`, arrival into its Stop at `09:00`, item at `12:00`. Expect `[arrival, item, checkin]`.
  - `a day-trip arrival at another Stop does not move the check-in`: check-in `10:00` at `s2`; arrival `toStopId "s9"` at `22:00`. Expect the check-in before the arrival.
  - `timed check-out sits before an earlier same-day departure from its Stop`: check-out `11:00` at `s1`; departure `fromStopId "s1"` at `07:00`. Expect `[accommodation-checkout, transport-departure]`.
  - `with several legs, check-in follows the last arrival and check-out precedes the first departure`.
  - The row's displayed time is unchanged: assert `entry.accommodation.checkInTime === "10:00"` on the reordered entry.

- [ ] **Step 2: Run** `npx vitest run <that test file>`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement.** Inside `orderDayEntries`, sort timed entries by a placement key rather than the raw `timedKey`. For a timed check-in, the key is the later of `checkInTime` and the latest arrival HH:MM on this day of a transport whose `toStopId === accommodation.stopId` (from `transport-arrival.arrTimeLabel`, or `transport-departure.arrTimeLabel` when `arrivesSameDay`). For a timed check-out, the key is the earlier of `checkOutTime` and the earliest `depTimeLabel` of a `transport-departure` whose `fromStopId === accommodation.stopId`. The existing `TIMED_RANK` tie-break already puts the check-in after an arrival at the same minute and the check-out before a departure. HH:MM strings compare lexically and are all in the Stop's local zone. Untimed check-ins and check-outs are untouched.

- [ ] **Step 4: Run** the test file. Expected: PASS. Then the task-done tier.

- [ ] **Step 5: Commit** `fix(day): check-in reads after the arrival, check-out before the departure`.

---

### Task 2: Share addresses: build, parse, look up, mint

**Files:**
- Create: `lib/share/address.ts`, `lib/share/address.test.ts`
- Modify: `lib/share/lookup.ts` (`findShareLink`), `lib/share/lookup.test.ts`
- Modify: `server/actions/share.ts` (`createShareLink`, `rotateShareLink`: replace `crypto.randomUUID()`) and its test

**Interfaces:**
- Produces, in `lib/share/address.ts`:
  - `SHARE_CODE_LENGTH = 12`
  - `newShareCode(): string`: 12 characters from `23456789abcdefghjkmnpqrstuvwxyz`, drawn with `crypto.getRandomValues`, using rejection sampling so there is no modulo bias.
  - `shareSlug(tripName: string): string`: NFKD, strip combining marks, lowercase, runs of non-`[a-z0-9]` become `-`, trim hyphens, cut to 40 characters on a hyphen boundary where possible, and `"trip"` when empty.
  - `isLegacyShareToken(segment: string): boolean`: a full UUID (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`).
  - `shareTokenFromSegment(segment: string): string`: a legacy token returns as-is; otherwise the text after the last `-` (or the whole segment when it has no hyphen).
  - `sharePath(tripName: string, token: string): string`: `/share/<token>` for a legacy token, else `/share/<shareSlug(name)>-<token>`.
- `findShareLink(segment)` keeps its name and argument and also selects `token: true`.

- [ ] **Step 1: Write failing tests** in `address.test.ts`:
  - `newShareCode` returns 12 characters, all from the alphabet; 1,000 draws are all distinct.
  - `shareSlug("Christmas in Europe") === "christmas-in-europe"`; `shareSlug("Côte d'Azur!") === "cote-d-azur"`; `shareSlug("東京 🗼") === "trip"`; a 90-character name gives at most 40 characters with no trailing hyphen.
  - `shareTokenFromSegment("christmas-in-europe-7hq2mx9kwp4d") === "7hq2mx9kwp4d"`; `shareTokenFromSegment("rome-2027-7hq2mx9kwp4d") === "7hq2mx9kwp4d"`; `shareTokenFromSegment("7hq2mx9kwp4d") === "7hq2mx9kwp4d"`; a UUID returns whole, even though its last group is 12 characters.
  - `sharePath("Rome 2027", "7hq2mx9kwp4d") === "/share/rome-2027-7hq2mx9kwp4d"`; `sharePath("Rome", <uuid>) === "/share/<uuid>"`.
  - In `lookup.test.ts`: `findShareLink("christmas-in-europe-7hq2mx9kwp4d")` queries `where: { token: "7hq2mx9kwp4d", ... }`; a UUID queries with the whole UUID.
  - In the share action tests: create and rotate store a 12-character code matching the alphabet.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the module, then make `findShareLink` call `shareTokenFromSegment` before querying (React `cache` stays keyed on the raw segment), and make create and rotate use `newShareCode()`.
- [ ] **Step 4: Run** them. Expected: PASS. Then the task-done tier.
- [ ] **Step 5: Commit** `feat(share): readable share addresses, looked up by their code`.

---

### Task 3: Hand out readable addresses and redirect stale ones

**Files:**
- Modify: `lib/share/share-url.ts`: `shareUrl(tripName: string, token: string): string`, built on `sharePath`
- Modify: `components/trip/share-chooser.tsx`, `components/trip/settings/share-links-panel.tsx` (pass the Trip's name; thread it from their parents if it isn't already in props)
- Modify: `app/share/[token]/page.tsx`: canonical redirect
- Tests: the existing tests for those files

**Interfaces:**
- Consumes: `sharePath`, `isLegacyShareToken` from Task 2; `findShareLink` now returns `token`.

- [ ] **Step 1: Write failing tests:**
  - `shareUrl("Christmas in Europe", "7hq2mx9kwp4d")` ends with `/share/christmas-in-europe-7hq2mx9kwp4d`, and with a UUID ends with `/share/<uuid>`.
  - The panel's copy button writes the readable address (adapt the existing copy test).
  - Page: a request for `/share/old-name-7hq2mx9kwp4d`, whose Trip is now "New Name", calls `redirect("/share/new-name-7hq2mx9kwp4d")`. A request already at the current address does not redirect. A UUID request never redirects.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** In the page's default export, after `findShareLink` succeeds, compare `` `/share/${segment}` `` to `sharePath(link.trip.name, link.token)` and `redirect()` when they differ. Use whatever redirect status the installed Next docs recommend for a page. Only the main page redirects; `journey`, the photo routes and the OG image accept any slug. Leave `shareHrefs`/`shareRefParam` on the raw segment; attribution is unchanged.
- [ ] **Step 4: Run** them. Expected: PASS. Then the task-done tier.
- [ ] **Step 5: Commit** `feat(share): hand out readable addresses; a renamed Trip's old address redirects`.

---

### Task 4: The Share page's current Stop follows the clock

**Files:**
- Modify: `app/share/[token]/page.tsx` (around line 373, `currentStopId`; the `moment.kind === "stop"` branch around line 483)
- Modify: `app/share/[token]/right-now-card.tsx`: the `stop` place gains `leaving: string | null`
- Tests: `app/share/[token]/page.test.tsx`, `app/share/[token]/right-now-card.test.tsx`

**Interfaces:**
- Consumes: `whereYouAre(stops, transports, now)` from `lib/now-next.ts`
- Produces: `RightNowPlace` `stop` variant gains `leaving: string | null`. When set, it replaces the night line on both the mobile and desktop sublines.

- [ ] **Step 1: Write failing tests** (page tests use the existing fixtures and a fixed `now`):
  - Changeover day, Lisbon → Porto train departs 14:10 Lisbon time; now is 09:00 Lisbon. Right now reads `In Lisbon`, the subline contains `Leaving today` and the train and its departure, and no text matches `/Night \d+ of \d+/`. The trip card and the initially open Day by day block are Lisbon.
  - Same day at 15:00, train arriving 17:30: Right now reads `Travelling to Porto` (unchanged behaviour, now asserted).
  - Same day at 18:00: `In Porto`, night 1.
  - Same day with `includeTransport` off at 09:00: `In Lisbon`, subline exactly `Leaving today`; at 13:00: `In Porto`.
  - Card unit test: a `stop` place with `leaving: "Leaving today"` renders that text and no night line.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** During the trip, `currentStopId = whereYouAre(scheduled, transports, now)?.stopId ?? todayPlan?.stop?.id ?? null`, mapping the share transports' `depAt`/`arrAt` to `Date`. The calendar fallback keeps today's behaviour in transit and before the first stay begins. In the `stop` branch, when `todayISO === currentStop.departDate`, set `leaving` to `` `Leaving today · ${MODE_LABELS[t.mode]} to ${toName} · departs ${departs(t)}` `` from the existing `outgoing` transport (`toName` = the arriving Stop's name, or omitted for Home), or `"Leaving today"` when there is no `outgoing` or it has no `depAt`. Otherwise `null`.
- [ ] **Step 4: Run** them. Expected: PASS. Then the task-done tier.
- [ ] **Step 5: Commit** `fix(share): where the Trip is follows the clock on a Changeover day`.

---

### Task 5: Right now links down to today's day

**Files:**
- Modify: `app/share/[token]/day-by-day.tsx`: each day element gets `id={`share-day-${d.dateISO}`}` and `scroll-mt-6`; the provider receives `dayStops: Record<string, string>` (dateISO → stopId)
- Modify: `app/share/[token]/day-by-day-client.tsx`: `jumpTo(stopId: string, targetId?: string)` scrolls to `targetId ?? share-stop-<stopId>`. The provider handles a document-level click on any `a[href^="#share-day-"]` (preventDefault, open the owning Stop, scroll to the day, `history.replaceState` the hash) and honours such a hash on mount.
- Modify: `app/share/[token]/right-now-card.tsx`: new optional prop `todayLink: { href: string; label: string } | null`, rendered inside the plan box under the rows as a plain `<a>` ending in `↓`. When present, the day title becomes the same link.
- Modify: `app/share/[token]/page.tsx`: pass `todayLink` only when the plan box shows (`includeDailyPlans`, not a transit view), today's date has a day in Day by day, and the Stop holding today has at least 2 days. Label `` `All ${n} days in ${stopName}` ``.
- Tests: `day-by-day.test.tsx`, `right-now-card.test.tsx`, `page.test.tsx`

**Interfaces:**
- Consumes: Task 4's `currentStopId`.

- [ ] **Step 1: Write failing tests:**
  - The card renders `All 4 days in Paris ↓` linking to `#share-day-2026-12-05`, and nothing when `todayLink` is null.
  - Day by day: each day carries `id="share-day-<iso>"`. Clicking a `#share-day-<iso>` link opens a folded Stop holding that day and scrolls to the day (mock `scrollToId`, as the existing jump tests do). A second click on the same link scrolls again.
  - Page: no `todayLink` when daily plans are off; none during a leg.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** as specified in Files.
- [ ] **Step 4: Run** them. Expected: PASS. Then the task-done tier.
- [ ] **Step 5: Commit** `feat(share): Right now links down to today's day in Day by day`.

---

### Branch finish

- [ ] `npm test`, then `npm run build` (scratch DB env per CURRENT.md), then `npm run test:integration` against `trip_itest` if the DB is up.
