# Share Link Trip Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the share page's coral hero with the approved trip card (status pill, title, Journal photo fan, journey line, footer), backed by small copies of Journal photos.

**Architecture:** A pure view function maps `rightNowMoment` plus trip data to everything the card shows. A server component renders that view with a co-located CSS module (container queries, `cqi` clamps). Journal photos get a ~480px WebP small copy, stored at `${storageKey}-sm` and served by the share photo route on `?size=sm`, following the cover small-copy pattern.

**Tech Stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs/` before relying on any API), React server components, Prisma/Postgres, Vitest + Testing Library, `browser-image-compression`, sharp (backfill script only).

**Spec:** `docs/specs/2026-12-02-share-trip-card.md` (decisions D1–D11). Design source of truth: `designhandover/HANDOVER.md` (States table, copy rules, sizing table) and `designhandover/trip-card-reference.html` (markup and the CSS between `trip card: copy from here` / `end trip card`). Read all three.

## Global Constraints

- **Subagents: never run `npm run feedback:pull`, `feedback:resolve` or `feedback:accept`.** They touch production. Never run the backfill script from Task 3.
- Verification tiers (CLAUDE.md). Inner loop: `npx vitest run <test files>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and `next build` run only in Task 6.
- No raw hex in `app/share/[token]/**` (`.tsx`, `.ts`, and `.css` after Task 4). Colours come from tokens: `hsl(var(--hue-<name>))`, `hsl(var(--coral))`, ink/paper/card tokens from `app/globals.css`.
- Stop colour = `stopHue(stop.sortOrder)` from `lib/stop-colours.ts`. Coral while in transit, before and after.
- Text on the card is always ink. Nothing clipped: no `truncate`, `text-overflow: ellipsis`, `line-clamp`.
- No animation on the card except the page-level `tp-share-hero-in` entrance.
- Copy is exact as written in the handover and spec (e.g. "Night 2 of 3", "1 night only", "On the way home", "All 35 nights done", "12 days to go", "Trip over · 36 days").
- Default to zero code comments; no JSDoc unless the why is non-obvious.
- Don't commit `AGENTS.md`, `designhandover/` or `scripts/preview-trip.ts` (untracked, not ours).

## Review Focus

1. **Transport dial off** (`transports` is `[]` when `includeTransport` is off): every travel day hits the D7 fallback. The card must show in-transit with the generic "Travelling" badge, never crash or show a stale Stop. Test in Task 1.
2. **Day 1 before the first leg departs** (`moment.kind === "leaving"`, no current Stop): there is no Stop to be "at". Show the in-transit row from Home with before-slot small line "leaving today" and the badge of the first leg. Test in Task 1.
3. **A near-4 MB photo plus its small copy** pushes the FormData over Vercel's ~4.5 MB body limit. The editor must check the combined size; the server must ignore or reject a bad `small` field. Test in Task 2.
4. **Replacing or deleting a Journal photo leaves the `-sm` blob orphaned forever.** Every deletion path must schedule both keys; the sweep must treat a live `smallKey` as referenced. Integration test in Task 2.
5. **"Night k of n" on the trip card disagreeing with Right now.** Both must use `nightsBetween(arriveDate, todayISO) + 1` of `nightsBetween(arriveDate, departDate)`. Test in Task 1.

---

### Task 1: Trip card view model (pure)

**Files:**
- Create: `lib/share/trip-card-view.ts`
- Test: `lib/share/trip-card-view.test.ts`

**Interfaces:**
- Consumes: `Moment` from `lib/share/right-now.ts`; `ShareStage`, `dayIndex` from `lib/share/view.ts`; `stopHue`, `Hue` from `lib/stop-colours.ts` / `lib/hues.ts`; `nightsBetween`, `formatDayLabel`, `addDays`, `daysBetween` from `lib/dates.ts`; `TransportMode` from `lib/enum-values.ts`.
- Produces:

