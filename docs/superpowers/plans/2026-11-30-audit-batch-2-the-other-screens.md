# Audit batch 2: the other screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Next steps list and count on Home, a + in the phone header of Plan and Wishlist, and shorter, better-ordered Plan, Wishlist, Money, Checklists, Calendar, Summary, Files, Settings and forms.

**Architecture:** Each screen is its own lane; lanes share almost no files. Home's four lists collapse into one pure builder (`lib/home-next-steps.ts`) with one loader and one client component used by every Phase on both widths. Everything else is layout: reorder, fold, group. No schema change and no change to what any form saves.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using a Next API you are unsure of), React 19, Tailwind, Radix, Vitest + Testing Library (happy-dom).

**Spec:** `docs/specs/2026-11-30-audit-rank-1-and-2.md`, decisions D6 to D15 (D8's Day part and D7's Travelling Review line were built in batch 1).

## Global Constraints

- You are a dispatched subagent. Do not run `npm run feedback:pull`, `feedback:resolve`, `feedback:accept`, or any session-start step. Do not read `.env.production.local` or `.env.vercel-prod`.
- Never open, capture, log or describe the days of the Frankfurt Stop. It is a Surprise.
- No schema change. No new dependency. No change to what a form submits.
- Tests: `TZ=UTC npx vitest run <files>` in the inner loop. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never run the full suite or `next build` in a task.
- Commit with `git commit -m "<message>" -- <paths>` (path-scoped; other agents share this checkout). No attribution lines. Never commit `AGENTS.md`.
- Zero comments unless the why is non-obvious. No JSDoc. No features beyond the task.
- Phone and desktop trees are often both rendered with CSS hiding one. Home, `PlanMobileExtras` and the itinerary list switch at `lg`; `PageHeader`, the Day and Feedback's dock at `md`; Checklists switches in JS at 1024px. Any `id` on something rendered twice comes from `useId`.
- Surprise: use the existing masked reads and `hiddenStopIds` / `hiddenItemIds`. Never derive a name, date or grouping from a hidden Stop or Item. Counts skip `surprise?.youAreSurprised` items.
- Copy is exact where this plan quotes it. Glossary words: Stop, Transport, Accommodation, thing to do, Wishlist, Reminder, Next steps. Never "shortlist".
- `components/plan/banned-classes.test.ts` lists the files it scans: append any new file you create under `components/plan/`.

## Rulings carried from the spec interview and the code maps

- **Next steps ranks** (lowest first): 0 set-dates and reveal-surprise nudges; 1 things past their book-by date; 2 payments overdue or due within 7 days; 3 Reminders dated today or tomorrow; 4 other things still to book; 5 remaining warning Flags, then remaining nudges (missing connection, no bed, Home base, packing, pre-trip), then info Flags; 6 booking confirmations and files to add.
- **No double counting:** a thing to book that is both a Flag (`book-by-overdue-<id>`, `book-by-soon-<id>`, `still-to-book-<id>`) and a `StillToBookRow` counts once, by entity id. The `nudge-unbooked-transport` and `nudge-booking-confirmations` nudges are dropped in favour of the real rows they stand for.
- **Wishlist groups** (votes are Must / Keen / Meh): "You both want this" = every Traveller voted and every vote is Must or Keen; "One of you wants this" = at least one Must or Keen and not the first group; "Not for us" = at least one vote and every vote is Meh; "Not voted yet" = no votes. With more than two Travellers the first heading reads "You all want this".
- **Phone Home before the trip:** a cover photo stays where it is, as the header; the countdown follows; the route map is never first.
- **Past Home** shows Next steps only when the list is not empty.

## Review Focus

1. A Reminder marked "Got it" in the phone tree while the desktop tree is also rendered: the count drops in both, and Undo restores both. Test in Task 2.
2. A Surprise Stop the viewer cannot see inside: Files never shows its name as a group heading, Summary never dates a Flag from it, the Agenda's count skips its Items. Tests in Tasks 10, 9 and 8.
3. A trip with zero of something: no Reminders, no Flags, no files, no votes, one Traveller. Every regrouped list renders its other groups and no empty heading. Tests in Tasks 2, 5, 9, 10.
4. A folded form section that holds a validation error after submit, or that the form was opened to edit: it is open. Test in Task 12.
5. A Stop that is Pinned, or has a Booked Accommodation, or has ended: no stepper, and Edit Stop still changes its nights. Test in Task 4.

---

### Task 1: The Next steps builder and loader

