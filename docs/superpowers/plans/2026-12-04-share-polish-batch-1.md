# Share Page Polish, Batch 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fourteen small fixes to the public Share link page, none of which moves a section.

**Architecture:** Each task owns a set of files that no other task touches at the same time, so tasks 1, 3 and 4 can run side by side, then 2, 5 and 7, then 6. Every change is to existing components and pure helpers; one new helper (`lib/share/place-name.ts`). `P` below means `app/share/[token]`.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before writing page code), React, TypeScript, CSS modules and Tailwind classes, vitest with Testing Library.

**Spec:** `docs/specs/2026-12-04-share-polish-batch-1.md` (item ids P17 … P31 are that spec's headings).

## Global Constraints

- Only the Share page changes. Signed-in screens that share a component (`components/weather/*`, `components/plan/leg-pill.tsx`, `components/ui/avatar.tsx`, `lib/itinerary.ts`, `lib/map/static-map.ts`) must look and behave exactly as before: make the change opt-in through a prop or in the Share call site, and say in the report how the non-Share behaviour is proven unchanged.
- A Share link's dials are respected exactly as today: nothing a link does not share may appear (transport, accommodation, plans, Journal, Travellers, contacts). Never select a column the page does not already select; `P/page.test.tsx` enforces the select list.
- The Home timezone is never sent to the browser (share-family-keeping-up D4).
- A Surprise's inside never appears; do not change any Surprise filtering.
- `designhandover/` is not edited. Earlier spec files are not edited; the batch spec names what it supersedes.
- Tests pin the old strings in many places: update the test in the same commit as the string, and never weaken an assertion to make it pass (replace the expected value).
- Run vitest with `TZ=UTC`. Tiers: inner loop `TZ=UTC npx vitest run <test files>`; task done `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. No `npm test`, no `npm run build` per task.
- Commit trailers: none (no Feedback note is closed by this batch).
- Code style: zero comments unless the WHY is non-obvious; no docstrings; no defensive checks for impossible cases; no features beyond the task.

## Review Focus

1. A Transport whose arrival place is empty or already tidy mixed case ("Belfast City (BHD)", "", "St Pancras International"): the place helper returns a sensible name and never an empty "Flight to ". Test in Task 1.
2. A journey home of one leg (a drive straight home) and of three legs across two days: heading, day labels and closing row are right in both. Test in Task 1.
3. A link with transport off: none of Task 1's or Task 2's wording changes leak a departure, an arrival time or a leg. Test in Tasks 1 and 2.
4. A day whose every plan is untimed, and a day with none: the "Anytime" divider appears once in the first and not at all in the second. Test in Task 2.
5. A trip with one Stop, and a trip whose current Stop is alone in its cluster: the map frame and pins still render. Test in Task 5.

---

### Task 1: Place names and travel wording in Right now (P17, P19 a b c e, P20)

**Files:**
- Create: `lib/share/place-name.ts`, `lib/share/place-name.test.ts`
- Modify: `P/page.tsx` (place and clock for a leg: ~476-486, 503, 514, 525, 542, 559-574), `P/transit-rows.ts` (29-51), `P/right-now-card.tsx` (67, 81, 99), `P/viewer-time.tsx` (the `its` lead, ~51), `P/share-leg.ts` (51-52, 101), `P/share-rows.tsx` (only the place text at 79 and 91)
- Test: `lib/share/place-name.test.ts`, `P/transit-rows.test.ts`, `P/right-now-card.test.tsx`, `P/viewer-time.test.tsx`, `P/share-leg.test.ts`, `P/share-rows.test.tsx`, `P/page.test.tsx`

**Interfaces:**
- Produces: `sharePlaceName(raw: string | null | undefined): string` in `lib/share/place-name.ts`; a `day?: string` on the transit row type in `P/transit-rows.ts`; a clock lead value `"time"` beside the existing `"its"` in `P/viewer-time.tsx`.

- [ ] **Step 1: Failing tests for `sharePlaceName`:** `"DOHA HAMAD INTERNATIONAL"` → `"Doha Hamad International"`; `"Munich (MUC)"` → `"Munich"`; `"ROME FIUMICINO Terminal: 3"` → `"Rome Fiumicino"`; `"Belfast City (BHD)"` → `"Belfast City"`; `"St Pancras International"` unchanged; `"Gold Coast Airport (OOL)"` → `"Gold Coast Airport"`; `"JFK"` stays `"JFK"` (a lone code of 2 to 4 capitals is not title-cased); `""`, `null`, `undefined` → `""`.
- [ ] **Step 2: Run** `TZ=UTC npx vitest run lib/share/place-name.test.ts`. Expected: FAIL (module missing). Implement. Expected: PASS.
- [ ] **Step 3: Failing tests, then code, for each of these (update the tests that pin the old strings):**
  - P20: every Share print site of a Transport place goes through `sharePlaceName` (the sites listed under Files; the layover clock's own regex at `page.tsx:503` is replaced by the helper). On the Transport card (`share-leg.ts:51-52`) place and time join with `" · "`: `"Rome Fiumicino · 08:55"`.
  - P19b: where today's code prefers the Stop's name over `arrPlace` (`page.tsx:514`, `:525`, `:566`, `share-leg.ts:101`), a `FLIGHT` uses `sharePlaceName(arrPlace)` when that is non-empty and falls back to the Stop's name; every other mode keeps the Stop's name. `share-rows.tsx:79/91` follow the same rule.
  - P19a: `right-now-card.tsx:99` prints `lands` only for a flight and `arrives` otherwise; the closing row in `transit-rows.ts:45` reads `Lands {place}` for a flight and `Arrives {place}` otherwise.
  - P17: `toHome` for the Right now place is true on any leg of a journey home (`journeyOf(t.id)?.toHome || Boolean(t.arrIsHome)`), and the heading is then `Travelling home`. Each transit row carries `day` (formatted like the page's other short day labels, e.g. `Fri 8 Jan`) only when its local date differs from the previous row's; the card prints `"{day} · {time}"`. The closing row of a journey home reads `Home` with its time, and its day when it differs.
  - P17 clock: on a leg whose journey has no destination Stop, the clock is for that leg's arrival zone and tidied arrival place, unless the leg arrives at Home, in which case there is no clock (D4). Do not select or send the Home zone.
  - P19e: while a leg is under way the clock uses lead `"time"`: `"Denpasar time 19:02 · Fri 21:02 for you"`. At a Stop the `its` lead is unchanged.
  - P19c: the "then …" line gets `today` when the next Stop's arrive date equals the card's day, `tomorrow` for the day after, else the weekday: `then Frankfurt today`.
- [ ] **Step 4: Review Focus tests 1, 2, 3** added to the test files above (transport-off: a link with `includeTransport` false renders none of: a transit row, `lands`/`arrives` with a time, a leg's place).
- [ ] **Step 5:** Task-done tier. Commit: `fix(share): the way home reads in order, only flights land, airport names are tidied`.

---

### Task 2: Day lists (P18, P27)

**Files:**
- Modify: `P/share-rows.tsx` (rows 51-136, render 153-154), `P/page.tsx:622` only if the address option's shape changes, `P/share-travel-row.tsx:31`, `P/viewer-time.tsx` (`ViewerArrival`, ~70)
- Test: `P/share-rows.test.tsx`, `P/day-by-day.test.tsx`, `P/viewer-time.test.tsx`

**Interfaces:**
- Consumes: Task 1's version of `P/share-rows.tsx` and `P/viewer-time.tsx` (run after Task 1).
- `lib/itinerary.ts` is NOT modified (the placement rule stands; only the printed text changes).

- [ ] **Step 1: Failing tests:**
  - a check-in row placed after that day's arriving Transport prints `from 14:00`; a check-in that was not moved prints `14:00` as today (decide "moved" in `buildShareRows` by comparing the row's own time with the latest time printed above it).
  - untimed rows are preceded by exactly one divider row labelled `Anytime`; a day with only untimed rows has the divider first; a day with none has no divider.
  - with addresses on, two consecutive rows with the same address print it once (on the first); a different address prints; a row with no address prints none and does not reset the comparison for identical addresses either side of it (state the chosen rule in the test name).
  - `ViewerArrival` renders nothing when its instant is in the past and the usual `arrives … your time` when it is in the future.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3: Review Focus tests 3 and 4.**
- [ ] **Step 4:** Task-done tier. Commit: `fix(share): day lists print a moved check-in as "from", group untimed plans, and repeat less`.

---

### Task 3: Trip card (P19d, P21, P22, P28 title, P31)

**Files:**
- Modify: `lib/share/trip-card-view.ts` (81, 146), `P/trip-card.module.css` (403-410, 439-448, 459-463 hyphens; 119-122 and 560-562 avatars; 521, 544, 552 title/meta), `P/trip-card.tsx` (161-168)
- Test: `lib/share/trip-card-view.test.ts`, `P/trip-card.test.tsx`, `P/share-style-bans.test.ts`

- [ ] **Step 1: Failing tests:**
  - the previous-Stop label is `Before` (was `Were in`); `First stop`, `Last stop`, `Next`, `Home` unchanged.
  - on a leaving day the next slot's small line is `arriving today` (was `from today`).
  - the CSS module contains no `hyphens: auto` (add to `share-style-bans.test.ts`, which already reads the file).
  - the trip card renders its Traveller avatars at every width: the avatars element is not `display: none` by default in the module (assert on the CSS text as the bans test does), and a card with hue `coral` marks its avatars so a fallback avatar gets the paper fill (assert a `data-` attribute or class on the avatars wrapper in `trip-card.test.tsx`).
- [ ] **Step 2: Run.** Expected: FAIL. Implement:
  - `hyphens: manual` on `.side`, `.here`, `.transitText`; keep `overflow-wrap: break-word`.
  - avatars shown below 600px at 28px, 36px from 600px as today; on a coral card a fallback avatar is `var(--card)`-coloured with ink text and an ink border (scope the rule to the trip card; do not change `components/ui/avatar.tsx`'s default).
  - from the 600px container query, stop the dates block squeezing the title: lower `.meta`'s `max-width` (try `36cqi`) and let the title take the rest; verify with a 12 to 28 character trip name that the separator dot is not left alone at a line end.
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4:** Task-done tier. Commit: `fix(share): trip card says Before, never hyphenates names, shows who's going on a phone`.

---

### Task 4: Weather card (P23)

**Files:**
- Modify: `components/weather/WeatherCard.tsx` (44, 93, 109-117), `components/weather/daylight-arc.tsx` (47), `components/weather/scenes.tsx` (117-128), `lib/weather/scene-math.ts` (39-42, 48, 59-60), `P/share-weather.tsx` if a prop is needed
- Test: `components/weather/WeatherCard.test.tsx`, `components/weather/scenes.test.tsx`, `components/weather/daylight-arc.test.tsx`, `lib/weather/scene-math.test.ts` (if present), `P/share-weather.test.tsx`

- [ ] **Step 1: Read** how `scene-math.ts` computes the keep-clear zone (`STRIP_TOP`, `TEXT_ROWS`, `CARD_WIDTHS`) and its tests, and how the compact card with the credit line (added by spec 2026-12-03-journal-polaroids §7/§8) differs from the compact card without it.
- [ ] **Step 2: Failing tests:** for the compact card WITH the credit line, at widths 288, 338, 402, 520 and 719 CSS px, the scene's motif box (as `scene-math` computes it) does not intersect the sunset label's box; at the Share desktop column width the motif's right edge is inside the card. The credit link has the app's `tap-target` class (or equivalent 44px hit area) and its font size is unchanged.
- [ ] **Step 3: Run.** Expected: FAIL. Implement the smallest change that passes: account for the credit row in the keep-clear maths for compact cards that show it and include the Share desktop width in the measured range. The compact card without the credit line (Today view, Day view) must render exactly as before: prove it with the existing tests passing unchanged, and say so in the report.
- [ ] **Step 4:** Task-done tier. Commit: `fix(weather): the compact card keeps the sunset time clear of the scene when it shows the credit`.

---

### Task 5: Map (P25, P28 map)

**Files:**
- Modify: `lib/share/view.ts` (216-231 `shareMapFrame`), `lib/map/static-map.ts` (114-121), `components/trip/route-map-preview.tsx` (38), `P/page.tsx` (761-785 only)
- Test: `lib/share/view.test.ts`, `lib/map/static-map.test.ts`, `components/trip/route-map-preview.test.tsx` (if present), `P/page.test.tsx`

**Interfaces:**
- Consumes: Task 1's version of `P/page.tsx` (run after Task 1).

- [ ] **Step 1: Failing tests:**
  - `shareMapFrame` with the focus Stop alone in its cluster and another cluster of two or more: returns the main cluster as `main` and the focus Stop among `offFrame` (so the chip names it). With a single-Stop Trip, and with a Trip that is one cluster: unchanged (whole route).
  - the static map URL for a route with a `hereId`: every other Stop's marker has `size:small`, the here marker has no size (full); with no `hereId`, markers are as today.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. The here-pin change must be opt-in from the Share call (a parameter), so every other user of `static-map.ts` produces byte-identical URLs: add a test that the existing call shape is unchanged.
- [ ] **Step 3:** `route-map-preview.tsx`: the picture covers its frame from `md` (was from `lg`), opt-in from the Share call if the component is used elsewhere.
- [ ] **Step 4: Review Focus test 5.**
- [ ] **Step 5:** Task-done tier. Commit: `fix(share): the map marks where they are and never zooms out to the whole world for one Stop`.

---

### Task 6: Day by day chrome (P26, P28 rows, P30)

**Files:**
- Modify: `P/day-by-day-client.tsx` (221, 243, 254-310), `P/day-by-day.tsx` (98-116, 217, 222-227, 259), `P/stop-summary.ts` (16-17), `P/share-travel-row.tsx`, `components/plan/leg-pill.tsx` (59, 71, 75, 150), `P/right-now-card.tsx` (154)
- Test: `P/day-by-day.test.tsx`, `P/share-motion.test.tsx`, `P/stop-summary.test.ts`, `components/plan/leg-pill.test.tsx`, `P/right-now-card.test.tsx`

**Interfaces:**
- Consumes: Task 1's `P/right-now-card.tsx` and Task 2's `P/share-travel-row.tsx` (run after both).

- [ ] **Step 1: Failing tests:**
  - P26: before any scroll the sidebar's active row is the current Stop passed from the server, not the last opened one. The active Stop is chosen by a pure function `stopAtProbe(boxes: { id: string; top: number; bottom: number }[], probeY: number): string | null` (new, exported from `day-by-day-client.tsx` or a sibling file): the box containing `probeY`; if none, the last box whose top is above it; `null` for an empty list.
  - P28: `stop-summary` joins the count and its word with a non-breaking space (`2 plans`, `1 plan`); the folded summary element has no `truncate` class and clamps to two lines; a Share Transport card is full width from `md`; a layover pill has no `truncate`; the Tonight name has no `truncate`.
  - P30: each Journal thumbnail link has the `tap-target` class and the row uses `gap-3`; the Show control carries the same border and background classes as Hide; Hide is not absolutely positioned and the open header has no `pr-28`.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. For P26 the observer recomputes from ALL observed Stops on each callback using `stopAtProbe` with the probe 30% down the viewport, and the highlight no longer drifts from its row (use `layout="position"` or drop the shared `layoutId`; keep the motion spec's reduced-motion behaviour, see `MOTION.md` S8). `leg-pill.tsx` changes are opt-in from the Share call: the plan editor's pills must be unchanged (existing `leg-pill.test.tsx` cases pass unmodified).
- [ ] **Step 3:** Task-done tier. Commit: `fix(share): the route sidebar tracks the right Stop; rows wrap instead of cutting; bigger tap targets`.

---

### Task 7: Journal cards (P29)

**Files:**
- Modify: `P/journal-polaroids.tsx` (167, 180, 186-188, 201, 240-273), `P/day-by-day.tsx:301-315` (only the day polaroid's size classes)
- Test: `P/journal-polaroids.test.tsx`, `P/day-by-day.test.tsx`

**Interfaces:**
- `P/day-by-day.tsx` is also Task 6's file: this task runs before Task 6 or after it, never beside it.

- [ ] **Step 1: Failing tests:**
  - desktop strip items have no fixed `lg:w-[250px]`; they share the row (`lg:flex-1 lg:min-w-0`), and the list does not scroll sideways (`lg:overflow-x-auto` gone).
  - a captionless card that shows the author's avatar has no "Shared by" text; a captionless card with no avatar (the link does not show Travellers) still says who shared it only if today's code would name them (keep today's dial rule; assert both cases).
  - the top card of the phone pile clamps to four lines; the compact cards keep two.
  - a day with exactly one Journal entry gives its card `max-w-[240px]`; with two or more, `max-w-[160px]` as today.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3:** Task-done tier. Commit: `fix(share): five Journal cards fit the desktop row; captionless cards drop the filler`.

---

### Task 8: Before and after (main session)

- [ ] `npm run dev:audit` on port 3000, then `SHARE_AUDIT_OUT=/tmp/share-audit/polish-1 npm run audit:share` (full matrix, about an hour), with `caffeinate -i`.
- [ ] Read the folds for `photos.family` and `real.default` at every moment, phone and desktop, against `/tmp/share-audit/full-1`; fix regressions through the fix loop.
- [ ] Add a before/after block per item (P17 … P31) to the audit page under "Being built now", and publish.
- [ ] Once per branch: `npm test`, `npm run build`, `npm run test:integration`.
- [ ] Wait for Cam's "ship it". Nothing merges while he is flying or asleep.
