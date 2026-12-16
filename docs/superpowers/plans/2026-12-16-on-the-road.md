# On the road Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Past things stop being Flagged, Travellers can quick-add an Unplanned Item through the Outbox, the Today view looks two days ahead, Plan leaves the phone footer while Travelling, and directions links name the place.

**Architecture:** Four independent slices on one branch. R4 and R1 are pure-function changes (`lib/map/maps.ts`, a new post-filter `lib/flags-past.ts` called from `detectFlags`, plus the same test in `lib/day-hops-view.ts`). R2 adds two `Item` columns, a fourth Outbox kind sent by one idempotent server action, a one-field sheet, and a client list of waiting rows under each day's plan. R3 adds one pure builder computed inside the Travelling lead loader and one conditional in the phone tab bar.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API), React, TypeScript, Prisma on Postgres, Vitest, IndexedDB Outbox (`lib/outbox`, `components/outbox`).

**Spec:** `docs/specs/2026-12-16-on-the-road.md`. Read the section your task names before starting. Glossary: `CONTEXT.md` (**Flag**, **Unplanned**, **Outbox**, **Today view**).

## Global Constraints

- You are a subagent. Do NOT run `npm run feedback:pull`, `feedback:resolve` or `feedback:accept`, and never read `.env.production.local`.
- Verification tiers: inner loop `npx vitest run <test file>`; task done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never run `npm test` or `next build` in a task.
- No comments unless the why is non-obvious. No JSDoc on new code unless the neighbouring code in that file has it. No features beyond the task.
- UI copy is exact: "Something unplanned", "What was it?", "Unplanned", "Coming up", "Tomorrow", "Nothing planned yet" (use `planCountLabel`).
- Use the glossary's words in code and copy: Item, Stop, Traveller, Unplanned, Outbox, Flag, Hop. Never "find", "stumbled on", "spontaneous".
- Commit after each task on branch `feat/on-the-road`. Do not push, merge, or touch `docs/feedback/inbox.md`.
- Existing tests that pin behaviour this plan changes are updated in the task that changes it; say which in your report.

## Review Focus

1. A leg that departs before today and arrives today or later (an overnight drive or flight): its Flags must stay. Test in Task 2.
2. A Stop whose depart date is today: night Flags (no Accommodation, coverage gap) go, the very-short-stay Flag stays. Test in Task 2.
3. A repeat send of the same Unplanned id after a lost reply creates exactly one Item; an id that already belongs to another Traveller's Item, or another Trip, is refused and the existing Item is untouched. Test in Task 4.
4. Quick-add text that is only spaces, or 141 characters: cannot be saved on the phone, and is refused by the server if sent anyway. Tests in Tasks 4 and 5.
5. A place with an ID but no address, and an address containing `|` or `&` used as a Google waypoint: the link falls back to the name, and the text cannot split or break the URL. Test in Task 1.

---

### Task 1: Directions name the place (spec R4)

**Files:**
- Modify: `lib/map/maps.ts`, `lib/map/maps.test.ts`
- Modify callers: `lib/day-map.ts` (`buildItemDirections`), `lib/details-view.ts`, `components/trip/details-sheet.tsx`, `lib/now-next.ts`, `components/trip/home/now-next-card.tsx`, `lib/travelling-home-loader.ts`, `components/trip/home/phase-travelling.tsx`, `components/trip/day/tonight-card.tsx`, and their tests.

**Interfaces:**
- Produces (all in `lib/map/maps.ts`):
  - `DirectionsPoint` unchanged: `{ lat?, lng?, address?, label?, placeId? }`.
  - `googleDirectionsUrl(points: DirectionsPoint[]): string | null` and `appleDirectionsUrl(points: DirectionsPoint[]): string | null`: same signatures, new text rules.
  - `directionsFromHereUrl(dest: DirectionsPoint, mode: LocalMode | null): { google: string; apple: string } | null`: null when the point has no coordinates, address or label.
  - `directionsBackUrl(accommodation: { lat?: number | null; lng?: number | null; address?: string | null; name?: string | null; placeId?: string | null } | null, mode: LocalMode | null): string | null`.
  - `mapsUrl` and `appleMapsUrl` are not touched.

- [ ] **Step 1: Write failing tests in `lib/map/maps.test.ts`** (decode with `new URL(url).searchParams`), named after the rule each pins:
  - Google, place ID known: `googleDirectionsUrl([{lat:1,lng:2,address:"1 Rue A",label:"Cafe A",placeId:"pA"},{lat:3,lng:4,address:null,label:"Madeleine",placeId:"pB"}])` has `origin="1 Rue A"`, `origin_place_id="pA"`, `destination="Madeleine"`, `destination_place_id="pB"`.
  - Google, place ID known, no address or label: text is `"3,4"`.
  - Google, no place ID: address wins (`"1 Rue A"`), then `"1,2"`, then the label.
  - Waypoints, every one has a place ID: each waypoint is address-else-label-else-coords and `waypoint_place_ids` lists them in order.
  - Waypoints, one lacks a place ID: every waypoint is coords-else-address-else-label and there is no `waypoint_place_ids`.
  - A waypoint address `"A | B & C"` is sent as `"A   B & C"` and the `waypoints` param still splits into the right number of parts.
  - Apple: `saddr`/`daddr` are address, else coords, else label.
  - `directionsFromHereUrl({lat:3,lng:4,address:"2 Rue B",label:"Le Comptoir",placeId:"pB"}, "WALK")`: google has `destination="2 Rue B"`, `destination_place_id="pB"`, `travelmode="walking"`, no `origin`; apple has `daddr="2 Rue B"`, `dirflg="w"`.
  - `directionsFromHereUrl({}, null)` is null.
  - `directionsBackUrl({lat:1,lng:2,address:null,name:"Hotel X",placeId:"pH"}, null)` has `destination="Hotel X"`, `destination_place_id="pH"`; `directionsBackUrl(null, null)` is null.