**Files:**
- Create: `lib/home-next-steps.ts` (+ `.test.ts`), `lib/home-next-steps-loader.ts` (+ `.test.ts`)
- Modify: the function that loads booking confirmations to add (`loadBookingConfirmationsToAdd`; find it with grep) so each entry also carries `label` and `href`

**Interfaces (produced):**

```ts
export type HomeStepKind = "nudge-first" | "book-overdue" | "payment" | "reminder" | "book" | "flag" | "nudge" | "confirmation";
export interface HomeStepRow { id: string; kind: HomeStepKind; title: string; subtitle?: string; href: Route | null; tone: SortTone; icon: SortIcon; reminderId?: string; notes?: string; members?: HomeStepRow[] }
export interface HomeNextSteps { rows: HomeStepRow[]; all: HomeStepRow[]; total: number }
export const HOME_NEXT_STEPS_LIMIT = 5;
export function buildHomeNextSteps(input: { steps: NextStep[]; stillToBook: StillToBookRow[]; reminders: ReminderItem[]; payments: UpcomingPayment[]; confirmations: { kind: string; id: string; label: string; href: Route }[]; today: string; basePath: string }): HomeNextSteps
export const loadHomeNextSteps: (tripId: string, today: string, phase: TripPhase, viewerId: string) => Promise<HomeNextSteps>
```

- `all` is every individual thing in rank order, deduped; `total` is `all.length`.
- `rows` is at most `HOME_NEXT_STEPS_LIMIT`. Within a rank, more than two things of one kind become one row with `members` set and a title such as `Book 3 things`, subtitle `2 are past their book-by date` when that applies; `Add 10 booking confirmations`; `3 payments due`.
- `SortTone` and `SortIcon` are reused from `lib/sort-these-out.ts`.
- `loadHomeNextSteps` is `cache()`d, works in every Phase (in Sketching it has nudges and Reminders only; in Travelling and Past it still reads Flags), and applies the same Surprise fragments the existing loaders do.

- [ ] **Step 1:** Builder tests, one per ruling above: rank order across all seven ranks; a To-book Transport present as both a Flag and a `StillToBookRow` appears once; the two stand-in nudges are dropped; payments due in 8 days are excluded and overdue ones included; a Reminder dated in three days is excluded; three overdue things group into one row with three `members` and `total` counts three; with nothing at all `rows` is empty and `total` is 0.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the builder.
- [ ] **Step 4:** Loader test (db mocked the way `lib/next-steps-loader.test.ts` does): Travelling returns Flag-derived rows; Sketching returns nudges only; a hidden Stop's things are absent.
- [ ] **Step 5:** Implement the loader and the `label`/`href` on confirmations.
- [ ] **Step 6:** Run the touched tests. Task-done checks. Commit: `feat(home): one ranked list of what needs sorting out, with one count`.

### Task 2: Next steps on every Home, and the lists it replaces go

**Files:**
- Create: `components/trip/home/next-steps-list.tsx` (+ test)
- Modify: `components/trip/home/phase-sketching.tsx`, `phase-planning.tsx`, `phase-travelling.tsx`, `phase-past.tsx` (+ tests), `app/(app)/trips/[tripId]/page.tsx` (+ test), `components/trip/home/desktop/desktop-home-grid.tsx` and the desktop tiles that held Sort these out and Still to book (+ tests), `lib/trips/trips-page-loader.ts` (+ test)
- Delete once unused: `components/trip/home/next-steps-card.tsx`, `still-to-book-card.tsx`, `desktop/sort-these-out-tile.tsx`, `desktop/sort-these-out-rows.tsx`, `lib/next-steps-loader.ts`, and their tests. Keep `lib/sort-these-out.ts` only for the `SortTone` / `SortIcon` types if nothing else remains; otherwise move those two types into `lib/home-next-steps.ts` and delete it.

**Interfaces:**
- Consumes Task 1.
- `NextStepsList({ tripId, steps, reviewLine }: { tripId: string; steps: HomeNextSteps; reviewLine?: React.ReactNode })`, a client component.

Behaviour:
- Heading `Next steps`, with a `CountBadge` of `steps.total` minus Reminders dismissed in this session. Heading id from `useId`.
- Up to five rows. A row with `members` opens a Dialog titled with the row's title listing its members as links. `See all` opens a Dialog titled `Next steps` listing `steps.all`.
- A Reminder row has `Got it`, using the same dismiss-with-Undo action `SortTheseOutRows` uses today. Dismissed state must be shared between the phone and desktop copies on one page (Review Focus 1): keep it in a small module-level external store keyed by `tripId`, read with `useSyncExternalStore`.
- `reviewLine` renders under the rows and is not counted.
- Empty `steps.all` and no `reviewLine`: render nothing.

