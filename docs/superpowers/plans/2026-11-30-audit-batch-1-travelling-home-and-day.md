# Audit batch 1: Travelling Home and Day Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While Travelling, Home is the one screen for today and the Day view shows hop times where they happen, tonight's stay near the top, and a + in its top bar.

**Architecture:** The hop, warning and marked-fine projection moves out of the private `projectDayView` into one exported builder that the Day loader and the Travelling Home loader both call. `Timeline` (already shared by Home and Day) draws a connector above each row a hop leads to, and the "Getting around" box is deleted. Home gets two compact cards and a new order; the Day gets a top-placed Tonight card on a Travelling phone.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API you are unsure of: this version differs from older ones), React 19 server and client components, Tailwind, Vitest + Testing Library (happy-dom), Radix.

**Spec:** `docs/specs/2026-11-30-audit-rank-1-and-2.md` (D1 to D5, the Day part of D8, the Review line from D7). Batches 2 and 3 have their own plans.

## Global Constraints

- You are a dispatched subagent. Do not run `npm run feedback:pull`, `feedback:resolve`, `feedback:accept`, or any session-start step. Do not read `.env.production.local` or `.env.vercel-prod`.
- Never open, capture, log or describe the days of the Frankfurt Stop. It is a Surprise.
- No schema change. No new dependency.
- Tests: `TZ=UTC npx vitest run <files>` in the inner loop. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never run the full suite or `next build` in a task.
- Commit with `git commit -m "<message>" -- <paths>` (path-scoped; other agents share this checkout). No attribution lines. Never commit `AGENTS.md`.
- Zero comments unless the why is non-obvious. No JSDoc. No features beyond the task.
- Phone and desktop trees are both rendered and CSS hides one: Home switches at `lg`, the Day at `md`. Any fixed `id` you add must come from `useId`.
- Copy is exact where this plan quotes it. Glossary words: Stop, Transport, Accommodation, thing to do, Wishlist, Travelling. Never "shortlist".
- Surprise masking comes from `readDayRows`; never read `db` directly for anything you render.

## Review Focus

1. A hop whose two things are not neighbouring rows (a Transport or check-in sits between): the connector sits directly above the row travelled to and says where from. Test in Task 2.
2. A masked (Surprise) Item at either end of a hop: the connector shows the masked title the row shows, never the real one, and offers no mode menu. Test in Task 2.
3. A day with no hops, no stay, or a `no-dates` trip: Home and Day render with no connector, no Tonight card and no error. Tests in Tasks 2, 3 and 4.
4. Before hydration, or with no controlling service worker: the offline line renders nothing, then its real state; "Save now" is disabled without a service worker. Test in Task 5.
5. A day other than today viewed while Travelling: Tonight follows that day's stay (open on its check-in day), and the Next transport card on Home ignores a departure that has already left. Tests in Tasks 3 and 4.

---

### Task 1: One builder for hops, warnings and marked-fine

**Files:**
- Create: `lib/day-hops-view.ts`, `lib/day-hops-view.test.ts`
- Modify: `lib/day-view-loader.ts` (the block at about lines 427-481 of `projectDayView`, and the `DayHopEntry` / `feasibility` / `markedFine` types near lines 68-140), `lib/travelling-home-loader.ts`
- Test: `lib/day-view-loader` tests that exist, `lib/travelling-home-loader` tests that exist

**Interfaces:**
- Produces, exported from `lib/day-hops-view.ts`:

```ts
export interface DayHopEntry { fromItemId: string; toItemId: string; fromTitle: string; toTitle: string; minutes: number; travel: "walk" | "drive" | "transit"; estimated: boolean; mode: HopModeChoice; modeSetByHand: boolean; start?: true }
export interface DayHopWarning { fine: { flagId: string; fingerprint: string; between: { from: string; to: string } }; severity: string; message: string; hop: Flag["hop"] }
export interface DayMarkedFine { flagId: string; message: string; markedByName: string; between: { from: string; to: string } }
export interface DayHopsView { hops: DayHopEntry[]; feasibility: DayHopWarning[]; markedFine: DayMarkedFine[] }
export function buildDayHopsView(input: DayHopsViewInput): DayHopsView
```

  `DayHopsViewInput` is whatever the moved block reads today (the day model, travel lookup, hop modes, marked-fine rows, today); name its fields after the variables the block already uses. `lib/day-view-loader.ts` re-exports `DayHopEntry` so existing imports keep working.