```ts
export type CardPip = "slept" | "tonight" | "ahead";
export type LineEnd = "edge" | "slot" | "here";

export interface CardSlot {
  kind: "stop" | "home";
  label: string;            // "Were in" | "First stop" | "Last stop" | "Home" | "Next" (rendered in caps by CSS)
  name: string;
  line: string;             // "4 nights" | "left today" | "from Tue 1 Dec" | "arriving today" | ...
  hue: Hue | null;          // stop circle colour; null for home
}

export type CardHere =
  | { kind: "pin"; name: string; line: string; pips: CardPip[] | null }
  | { kind: "badge"; mode: TransportMode | null; text: string };   // null mode = generic arrow, aria "Travelling"

export interface TripCardView {
  state: "before" | "stop" | "transit" | "after";
  pill: string;             // "12 days to go" | "On the road · Day 3 of 36" | "Home again · 36 days" | "Trip over · 36 days"
  live: boolean;            // true during (pill shows the on-the-road form)
  hue: Hue | "coral";
  before: CardSlot | null;
  here: CardHere;
  next: CardSlot | null;
  lineStart: LineEnd;
  lineEnd: LineEnd;
  footerRight: string;      // "Leaving Fri 13 Nov" | "19 nights to go" | "1 night to go" | "Last day" | "All 35 nights done"
}

export interface TripCardLeg {
  id: string;
  mode: TransportMode;
  toStopId: string | null;
  arrIsHome: boolean;
  arrDateISO: string | null; // arrival date in the arrival end's zone
}

export interface TripCardStop {
  id: string;
  name: string;
  sortOrder: number;
  arriveDate: string;
  departDate: string;
}

export function tripCardView(i: {
  stage: ShareStage;
  moment: Moment;           // { kind: "none" } outside "during"
  todayISO: string;
  startDate: string;
  endDate: string;
  stops: TripCardStop[];    // scheduled Stops, in trip order
  currentStopId: string | null;
  homeName: string | null;  // null → "Home"
  roundTrip: boolean;
  legs: TripCardLeg[];      // [] when the transport dial is off
}): TripCardView;
```

Rules (from the handover States table + spec D1, D6, D7):
- State: `before` stage → before; `after` stage → after; `during`: `stop`/`leaving` with a current Stop → stop; `leg`, `layover`, `leaving` without a current Stop, and `none` with no current Stop → transit; `home` → after.
- Transit destination: the moment's leg `toStopId`/`arrIsHome`; for `layover` its `toStopId`/`toHome`; with no leg, the first Stop whose `arriveDate >= todayISO` (or Home when none and `roundTrip`). Badge mode: the leg in progress; for layover/leaving the next leg (`nextLegId`); else the last leg into the destination; else `null`.
- `leaving` at a Stop: all pips `slept`, here line "Leaving today", next line "from today".
- Pips: `null` when `n > 14`. Night `k = nightsBetween(arriveDate, todayISO) + 1`, `n = nightsBetween(arriveDate, departDate)`. Here line "Night k of n", or "1 night only" when `n === 1`.
- Labels: before slot = "Home" for home; "First stop" when it is the first Stop; "Last stop" when it is the last Stop and the card is on the way home or after; else "Were in". Next slot = "Home" / "First stop" / "Next".
- Next line: in transit "arriving today", or "arriving tomorrow" (or "back tomorrow" when the destination is Home) when `arrDateISO` is tomorrow; at a Stop "from tomorrow" if the next arrive date is tomorrow, else `from ${formatDayLabel(date)}`.
- Line ends: start = `here` when no before slot, `slot` when the before slot is Home or the first Stop, else `edge`. End = `here` when no next slot, `slot` when next is Home, or is the last Stop and there is no Home return (`!roundTrip`), else `edge`.
- One-way after (D6): pin on the last Stop, line "Where it ended", before slot = the Stop before it labelled "Were in", pill "Trip over · D days".
- Footer: before `Leaving ${formatDayLabel(startDate)}`; during `dayIndex().nightsLeft` → "N nights to go" / "1 night to go" / "Last day" at 0; after `All ${totalNights} nights done`.
- Pill: before `${days} days to go` (`1 day to go`), days = `daysBetween(todayISO, startDate)`.
- Hue: `stopHue(sortOrder)` at a Stop, else `"coral"`.