Placement:
- Phone: Sketching, Planning, Final prep, Travelling (replacing the interim Still to book / payments / Reminders block from batch 1, at position 5), Past only when not empty.
- Desktop: the slot Sort these out occupied in Sketching / Planning / Final prep; a new slot in the Travelling grid under the Today tile; none on Past unless not empty.
- `page.tsx` no longer renders `ReviewHomeLine` above the trees in any Phase; it passes it down as `reviewLine`.
- `UpcomingPaymentsCard` leaves Home (it stays wherever else it is used). `RemindersCard` is no longer passed into Home Phases.
- The Trips-list hero in `trips-page-loader.ts` takes `buildHomeNextSteps(...).rows[0]`.

- [ ] **Step 1:** `next-steps-list.test.tsx`: badge shows `total`; five rows at most; a grouped row opens its members; `See all` lists everything; `Got it` on a Reminder lowers the badge and Undo restores it; two mounted copies for one trip stay in step (Review Focus 1); empty renders nothing (Review Focus 3); the Review line renders under the rows.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement.
- [ ] **Step 4:** Update each Phase test and the page test: the list is present with the same `total` in the phone and desktop trees of one render; `ReviewHomeLine` is inside it; the old cards' test ids are gone; Travelling phone order is unchanged apart from position 5.
- [ ] **Step 5:** Implement the adoption and deletions. Fix the Trips-list loader and its test.
- [ ] **Step 6:** Run the touched tests. Task-done checks. Commit: `feat(home): Next steps replaces Sort these out, Still to book and the Reminders card`.

### Task 3: The top of the phone Home before the trip

**Files:** `components/trip/home/phase-planning.tsx` (+ test)

- Order below `lg` in Planning and Final prep: cover photo (when there is one), `CountdownHero`, the route map, `NextStepsList`, then the rest as now.
- The route map is `RouteMapTile` fed by `buildHomeMapStops(planStops)` with `mountWhen="phone"`, inside a wrapper with a set height (`h-64`), so the phone gets the main-cluster fit and the three chips.
- Remove the `-order-1` map-first rule and the chip-less `RouteMapLoader` use.

- [ ] **Step 1:** Tests: with no cover photo the countdown precedes the map; with a photo the order is photo, countdown, map; `RouteMapTile` receives `mountWhen="phone"`; a trip with no drawable Stops renders no map and no error.
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(home): on a phone the countdown leads and the map fits the main cluster`.

### Task 4: Plan: the + sheet, the nights stepper, opening at today

**Files:**
- Create: `components/plan/plan-add-sheet.tsx` (+ test), `lib/plan/can-step-nights.ts` (+ test)
- Modify: `components/plan/plan-header-actions.tsx` (+ test), `app/(app)/trips/[tripId]/plan/page.tsx` (+ test), `components/trip/itinerary-manager.tsx` (the `onSetNights` pass at about line 1611), `components/plan/mobile/stop-sheet.tsx` (stepper on rough Stops, about line 192), `components/plan/mobile/mobile-stop-row.tsx` and `components/plan/stop-row.tsx` (Today mark), `components/plan/plan-body.tsx` (opening scroll), `components/plan/banned-classes.test.ts`

**Interfaces:**

```ts
export function canStepNights(stop: { pinned: boolean; departDate: string | null; accommodations: { bookingState: string }[] }, today: string): boolean
```

  True only when the Stop is not Pinned, has no Accommodation whose `bookingState` is `BOOKED`, and (`departDate` is null or `departDate >= today`).

Behaviour:
- `PlanAddStopButton variant="round"` now opens `PlanAddSheet` on a phone: a `Sheet` + `DragSheetContent` with rows `Add a stop`, `Import a booking` (only when `aiConfigured`; opens the controlled `BookingImportSheet`), `New Chapter` and `Suggest Chapters from countries` (only when `chaptersEnabled`). Picking a row closes the sheet first; copy day-add-menu's `picked` ref + `onCloseAutoFocus` handling so focus is not stolen from the dialog that opens.
- `PlanMobileExtras` is deleted and its render at `plan/page.tsx` (about line 460) removed. Between `md` and `lg` the header pills already show, so no width loses Import.
- `onSetNights` is passed to `StopRow` only when `canStepNights`; otherwise the row shows the plain label `{n} nights`. The phone `StopSheet` applies the same rule. Edit Stop is untouched (Review Focus 5).
- The Plan page computes the Phase (`computeTripPhase`). While Travelling, the current Stop (`defaultOpenStops`' date rule) carries a `Today` chip on `StopRow` and `MobileStopRow`, and `PlanBody` scrolls to it on first mount when the URL has no hash, using the existing `scrollToId` without the ring. In other Phases nothing scrolls.

- [ ] **Step 1:** `can-step-nights.test.ts`: each of the three conditions alone turns it false; a rough Stop with no dates is true.
- [ ] **Step 2:** `plan-add-sheet.test.tsx`: rows shown follow the two flags; picking Import opens the import sheet and closes this one. Page test: no `PlanMobileExtras`; Travelling marks the current Stop. `stop-row.test.tsx`: a Pinned Stop has no stepper and shows `4 nights`.
- [ ] **Step 3:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(plan): add from a + sheet, steppers only where a stay can still move, and Plan opens at today mid-trip`.