- `DayViewData` keeps `hops`, `feasibility`, `markedFine`, now typed from this module. `markedFine` entries gain `between`.
- `loadTravellingHome`'s dated model gains `hopsView: DayHopsView` for `effectiveDate`. It must read the marked-fine rows the way `getDays` does (`loadMarkedFineRows`).

- [ ] **Step 1:** Write `lib/day-hops-view.test.ts`: `buildDayHopsView` on a day with three located timed Items returns two hops in start-time order; a start hop from the stay carries `start: true`; a tight pair appears in `feasibility` with its `between`; a marked-fine pair leaves `feasibility` and appears in `markedFine` with `between`; a day with no located Items returns three empty arrays.
- [ ] **Step 2:** Run it. Expected: FAIL, module not found.
- [ ] **Step 3:** Move the block into `buildDayHopsView` without changing its behaviour; call it from `projectDayView`.
- [ ] **Step 4:** Call it from the Travelling Home loader; add `hopsView` to the returned model. Extend the mocks in `components/trip/home/phase-travelling.test.tsx` and the loader's own test only as far as the new reads need (marked-fine rows, the extra `@/lib/day-map` exports).
- [ ] **Step 5:** Run the new test, the day-view-loader tests, the travelling-home-loader tests and `phase-travelling.test.tsx`. Expected: PASS.
- [ ] **Step 6:** Task-done checks, then commit: `refactor(day): one builder for a day's hops, warnings and marked-fine, read by Home too`.

### Task 2: A connector on every hop; the Getting around box goes

**Files:**
- Create: `lib/hop-connectors.ts`, `lib/hop-connectors.test.ts`, `components/trip/hop-connector.tsx`, `components/trip/hop-connector.test.tsx`
- Modify: `components/trip/timeline.tsx`, `components/trip/timeline.test.tsx`, `components/trip/day/day-plan-card.tsx` (stop rendering `DayFeasibility`, pass hops to `Timeline`), `components/trip/home/phase-travelling.tsx` (pass `hops` to both Timelines; nothing else), `components/trip/day/hop-mode-chooser.tsx` only if its trigger needs a new look
- Delete: `components/trip/day-feasibility.tsx`, `components/trip/day-feasibility.test.tsx`
- Keep: `components/trip/marked-fine.tsx` (Summary uses it)

**Interfaces:**
- Consumes: `DayHopsView` from Task 1.
- Produces:

```ts
// lib/hop-connectors.ts
export interface HopConnectorModel { toItemId: string; fromTitle: string; showFrom: boolean; minutes: number; travel: "walk" | "drive" | "transit"; estimated: boolean; chooser: { fromItemId: string; toItemId: string; mode: HopModeChoice; modeSetByHand: boolean } | null; warning: DayHopWarning | null; markedFine: DayMarkedFine | null }
export function placeHopConnectors(timedRowItemIds: (string | null)[], view: DayHopsView): Map<string, HopConnectorModel>
// components/trip/timeline.tsx
TimelineProps gains: hops?: { tripId: string; view: DayHopsView }
```

  `timedRowItemIds` is the timed sequence in display order, one entry per row: the Item id for an Item row, `null` for a Transport or stay row. The map is keyed by `toItemId`.