- [ ] **Step 1: Write failing tests**, one `it` per row of the handover States table, using a fixture of: Home "Gold Coast", Stops Denpasar (1 night), Paris (4), London (3), Aghalee, Rome (5), trip 36 days. Assert the full `TripCardView` for each row. Plus:
  - `it("shows 1 night only for a one-night stay")`
  - `it("drops pips above 14 nights but keeps Night k of n")`: 15-night stay, `pips === null`, line "Night 3 of 15".
  - `it("all pips slept and Leaving today on the morning of a travel day")`: moment `leaving` at London.
  - `it("day 1 before departure is in transit from Home")`: moment `leaving`, no current Stop → `state "transit"`, before `{ kind: "home", label: "Home", line: "leaving today" }`, badge mode = first leg's mode.
  - `it("transport dial off: a day between Stops is in transit with a generic badge")`: `legs: []`, `moment: { kind: "none" }`, no current Stop → badge `mode: null`, next = the next Stop, line "arriving today" when its arriveDate is today else "from …".
  - `it("overnight leg reads arriving tomorrow / back tomorrow")`.
  - `it("no Home base names Home")`: `homeName: null` → slot name "Home".
  - `it("one-way trip ends on its last Stop")`: `roundTrip: false`, stage after → pill "Trip over · 36 days", here pin Rome "Where it ended", before "Were in" the Stop before Rome, lineEnd "here"; and on the last day the state is `stop`, not transit to Home.
  - `it("card hue follows the current Stop, coral otherwise")`.