### Task 5: Wishlist: + in the header, compact rows, grouped by votes

**Files:**
- Create: `lib/wishlist-groups.ts` (+ test), `components/trip/wishlist-idea-row.tsx` (+ test), `components/trip/wishlist-idea-sheet.tsx` (+ test)
- Modify: `app/(app)/trips/[tripId]/wishlist/page.tsx` (+ test), `components/trip/wishlist-board.tsx` (+ test), `components/trip/wishlist-add-menu.tsx` (+ test)

**Interfaces:**

```ts
export type WishlistGroupKey = "all-want" | "some-want" | "unvoted" | "not-for-us";
export function groupIdeasByVotes<T extends { votes: { level: VoteLevel }[] }>(ideas: T[], travellerCount: number): { key: WishlistGroupKey; heading: string; ideas: T[] }[]
```

  Groups come back in the order above, empty groups omitted, each group's ideas in `sortItemsByVotes` order. Headings: `You both want this` (`You all want this` when `travellerCount > 2`), `One of you wants this`, `Not voted yet`, `Not for us`.

Behaviour:
- `PageHeader` gets `mobileAction={<WishlistAddMenu variant="round" … />}`; the round trigger is the Plan + look with `aria-label="Add an idea"`. The menu's phone form is a bottom sheet (`Sheet` + `DragSheetContent`) with its three existing choices, in List and Map view. The `md:hidden` add menu after the list is removed.
- One band: Near chips and the List / Map toggle share one row at every width; the toggle is two icon buttons with `aria-label`s `List` and `Map`. `GlobeSuggestionsStrip` leaves the board; "Suggest from the Globe" is the menu's existing `From your Globe` choice.
- Below `md`, each idea is a `WishlistIdeaRow`: category icon, title, near-Stop name, and `VoteControl`. Tapping the row (not the vote) opens `WishlistIdeaSheet`, a Dialog holding the existing `ItemCard mode="wishlist"` with Schedule this, Edit and Delete.
- From `md`, the grid of `ItemCard`s stays, under the same group headings.
- `Not for us` is a `<details>` closed by default, at the foot.
- The page computes Phase and today. While Travelling the initial chip is `near:${currentStop.name}` when that chip exists; otherwise All.

- [ ] **Step 1:** `wishlist-groups.test.ts`: each ruling; one Traveller with one Keen vote lands in the first group; no ideas returns `[]` (Review Focus 3); three Travellers change the heading.
- [ ] **Step 2:** Row, sheet, board and page tests: a row tap opens the sheet and a vote tap does not; the board renders one band; the after-list menu is gone; Travelling preselects the current Stop's chip.
- [ ] **Step 3:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(wishlist): ideas are compact rows grouped by how you both voted, and adding lives in the header`.

### Task 6: The Feedback button

**Files:**
- Create: `components/feedback/feedback-events.ts`
- Modify: `components/feedback/feedback-launcher.tsx` (+ test), `components/trip/mobile-tab-bar.tsx` (+ test), `app/(app)/trips/[tripId]/more/page.tsx` (+ test), `components/shell/dock-extras.tsx` or `components/ui/dock.tsx` foot, `components/shell/sidebar-footer.tsx`, `components/shell/account-menu.tsx` (+ tests), `app/(app)/layout.tsx` and `app/globals.css` (`--tp-fab-clearance`) with the three tests that pin it, `docs/adr/0061-playground-hue-ramp-and-rail-shell.md`

Behaviour:
- `feedback-events.ts` exports `OPEN_FEEDBACK_EVENT` and `openFeedback()`, the same shape as `components/trip/share-events.ts`.
- `FeedbackLauncher` renders no trigger. It opens on the event, and returns focus on close to the element that was focused when the event fired.
- Phone, in a trip: `Feedback` is the first row of the More sheet; it closes the sheet, then calls `openFeedback()`. The `/more` page gets the same first card.
- Desktop: a `Feedback` button at the foot of the Dock (md to xl) and in `SidebarFooter` (xl+), beside the avatar.
- `AccountMenuContent` gains a `Feedback` item, which covers every place that menu shows, in and out of a trip.
- The floating button, and the `--tp-fab-clearance` padding that made room for it, are removed.
- ADR 0061: one dated line that More now holds Feedback, for the trip, per spec D10.

- [ ] **Step 1:** Tests: the launcher has no button of its own and opens on the event; closing returns focus to the opener; the More sheet's first row is Feedback and dispatches the event; the account menu has the item; the draft still records the current pathname.
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(feedback): Feedback opens from More, the rail and the account menu, and stops floating over the page`.