- [ ] **Step 2: Run** `npx vitest run lib/map/maps.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `lib/map/maps.ts`. Replace `pointToken` with two private helpers, one for Google text (place-ID-aware) and one for Apple text; a point with none of the three is unusable, as now. Update the existing tests whose expectations the new rules change.
- [ ] **Step 4: Update the callers** so each passes the name and place ID it already has:
  - `lib/day-map.ts` `buildItemDirections`: the from-here branch passes the whole `DayMapPoint` (`p`); a null result leaves the Item out.
  - `lib/details-view.ts`: add `placeId: string | null` to the view (Item and Accommodation rows have it; other kinds null). `details-sheet.tsx` builds the destination as `{ ...view.place, address: view.address, label: view.title, placeId: view.placeId }` and renders no directions link when the result is null.
  - `lib/now-next.ts`: the `next-thing` variant and `NowNextTimed` gain `placeId: string | null`, filled where `place`/`address` are filled in `lib/travelling-home-loader.ts`. `now-next-card.tsx` passes `{ ...place, address, label: title, placeId }`.
  - `directionsBackUrl` callers (`travelling-home-loader.ts`, `phase-travelling.tsx`, `tonight-card.tsx`): make sure the object passed carries `name` and `placeId`; add them to the type/selection where missing.
- [ ] **Step 5: Run** `npx vitest related --run lib/map/maps.ts lib/day-map.ts lib/details-view.ts lib/now-next.ts lib/travelling-home-loader.ts` then `npx tsc --noEmit` and `npx eslint` on the changed files. Expected: all pass.
- [ ] **Step 6: Commit** `feat(directions): directions links name the place`.

---

### Task 2: Nothing wholly past is Flagged (spec R1)

**Files:**
- Create: `lib/flags-past.ts`, `lib/flags-past.test.ts`
- Modify: `lib/flags.ts` (`detectFlags`, `flagAccommodationCoverageGaps`), `lib/day-hops-view.ts`, `lib/day-view-loader.ts`, `lib/travelling-home-loader.ts`
- Test: `lib/flags.test.ts`, `lib/day-hops-view.test.ts`

**Interfaces:**
- Produces:
  - `lib/flags-past.ts`: `export function dropWhollyPast(flags: Flag[], ctx: { today: string | null | undefined; tripEnd: string; stops: FlagStop[]; transports: FlagTransport[]; homeTimezone?: string | null }): Flag[]`. Pure. Import types from `lib/flags.ts` with `import type` only (no runtime cycle).
  - `flagAccommodationCoverageGaps(stops, accommodations, today?: string | null)`: counts only uncovered nights on or after `today` (use `uncoveredNightDates` from `lib/accommodation-coverage.ts`), no Flag when none are left.
  - `DayHopsViewInput` gains `today?: string | null`; when `date < today`, `feasibility` and `markedFine` are `[]` and `hops` is unchanged.

- [ ] **Step 1: Write `lib/flags-past.test.ts`.** Build small `Flag` literals with the ids and shapes the detectors really emit (read each detector in `lib/flags.ts`; the id prefixes are `empty-day-`, `item-overlap-`, `packed-day-`, `spread-day-`, `long-drive-`, `tight-`, `drive-short-`, `stop-no-accom-`, `accom-gap-`, `short-stay-`, `backtrack-`, `transport-dep-mismatch-`, `transport-arr-mismatch-`, `missing-connection-`, `missing-home-outbound`, `missing-home-return`, `rough-stops`, `hard-end-over`, `return-after-hard-end`, `item-closed-`, `item-late-slot-`, `book-by-soon-`, `still-to-book-`). With `today = "2026-12-16"`, assert:
  - no `today` (null and undefined): every Flag is returned;
  - `tripEnd = "2026-12-15"`: `[]`, including `rough-stops` and `missing-home-return`;
  - a DAY Flag dated `2026-12-15` is dropped; dated `2026-12-16` is kept;
  - an ITEM Flag dated `2026-12-15` is dropped; an `item-late-slot-` Flag with no `date` and a `stopId` is dropped only when that Stop's `departDate < today`;
  - `short-stay-` and `backtrack-`: dropped when the target Stop's `departDate` is `2026-12-15`, kept when it is `2026-12-16`;
  - `stop-no-accom-` and `accom-gap-`: dropped when the target Stop's `departDate` is `2026-12-16` (no night left), kept when `2026-12-17`;
  - `transport-arr-mismatch-`, and a TRANSPORT `book-by-soon-`: dropped when the leg's arrival day (read `arrAt` in the arrival zone the way `flagEmptyDays` does, around `lib/flags.ts:348`) is before today; kept for a leg with `depAt` on `2026-12-15` and `arrAt` on `2026-12-16`; a leg with no `arrAt` uses its departure day;
  - `drive-short-` (DAY, `date` is the departure day, `rearrive.transportId` names the leg): kept when the leg departs `2026-12-15` and arrives `2026-12-16`; dropped when it arrives `2026-12-15`;
  - `missing-connection-` with `connection {from: a, to: b}`: dropped when Stop b's `arriveDate < today`, kept when it is today;
  - `missing-home-outbound` with `connection {from:"home", to: first}`: dropped when the first Stop's `arriveDate < today`; `missing-home-return`: kept while the Trip is not Past;
  - `rough-stops`, `hard-end-over`, `return-after-hard-end`: kept while the Trip is not Past;
  - a Flag whose Stop or leg cannot be found in `ctx`: kept.
- [ ] **Step 2: Run** `npx vitest run lib/flags-past.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `dropWhollyPast`** per spec R1.1 and R1.2, deciding by `targetType`, `date`, `targetId`, `stopId`, `connection`, `rearrive` and the id prefix where the shape alone is not enough (night Flags versus stay Flags on a STOP).
- [ ] **Step 4: Wire it into `detectFlags`**: wrap the returned array in `dropWhollyPast(..., { today, tripEnd, stops, transports, homeTimezone })` and pass `today` to `flagAccommodationCoverageGaps`. Add to `lib/flags.test.ts`:
  - `detectFlags` with `today` after `tripEnd` returns `[]` for a fixture that otherwise raises several Flags;
  - a Stop `2026-12-14 → 2026-12-18` with Accommodation only for the nights of the 16th and 17th raises `accom-gap-` with no `today`, and none with `today: "2026-12-16"`; with Accommodation only for the 14th and 15th it still raises it with `today: "2026-12-16"` and its message counts 2 nights, not 4.