- [ ] **Step 2:** `npx vitest run lib/share/trip-card-view.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `tripCardView` in `lib/share/trip-card-view.ts`.
- [ ] **Step 4:** Re-run → PASS. Then the task-done tier.
- [ ] **Step 5:** Commit `feat(share): trip card view model`.

---

### Task 2: Journal photo small copy: storage and lifecycle

**Files:**
- Modify: `prisma/schema.prisma` (Attachment: `smallKey String?`, comment that it is the ~480px WebP at `${storageKey}-sm`, null = none, serve storageKey)
- Create: `prisma/migrations/20261202130000_attachment_small_key/migration.sql`
- Create: `lib/attachment-blob-keys.ts` → `export function attachmentBlobKeys(a: { storageKey: string | null; smallKey: string | null }): string[]`
- Modify: `lib/image-compress.ts` (add `export async function compressJournalSmall(file: File): Promise<File | null>`, same settings as `compressCoverSmall`; reuse it, don't duplicate); `oversizeUploadMessage` gains an optional second file so it checks the combined size against `MAX_BROWSER_UPLOAD_BYTES`
- Modify: `components/trip/journal-editor.tsx` (make the small copy, append as `small` on the FormData; if combined size is over the cap, drop the small copy rather than fail)
- Modify: `server/actions/attachments.ts` (JOURNAL path only: accept `small` when `type === "image/webp"` and `size <= 200_000`, else ignore it; after the main blob save succeeds, save small at `${storageKey}-sm` and set `smallKey`; a failed small save is reported and ignored, the photo still uploads)
- Modify every deletion site that takes keys from Attachment rows to select `smallKey` and pass `attachmentBlobKeys(a)`: `server/actions/attachments.ts` (replace ~L331, double-tap ~L346, `deleteAttachment` ~L385), `server/actions/journal.ts` ~L128, `server/actions/target-cleanup.ts` (both functions and ~L88), `lib/trip-purge.ts`, `lib/item-attachment-cleanup.ts`. Grep `scheduleBlobDeletion(` afterwards and confirm no Attachment-derived site is missed.
- Modify: `scripts/sweep-deleted-blobs.ts` liveness check: an attachment whose `smallKey` is in the batch keeps that key alive.
- Test: `test/integration/journal-photo-small.test.ts`; unit tests beside `lib/image-compress.ts` and `lib/attachment-blob-keys.ts`.

**Interfaces:**
- Produces: `Attachment.smallKey: string | null`; `attachmentBlobKeys`; `compressJournalSmall`.

- [ ] **Step 1: Failing tests.**
  - Unit: `attachmentBlobKeys({storageKey:"a",smallKey:"a-sm"})` → `["a","a-sm"]`; nulls dropped.
  - Unit: `oversizeUploadMessage(big, small)` returns a message when the sum exceeds the cap and null otherwise.
  - Integration (`journal-photo-small.test.ts`, follow `test/integration/journal-entry-photo.test.ts` for setup): upload with a valid `small` → row has `smallKey = storageKey + "-sm"` and both blobs exist; upload with `small` of type `image/png` → `smallKey` null; replace the photo → both old keys are in `DeletedBlob`; `deleteJournalEntry` → both keys scheduled; trip purge → both keys scheduled; sweep with a live `smallKey` in the batch does not destroy it.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migration (`ALTER TABLE "Attachment" ADD COLUMN "smallKey" TEXT;`), run `npx prisma generate`, apply to the local test DB as the existing integration setup does, then implement.
- [ ] **Step 4:** Re-run unit + `npm run test:integration -- journal-photo-small` (local DB on `localhost:5433`, see `CURRENT.md` memory) → PASS. Task-done tier.
- [ ] **Step 5:** Commit `feat(journal): store a small copy of each Journal photo`.

---

### Task 3: Serve the small copy on share; backfill script

**Files:**
- Modify: `app/share/[token]/journal-photo/[attachmentId]/route.ts` (select `smallKey`; when `searchParams.get("size") === "sm"` and `smallKey` is set, serve `{ ...attachment, storageKey: smallKey, mime: "image/webp" }`; else the original. All four scoping checks unchanged and run first.)
- Modify: `app/share/[token]/journal-polaroids.tsx` (`JournalCard` and `JournalDayEntryView` gain `thumbUrl: string` = `${photoUrl}?size=sm`; the share-page pile renders `thumbUrl`. The `/share/[token]/journey` page keeps `photoUrl`.)
- Create: `scripts/backfill-journal-small.ts` + `scripts/backfill-journal-small-run.ts`, mirroring `scripts/archive/backfill-cover-small*.ts` (dry run by default, `--execute` to write; reuse `makeCoverSmall` from `scripts/archive/cover-small-image.ts` by moving it to a shared non-archive module if needed). Add `"backfill:journal-small"` to `package.json` scripts.
- Test: `app/share/[token]/journal-photo/[attachmentId]/route.test.ts`, `app/share/[token]/journal-polaroids.test.tsx`, a unit test for the backfill's pure selection/key logic.

- [ ] **Step 1: Failing tests.** Route: `?size=sm` with `smallKey` serves the small key; `?size=sm` without `smallKey` serves the original; `?size=sm` on a hidden entry / revoked link / un-arrived day still 404s. Polaroids: share pile `img` `src` ends in `?size=sm`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS + task-done tier.
- [ ] **Step 5:** Commit `feat(share): serve small Journal photos; backfill script`. **The backfill is never run by an agent.** Cam runs it against production after deploy.

---

### Task 4: Trip card component and CSS module

**Files:**
- Create: `app/share/[token]/trip-card.tsx` (server component), `app/share/[token]/trip-card.module.css`, `app/share/[token]/trip-card.test.tsx`
- Modify: `app/share/[token]/share-style-bans.test.ts` (also scan `.css` files in the folder for raw hex)

**Interfaces:**
- Consumes: `TripCardView` (Task 1); `JournalCard` with `thumbUrl` (Task 3); `ShareTraveller`, `avatarInput`, `travellersLabel`; `TravellerAvatar`; `MODE_ICONS`, `MODE_LABELS` from `./share-rows`.
- Produces:

```ts
export interface TripCardProps {
  view: TripCardView;
  name: string;
  dates: string;            // `${formatDayRange} · N nights · N stops` (after: formatMonthSpan)
  travellers: ShareTraveller[];   // [] when showTravellers is off
  photos: { key: string; src: string; alt: string }[];   // newest first, up to 5; [] = no fan
  journalHref: string;      // "#journal-heading"
}
export function TripCard(p: TripCardProps): JSX.Element;
```

- Read `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` before writing the module.
- Port the reference CSS and the inline styles from `trip-card-reference.html` into the module. Replace hex with tokens; the card colour comes in as an inline custom property, e.g. `style={{ "--tc-bg": view.hue === "coral" ? "hsl(var(--coral))" : \`hsl(var(--hue-${view.hue}))\` }}`. Fonts via `var(--font-display)` / `var(--font-sans)` as `globals.css` names them.
- Root keeps `data-slot="share-hero"` and `data-stage`, `aria-labelledby="share-title"`, the `h1#share-title`, and the `tp-share-hero-in` class (the page and its tests find the card by these).
- Contacts (D2): render the existing "Contact details" list (`data-slot="share-contacts"`, same content as `share-hero.tsx`) under the footer row, inside the card, at the new type scale.
- Fan: one `<a href={journalHref} aria-label="Latest Journal photos. Open the Journal">`, tilts `-5°, 3°, -2°, 4°, -3°`, first `img` eager, the rest `loading="lazy" decoding="async"`, all `alt` from `photos`. No fan element at all when `photos` is empty (root gets the no-fan class).
- Accessibility per handover: journey line `role="group" aria-label="Where we are on the trip"`, pin `aria-label="You are here"`, pips `aria-label="Night k of n"`, badge `aria-label` = mode label or "Travelling", decorative SVGs `aria-hidden`.

- [ ] **Step 1: Failing tests** (Testing Library): pill text per state; slot labels/names/lines rendered from a view; three pip classes; no pips element when `pips` null; badge aria-label "Plane" and "Travelling" for null mode; no fan when `photos` empty; fan link href and lazy/eager loading; contacts list shown only when a traveller has mobile/travel number; no element has a `truncate`/`line-clamp` class; ban test fails on a `.css` hex (add the `.css` scan first, watch it pass on the clean module).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + task-done tier.
- [ ] **Step 5:** Commit `feat(share): trip card component`.

---

### Task 5: Wire the card into the page; remove the old hero

**Files:**
- Modify: `app/share/[token]/page.tsx` (build `tripCardView` inputs from the existing `stage`, `moment`, `scheduled`, `currentStopId`, `trip.homeName`, `trip.roundTrip`, `shareTransports` (`arrDateISO` via `instantToZonedDateISO(arrAt, zoneOfEnd(toStopId, arrIsHome, arrTimezone))`); `photos` = the first 5 of `journalCards` when `shareLink.includeJournal`, using `thumbUrl`; render `<TripCard>` in the `hero` case; the desktop wrapper keeps `PLACEMENT`; the card is `height: 100%` of its cell)
- Delete: `app/share/[token]/share-hero.tsx`, `share-hero.test.tsx`, `share-countdown.tsx`; `PlayOnce` from `share-reveal.tsx` if it has no other importer
- Modify: `app/globals.css` (drop `tp-share-polaroid-in`, `tp-live-ring`, `tp-progress-fill` keyframes/utilities/reduced-motion rules and the `[data-count-pending]` rule; keep `tp-share-hero-in`); `app/globals.share-motion.test.ts` and `app/share/[token]/share-motion.test.tsx` (remove the assertions for the deleted animations; keep `tp-share-hero-in`, `tp-reveal`, `tp-tag-drop`; update "only the live ring loops" to expect no infinite share animation); `app/share/[token]/page.test.tsx` (drop the `share-countdown` mock and the countdown test near L431; replace them with one test per stage asserting the card's pill and here text; keep the `share-hero` data-stage and `share-travellers` assertions working)
- Remove now-unused imports/exports (`countdownFor` usage for the hero, `dayIndex` progress prop, etc.). Run `npx knip` and fix anything this task made dead.

**Do not restore the old hero to make a red test pass.** A failing old-hero assertion is updated or deleted per the list above.

- [ ] **Step 1:** Update `page.test.tsx` with the new per-stage card assertions → FAIL.
- [ ] **Step 2:** Implement the wiring and the deletions.
- [ ] **Step 3:** `npx vitest run app/share` → PASS; `npx knip` clean for touched files; task-done tier.
- [ ] **Step 4:** Commit `feat(share): the trip card replaces the coral hero`.

---

### Task 6: Branch verification and browser pass (main session)

- [ ] **Step 1:** `npm test`, `npm run build` (env as in `CURRENT.md`: `DATABASE_URL`/`DIRECT_URL` to the scratch DB, `AUTH_RESEND_*` and `VAPID_*` blank), `npm run test:integration`. All green.
- [ ] **Step 2:** `next dev` against `trip_travelling` with the fake clock. With Playwright, step through every row of the States table (before, day 1, at a Stop, second Stop, in transit, on the way home, after) and screenshot **the card element only** (never a full page: the Frankfurt Stop is a Surprise) at phone widths 320/360/390/430 and card widths 560/600/768. Also check the handover's stress test (long trip name, long Stop names, 12-night stay).
- [ ] **Step 3:** Check: no clipped text, no overlap, no cut-off polaroid; desktop trip card and Right now are the same height; colour follows the Stop and is coral otherwise; fan `img` requests carry `?size=sm`.
- [ ] **Step 4:** Fix anything found (as its own commit), then report to Cam with the screenshots.