### Task 7: Money on a phone

**Files:** `app/(app)/trips/[tripId]/budget/page.tsx` (+ both tests), `components/money/to-pay-panel.tsx`, `to-pay-card.tsx` (+ tests), `components/money/rates-strip.tsx` (+ test), `components/money/money-header.tsx`, `components/money/split-with-pill.tsx`

Behaviour:
- The rates card renders on the phone page too: drop the `hidden md:block` condition. Remove the `ratesFooter` prop and its copy inside the All costs dialog; `RatesStrip` then renders once.
- `RatesStrip` gains `leadCurrency?: string`; that currency's row sorts first. While Travelling the page passes the current Stop's currency (`otherCostDefaults`' rule) and, below `md`, places the card directly under the totals tile (CSS order). Other Phases keep today's position.
- Below `md`, `SplitWithPill` also renders as a button under the totals tile (`md:hidden`); the header copy stays for `md` up.

- [ ] **Step 1:** Tests: a phone render with To pay present contains the rates card once; the dialog has none; `leadCurrency="EUR"` puts EUR first; Travelling passes the Stop's currency and Planning passes none; the under-totals Split link exists and is `md:hidden`.
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(money): exchange rates and Split are on the phone page`.

### Task 8: Checklists; and the compact Agenda

Two independent halves, one commit each.

**8a. Checklists.** Files: `app/(app)/trips/[tripId]/checklists/page.tsx` (+ test), `checklists/checklists-layout.tsx` (+ test), `components/trip/reminders-card.tsx` (+ test), `components/trip/checklist.tsx` (+ test).
- `ChecklistsPanel["value"]` gains `"reminders"`, the fourth panel, labelled `Reminders`. `RemindersCard` moves from above the layout into that panel. `defaultValue` stays `"pretrip"`.
- "Earlier" becomes a `<details>` closed by default with the summary `Earlier ({n})`, copying the existing "Dismissed" fold.
- On a coarse-pointer phone (the `pointer-coarse:max-sm:` condition the row already uses) a row's Move up, Move down, Edit and Delete collapse into one `···` button (`aria-label="More"`) opening a `Sheet` + `DragSheetContent` with those four rows; Need to buy and Move to list stay as they are. Other widths keep the icon buttons.
- Tests: four tabs in order; the page no longer renders Reminders above the tabs; Earlier is closed and shows its count; with a coarse-pointer phone `matchMedia`, one More button replaces the four and each sheet row calls its handler.
- Commit: `feat(checklists): the lists come first, Reminders are a tab, and a phone row has one menu`.

**8b. Calendar.** Files: `components/trip/agenda-view.tsx` (+ test), `components/trip/calendar-views.tsx` (+ test), `DESIGN-BRIEF.md` (C6).
- `AgendaView` renders one link per day to that Day view: the date, the Stop name on its `stopPillClass(sortOrder)` colour, then a count line. Count line: `{n} things` (singular `1 thing`; omitted at zero), `, {b} booked` when any are booked; counts skip `surprise?.youAreSurprised` Items (Review Focus 2). A day with `transportEntries` shows instead `{from} → {to} · {mode} {depTimeLabel}` for its first departure. The Day title, when set, is the line's second line.
- Today's line has `id="agenda-today"` and `aria-current="date"`. While the trip is Travelling (`todayISO` inside the trip's dates), the view scrolls it into view on mount.
- `calendar-views.tsx`: remove the mount effect that writes the width-derived default to storage; only a tap on the switch writes. The default with nothing stored stays month from `md`, agenda below.
- `DESIGN-BRIEF.md` C6: one dated line that the Agenda is now one line per day and Days is the reader.
- Tests: one link per day with the right href; the count excludes a surprised Item; a travel day's line; today's id; no storage write on mount; a tap writes.
- Commit: `feat(calendar): the Agenda is one line a day, opens at today, and remembers only what you chose`.

### Task 9: Summary

**Files:** `lib/flag-days.ts` (+ test), `components/trip/flag-list.tsx` (+ test), `app/(app)/trips/[tripId]/summary/page.tsx` (+ test)

**Interfaces:**

```ts
export function groupFlagsByDay(flags: Flag[], lookup: { stopArrive: Record<string, string | null>; transportDepart: Record<string, string> }): { dateISO: string | null; warnings: Flag[]; notes: Flag[] }[]
```

  A Flag's day is `flag.date`; else its Stop's arrive date (`stopId`, or `targetId` for STOP and ACCOMMODATION targets when the lookup has it); else its Transport's departure date; else `null`. The `null` group ("Whole trip") comes first; the rest ascend by date. The page builds the lookup from rows it already has, leaving out hidden Stops (Review Focus 2).

Behaviour:
- `FlagList` renders one `<details>` per group, closed by default, summary `{Thu 17 Dec} · {w} warnings, {n} notes` (zero parts omitted; `Whole trip` for the null group), with an `Open the day` link when dated. Inside: warnings, each with its existing row and "This is fine"; then a nested closed `<details>` `{n} notes`. Groups with a warning are open by default.
- "Itinerary at a glance" is wrapped `max-md:hidden`; below `md` a link `See the itinerary in Plan` takes its place.
- The Flags section drops `max-w-3xl` and from `lg` lays its groups in two columns.
- Stat tiles, map and Budget summary are untouched; keep the three exported layout class constants unless a test of them must change.

- [ ] **Step 1:** `flag-days.test.ts`: each fallback; a Flag on a hidden Stop lands in Whole trip; order. `flag-list.test.tsx`: summaries, default-open rule, notes folded, no Flags renders the existing empty state (Review Focus 3).
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(summary): Flags are grouped by day, notes fold away, and the phone drops the third itinerary`.

### Task 10: Files

**Files:** `lib/files-index-loader.ts` (+ test), `lib/attachment-view.ts`, `lib/files-groups.ts` (+ test), `app/(app)/trips/[tripId]/files/page.tsx` (+ test), `components/trip/files-index.tsx` (+ test)

**Interfaces:**

```ts
// AttachmentView gains
place?: { targetType: TargetType; stopId: string | null; date: string | null } | null
export function groupFilesByTrip(files: AttachmentView[], stops: { id: string; name: string; arriveDate: string | null; sortOrder: number }[], today: string | null): { key: string; heading: string; files: AttachmentView[] }[]
```

  `loadFileOwners` fills `place` from what it already selects (Item `date`/`stopId`, Accommodation `stopId`, Transport `fromStopId` and its departure date), and takes `hiddenStopIds`: a file whose Stop is hidden gets `stopId: null` (Review Focus 2). `groupFilesByTrip` groups by Stop in `sortOrder`, files inside by `date` then filename; files with no Stop go under `Whole trip`, first. When `today` is given, files dated today or tomorrow are lifted into a first group `Today and tomorrow`.

Behaviour of `FilesIndex`:
- Props gain `stops`, `today: string | null` (set only while Travelling).
- A search input (`aria-label="Search files"`) filters on owner label, title and filename, case-insensitive. Filter chips `All`, `Transport`, `Accommodation`, `Things to do`, `Stops`, `Trip` (only kinds that have files).
- Each file row's first line is `owner.label` (or the title, or the filename when there is no owner); the second line is the filename.
- "Booking confirmations to add" is first, except while Travelling, when it is last.
- No files at all: the existing empty state.

- [ ] **Step 1:** Tests: loader fills `place` and blanks a hidden Stop; grouping order, Whole trip, Today and tomorrow; search and chips filter; row lines; the confirmations block's position in each mode; empty state (Review Focus 3).
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(files): files follow the trip's order, are named for what they belong to, and can be searched`.

### Task 11: Settings, and Travellers' contacts from the header

**Files:** `app/(app)/trips/[tripId]/settings/page.tsx` (+ test), `components/trip/travellers-sheet.tsx` (+ test), `app/(app)/trips/[tripId]/layout.tsx` (the avatars at about lines 209-228), `components/trip/home/desktop/home-header.tsx` (+ test), `lib/trip-shell-reads.ts` (+ test)

Behaviour:
- Phone DOM order: Trip details; Travellers (`id="travellers"`); Sharing (`id="sharing"`: share links, then the calendar feed); Offline (`id="offline"`); Digest; a `<details>` `More settings` (closed; holds Chapters, What's around, Packing lists and Driving estimates, each keeping its own h3); Danger zone. Desktop grid placements may change to match; update `SETTINGS_GRID_CLASS` / slot classes and the page test's h3-order and placement assertions.
- `readTripShell` members also select `travellerDetails { mobile, emergencyName, emergencyPhone }` (not `bankDetails`).
- `TravellersSheet({ members, settingsHref })`: a Dialog titled `Travellers`; per person the name, mobile and `Emergency: {name} {phone}` as selectable text (no `tel:` dependence), `Not added yet` where empty, and a link `Manage in Settings` to `settingsHref`. The avatars in the phone trip header and in `HomeHeader` become the Dialog's trigger in place of a link.

- [ ] **Step 1:** Tests: the new h3 order; More settings is a closed `<details>` containing the four; the sheet lists each Traveller's contacts and never bank details; the avatars are a button that opens it.
- [ ] **Step 2:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(settings): the settings you use come first, and Travellers' contacts open from their avatars`.

### Task 12: Forms fold into sections

**Files:**
- Create: `components/ui/form-section.tsx` (+ test)
- Modify: `components/trip/transport-form-dialog.tsx` (+ test), `components/trip/item-form-dialog.tsx` (+ test), `components/trip/accommodation-form-dialog.tsx` (+ test), `components/money/cost-fields/inline-cost-fields.tsx` only if a summary helper belongs there

**Interfaces:**

```ts
export function FormSection({ title, summary, defaultOpen, forceOpen, className, children }: { title: string; summary?: React.ReactNode; defaultOpen?: boolean; forceOpen?: boolean; className?: string; children: React.ReactNode })
```

  A `<details>` with `data-slot="form-section"`. `summary` shows beside the title while closed. `open` is `forceOpen || defaultOpen || undefined` at mount and after `forceOpen` turns true (the Item form's Ticket `<details>` is the model). Content stays mounted when closed.

Transport form, in this order:
1. Context row and Mode (unchanged, above the sections).
2. `Journey`, open: From / To, then the times, then the layover checkbox and its place and time fields. "From" and "Departure point" render as one labelled pair `From` (Stop combobox, then the point field with `aria-label="Departure point"`); the same for `To` / `Arrival point`. The existing "Change the stops" fold keeps working.
3. `Travel details`, open: carrier, number, seat, terminal, gate (still by `transportDetailFields(mode)`), then when the layover box is ticked `Second flight number` and its seat directly under the first number, then Booking reference.
4. `Cost`, folded: with no cost, the existing `+ Add cost` button is the closed state and opens the section; with a cost, `summary` is `{formatted amount} · {paid|not paid}`.
5. `More`, folded: Position in plan, Booking state, Notes, Attachments, Nothing to attach, Reminders.
- `forceOpen` for Cost is `Boolean(any cost field error)`; for More, `Boolean(any error on its fields)`.
- The NoteThread stays outside the `<form>`; the footer and `form={formId}` are untouched; input ids `transport-dep-at` and `transport-arr-at` are unchanged.
- Tests that pinned the old order change with it: travel details before the booking pair becomes Booking reference inside Travel details; `Second flight number` inside `[data-group='layover']` becomes inside the Travel details section and after the first number.

Item and Accommodation forms: wrap Cost in the same `Cost` section (closed with the summary when a cost exists, open when empty and the form is new) and wrap Notes, Attachments, Nothing to attach and Reminders (and on the Item form Opening hours, Try list, Hide from shared links, Surprise for) in `More`, each as `sm:col-span-2` with an inner grid.

- [ ] **Step 1:** `form-section.test.tsx`: closed by default with its summary; `forceOpen` opens it; content is in the DOM while closed.
- [ ] **Step 2:** Transport tests: section order; the pair's labels; the second number's place; `+ Add cost` still opens Cost; a submit that returns a cost error leaves Cost open (Review Focus 4); what `onSubmit` receives for a filled flight is identical to before (snapshot the payload from an existing test and assert equality).
- [ ] **Step 3:** Item and Accommodation tests: Cost and More sections exist; payload unchanged.
- [ ] **Step 4:** Run (FAIL), implement, run (PASS). Task-done checks. Commit: `feat(forms): Journey and Travel details stay open; Cost and More fold`.

### Task 13: Records

**Files:** `CONTEXT.md`, `docs/audits/2026-11-27-structure-audit.md`, `scripts/layout-audit/overlays.ts` (+ test) where a recipe clicked something this batch moved (the Plan's after-list Import and Chapters buttons, the Wishlist's after-list add menu, the floating Feedback button, the Still to book dialog).

- [ ] **Step 1:** `CONTEXT.md`, glossary only: **Next steps** (the one ranked list and its count), and the Wishlist's four groups under **Wishlist**.
- [ ] **Step 2:** Mark S-01, S-03, S-04, S-08, S-09, S-38, S-31, S-21, S-27, S-25, S-23, S-28, S-29, S-18, S-19, S-33 in the audit's section 6 with `Built 30 Nov, spec D<n>`.
- [ ] **Step 3:** Fix the recipes; `TZ=UTC npx vitest run scripts/layout-audit`. Expected: PASS.
- [ ] **Step 4:** Commit: `docs: Next steps and the Wishlist groups, and the audit marked as built`.

## Order and lanes

- Home lane, in order: Task 1, Task 2, Task 3.
- Every other task is its own lane and may run alongside: 4, 5, 6, 7, 8, 9, 10, 11, 12.
- Shared-file watch: Task 6 and Task 11 both touch the app shell but different files (`app/(app)/layout.tsx` and the tab bar against `app/(app)/trips/[tripId]/layout.tsx`); Task 2 and Task 6 both touch nothing in common. If an implementer finds it needs a file another lane owns, it reports NEEDS_CONTEXT.
- Task 13 last.

## Batch checks (the orchestrator, before the push)

`npm test`, `npm run build`, `npm run test:integration`; phone (402×874) and desktop (1440) screenshots, light and dark, of every screen this batch changed, on the local dev database and, for the Travelling variants (Home, Plan, Money, Files, Wishlist chips, Agenda), on the date-shifted clone; `npm run audit:layout`; a whole-branch review on the strongest model.

### Task 14: The countdown counts weeks until it is under 30 days

Added 30 Nov at Cam's request (spec D18). Runs after Task 13; it shares no file with Tasks 1 to 13 except `components/trip/home/countdown-hero.tsx`'s caller, which it does not edit.

**Files:**
- Modify: `lib/countdown.ts` (+ test), `lib/trip-status-line.ts` (+ test), `components/trip/home/countdown-hero.tsx` (+ test), `components/trip/home/desktop/countdown-tile.tsx` (+ test), and any other place grep finds that formats "days to go" or "sleeps to go" for a trip that has not started
- Modify: `docs/audits/2026-11-27-structure-audit.md` (S-05's row in section 3: append `Built 30 Nov, spec D18`), `CONTEXT.md` only if an entry states the countdown's wording

**Interfaces:**
- One pure function decides the number and the unit for a trip that has not started, used by every surface:

```ts
export const COUNTDOWN_WEEKS_FROM_DAYS = 30;
export function countdownParts(daysToGo: number): { n: number; unit: "week" | "weeks" | "sleep" | "sleeps" }
```

  `daysToGo >= 30` gives `Math.floor(daysToGo / 7)` weeks; `1..29` gives sleeps (`1` is `sleep`). It is not called for 0 or less (those are "Today" and the in-trip and after-trip states, unchanged).

Behaviour:
- 62 days reads `8 weeks to go`; 30 days reads `4 weeks to go`; 29 days reads `29 sleeps to go`; 1 day reads `1 sleep to go`.
- The phone hero, the desktop tile, the Trips list status line and the screen-reader label all use `countdownParts`, so they cannot disagree. The phone hero stops saying "days".
- Nothing else about the countdown changes: "Today", "Day 5 of 36", "Back home", the urgent styling in Final prep, the stats under the number.

- [ ] **Step 1:** Tests for `countdownParts` at 62, 35, 30, 29, 8, 7, 2 and 1. Tests that each of the four surfaces renders `8 weeks to go` for 62 days and `29 sleeps to go` for 29, and that the phone hero no longer renders "days to go".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, replacing each surface's own formatting with the shared function.
- [ ] **Step 4:** Run the touched tests plus any snapshot that holds the old wording. Expected: PASS.
- [ ] **Step 5:** Mark S-05 in the audit. Task-done checks. Commit: `feat(countdown): weeks to go until it is under 30 days, and sleeps on every screen`.
