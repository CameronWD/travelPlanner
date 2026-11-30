# Share link: family keeping up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A family member holding a Share link sees where the Travellers are and what time it is there, reads the Journal in three places (latest, inside the route, a story page), and can tell what is new since they last looked.

**Architecture:** Everything stays on the public page `app/share/[token]` and its existing dial-gated reads. The Journal read moves into one loader shared by the main page and a new `journey` page; the card model gains a creation time, an anchor and an href so all three places link to the same entry. "New since last visit" and the quiet refresh are client-only (localStorage and `router.refresh()`); the server learns nothing about a viewer. Right now's edge states come from one pure function over Transport instants. Map progress is extra styling on the existing static map URL.

**Tech Stack:** Next.js (App Router, this repo's version: read `node_modules/next/dist/docs/` before using an API you are unsure of), React 19, Prisma, Tailwind, motion, Vitest + Testing Library (happy-dom).

**Spec:** `docs/specs/2026-12-01-share-family-keeping-up.md` (D1 to D18). Read it with your task.

## Global Constraints

- You are a dispatched subagent. Do not run `npm run feedback:pull`, `feedback:resolve`, `feedback:accept`, or any session-start step. Do not read `.env.production.local` or `.env.vercel-prod`. Do not connect to any database other than a local one.
- Never open, capture, log or describe the days of the Frankfurt Stop (13 to 15 Dec), in any database copy.
- ADR 0051 floor: never select, pass or render carrier, seat, terminal, gate, coach, platform, booking reference, notes, Costs, files, a Home end's place, a timezone *name* in rendered text, or a place id. The Home timezone is never sent to the browser. The only new field any query may select is `createdAt` on `JournalEntry` and on a `JOURNAL` `Attachment`.
- Everything Journal sits behind `shareLink.includeJournal`, gated at the query (an off dial runs no Journal query). `hiddenFromShares` is filtered in the `where`, never in JS.
- No schema change. No new dependency.
- The share directory bans raw hex and has other style bans (`app/share/[token]/share-style-bans.test.ts`); it is light-only (`data-theme="light"`).
- Times are 24-hour `HH:MM`. Copy in this plan is exact; use it verbatim, with `’` where an apostrophe appears in rendered text.
- Tests: `TZ=UTC npx vitest run <files>` in the inner loop. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite or `next build` in a task.
- Commit with `git commit -m "<message>" -- <paths>`. No attribution lines. Never commit `AGENTS.md`. Never push.
- Zero comments unless the why is non-obvious. No JSDoc.
- Existing tests in `app/share/[token]/*.test.tsx` and `lib/share/*.test.ts` describe current behaviour; update the ones this spec changes, keep the rest green.

## Lanes

`app/share/[token]/page.tsx` is the shared file. Tasks that touch it run in order: **1 → 2 → 5 → 7 → 8 → 9 → 10**. Tasks **3** and **4** touch no shared file and may run alongside from the start. Task **6** (new files only) may run once 1 and 4 are done.

## Review Focus

1. **Journal dial off.** No polaroid, thumbnail, "Last entry" line or journey button renders, and `/share/<token>/journey` is a 404. Tests: Task 5 step 1, Task 6 step 1, Task 7 step 1.
2. **An entry kept off Share links.** It is absent from the latest strip, the route and the story page because the loader never selects it. Test: Task 1 step 1.
3. **Storage blocked (private mode).** No "New" tags, no count, no throw; the refresh still runs. Test: Task 4 step 1.
4. **A Transport with no departure or arrival time in a journey.** Right now never prints "departs" with nothing after it and never treats the untimed leg as in progress. Test: Task 8 step 1.
5. **A Journal entry on a date no Stop covers** (a flight day before the first arrival). It appears in the story under the nearest Stop, not dropped. Test: Task 6 step 1.
6. **`router.refresh()` side effects.** Open Stops stay open, scroll stays put, reveal and count animations do not replay. No unit test can pin this; the branch browser pass checks it (Branch finish).

---

### Task 1: One Journal loader, and cards that know when and where

**Files:**
- Create: `lib/share/journal.ts`, `lib/share/journal.test.ts`, `lib/share/journal-view.ts`, `lib/share/journal-view.test.ts`
- Modify: `app/share/[token]/journal-polaroids.tsx`, `app/share/[token]/journal-polaroids.test.tsx`, `app/share/[token]/page.tsx` (the three Journal queries, lines 275 to 324), `docs/adr/0051-share-links-per-audience-with-a-never-shared-floor.md`, `CONTEXT.md` (the **Share link** entry)

**Interfaces:**
- Produces, in `lib/share/journal.ts`:
  `loadShareJournal(tripId: string, dates: string[]): Promise<{ entries: ShareJournalEntryRow[]; photos: ShareJournalPhotoRow[] }>`. The three queries from `page.tsx` moved as they are, plus `createdAt: true` on entries and photos. Callers call it only when `includeJournal` is on.
- `ShareJournalEntryRow` and `ShareJournalPhotoRow` (in `journal-polaroids.tsx`) each gain `createdAt: Date`.
- `JournalCard` gains: `createdAt: string` (ISO; the later of the entry's and its photo's), `anchor: string` (`j-<dateISO>-<n>`, `n` the card's 1-based place among that day's cards), `href: string` (`/share/<token>/journey#<anchor>`). `buildJournalCards(p: JournalPolaroidsProps): JournalCard[]` keeps its signature and order (newest day first).
- Produces, in `lib/share/journal-view.ts` (pure, no imports from `db`):
  - `latestJournalCards<C extends { dateISO: string }>(cards: readonly C[], days?: number): C[]`: the cards of the `days` (default 2) most recent dates that have any, input order kept.
  - `lastEntryLabel(cards: readonly { createdAt: string }[], now: Date, timeZone: string): string | null`
  - `journalStopId(stops: readonly { id: string; arriveDate: string; departDate: string }[], dateISO: string): string | null`: `stopForDate`, else the last Stop that departed before the date, else the first Stop, else null.
  - `cardsByDate<C extends { dateISO: string }>(cards: readonly C[]): Map<string, C[]>`

- [ ] **Step 1: Write the failing tests**

`lib/share/journal-view.test.ts`:
```ts
const c = (dateISO: string, createdAt = `${dateISO}T10:00:00.000Z`) => ({ dateISO, createdAt });
it("latest: the two most recent days that have any", () => {
  const cards = [c("2026-12-09"), c("2026-12-09"), c("2026-12-07"), c("2026-12-05")];
  expect(latestJournalCards(cards).map((x) => x.dateISO)).toEqual(["2026-12-09", "2026-12-09", "2026-12-07"]);
});
it.each([
  [30_000, "Last entry just now"],
  [60_000, "Last entry 1 minute ago"],
  [59 * 60_000, "Last entry 59 minutes ago"],
  [60 * 60_000, "Last entry 1 hour ago"],
  [23 * 3_600_000, "Last entry 23 hours ago"],
  [24 * 3_600_000, "Last entry 1 day ago"],
  [6 * 86_400_000, "Last entry 6 days ago"],
])("last entry %i ms ago reads %s", (ago, label) => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  expect(lastEntryLabel([{ createdAt: new Date(now.getTime() - ago).toISOString() }], now, "Europe/Rome")).toBe(label);
});
it("a week or more ago names the day in the given zone", () => {
  expect(lastEntryLabel([{ createdAt: "2026-12-05T23:30:00.000Z" }], new Date("2026-12-20T12:00:00.000Z"), "Europe/Rome")).toBe("Last entry on 6 Dec");
});
it("no cards, no label", () => expect(lastEntryLabel([], new Date(), "UTC")).toBeNull());
it("uses the newest card", () => { /* two cards, label reflects the later createdAt */ });
const stops = [{ id: "a", arriveDate: "2026-12-05", departDate: "2026-12-08" }, { id: "b", arriveDate: "2026-12-09", departDate: "2026-12-12" }];
it("journalStopId: covering Stop, else the one just left, else the first", () => {
  expect(journalStopId(stops, "2026-12-06")).toBe("a");
  expect(journalStopId(stops, "2026-12-13")).toBe("b");
  expect(journalStopId(stops, "2026-12-04")).toBe("a");
  expect(journalStopId([], "2026-12-04")).toBeNull();
});
```
Match the day format to `formatDayMonth` in `lib/dates.ts` and correct the "6 Dec" literal to what it returns for `2026-12-06`.

`lib/share/journal.test.ts` (mock `@/lib/db` the way `lib/share/lookup.test.ts` does): assert the entries query's `where` has `hiddenFromShares: false`, the photos query's `where.NOT.OR` holds each hidden `(date, authorId)` pair returned by the first query, both selects include `createdAt: true`, and no select includes `body` on the hidden-pairs query.

`journal-polaroids.test.tsx`: add
```ts
it("a card carries its anchor, href and the later creation time", () => {
  const cards = buildJournalCards({ ...base, token: "tok", entries: [entry("2026-12-06", "u1", "2026-12-06T09:00:00Z")], photos: [photo("p1", "2026-12-06", "u1", "2026-12-06T11:00:00Z")] });
  expect(cards[0]).toMatchObject({ anchor: "j-2026-12-06-1", href: "/share/tok/journey#j-2026-12-06-1", createdAt: "2026-12-06T11:00:00.000Z" });
});
```

- [ ] **Step 2: Run them, expect failures** (`TZ=UTC npx vitest run lib/share/journal-view.test.ts lib/share/journal.test.ts "app/share/[token]/journal-polaroids.test.tsx"`: functions and fields not defined)
- [ ] **Step 3: Implement** the loader, the pure helpers and the three new card fields; replace the inline queries in `page.tsx` with `shareLink.includeJournal ? loadShareJournal(tripId, journalDates) : { entries: [], photos: [] }` inside the existing first `Promise.all` wave.
- [ ] **Step 4: ADR and glossary.** Append to ADR 0051:

  > ## Amendment (2026-12-01): when an entry was written, and where a visit is remembered
  >
  > A link with the Journal dial on now also carries the creation time of each shared Journal entry and photo, so the page can say "Last entry 2 hours ago" and mark what is new. Nothing else about an entry is added. "New since you last looked" is worked out in the viewer's browser from a time kept on their device; the server stores and receives nothing about a viewer, so a Share link still has no viewer identity.

  In `CONTEXT.md` **Share link**, after "attributed by display name", add: ", with roughly when each was written".
- [ ] **Step 5: Verify** (task-done tier on the changed files) and **commit**: `feat(share): one Journal loader; cards carry their time, anchor and link`

---

### Task 2: Top bar and preview title (D16, D18)

**Files:**
- Modify: `app/share/[token]/share-top-bar.tsx`, `app/share/[token]/share-chrome.test.tsx`, `app/share/[token]/page.tsx` (metadata; the `ShareTopBar` call), `app/share/[token]/page.test.tsx`

**Interfaces:**
- Produces: `ShareTopBar()` takes no props. `page.tsx` exports `generateMetadata({ params }): Promise<Metadata>` in place of the static `metadata`.

- [ ] **Step 1: Failing tests.** `share-chrome.test.tsx`: the top bar renders the logo and "You’re viewing a shared trip" and no link (`screen.queryByRole("link")` is null). `page.test.tsx`: `generateMetadata` for a live token returns `{ title: <trip name>, robots: { index: false, follow: false } }`; for an unknown token it returns `{ title: "Shared itinerary", robots: { index: false, follow: false } }`.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** `generateMetadata` reads through `findShareLink` (already request-memoised). On a phone the "You’re viewing a shared trip" text stays hidden as now, so the phone bar is the logo alone.
- [ ] **Step 4: Verify and commit**: `feat(share): the trip's name titles the page; no sign-up button in the top bar`

---

### Task 3: Jump to a day lands every time (D17)

**Files:**
- Modify: `app/share/[token]/day-by-day-client.tsx`, `app/share/[token]/day-by-day.test.tsx` or `share-motion.test.tsx` (whichever already drives `jumpTo`), `lib/scroll-to.ts` only if a helper is needed

**Background:** read `../travelPlanner-b3/.superpowers/sdd/2026-11-30-audit-batch-3-overlays/browser-recheck.md`. In a real browser, motion's `measureAllKeyframes` calls `window.scrollTo(0, 0)` right after the jump starts and cancels the smooth scroll; with reduced motion every jump lands.

**Interfaces:** none produced.

- [ ] **Step 1: Failing test.** Drive a jump with `window.scrollTo` mocked. Simulate the cancel: after the first `scrollTo` call, fire `scrollend` (or advance fake timers 600ms) while the target's `getBoundingClientRect().top` still reports far from its resting place. Assert a second `scrollTo` is issued with `behavior: "auto"` and the same `top`. Add the inverse: when the target is within 8px of its resting place after settling, no second call.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Implement** in `DayByDayProvider`'s scroll effect: start the scroll two animation frames after commit, then `whenScrollSettles(reduced, check)`, where `check` re-measures and, if the target is more than 8px from where `scrollToId` aims, calls `scrollToId(id, { reduced: true })` once. Clean up the frames on unmount.
- [ ] **Step 4: Verify and commit**: `fix(share): Jump to a day re-lands when the smooth scroll is cancelled`

---

### Task 4: Last visit, "New" and the quiet refresh (D13, D14)

**Files:**
- Create: `lib/share/last-visit.ts`, `lib/share/last-visit.test.ts`, `app/share/[token]/share-visit.tsx`, `app/share/[token]/share-visit.test.tsx`

**Interfaces:**
- Produces, in `lib/share/last-visit.ts`:
  - `VISIT_GAP_MS = 30 * 60_000`
  - `interface VisitRecord { baseline: string | null; seenAt: string }`
  - `nextVisit(prev: VisitRecord | null, now: Date): VisitRecord`: no `prev` gives `{ baseline: null, seenAt: now }`; `now - prev.seenAt > VISIT_GAP_MS` gives `{ baseline: prev.seenAt, seenAt: now }`; otherwise `{ baseline: prev.baseline, seenAt: now }`.
  - `touchVisit(refKey: string, now?: Date): VisitRecord | null`: reads and writes `localStorage["tp-share-visit:<refKey>"]` as JSON; returns null when storage throws or holds junk it cannot parse (junk is overwritten as a first visit).
  - `newSinceLabel(count: number, baseline: string, now: Date): string`: device-local dates. Same day: "3 new since you last looked". One to six days earlier: "3 new since Tuesday" (full weekday). Earlier: "3 new since 5 Dec". The number is whatever `count` is, with no plural change ("1 new since …").
- Produces, in `app/share/[token]/share-visit.tsx` (`"use client"`):
  - `ShareVisitProvider({ refKey, children }: { refKey: string; children: ReactNode })`: baseline is null on the server and the first client render; after mount it calls `touchVisit`, and again each time the document becomes visible.
  - `NewTag({ createdAt }: { createdAt: string })`: a "New" pill (`data-slot="share-new"`) when a baseline exists and `createdAt > baseline`; else null.
  - `NewCount({ createdAts }: { createdAts: string[] })`: `newSinceLabel` for those newer than the baseline; null when none or no baseline.
  - `ShareRefresh()`: calls `router.refresh()` when the document becomes visible and at least 60_000 ms have passed since the last refresh or mount, and every 300_000 ms while visible. Never while hidden. Renders nothing.
  - `refKey` is the hashed ref (`shareRefParam(token)`), never the token.

- [ ] **Step 1: Failing tests.**
```ts
// last-visit.test.ts
it("first visit has no baseline", () => expect(nextVisit(null, T0)).toEqual({ baseline: null, seenAt: T0.toISOString() }));
it("back within 30 minutes keeps the baseline", () => expect(nextVisit({ baseline: "B", seenAt: iso(T0) }, plus(T0, 29)).baseline).toBe("B"));
it("back after more than 30 minutes: the last look becomes the baseline", () => expect(nextVisit({ baseline: "B", seenAt: iso(T0) }, plus(T0, 31)).baseline).toBe(iso(T0)));
it("touchVisit returns null and does not throw when storage throws", () => { /* vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked") }) */ });
it("touchVisit treats junk as a first visit", () => { /* setItem(key, "{not json") → { baseline: null } and the key now parses */ });
it.each([[0, "3 new since you last looked"], [2, /^3 new since (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/], [9, /^3 new since \d{1,2} \w{3}$/]])("label %i days on", ...);
```
`share-visit.test.tsx`: `NewTag` renders nothing on first visit; renders "New" for a `createdAt` after a stored `seenAt` more than 30 minutes old and nothing for one before it; `NewCount` reads "2 new since you last looked"; with storage blocked neither renders and nothing throws. `ShareRefresh` with a mocked `next/navigation` `useRouter` and fake timers: no refresh at 299_000 ms, one at 300_000 ms; none while `document.visibilityState` is "hidden"; a `visibilitychange` to visible 30 s after mount does not refresh, one 61 s after does.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** The provider holds the baseline in context; avoid `setState` directly in an effect body (the repo's `react-hooks/set-state-in-effect` rule; see `share-countdown.tsx` for the accepted pattern, or use `useSyncExternalStore`).
- [ ] **Step 4: Verify and commit**: `feat(share): remember the last visit on the device; quiet refresh`

---

### Task 5: The latest strip (D7, D8, D9, D12, D14)

**Files:**
- Modify: `app/share/[token]/journal-polaroids.tsx`, `app/share/[token]/journal-polaroids.test.tsx`, `app/share/[token]/page.tsx`, `app/share/[token]/page.test.tsx`
- Delete: `app/share/[token]/journal-expand.tsx` (its toggle goes)

**Interfaces:**
- Consumes: Task 1 (`latestJournalCards`, `lastEntryLabel`, card `href`/`createdAt`), Task 4 (`ShareVisitProvider`, `NewTag`, `NewCount`, `ShareRefresh`).
- Produces: `JournalPolaroidsProps` gains `now: Date` and `timeZone: string`. `JournalPolaroidCard({ card, stage, eager?, compact? })` is exported; the whole card is one link to `card.href` (accessible name `Open <author first name>’s entry for <day label>`), with `<NewTag createdAt={card.createdAt} />` in its corner. `compact` renders it 160px wide with a two-line teaser.
- `page.tsx` wraps `<main>` in `<ShareVisitProvider refKey={shareRefParam(token)}>` and mounts `<ShareRefresh />` beside `<UsageShareOpened />`.

- [ ] **Step 1: Failing tests** (`journal-polaroids.test.tsx`):
  - during, entries on four days: only the two most recent days' cards render; no button named `/entries/`.
  - the line "Last entry 2 hours ago" renders for a newest card two hours before `now`.
  - a link "See the journey so far" points at `/share/tok/journey`; in stage `after` it reads "See the whole journey".
  - every card is a link to its `href`.
  - a card whose teaser is cut shows the three-line clamp as now (class check), and the phone list is a sideways scroller holding every latest card (no `max-lg:hidden` items).
  - stage `after`: all cards are in the DOM; items past the fourth carry `max-lg:hidden`; the "See the whole journey" link is present.
  - no cards: the section renders nothing (so no line, no button).
  `page.test.tsx`: with `includeJournal` off, `loadShareJournal` is never called and the page has no `[data-testid="share-journal"]`.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** Heading row: the heading, then on the right `<NewCount createdAts={…all cards…} />`. Under it the "Last entry …" line (`text-sm font-semibold text-muted-foreground`). Then the list. Then the journey link, styled as the page's secondary pill (see the "Show"/"Hide" pills in `day-by-day-client.tsx` for the look), `min-h-11`.
- [ ] **Step 4: Verify and commit**: `feat(share): the latest strip links to the journey and says when the last entry was`

---

### Task 6: The story page (D11, D12)

**Files:**
- Create: `app/share/[token]/journey/page.tsx`, `app/share/[token]/journey/page.test.tsx`, `app/share/[token]/journey/journey-story.tsx`, `app/share/[token]/journey/journey-story.test.tsx`
- Modify: `lib/share/journal-view.ts`, `lib/share/journal-view.test.ts` (add `groupJourney`)

**Interfaces:**
- Consumes: Task 1 (`loadShareJournal`, `buildJournalCards`, `journalStopId`, `cardsByDate`), Task 2 (`ShareTopBar()`), Task 4 (`ShareVisitProvider`, `NewTag`, `ShareRefresh`).
- Produces, in `journal-view.ts`:
  `groupJourney<C extends { dateISO: string }>(cards: readonly C[], stops: readonly { id: string; name: string; arriveDate: string; departDate: string }[]): { stopId: string | null; name: string | null; arriveDate: string | null; departDate: string | null; days: { dateISO: string; cards: C[] }[] }[]`: oldest day first; consecutive days whose `journalStopId` is the same share a group; a Stop visited twice makes two groups.

- [ ] **Step 1: Failing tests.**
  `journal-view.test.ts`: cards on 4 Dec (before Stop a arrives on the 5th), 6 Dec and 10 Dec (Stop b) group as `[a: 4 Dec, 6 Dec], [b: 10 Dec]`, oldest first, input given newest first.
  `journey-story.test.tsx`: renders an `h1` "The journey so far" (stage during) or "The whole journey" (after); an `h2` per group with the Stop's name and its dates via `formatDateRangeCompact`; each entry is an `article` with `id` equal to its anchor, the full body with no `line-clamp` class, the day label, and the author's first name as visible text; a photo renders full width with `alt` "Photo from <first name>"; a "Jump to latest" link whose `href` is `#<anchor of the newest card>`; a "Back to the trip" link to `/share/tok`; each article holds a `NewTag`.
  `journey/page.test.tsx` (mock `@/lib/db`, `findShareLink`, `loadShareStops`, `loadShareJournal` as `page.test.tsx` does): `notFound` when the token is unknown, when `includeJournal` is off, and when the Trip has no dates; `loadShareJournal` is called with the arrived dates only (`journalWritableDates`); with the dial on and no entries the page renders "Nothing here yet." and the back link; metadata is the Trip's name with `robots: { index: false, follow: false }`.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** The page mirrors the main page's shell: `export const dynamic = "force-dynamic"`, the light root `div`, `ShareTopBar`, `ShareVisitProvider`, `ShareRefresh`, `ShareFooter`, no `ShareCta`. It loads `findShareLink`, `loadShareStops` (scheduled only for grouping), `loadSurpriseVisibility` is not needed (no Items or Accommodation are read). Avatar photo only when `showTravellers` is on (pass it through `buildJournalCards` as the main page does). Articles get `scroll-mt-6` so an anchor lands clear of the top. Column `max-w-[640px] mx-auto`.
- [ ] **Step 4: Verify and commit**: `feat(share): the journey so far, a story page on the same link`

---

### Task 7: Polaroids inside the route (D10)

**Files:**
- Modify: `app/share/[token]/day-by-day.tsx`, `app/share/[token]/day-by-day.test.tsx`, `app/share/[token]/page.tsx`

**Interfaces:**
- Consumes: Task 1 (`cardsByDate`, cards), Task 5 (`JournalPolaroidCard` with `compact`).
- Produces: `DayByDayDay` gains `polaroids: JournalCard[]` (that date's cards). `DayByDayStop` gains `thumbs: { key: string; photoUrl: string; href: string; alt: string }[]`: the Stop's cards that have a photo, newest first, at most three. `DayByDay` gains `stage: ShareStage` (the card needs it).

- [ ] **Step 1: Failing tests** (`day-by-day.test.tsx`):
  - an open Stop's day with two polaroids renders both, after that day's rows, each a link to its `href`.
  - a folded Stop with status `past` and four photo cards renders exactly three thumbnail links (`data-slot="stop-thumb"`), each `img` with `loading="lazy"` and the given `alt`; a folded Stop with status `future` or `current` renders none.
  - `polaroids: []` and `thumbs: []` everywhere (dial off) leave the markup as before (no `[data-slot="stop-thumb"]`, no polaroid).
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** Thumbnails are 32px squares, `rounded-md border-2 border-border object-cover`, in the folded card's right-hand group before "Done". Day polaroids sit in a `flex flex-wrap gap-3 mt-2` row of compact cards. `page.tsx` builds the cards once (reuse the array built for the strip) and fills both fields when the Journal dial is on, else empty arrays.
- [ ] **Step 4: Verify and commit**: `feat(share): each day in the route shows its polaroids`

---

### Task 8: Right now, its time line and its edges (D1 to D4)

**Files:**
- Create: `lib/share/right-now.ts`, `lib/share/right-now.test.ts`
- Modify: `app/share/[token]/right-now-card.tsx`, `app/share/[token]/right-now-card.test.tsx`, `app/share/[token]/viewer-time.tsx`, `app/share/[token]/viewer-time.test.tsx`, `app/share/[token]/share-leg.ts` (export the journeys), `app/share/[token]/page.tsx`
- Delete if unused afterwards: `app/share/[token]/local-clock.tsx`

**Interfaces:**
- Produces, in `share-leg.ts`: `shareJourneys<T extends ShareTransportRow>(rows: readonly T[], stopIds: readonly string[]): { out: T[]; between: T[][]; back: T[] }`, the grouping `shareRouteLegs` already does, with the same Home rules (`out` only when its first leg `depIsHome`, `back` only when its last leg `arrIsHome`, else empty).
- Produces, in `lib/share/right-now.ts`:
  ```ts
  export interface MomentLeg { id: string; depAt: Date | null; arrAt: Date | null; depDateISO: string | null }
  export interface MomentJourney { fromHome: boolean; toHome: boolean; toStopId: string | null; legs: MomentLeg[] }
  export type Moment =
    | { kind: "home" }
    | { kind: "leg"; legId: string }
    | { kind: "layover"; toHome: boolean; toStopId: string | null; nextLegId: string }
    | { kind: "leaving"; nextLegId: string | null }
    | { kind: "stop" }
    | { kind: "none" };
  export function rightNowMoment(i: { now: Date; todayISO: string; startDate: string; hasCurrentStop: boolean; journeys: MomentJourney[] }): Moment
  ```
  Rules, first match wins. Only legs with both `depAt` and `arrAt` count as timed.
  1. `home`: a journey with `toHome` whose last timed leg has arrived (`arrAt <= now`), and that leg is its last leg.
  2. `leg`: a timed leg with `depAt <= now < arrAt`.
  3. `layover`: a journey with a timed leg already arrived and a later timed leg not yet departed; `nextLegId` is that later leg.
  4. `leaving`: a journey with `fromHome` whose first leg is timed, has not departed, and `depDateISO === todayISO` (gives `nextLegId`); or `journeys` is empty, there is no current Stop and `todayISO === startDate` (`nextLegId: null`).
  5. `stop` when `hasCurrentStop`.
  6. `none`.
- `RightNowPlace` (stays exported from `right-now-card.tsx`) gains:
  `{ kind: "leaving"; next: { mode: string; toName: string | null; departs: string } | null }`,
  `{ kind: "layover"; toName: string | null; toHome: boolean; next: { mode: string; departs: string } | null }`,
  `{ kind: "home" }`.
- `RightNowProps` replaces `timeZone`, `localDateISO`, `nowHHMM` with `clock: { timeZone: string; initial: string; localDateISO: string; placeName: string; lead: "plain" | "its"; sleepCue: boolean } | null`. `timeZone` is used only to compute; it is never rendered.
- `viewer-time.tsx` gains `PlaceTime(props: NonNullable<RightNowProps["clock"]>)`.

**Exact copy:**
| place | heading | line under it |
|---|---|---|
| leaving, with next | Leaving today | `<Mode> to <toName> · departs <HH:MM>` (drop " to <toName>" when null) |
| leaving, no next | Leaving today | none |
| layover, to a Stop | On the way to `<toName>` | `Next <mode, lower case> departs <HH:MM>` (none when `next` is null) |
| layover, `toHome` | On the way home | as above |
| layover, no name | On the way | as above |
| home | Home again | none |
| stop, leg, none | unchanged | unchanged |

`PlaceTime`: `lead: "plain"` renders `<Wkd> <HH:MM> in <placeName>`; `lead: "its"` renders `It’s <HH:MM> in <placeName>`. After mount, when the viewer's wall clock differs from the place's, it appends ` · <Wkd> <HH:MM> for you` (the viewer's weekday always shown). When `sleepCue` and the place-local hour is 23 or 0 to 6, a moon icon and "probably asleep" follow. All of it ticks each minute, aligned to the minute as `LocalClock` does; the server render shows `initial` and the place half only.

- [ ] **Step 1: Failing tests.**
  `right-now.test.ts`, one case per rule with instants around a two-leg outbound journey (`fromHome`, legs 04 Dec 05:00 to 13:00 and 15:00 to 23:00 UTC, `toStopId: "rome"`), a between-Stops single leg, and a two-leg journey home:
  - before 05:00 on the 4th: `{ kind: "leaving", nextLegId: "l1" }`; the same instant with `todayISO` a day earlier and no Stop: `none`.
  - 06:00: `leg l1`. 14:00: `{ kind: "layover", toHome: false, toStopId: "rome", nextLegId: "l2" }`. 16:00: `leg l2`. 23:30 with a current Stop: `stop`.
  - on the journey home between its legs: `layover` with `toHome: true`; after its last leg lands: `home`, even though `hasCurrentStop` is true.
  - an untimed middle leg (`depAt: null`) is never `leg`, never `nextLegId`; with only untimed legs and a current Stop the answer is `stop`.
  - `journeys: []`, no Stop, `todayISO === startDate`: `{ kind: "leaving", nextLegId: null }`; `todayISO` later: `none`.
  `right-now-card.test.tsx`: each row of the copy table by heading and line; `clock: null` renders no `time` element; the "Right now" eyebrow stays; existing stop and leg cases updated to the `clock` prop.
  `viewer-time.test.tsx`: `PlaceTime` plain reads "Sat 14:20 in Paris"; `its` reads "It’s 14:20 in Paris"; with `sleepCue` and `initial: "23:30"` "probably asleep" shows, with `"07:00"` it does not, and with `sleepCue: false` it never does.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** In `page.tsx`, build `MomentJourney[]` from `shareJourneys(transports, scheduledIds)` (empty when the Transport dial is off, since `transports` is `[]`), call `rightNowMoment`, and map the result to `place` and `clock`:
  - `stop`: clock `{ lead: "plain", sleepCue: true, placeName: currentStop.name, timeZone: currentStop.timezone }`.
  - `leg` and `layover` to a Stop: clock `{ lead: "its", sleepCue: false, placeName: <destination Stop name>, timeZone: <that Stop's timezone> }`; to home, or with no destination Stop: `clock: null`.
  - `leaving`, `home`, `none`: `clock: null`.
  - `departs` is the leg's departure in its own end's zone, computed with the existing `zoneOfEnd`; a Home end's time is printed, its zone never is.
  - `leaving` `toName`: the next leg's `arrPlace` unless `arrIsHome`.
  - Today's rows, "Tonight" and the Next row are unchanged, except "Tonight" and Next are omitted when the place is `home`.
  The `nowHHMM` used for struck-through rows keeps its current source.
- [ ] **Step 4: Verify and commit**: `feat(share): Right now leads with the time there and knows leaving, layovers and home`

---

### Task 9: Progress on the map picture (D5, D6)

**Files:**
- Modify: `lib/map/static-map.ts`, its test file (find with `ls lib/map | grep static-map`), `lib/share/view.ts`, `lib/share/view.test.ts`, `app/share/[token]/page.tsx`

**Interfaces:**
- Produces, in `static-map.ts`: `StaticMapInput.progress?: StaticMapProgress` where
  `interface StaticMapProgress { travelled: number; hereId: string | null; moving: { fromId: string | null; toId: string | null } | null }`.
  `travelled` counts Stop-to-Stop legs already made, over the located Stops in order.
- Produces, in `view.ts`:
  `staticMapProgress(i: { stage: ShareStage; stopIds: string[]; currentStopId: string | null; leg: { fromStopId: string | null; toStopId: string | null } | null }): StaticMapProgress | undefined`: `before` gives undefined; `after` gives `{ travelled: stopIds.length - 1 (min 0), hereId: null, moving: null }`; `during` with a leg gives `{ travelled: max(0, index of fromStopId), hereId: null, moving: { fromId, toId } }` (a leg from Home has `fromId: null`, `travelled: 0`; a leg home has `travelled: stopIds.length - 1`); `during` without a leg gives `{ travelled: max(0, index of currentStopId), hereId: currentStopId, moving: null }`.

**Styling (Static Maps parameters):**
- Without `progress` the URL is byte-for-byte what it is today.
- With `progress`, each Stop-to-Stop leg is its own `path`: travelled `color:0x1D1D1BFF|weight:3`; ahead `color:0x1D1D1B55|weight:3`; the moving leg `color:0x1D1D1BFF|weight:6`. An encoded leg path keeps its `enc:` body with the leg's style.
- Markers: the `hereId` Stop, or both ends of `moving`, keep the default size; every other marker gains `size:mid`. With neither (after) no marker changes.
- The existing length fallbacks still apply in the same order.

- [ ] **Step 1: Failing tests.** `static-map` test: no `progress` equals a stored current URL for the same input; with `{ travelled: 1, hereId: "b", moving: null }` over stops a, b, c the URL holds one `FF|weight:3` path (a to b), one `55|weight:3` path (b to c), `size:mid` on a and c and not on b; with `moving: { fromId: "b", toId: "c" }` the b to c path has `weight:6` and b and c have no `size:mid`. `view.test.ts`: the four `staticMapProgress` cases above, plus a `currentStopId` not in `stopIds` giving `travelled: 0`.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement**, and pass `progress: staticMapProgress({ stage, stopIds: <located scheduled ids in order>, currentStopId, leg })` to `staticMapUrl` in `page.tsx`. The live `RouteMap` call is unchanged.
- [ ] **Step 4: Verify and commit**: `feat(share): the map picture shows how far the trip has got`

---

### Task 10: The map picture frames the part of the world they are in (D6a)

Added after the first real-browser look: with a Bali stopover the whole-route picture overlaps every European pin, so Task 9's progress cannot be read.

**Files:**
- Modify: `lib/share/view.ts`, `lib/share/view.test.ts`, `components/trip/route-map-preview.tsx` (and its test file if one exists), `app/share/[token]/page.tsx`, `app/share/[token]/page.test.tsx`

**Interfaces:**
- Consumes: `clusterStops` (`lib/geo-cluster.ts`), `pickMainCluster` and `offFrameChip` (`lib/trips/route-sketch.ts`), Task 9's `staticMapProgress` and `StaticMapStop.number`.
- Produces, in `view.ts`:
  `shareMapFrame<T extends { id: string; name: string; lat: number; lng: number; nights: number; sortOrder: number }>(stops: readonly T[], focusId: string | null): { main: T[]; offFrame: T[] }`. `stops` are the located scheduled Stops in route order. Rules, first match wins:
  1. `focusId` names a Stop whose cluster (`clusterStops`) holds two or more Stops: `main` is that cluster, in route order.
  2. `pickMainCluster(stops)` is not null: its `main`.
  3. Otherwise `main` is every Stop.
  `offFrame` is the rest, in route order.
- `RouteMapPreview` gains an optional `chip?: string | null`, drawn over the picture's bottom-left corner (only while the picture shows, not on the live map): `rounded-full border-2 border-border bg-card px-2.5 py-0.5 text-xs font-extrabold`, `data-slot="map-off-frame"`.

- [ ] **Step 1: Failing tests.**
  `view.test.ts`, with Denpasar (-8.65, 115.2) then Munich, Paris, London, Rome (real coordinates):
  - `focusId: "london"` gives `main` = the four European Stops in route order and `offFrame` = `[denpasar]`.
  - `focusId: "denpasar"` (a cluster of one) falls to the Main cluster: the four European Stops.
  - `focusId: null` gives the Main cluster.
  - four European Stops only: `main` is all four, `offFrame` is `[]`.
  - a single Stop: `main` is that Stop, `offFrame` is `[]`.
  `page.test.tsx`: during the Trip in a European Stop, with a far-away first Stop, the map picture's `src` holds no marker at the far Stop's coordinates, the European pins keep their route numbers (the second Stop of the route is `label:2`, not `label:1`), and a `[data-slot="map-off-frame"]` reads `+ <far Stop's name>`; with every Stop in one cluster there is no chip and the `src` is what it was before this task.
- [ ] **Step 2: Run, expect failures.**
- [ ] **Step 3: Implement.** In `page.tsx` the picture's `stops` become `main` (each with `number` = its 1-based place among all located scheduled Stops), `progress` is `staticMapProgress` over `main`'s ids, `legPaths` is unchanged (unused pairs are ignored), and `chip` is `offFrameChip(offFrame)`. `focusId` is the Stop being travelled to when a Transport is in progress, else `currentStopId`; null before and after. The live `RouteMap` keeps every Stop.
- [ ] **Step 4: Verify and commit**: `feat(share): the map picture frames the part of the world they are in`

---

## Branch finish (orchestrator, not a task)

1. Whole-branch review against the spec and the Review Focus list; one fix wave.
2. `npm test`, `npm run build` (with `DATABASE_URL`/`DIRECT_URL` pointed at the scratch container and mail and push variables blanked), `npm run test:integration` on `trip_itest`.
3. Real browser, phone width and desktop, against the mid-trip scratch copy: a link with every dial on and Journal entries seeded on several days (never on or in the Frankfurt days). Check: Review Focus 6; Jump to a day; a polaroid opens the story at its entry; "New" appears after a simulated gap; the map picture's pins and legs.
4. Screenshots of before, during (in a Stop, on a Transport, layover, leaving, home) and after, plus the story page, on one page for Cam.