- [ ] **Step 5: `lib/day-hops-view.ts`**: add `today` to the input and the early clearing described above. Add to `lib/day-hops-view.test.ts`: with a fixture that has a tight warning and a Marked fine row on `DATE`, `today` one day after `DATE` gives `feasibility: []`, `markedFine: []` and the same `hops`; `today` equal to `DATE`, and no `today`, give them unchanged. Pass `today` from both callers: `lib/day-view-loader.ts` (`shared.today` in `projectDayView`) and `lib/travelling-home-loader.ts` (`lead.today` in `loadTravellingExtrasUncached`).
- [ ] **Step 6: Run** `npx vitest related --run lib/flags-past.ts lib/flags.ts lib/day-hops-view.ts lib/day-view-loader.ts lib/travelling-home-loader.ts`, `npx tsc --noEmit`, `npx eslint` on changed files. Fix any existing test that pinned a past Flag by moving its `today` earlier or its dates later (do not delete the assertion). Expected: all pass.
- [ ] **Step 7: Commit** `feat(flags): nothing wholly past is Flagged` with a trailer line `Resolves-Feedback: cmxpzlyqr000108l0mmpll74o`.

---

### Task 3: The Unplanned mark on an Item (spec R2.1)

**Files:**
- Create: `prisma/migrations/20261217160000_item_unplanned/migration.sql`
- Modify: `prisma/schema.prisma` (`Item`), `lib/validations/item.ts`, `server/actions/items.ts` (`createItem`, `updateItem`), `lib/itinerary.ts` (`ItineraryItem`), the Item selects in `lib/flags-loader.ts`, `lib/desktop-home-loader.ts`, `lib/day-reads.ts`, `lib/plan-reads.ts`, the placeholder in `lib/surprise-visibility.ts`, `lib/flags.ts`, `lib/day-hops-view.ts`, `components/trip/timeline.tsx`, `components/trip/item-form-dialog.tsx`, and whatever builds the form's `item` prop (trace from `buildEditorBase` in `lib/day-view-model.ts`).
- Test: `lib/flags-planning.test.ts`, `lib/day-hops-view.test.ts`, `components/trip/timeline.test.tsx` (or the nearest existing Timeline test), `components/trip/item-form-dialog.test.tsx`, and an integration case beside the existing `updateItem` integration tests if there are any.

**Interfaces:**
- Produces:
  - Prisma `Item`: `unplanned Boolean @default(false)` and `addedById String?` (plain id, no relation), each with a one-line comment pointing at CONTEXT.md "Unplanned". Migration SQL, hand-written like `prisma/migrations/20261209130000_item_skipped/migration.sql`:
    ```sql
    -- Unplanned (CONTEXT.md Unplanned): an Item added as something that happened without being planned; addedById is who added it through the quick add.
    ALTER TABLE "Item" ADD COLUMN "unplanned" BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE "Item" ADD COLUMN "addedById" TEXT;
    ```
    Apply locally with `npx prisma migrate deploy` against the local Docker database URL only (see `package.json` for how `build:local` sets it; never the production env file), then `npx prisma generate`. Do not run `prisma migrate dev`.
  - `ItineraryItem.unplanned?: boolean` and `FlagItem.unplanned?: boolean | null`.
  - `itemSchema` gains `unplanned: z.boolean().optional()`. `createItem` never writes it. `updateItem` writes it only when the stored Item has `addedById` set; otherwise it is ignored.
  - The edit form's `item` prop gains `unplanned: boolean` and `addedById: string | null`.

- [ ] **Step 1: Schema and migration** as above; apply and generate.
- [ ] **Step 2: Failing engine tests** in `lib/flags-planning.test.ts` (same fixture style as its Skipped suite), with one day holding the Items named:
  - an Unplanned Item whose place is closed that day raises no `item-closed-` Flag;
  - eight Items on a day that raise `packed-day-` raise none when enough of them are Unplanned to fall under the limit;
  - two overlapping timed Items raise no `item-overlap-` when one is Unplanned;
  - a tight hop between two located, timed Items raises no `tight-` Flag when either is Unplanned, and `flagTightConnections` still pairs the Items either side normally (an Unplanned Item between A and C does not create an A to C Flag);
  - a day whose only Item is Unplanned raises no `empty-day-` Flag (with `today` on or before that day).