Rules `placeHopConnectors` implements:
- One connector per hop whose `toItemId` is in the timed sequence. Hops to an Item in the "Any time" groups get none.
- `showFrom` is false only when the row directly above is the hop's `fromItemId`. A start hop always has `showFrom: true` and `chooser: null`.
- A `feasibility` entry attaches to the connector whose pair matches its `between`. If no hop has that pair, a connector is still made above `between.to` from the warning alone (`minutes` and `travel` from the warning's hop data).
- A `markedFine` entry attaches the same way, by `between`.

`HopConnector` (client) renders, inside the Timeline's row grid in the time column's rail:
- Quiet: a pill reading `{travelPhrase}` (reuse `travelPhrase` from the deleted box's import), with ` from {fromTitle}` appended when `showFrom`. When `chooser` is set the pill is the `HopModeChooser` trigger.
- Warned: a block on the `sun` tone with the warning message, a `MarkFineButton` and the chooser.
- Marked fine: the quiet pill plus the line `Marked fine by {markedByName}` and an `Undo` button calling `unmarkFlagFine(tripId, flagId)`.
- `data-slot="hop-connector"`, and `data-warned="true"` when warned.

- [ ] **Step 1:** Write `lib/hop-connectors.test.ts`: neighbours give `showFrom: false`; a Transport row between two Items gives `showFrom: true` (Review Focus 1); the start hop has `chooser: null` and `showFrom: true`; a hop to an untimed Item is absent; a warning with no matching hop still yields a connector above `between.to`; a marked-fine pair carries `markedFine` and no `warning`; an empty view gives an empty map.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement `placeHopConnectors`.
- [ ] **Step 4:** Write `hop-connector.test.tsx`: quiet pill text `6 min walk`; with `showFrom` it reads `6 min walk from Cathedral`; a warned connector shows the message and a "This is fine" button that calls `markFlagFine` with the warning's `flagId` and `fingerprint`; a marked-fine connector's Undo calls `unmarkFlagFine`; with `chooser: null` there is no menu trigger (Review Focus 2: build the model from a masked Item title and assert the masked title is what renders).
- [ ] **Step 5:** Implement `HopConnector`.
- [ ] **Step 6:** In `timeline.test.tsx` add: with `hops` and `variant="day"`, a connector precedes the second Item row; with `variant="agenda"`, or without `hops`, no `[data-slot=hop-connector]` exists (Review Focus 3). Then wire `Timeline`: build the timed row id list where it already orders rows, call `placeHopConnectors`, render the connector before the matching `DayRow`.
- [ ] **Step 7:** `day-plan-card.tsx` passes `hops={{ tripId, view: { hops, feasibility, markedFine } }}` and drops `DayFeasibility`; `phase-travelling.tsx` passes `hops={{ tripId, view: model.hopsView }}` to the phone and desktop Timelines. Delete the box and its test; fix `day-plan-card.test.tsx` and any test that asserted "Getting around" or "All hops".
- [ ] **Step 8:** Run every test file touched plus `components/trip/flag-list.test.tsx`. Expected: PASS.
- [ ] **Step 9:** Task-done checks, then commit: `feat(day): travel times sit between the rows they join, on the Day and on Home`.

### Task 3: Tonight's stay near the top of the Travelling phone Day

**Files:**
- Modify: `components/trip/day/tonight-card.tsx`, `components/trip/day/tonight-card.test.tsx`, `components/trip/day/day-slot.tsx`, `lib/day-view-loader.ts` only if `tonight` lacks a field below
- Test: `components/trip/day/tonight-card.test.tsx`, the day-slot / day-nav tests that render `DayBody`

**Interfaces:**
- `TonightCard` props gain `variant?: "side" | "top"` (default `"side"`, today's behaviour) and `attachments?: AttachmentView[]`.
- In `day-slot.tsx`: `const tonightOnTop = size is the phone size && data.phase === "travelling"`. When true the card renders above the plan card with `variant="top"` and is not rendered in the side column.

`variant="top"` behaviour:
- `tonight.nightOf.night === 1` (the check-in day): open, not collapsible. Shows the name, the address as a `MapLink`, `Check-in from {checkInTime}` when set, the confirmation with `CopyConfirmationButton`, a Directions button (same href builder Home's "Directions back" uses), and `AttachmentLinks`.
- Later nights: one button line reading `Tonight: {name} · night {night} of {of}` with `aria-expanded`; expanding shows the same content in place.
- No `tonight`: nothing renders, as now (Review Focus 3).

- [ ] **Step 1:** Add tests: `variant="top"` with `nightOf {night:1, of:3}` shows the address and confirmation with no toggle; with `{night:2, of:3}` shows `Tonight: Hotel X · night 2 of 3`, the address is absent until the line is clicked; `variant` omitted renders exactly as before (keep the existing assertions green).
- [ ] **Step 2:** Run. Expected: the new cases FAIL.
- [ ] **Step 3:** Implement the variant.
- [ ] **Step 4:** Add a `DayBody` test: phone size + `phase: "travelling"` puts `[data-testid=tonight-card]` before the plan card in document order and renders it once; `phase: "final-prep"`, or the desktop size, keeps today's order. Include a case where the viewed day is not today (Review Focus 5): the card follows `data.tonight` of the viewed day.
- [ ] **Step 5:** Implement the placement in `day-slot.tsx`, passing `attachments` from the day's `attachmentsByTarget[tonight.id]`.
- [ ] **Step 6:** Run the touched tests. Expected: PASS.
- [ ] **Step 7:** Task-done checks, then commit: `feat(day): tonight's stay opens near the top on the check-in day while travelling`.

### Task 4: The Travelling phone Home in its new order

**Files:**
- Create: `components/trip/home/next-transport-card.tsx` (+ test), `components/trip/home/tonight-compact-card.tsx` (+ test)
- Modify: `lib/travelling-home-loader.ts` (+ its test), `components/trip/home/phase-travelling.tsx`, `components/trip/home/phase-travelling.test.tsx`, `app/(app)/trips/[tripId]/page.tsx` (+ `page.test.tsx`)

**Interfaces:**
- Loader model gains:

```ts
nextTransportCard: { id: string; mode: TransportMode; serviceNumber: string | null; fromLabel: string; toLabel: string; depTimeLabel: string | null; depZone: string | null; isTomorrow: boolean } | null
tonightCard: { id: string; name: string; night: number; of: number; isCheckInDay: boolean; address: string | null; checkInTime: string | null; confirmation: string | null; directionsHref: string | null } | null
dayWeatherInput: { lat: number; lng: number; timezone: string; placeName: string } | null
```

  `nextTransportCard` is the soonest Transport whose departure is after now and whose local departure date is `effectiveDate` or the day after; otherwise `null` (Review Focus 5). `serviceNumber` comes from `editor.transports[id].serviceNumber`, never from `reference`. `night`/`of` use `nightOfStay` from `lib/day-view-model.ts`. `dayWeatherInput` comes from the day model's `dayStop`.
- `NextTransportCard({ card, editor, attachments })` and `TonightCompactCard({ card, editor, attachments })` wrap `DayEntryLink` so a tap opens the details sheet; targets are `editor.transports[card.id]` and `editor.accommodations[card.id]`.
- `PhaseTravelling` props gain `reviewLine?: React.ReactNode`.

Phone order after this task (D2):
1. Day line, with `<DayWeather … size="compact" collapsed />` inside `Suspense` under the date when `dayWeatherInput` is set, and the "Weather by Open-Meteo" credit at the foot of the page.
2. `RevealNudges`, then `NowNextCard` (unchanged).
3. A two-up row: `NextTransportCard` (when not null) and `TonightCompactCard` (when not null). One card alone takes the full width.
4. Today's plan.
5. `StillToBookCard`, `UpcomingPaymentsCard`, `{reminders}`, then `{reviewLine}`. (Batch 2 replaces these three with Next steps.)
6. `QuickActions`.
7. `SpendSoFarCard compact`, then DayIdeas / NearbyWishlist and What's around.

Removed from the phone tree: the inline Tonight's stay card, "Where you are", the two quick-link buttons, `TodaysJournal`. The desktop tree keeps its journal.

Card copy:
- Next transport: eyebrow `Next transport` (or `Tomorrow` when `isTomorrow`), then `{serviceNumber} · {fromLabel} → {toLabel}`, then `Departs {depTimeLabel} {depZone}`.
- Tonight: eyebrow `Tonight`, the name, `night {night} of {of}`, the confirmation with `CopyConfirmationButton`. When `isCheckInDay`: also the address, `Check-in from {checkInTime}` and a Directions button.

`page.tsx`: when `phase === "travelling"`, stop rendering `ReviewHomeLine` above the trees and pass it as `reviewLine` to `PhaseTravelling` (phone and desktop calls); the desktop Travelling branch renders it under its grid. Other Phases are untouched in this batch.

- [ ] **Step 1:** Loader tests: a departure later today yields a card with `isTomorrow: false`; one tomorrow yields `isTomorrow: true`; one that left an hour ago, or leaves in three days, yields `null`; `serviceNumber` is the Transport's number even when `reference` is set; `tonightCard.isCheckInDay` is true only on night 1; no stay yields `null`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the loader fields.
- [ ] **Step 4:** Card tests: each renders its copy; the Tonight card shows no address on night 2; clicking either calls through `DayEntryLink` with the right target.
- [ ] **Step 5:** Implement the two cards.
- [ ] **Step 6:** `phase-travelling.test.tsx`: assert the phone order by test id (`day-line`, `now-next`, `next-transport-card`, `tonight-compact-card`, `todays-plan`, …, `review-line`); assert "Where you are", the Full day view / Calendar buttons and the journal are absent from the phone tree and the journal is still in the desktop tree; assert a `no-dates` model still renders its EmptyState (Review Focus 3). `page.test.tsx`: Travelling renders the Review line inside the Phase, not above it; Planning still renders it above.
- [ ] **Step 7:** Implement the reorder and the page change.
- [ ] **Step 8:** Run the touched tests. Expected: PASS.
- [ ] **Step 9:** Task-done checks, then commit: `feat(home): while travelling, Home leads with what is next, tonight and today's plan`.

### Task 5: Saved for offline on Home

**Files:**
- Create: `components/trip/home/offline-line.tsx`, `components/trip/home/offline-line.test.tsx`
- Modify: `lib/offline.ts` (add `OFFLINE_LINE_STALE_MS = 24 * 60 * 60 * 1000`; leave `WARM_FRESH_MS`), `components/trip/home/phase-travelling.tsx` (day line), `components/trip/home/phase-planning.tsx` (under `CountdownHero`, Final prep only), the desktop Travelling and Final prep trees in `app/(app)/trips/[tripId]/page.tsx` / `components/trip/home/desktop/*` (under the countdown tile), `app/(app)/trips/[tripId]/settings/page.tsx` (give the Offline card `id="offline"` and `scroll-mt-20`), `lib/help-guide.ts` if its string guard needs the new copy, `docs/adr/0016-offline-read-only-auto-warm.md`

**Interfaces:**
- `OfflineLine({ tripId, settingsHref }: { tripId: string; settingsHref: Route })`, a client component reading `lib/offline-status.ts` through its existing external store.

Behaviour:
- Not hydrated yet: renders nothing (Review Focus 4). Use the store's server snapshot to tell.
- Saving: `Saving for offline…`.
- Saved within `OFFLINE_LINE_STALE_MS`: a quiet link to `settingsHref`, text `Saved for offline · {relativeTime}`.
- Never saved: `Not saved for offline yet` and a `Save now` button calling `requestWarm(tripId)`.
- Saved longer ago than the threshold: `Saved for offline {relativeTime}` and the same `Save now` button.
- `Save now` is disabled when there is no controlling service worker, the same test `SavedForOffline` uses for "Save again".

ADR 0016: add `## Amendment — 2026-11-30: Home says whether the trip is saved`. It states that the Home line reports the save and offers a manual one in Final prep and Travelling, that this deliberately overturns "a 'Download for offline' button remains rejected" for those two Phases, and that the automatic warm is unchanged.

- [ ] **Step 1:** Tests for each state above, including "renders nothing before hydration" and "Save now is disabled without a service worker", and that a click calls `requestWarm` with the trip id.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `OfflineLine`.
- [ ] **Step 4:** Place it in the four spots; add assertions to `phase-travelling.test.tsx` and `phase-planning.test.tsx` that it is present in Travelling and Final prep and absent in Planning, and to the settings page test that the Offline card has `id="offline"`.
- [ ] **Step 5:** Write the ADR amendment.
- [ ] **Step 6:** Run the touched tests. Expected: PASS.
- [ ] **Step 7:** Task-done checks, then commit: `feat(home): Home says whether the trip is saved for offline, and saves it on a tap`.

### Task 6: A + in the Day's top bar; the foot button goes

**Files:**
- Modify: `components/trip/day/day-slot.tsx`, `components/trip/day/day-plan-card.tsx` (+ test), `components/trip/day/day-header.tsx` (+ test), `components/trip/day/day-chrome-registry.tsx` (+ test), `components/day/day-add-menu.tsx` (+ test), `app/(app)/trips/[tripId]/day/page.tsx` if the top-bar slot needs a second reserved width, `components/shell/top-bar-trip-slot.tsx` if so

**Interfaces:**
- `DayAddMenu` props gain `variant: "primary" | "dashed" | "round"`. `"round"` is a 44px round ink button with `aria-label="Add to this day"` and a Plus icon, the same look as `PlanAddStopButton variant="round"`.
- `DayPlanCard` loses its `addButton` prop.
- The registered day chrome gains an `add: React.ReactNode | null` entry, rendered once beside the bell in the phone top bar for the day in view. During a swipe two headers exist; the + must render once, from the registry, never inside a header.

Behaviour:
- Below `md`: the round + in the top bar opens the existing bottom sheet.
- From `md` up: `DayHeader`'s existing `addButton` shows in the header row at every width from `md` (today it shows only from `lg`), so no width is left without an add control.
- When `surprise.whole` is true: no + anywhere, as the foot button behaved.
- The dashed foot button ("Add to this day" / "Add something else") is removed at every width.

- [ ] **Step 1:** Tests: `DayAddMenu variant="round"` renders a button named "Add to this day" and opens the sheet on a phone; `DayPlanCard` renders no add control; `DayHeader` shows its add button in the `md` row; the chrome registry exposes `add` and it is `null` when the day is a whole Surprise; with two headers mounted (swipe) exactly one + is in the document.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the touched tests plus `components/trip/day/top-bar-bell.test.tsx` and the day carousel tests. Expected: PASS.
- [ ] **Step 5:** Task-done checks, then commit: `feat(day): add to the day from a + in the top bar, and the button at the foot goes`.

### Task 7: Records

**Files:**
- Modify: `CONTEXT.md`, `docs/audits/2026-11-27-structure-audit.md`, the Day view doc that records the folded Tonight card (find it with `grep -rn "Tonight card expands in place" docs`), `scripts/layout-audit/overlays.ts` and its test only where a recipe clicked the Day's foot add button or expected the Getting around box

- [ ] **Step 1:** `CONTEXT.md`, glossary terms only: **Today view** (Home while Travelling: its order, the two compact cards), **Day view** (Tonight near the top on a Travelling phone; hop connectors; the + in the top bar), a new **Hop** entry (travel between two things to do on one day, shown as a connector; `_Avoid_: Getting around` for this, since that is a Category). No implementation detail.
- [ ] **Step 2:** In the audit's section 6 list, append to S-36, S-12, S-13, S-26, S-37, S-40 and S-02 the words `Built 30 Nov, spec D<n>`. Do the same for S-16 and S-41 in their section 3 rows.
- [ ] **Step 3:** Under the Day view doc's Tonight decision add one dated line pointing at spec D3.
- [ ] **Step 4:** Fix the layout-audit recipes named above so they open the Day's add sheet from the top-bar +; run `TZ=UTC npx vitest run scripts/layout-audit`. Expected: PASS.
- [ ] **Step 5:** Commit: `docs: the Today view, the Day view and Hops as built on 30 Nov`.

## Order and lanes

- Lane A, in order: Task 1, Task 2, Task 4, Task 5.
- Lane B: Task 3 alongside Task 1. Task 6 starts only after Task 2 and Task 3 are committed (it shares `day-plan-card.tsx` and `day-slot.tsx`).
- Task 7 last.

## Batch checks (the orchestrator, before the push)

`npm test`, `npm run build`, `npm run test:integration`; phone (402×874) and desktop (1440) screenshots, light and dark, of the Travelling Home, a Travelling check-in day and a later night on the Day, taken on the date-shifted clone in `teepee-audit-db`, and of a Final prep Home on the local dev database; a whole-branch review on the strongest model.