- [ ] **Step 3: Implement in `lib/flags.ts`**: in `detectFlags`, `flagEmptyDays` keeps receiving every counted Item; overlap, packed, spread and `planning.items` (closed, hours, slot, book-by) receive only Items that are not Unplanned; `flagTightConnections` keeps Unplanned Items in the pairing and skips a pair when either end is Unplanned. Pass `unplanned` through the Item mapping in `lib/day-hops-view.ts` and add a test there: a tight hop into an Unplanned Item gives a hop entry and no `feasibility` entry.
- [ ] **Step 4: Reads.** Add `unplanned: true` to each Item select listed above (and `addedById: true` where the edit form's item is built); set `unplanned: false` on Surprise placeholders.
- [ ] **Step 5: The tag.** Failing test: a Timeline day with an untimed Item `{ unplanned: true }` shows the text "Unplanned" in that row, and an ordinary Item's row does not. Implement in `DayItemBody`'s meta row in `components/trip/timeline.tsx`: `<Badge variant="muted" className="shrink-0">Unplanned</Badge>` after the `CategoryPill`.
- [ ] **Step 6: The checkbox.** Failing tests in the Item form's test file: in edit mode with `item.addedById` set, a checkbox labelled "Unplanned" is shown, reflects `item.unplanned`, and its value is in the submitted input; with `addedById: null`, and in create mode, there is no such checkbox. Implement beside "Hide from shared links" (same `Checkbox`, `strike={false}`), included in `useFormDirty` and `buildInput`.
- [ ] **Step 7: Actions.** `updateItem` applies `unplanned` under the rule above; `createItem` ignores it. Add a test at whatever level `updateItem` is already tested (if only integration tests exist, add the case to that file and run it only if the local database is up; say so in your report).
- [ ] **Step 8: Run** `npx vitest related --run` on every changed source file, `npx tsc --noEmit`, `npx eslint` on changed files. Expected: all pass.
- [ ] **Step 9: Commit** `feat(unplanned): an Item can be marked Unplanned`.

---

### Task 4: An Unplanned Item goes through the Outbox (spec R2.3, server and queue)

**Files:**
- Modify: `lib/outbox/types.ts`, `lib/outbox/photo-store.ts`, `components/outbox/send.ts`, `components/outbox/send-failure.ts`, `components/outbox/outbox-sheet.tsx`, `server/actions/outbox.ts`, `lib/server-action-exports.test.ts`, `docs/adr/0082-the-outbox-writes-new-snacks-journal-entries-and-verdicts-on-the-phone-first.md`
- Create: `lib/outbox/merge-unplanned.ts`, `lib/outbox/merge-unplanned.test.ts`
- Test: `lib/outbox/photo-store.test.ts`, `components/outbox/send.test.ts`, `components/outbox/outbox-sheet.test.tsx`, `test/integration/outbox-send.test.ts`

**Interfaces:**
- Consumes: `Item.unplanned`, `Item.addedById` (Task 3).
- Produces:
  - In `lib/outbox/types.ts`, a fourth member of `OutboxItem`:
    ```ts
    | (Base & {
        kind: "unplanned";
        item: {
          date: string;
          title: string;
          stopId: string | null;
          place: { address: string | null; lat: number; lng: number; placeId: string; countryCode: string | null } | null;
        };
      })
    ```
    and `export type UnplannedOutboxItem = Extract<OutboxItem, { kind: "unplanned" }>`. It has no photo: every place that today treats "not a verdict" as "has a photo" (`photoUnreadable`, `toRecord` and `put` in `photo-store.ts`, `send-failure.ts`) must treat `unplanned` like `verdict`.
  - `lib/outbox/merge-unplanned.ts`: `export function waitingUnplanned(items: readonly OutboxItem[], date: string, serverIds: ReadonlySet<string>): UnplannedOutboxItem[]`: the `unplanned` items for that date whose id is not in `serverIds`, oldest first, any status.
  - `server/actions/outbox.ts`: `export async function sendOutboxUnplanned(fd: FormData): Promise<ActionResult>`. FormData fields: `tripId`, `id`, `userId` (as `formFor` sets them), `date`, `title`, `stopId` (`""` for none), and, only when a place was picked, `address`, `lat`, `lng`, `placeId`, `countryCode`.

- [ ] **Step 1: Types and the no-photo guards.** Add the kind. Add tests: `photo-store.test.ts` stores and lists an `unplanned` item unchanged; `photoUnreadable` is false for it. Run `npx tsc --noEmit` and fix every narrowing error it reports.
- [ ] **Step 2: `waitingUnplanned`** test-first, with cases: other kinds ignored; other dates ignored; an id in `serverIds` left out; a `failed` item still listed; order by `createdAt`.
- [ ] **Step 3: The server action**, test-first in `test/integration/outbox-send.test.ts`, following that file's existing Snack cases for setup (run with `npm run test:integration` only if the local database is up; otherwise write the tests, say so, and cover what you can with a unit test of the validation helper):
  - a first send creates one Item: `id` as sent, `unplanned: true`, `addedById` the sender, `category: "SIGHTSEEING"`, `date` and `stopId` as sent, no `startTime`, `sortOrder` one more than the Trip's highest, and the place fields when sent; the result is ok;
  - the same FormData sent again creates no second Item, changes nothing and is ok (Review Focus 3);
  - an `id` already used by an Item of another Trip, or by an Item whose `addedById` is someone else or null, is refused with the file's `BAD_ID` message and that Item is unchanged;
  - an `id` not in the `cuid()` shape is refused with `BAD_ID`;
  - a sender who is not signed in, or is not `userId`, gets the `WAIT_FOR_AUTHOR` code (reuse `sender(fd)`);
  - a title of spaces, and one of 141 characters, are refused with a message (Review Focus 4);
  - a `date` after the Trip's today (`tripTodayISO`), or outside the Trip's dates, is refused with "That day hasn’t arrived yet." or "That day isn’t part of this Trip.";
  - a `stopId` that is not the Trip's is refused; one that is a Surprise for the sender is refused (use the same check `createItem` uses for a Surprise Stop, returning a refusal instead of throwing);
  - `lat`/`lng` without a `placeId`, or non-numeric, are refused.
  Implement after `sendOutboxSnack`, reusing `sender`, `isClientId`, `refuse` and `BAD_ID`. Check the repeat before any other refusal (ADR 0082 decision 3). No place lookup on the server. On create: `recordPlanActivity` as `createItem` does, then `revalidateTrip(tripId, "plan")`. Add `"sendOutboxUnplanned"` to the `outbox.ts` list in `lib/server-action-exports.test.ts`.
- [ ] **Step 4: The phone's send.** In `components/outbox/send.ts` add the `unplanned` case to `dispatch` (build the FormData above, call `sendOutboxUnplanned`). Test in `send.test.ts`: the fields sent for an item with a place and for one without (no `lat`, `lng`, `placeId`, `address` keys at all).
- [ ] **Step 5: The Outbox sheet.** `describe()` in `components/outbox/outbox-sheet.tsx` gains the case: title is the item's title, detail is `Unplanned · ${formatDayLabel(date)}`. Test in `outbox-sheet.test.tsx`.
- [ ] **Step 6: ADR 0082.** Append a section `## Amendment (2026-12-16): a new Unplanned Item is sent through the Outbox` stating, in the ADR's own plain style: it is a third carve-out and the only piece of a Plan in the Outbox; it is safe because a brand-new Item only its author can see cannot conflict with anyone; `Item.addedById` exists to make decision 3's repeat check possible; a waiting one can only be discarded and shows only in its day's plan on that phone; ADR 0016 still refuses queued edits to plan state; the place is taken as the phone sent it, with no server lookup.
- [ ] **Step 7: Run** `npx vitest related --run` on changed source files, `npx tsc --noEmit`, `npx eslint` on changed files. Expected: all pass.
- [ ] **Step 8: Commit** `feat(unplanned): a new Unplanned Item is sent through the Outbox`.

---

### Task 5: The quick add and its waiting rows (spec R2.2, R2.3.2 to R2.3.5)

**Files:**
- Create: `components/unplanned/unplanned-sheet.tsx`, `components/unplanned/unplanned-sheet.test.tsx`, `components/unplanned/waiting-unplanned.tsx`, `components/unplanned/waiting-unplanned.test.tsx`
- Modify: `components/day/day-add-menu.tsx`, `components/trip/day/day-slot.tsx` (`addProps`), `lib/day-view-loader.ts` (only if `addProps` lacks something it needs), `components/trip/day/day-plan-card.tsx`, `components/trip/home/quick-actions.tsx`, `components/trip/home/phase-travelling.tsx`, and their tests.

**Interfaces:**
- Consumes: `UnplannedOutboxItem`, `waitingUnplanned` (Task 4); `useOutbox()`, `newClientId()`, `OutboxChip`, `LastTry`, `PlaceCombobox`, `PickedPlace`.
- Produces:
  - `UnplannedSheet({ tripId, date, stopId, rankNear, open, onOpenChange }: { tripId: string; date: string; stopId: string | null; rankNear?: { lat: number; lng: number }; open: boolean; onOpenChange: (open: boolean) => void })`.
  - `WaitingUnplanned({ date, serverItemIds, className }: { date: string; serverItemIds: readonly string[]; className?: string })`.
  - `DayAddMenuProps` gains `unplanned: { open: boolean }`; `QuickActionsProps` gains `unplanned?: { date: string; stopId: string | null; rankNear?: { lat: number; lng: number } }`.

- [ ] **Step 1: `UnplannedSheet`, test-first** (render inside an `OutboxProvider` with `createMemoryOutboxStore()`, as `components/snacks/snack-form-sheet.test.tsx` does; mock `PlaceCombobox` to a plain input that can fire `onPick`):
  - it has the title "Something unplanned", one field labelled "What was it?" and a Save button;
  - Save is disabled for empty text and for spaces only; the field's max length is 140 (Review Focus 4);
  - typing "cool Madeleine church thing" and saving enqueues one item `{ kind: "unplanned", status: "waiting", attempts: 0, item: { date, title: "cool Madeleine church thing", stopId, place: null } }` with an id in the client-id shape, and closes the sheet;
  - picking a place `{ name: "Église de la Madeleine", address: "Pl. de la Madeleine, Paris", lat: 48.87, lng: 2.32, placeId: "pM", countryCode: "fr" }` and saving enqueues `title: "Église de la Madeleine"` and that place;
  - editing the text after a pick drops the pick (the item is saved with `place: null`);
  - when `enqueue` rejects, the sheet stays open, keeps the text and shows the same "not kept on this phone" message the Snack sheet shows (`components/snacks/snack-offline`).
  Implement with the sheet primitives `components/snacks/snack-form-sheet.tsx` uses, `PlaceCombobox kind="venue" autoFocus`, and `outbox.enqueue`.
- [ ] **Step 2: `WaitingUnplanned`, test-first:**
  - with no waiting item for the date it renders nothing;
  - a waiting item renders its title, a "Unplanned" badge, the `OutboxChip` and `LastTry`, and a "Discard" button that, after the same confirm the pending Snack card uses, calls `outbox.discard(id)`; a `failed` one also shows its error and "Try again" calling `outbox.retry(id)`;
  - the row has no link and no edit control;
  - an item whose id is in `serverItemIds` is not rendered, and `outbox.pruneSeen` is called with `serverItemIds`.
- [ ] **Step 3: The Day view.** `DayAddMenu` renders a second row / menu item "Something unplanned" (phone sheet and wide dropdown alike) only when `unplanned.open`, opening `UnplannedSheet` with the menu's `date`, `stop?.id ?? null`, and `rankNear` from the Stop in `stopOptions` when it has coordinates. `addProps` passes `unplanned: { open: day.snacks.open }` (the same "day has arrived" test). In `day-plan-card.tsx` render `<WaitingUnplanned date={data.date} serverItemIds={...ids of the day's Items...} />` directly under the `Timeline` (and under the empty state when the day has no entries); not on a whole-Surprise day. Tests: the row appears only when open, in second place; choosing it opens the sheet; `recordUsageAction` is not required.
- [ ] **Step 4: The Today view.** `QuickActions` renders, when `phase === "travelling"` and `unplanned` is given, a pill button "Something unplanned" after "Add a cost" that opens `UnplannedSheet` in place (the other actions stay links). `phase-travelling.tsx` passes `{ date: effectiveDate, stopId, rankNear }` from the day's Stop only when `effectiveDate === today` (not before or after the Trip, and null Stop when the day's Stop is a Surprise for the viewer), and renders `<WaitingUnplanned date={effectiveDate} serverItemIds={...} />` under today's `Timeline` in `TodaysPlanSection`. Update the tests that pin the quick-actions text (`quick-actions.test.tsx`, `phase-travelling.test.tsx` around the "Add a costJournalFilesChecklists" assertion).
- [ ] **Step 5: Run** `npx vitest related --run` on changed source files, `npx tsc --noEmit`, `npx eslint` on changed files. Expected: all pass.
- [ ] **Step 6: Commit** `feat(unplanned): Something unplanned, a one-field quick add` with a trailer line `Resolves-Feedback: cmxpzmm3t000008l5wiby88te`.

---

### Task 6: Coming up on the Today view (spec R3.1)

**Files:**
- Create: `lib/coming-up.ts`, `lib/coming-up.test.ts`, `components/trip/home/coming-up.tsx`, `components/trip/home/coming-up.test.tsx`
- Modify: `lib/travelling-home-loader.ts`, `components/trip/home/phase-travelling.tsx`, `components/trip/home/phase-travelling.test.tsx`

**Interfaces:**
- Produces:
  - `lib/coming-up.ts`:
    ```ts
    export interface ComingUpDay {
      date: string;
      label: string;            // "Tomorrow" for effectiveDate + 1, else formatDayLabel(date)
      title: string | null;     // the Day title
      stops: string[];          // names of the Stops covering the day, in order; [] on a gap day
      first: { time: string; title: string } | null;
      count: number;
      surprise: { plannedByName: string } | null; // set when the whole day is a Surprise for the viewer
    }
    export function buildComingUp(rows: DayRows, effectiveDate: string): ComingUpDay[]
    ```
  - `loadTravellingLead`'s dated result gains `comingUp: ComingUpDay[]` (a plain field, so it survives `withoutInternals`).
  - `ComingUp({ days, slug }: { days: ComingUpDay[]; slug: string })`.

- [ ] **Step 1: `buildComingUp`, test-first** (build `DayRows` the way `lib/day-view-model.test.ts` does):
  - a Trip `2026-12-10 → 2026-12-20`, `effectiveDate` `2026-12-16`: two days, `2026-12-17` labelled "Tomorrow" and `2026-12-18` labelled by `formatDayLabel`;
  - `effectiveDate` `2026-12-19`: one day; `2026-12-20`: `[]`;
  - a day with a Day title, a timed Item "Louvre" at 10:00, an untimed Item and a Skipped Item: `title` set, `first: { time: "10:00", title: "Louvre" }`, `count: 2`;
  - the count is the Day view's count (the `planCount` expression in `lib/day-view-loader.ts` over `orderDayEntries`), so a Transport or check-in counts; `first` is the first entry of `orderDayEntries(dayPlan).entries` that has a time, titled as the Timeline titles it;
  - a Changeover day lists both Stops, leaving first; a gap day lists none;
  - a day `daySurprise(...)` reports as `whole`: `surprise: { plannedByName }`, `title: null`, `stops: []`, `first: null`, `count: 0`;
  - a day that is not wholly a Surprise but holds a Surprise placeholder Item (`item.surprise?.youAreSurprised`): that Item is neither `first` nor counted, and a Stop that is a Surprise for the viewer is left out of `stops`.
  Implement with `buildDayModel(rows, date)` (cheap per date), `daySurprise`, `stopsCovering`-style filtering and `orderDayEntries`.
- [ ] **Step 2: Loader.** Compute `comingUp: buildComingUp(rows, effectiveDate)` inside `loadTravellingLeadUncached` and return it on the dated result. Add a loader test asserting the field is present and plain (no rows inside it).
- [ ] **Step 3: `ComingUp`, test-first:** renders nothing for `[]`; otherwise a `data-testid="coming-up"` block with the visible heading text "Coming up" (not an `h2` or `h3`; `phase-travelling.test.tsx` pins the page's headings, so use the `text-label` eyebrow style) and one card per day, each a link to `tripPath(slug, "/day/" + date)` showing the label, the title when set, the Stops joined with " → ", `first` as "10:00 · Louvre" when set, and `planCountLabel(count)`; a Surprise day shows "A surprise, planned by {name}" and nothing else but the label. Look: copy `TonightCompactCard`'s classes (`components/trip/home/tonight-compact-card.tsx`), two cards in a `grid grid-cols-2 gap-3`, one card full width.
- [ ] **Step 4: Place it** in the phone layout of `phase-travelling.tsx`, directly after the Today's plan `Suspense` and before the Journal and Snacks section, rendered from `model.comingUp` with no `Suspense` of its own (the skeleton-count test stays true). Add `"coming-up"` to the `ORDER` list in `phase-travelling.test.tsx` between `"todays-plan"` and `"next-steps"`, and a case that it is absent on the Trip's last day. Desktop layout: unchanged.
- [ ] **Step 5: Run** `npx vitest related --run` on changed source files, `npx tsc --noEmit`, `npx eslint` on changed files. Expected: all pass.
- [ ] **Step 6: Commit** `feat(today): Coming up shows the next two days`.

---

### Task 7: Plan leaves the phone footer while Travelling (spec R3.2)

**Files:**
- Modify: `components/trip/mobile-tab-bar.tsx`, `components/trip/mobile-tab-bar.test.tsx`

- [ ] **Step 1: Failing tests** in `mobile-tab-bar.test.tsx`:
  - with `phase="travelling"` the tabs are exactly Home, Days, Money, More, in that order, and there is no Plan tab;
  - with `phase="travelling"` the More sheet's rows are exactly `["Feedback","Files","Checklists","Journal","Snacks","Plan","Calendar","Summary","Reviews","Wishlist","Activity","Settings","Help","Share"]` (update the existing exact-rows test);
  - with `phase="travelling"` on the Plan route, More is the active tab and the Plan row has `aria-current="page"`;
  - with no phase, and with `phase="planning"`, the tabs are still Home, Plan, Days, Money, More and the sheet has no Plan row.
- [ ] **Step 2: Run** `npx vitest run components/trip/mobile-tab-bar.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `MobileTabBar`: while `travelling`, leave Plan out of `items` and insert `byLabel("Plan")` into `sheetItems` right after the promoted four. Nothing in `trip-nav.tsx` changes (the wide-screen rail and the help guide's label guard read it).
- [ ] **Step 4: Run** `npx vitest related --run components/trip/mobile-tab-bar.tsx`, `npx tsc --noEmit`, `npx eslint components/trip/mobile-tab-bar.tsx components/trip/mobile-tab-bar.test.tsx`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(nav): Plan moves into More on a phone while Travelling` with a trailer line `Resolves-Feedback: cmxpznu5l000108jtmw9x0el6`.

---

### Task 8: Help guide and Release note

**Files:**
- Modify: `components/trip/help-guide.tsx`, `lib/help-guide.ts` (`GUIDE_UI_STRINGS`), `lib/release-notes.ts`, and their tests if a count or list is pinned.

- [ ] **Step 1: Help guide.** Following the writing rules in the header comment of `components/trip/help-guide.tsx`:
  - section `"away"`: add that under today's plan, **Coming up** shows the next two days and a tap opens that day; and that **Something unplanned** adds a place you wandered into to today, with just its name if that is all you have, even with no signal;
  - section `"the-day"`: add that from the day itself onward, **Add to this day** also offers **Something unplanned**, and that such an Item is tagged **Unplanned**;
  - the phone-bar sentence in `"trip-settings"` (it says the bar has Home, Plan, Days and Money): add that while you are travelling Plan moves into **More**;
  - wherever the guide says a past day's warnings show, correct it: nothing that has already happened is warned about.
  Add each newly quoted UI label ("Coming up", "Something unplanned", "Unplanned") to `GUIDE_UI_STRINGS`.
- [ ] **Step 2: Release note.** Add at the top of `RELEASE_NOTES` in `lib/release-notes.ts`, with `publishedAt` set to the current UTC time (it must not be in the future when tests run and must be later than every other note; it is re-dated at merge):
  `"On a trip: add something unplanned in one tap, see the next two days from Home, and past days stop warning you."` (under 140 characters).
- [ ] **Step 3: Run** `npx vitest related --run components/trip/help-guide.tsx lib/help-guide.ts lib/release-notes.ts`, `npx tsc --noEmit`, `npx eslint` on changed files. Expected: all pass, including the help guide's drift guard.
- [ ] **Step 4: Commit** `docs(on-the-road): help guide and Release note`.

---

## After the tasks (main session)

1. `npm test` (filter out `.claude/worktrees` if present), `npm run build:local`, `npm run test:integration` when the local database is up.
2. Screenshots for Cam, with the Maps and Anthropic keys blanked and their hosts blocked: the "Something unplanned" sheet, a waiting row and a sent Unplanned row in a day's plan, Coming up on the Today view, and the four-slot footer with Plan in More.
3. Add `docs/DEPLOY.md` notes for the migration and the Release note re-date; nothing is resolved in Feedback until Cam confirms the deploy.
---

## Amendment (2026-12-16, after screenshots)

Task 6's Coming up section is superseded by Task 9; Task 7's footer gains Today and Tomorrow.

### Task 9: Today and Tomorrow in the phone footer; Coming up removed (spec R3, amended)

Cam saw the built "Coming up" cards and wants tomorrow's whole day instead. The Day view is already that, so the footer gets a tab that opens it, and the cards go.

**Files:**
- Modify: `components/trip/mobile-tab-bar.tsx`, `components/trip/mobile-tab-bar.test.tsx`, `app/(app)/trips/[tripId]/layout.tsx`
- Delete: `lib/coming-up.ts`, `lib/coming-up.test.ts`, `components/trip/home/coming-up.tsx`, `components/trip/home/coming-up.test.tsx`
- Modify: `lib/travelling-home-loader.ts` (+ its test and snapshot), `components/trip/home/phase-travelling.tsx` (+ its test), `components/trip/help-guide.tsx`, `components/trip/help-guide.test.tsx` (only if a pinned sentence changes), `lib/help-guide.ts`, `lib/release-notes.ts`

**Interfaces:**
- `MobileTabBar({ tripId, phase, tomorrow }: { tripId: string; phase?: TripPhase; tomorrow?: string | null })`. `tomorrow` is the ISO date ("YYYY-MM-DD") of the day after the Trip's own today, or null/undefined when there is none to show.
- The layout passes `tomorrow` only when the Trip is Travelling and that date is on or before the Trip's end date: `addDays(today, 1)` (from `lib/dates.ts`) using the same `today` the layout already computes for `tripPhase`.

**Behaviour (spec R3.1, verbatim):**
1. On a phone, while the Trip is Travelling, the footer is **Today, Tomorrow, Days, Money, More**, in that order.
2. **Today** is the Trip home under that label: same href, same slot, same icon as Home.
3. **Tomorrow** opens the Day view of `tomorrow`: `tripPath(tripRef, "/day/" + tomorrow)`. Icon: `Sunrise` from `lucide-react`, added to `components/trip/nav-icons.ts*` the way the other icons are, under the key "Tomorrow".
4. **Tomorrow** is the lit tab (and carries `aria-current`) while the path is exactly that day's Day view. **Days** is lit on every other `/day` path and is NOT lit on tomorrow's. Days' href is unchanged (`useDaysHref()` or the Days index).
5. When `tomorrow` is null or absent while Travelling, there is no Tomorrow tab: Today, Days, Money, More.
6. Plan stays out of the footer while Travelling and stays a row in the More sheet directly after Files, Checklists, Journal, Snacks (already built; do not change).
7. In every other Phase the footer is unchanged: Home, Plan, Days, Money, More, whatever `tomorrow` is. `components/trip/trip-nav.tsx` is not changed (the wide-screen rail and the help guide's nav-label guard read it); "Today" is a label the phone bar gives Home while Travelling, set in `mobile-tab-bar.tsx`.

- [ ] **Step 1: Failing tests** in `components/trip/mobile-tab-bar.test.tsx` (update the existing Travelling-footer test from the earlier task rather than leaving a contradicting one):
  - `phase="travelling"`, `tomorrow="2026-12-17"`: the tabs are exactly Today, Tomorrow, Days, Money, More in order; there is no tab named Home or Plan; the Tomorrow tab's href ends `/day/2026-12-17`; the Today tab's href is the Trip home.
  - same props, on path `<trip>/day/2026-12-17`: Tomorrow has `aria-current="page"` and Days does not.
  - same props, on path `<trip>/day/2026-12-16` and on `<trip>/day/2026-12-18`: Days has `aria-current="page"` and Tomorrow does not.
  - same props, on the Trip home: Today has `aria-current="page"`.
  - `phase="travelling"` with no `tomorrow` (and with `tomorrow={null}`): the tabs are exactly Today, Days, Money, More.
  - `phase="planning"` with `tomorrow="2026-12-17"`, and no phase: the tabs are exactly Home, Plan, Days, Money, More.
  - the Travelling More-sheet rows test is unchanged and still passes.
- [ ] **Step 2: Run** `npx vitest run components/trip/mobile-tab-bar.test.tsx`; the new cases FAIL.
- [ ] **Step 3: Implement** in `MobileTabBar`, and pass `tomorrow` from the layout. If the layout has a test that pins `MobileTabBar`'s props, extend it with: Travelling with a later end date passes tomorrow; Travelling on the last day passes none.
- [ ] **Step 4: Remove Coming up.** Delete the four files. Remove the `comingUp` field from `lib/travelling-home-loader.ts` and its test assertion; regenerate the loader snapshot with `npx vitest run lib/travelling-home-loader.test.ts -u` and confirm the snapshot diff is only the removed `comingUp` block. Remove `<ComingUp>` from `phase-travelling.tsx`; in `phase-travelling.test.tsx` remove `"coming-up"` from the `ORDER` list, remove the last-day absence case, and remove `orderDayEntries` from the `@/lib/itinerary` mock if nothing else needs it (run the file to find out). Grep for `coming-up`, `comingUp`, `ComingUp`, `buildComingUp` and "Coming up" across `app`, `components`, `lib`, `test` afterwards: nothing may remain.
- [ ] **Step 5: Help guide and Release note.**
  - In `components/trip/help-guide.tsx`: remove the Coming up sentence from the "away" section and say instead, in the guide's style, that while you are travelling the bar along the bottom has **Today** and **Tomorrow**, and Tomorrow opens tomorrow's day, with a swipe on to the day after. Make the phone-bar sentence in "trip-settings" true: outside a trip in progress the bar has Home, Plan, Days and Money; while travelling it has Today, Tomorrow, Days and Money, and Plan moves into More.
  - In `lib/help-guide.ts` `GUIDE_UI_STRINGS`: remove "Coming up"; add any newly quoted label the drift guard requires and can find in `components/` or `app/`.
  - In `lib/release-notes.ts`: change the newest note's `text` to exactly `On a trip: add something unplanned in one tap, jump to tomorrow from the bottom bar, and past days stop warning you.` and set its `publishedAt` to the current UTC time (`date -u +%Y-%m-%dT%H:%M:00Z`).
- [ ] **Step 6: Run** `npx vitest related --run` on every changed source file, `npx vitest run lib/help-guide.test.ts components/trip/help-guide.test.tsx lib/release-notes.test.ts scripts/design-drift.baseline.test.ts`, `npx tsc --noEmit`, `npx eslint` on changed files. All pass.
- [ ] **Step 7: Commit** `feat(nav): Today and Tomorrow in the phone footer while Travelling; Coming up removed` (use `git rm` for the deleted files; commit only your own paths).
