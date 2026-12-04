# Share Page Restructure, Batch 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild, properly and with tests, the six structural options Cam picked for the public Share link page.

**Architecture:** Each part of the spec (R1 to R6) has a throwaway prototype branch that shows the intended layout behind a `?v=` switch. A task reads its prototype for layout and look, then builds the real thing in the Share page's existing components with no switch, with the dial gating and tests the prototype skipped. Tasks that edit `app/share/[token]/page.tsx` run one after another; the rig task and the Journey page task touch other files and run beside them. `P` means `app/share/[token]`.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before writing page code), React server and client components, TypeScript, CSS modules and Tailwind classes, Motion, vitest with Testing Library, Playwright for the capture rig.

**Spec:** `docs/specs/2026-12-04-share-restructure-batch-2.md` (parts R1 to R6 and "The capture rig"). The polish batch spec `docs/specs/2026-12-04-share-polish-batch-1.md` also binds: its wording and rules stand.

## Global Constraints

- A link's dials are respected exactly. Every new element is gated by the same flags the page already uses for that kind of data; no new database column is selected (`P/page.test.tsx` enforces the select list) unless the task says so. Each task adds, for every new element, a test that it is absent when its dial is off.
- The Home timezone never reaches the browser (name or offset). A Surprise's inside never appears. The Home address never appears.
- Only the Share page changes. A component or helper shared with signed-in screens changes only through an opt-in prop, with the default proven unchanged.
- No `?v=` or `?d=` switch, no prototype-only file, and no prototype script reaches this branch. Read a prototype with `git show <branch>:<path>` or `git diff audit/share-design-2026-12-03...<branch> -- <path>`; never check one out, merge it or cherry-pick from it.
- Polish batch 1's behaviour is kept: tidied place names, "Before", "arriving today / tomorrow", the day divider and "Travelling home" in Right now rows, "Any time", "Check in from …", the long-name type steps, the map frame and small pins, the sidebar highlight, the weather lift.
- Phone means below `lg`; desktop means `lg` and up.
- Tests pin old structure in many places: change the expectation in the same commit; never weaken or delete an assertion without a replacement that checks the new behaviour.
- Run vitest with `TZ=UTC`, quoting bracketed paths; ignore anything under `.claude/worktrees/`. Tiers: inner loop `TZ=UTC npx vitest run <test files>`; task done `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. No `npm test`, no `npm run build` per task.
- No dev server, no database and no capture run in any implementer task except Task 1's own stubbed smoke check. Nothing may request a map picture from Google.
- Code style: zero comments unless the WHY is non-obvious; no docstrings; no defensive checks for impossible cases; no features beyond the task.

## Review Focus

1. A link with every dial off (`bare`), at every stage (before, during at a Stop, during a travel day, after): each new section is absent or degrades as the spec says, and nothing throws. Test in every page-touching task.
2. A trip with one Stop, and a trip on its first day: "Earlier" and "earlier days" rows do not appear with nothing in them; "Lately" is absent on day 1. Tests in Tasks 4 and 6.
3. A travel day with Transport off: the first-screen card and the route still say something true and show today. Tests in Tasks 3 and 6.
4. The Journal with one photo, and with photos on only some Stops: grids and groups render without empty groups. Tests in Tasks 2 and 7.
5. The page's periodic refresh moving the Travellers from one Stop to the next while open: folded and open state follows the new current Stop without losing a Stop the viewer opened by hand. Test in Task 6.

---

### Task 1: The capture rig uses a stand-in map picture

**Files:**
- Create: `scripts/share-audit/map-stub.ts`, `scripts/share-audit/map-stub.test.ts`
- Modify: `scripts/share-audit.ts`

**Interfaces:**
- Produces: `isMapPictureRequest(url: string): boolean` (true for `https://maps.googleapis.com/maps/api/staticmap…`, false for anything else, including the Maps JavaScript API) and `mapStubPng(width: number, height: number): Promise<Buffer>` (a flat map-coloured picture of the requested size with the text "map" small in a corner), in `map-stub.ts`.

- [ ] **Step 1: Failing tests:** `isMapPictureRequest` for a static map URL with a query, the JS API loader URL, a tile URL and an unrelated URL; `mapStubPng(640, 256)` returns a PNG whose metadata is 640×256 (read with sharp).
- [ ] **Step 2: Run** `TZ=UTC npx vitest run scripts/share-audit/map-stub.test.ts`. Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3:** In `scripts/share-audit.ts`, every browser context routes requests matching `isMapPictureRequest` to a stub of the size in the URL's `size=` parameter (times its `scale=` if present) and never lets one reach the network. Add env `SHARE_AUDIT_REAL_MAPS=1` to switch the stub off; the script prints one line saying which it is doing. The resize crawl contexts are covered too. Update the header comment.
- [ ] **Step 4: Smoke check, stubbed only.** Start `npm run dev:audit` (port 3000) with the localhost-rewritten database URLs, run `SHARE_AUDIT_ONLY=real.bare.stop.iphone17-browser SHARE_AUDIT_OUT=/tmp/share-audit/stub-check npm run audit:share`, and read the fold picture: the map frame shows the stand-in, with the page's own chip and "Explore map" button over it. Confirm from the dev server's log or a request listener in the script that no request went to `maps.googleapis.com/maps/api/staticmap`. Stop the server (kill whatever listens on 3000) and clear `audit/clock`.
- [ ] **Step 5:** Task-done tier. Commit: `fix(share-audit): captures use a stand-in map picture and never call Google for one`.

---

### Task 2: Journey page as a contact sheet (R4)

**Files:**
- Modify: `P/journey/page.tsx`, `P/journey/journey-story.tsx` (or replace it), their tests
- Create: components under `P/journey/` as needed (grid, opened photo, closing card), with tests
- Reference: `prototype/share-journey`, files `P/journey/variants/variant-b.tsx`, `shared.tsx`, `journey-variant.tsx`; pictures `/tmp/share-audit/variants/journey/b.*.png`

**Interfaces:**
- Produces: nothing other tasks consume. The Share page's link to the Journey page is changed in Task 4, not here.

- [ ] **Step 1:** Read the prototype's option b and today's Journey page and tests; list in the report what the prototype skipped (tests, dial gating, keyboard, focus return, reduced motion, empty state).
- [ ] **Step 2: Failing tests** for R4, each bullet of the spec: grouping by Stop with the heading's name, dates and count; three columns on a phone and six on desktop (assert the grid classes); newest group and newest photo first during the trip, from the start after it; opening a photo shows caption, author and when, with Previous and Next that stop at the ends; left and right arrow keys move, Escape closes, focus returns to the photo that was opened; the top bar's "Back to the trip" and current Stop during the trip; the closing card after the trip with nights, Stops and countries and the button back; the empty state; one frame per photo; an entry kept off Share links never appears; author names and photos follow the link's Travellers dial as today.
- [ ] **Step 3: Run.** Expected: FAIL. Implement. The opened photo is in-page (no `alert`, no new window); it must work in a sandboxed frame. Expected: PASS.
- [ ] **Step 4: Review Focus test 4** (one photo; photos on only some Stops; a Stop with no photos has no group).
- [ ] **Step 5:** Task-done tier. Commit: `feat(share): the Journey page is a contact sheet grouped by Stop`.

---

### Task 3: First phone screen, one card (R1)

**Files:**
- Modify: `P/page.tsx`, `P/trip-card.tsx`, `P/trip-card.module.css`, `P/right-now-card.tsx`, `P/share-weather.tsx` if needed, `lib/share/trip-card-view.ts` if the view needs new fields, their tests
- Create: a contacts row component and a first-departure helper under `P/` or `lib/share/`, with tests
- Reference: `prototype/share-first-screen`, files `P/variant-hero.tsx`, `P/page.tsx`, `P/right-now-card.tsx`, `P/trip-card.tsx`; pictures `/tmp/share-audit/variants/first-screen/b.*.png` and `compare.*.png`

**Interfaces:**
- Produces: the section keys and order of the page's section list in `P/page.tsx` as later tasks will find them. State in the report the keys after this task and where the phone and desktop orders are declared.
- Produces: `firstDeparture(...)` (name and location chosen by the implementer; report the signature) returning the first real departure per R1's rule, or null.

- [ ] **Step 1:** Read the prototype's option b, today's trip card, Right now card and the page's section and ordering code; write in the report how phone and desktop will share one server render (the page renders both layouts in one DOM today in places: follow that pattern, and do not render Right now's client components twice if it can be avoided; if it cannot, say why).
- [ ] **Step 2: Failing tests** for R1: on a phone during the trip the Right now content is inside the trip card's element, in the order the spec gives, with no "In {place}" headline, no NEXT strip and no photo strip; on desktop the two cards and the photo strip are as before; a travel day keeps the heading and travel rows inside the panel; each panel piece is absent when its dial is off (weather has no dial and stays); the contacts row is closed by default, opens to the numbers, exists only with the contacts dial, at every stage; before the trip the first-departure block shows mode, place and time for a flight after a drive, names the drive when it is the only leg, and is absent without Transport; after the trip the card has no panel.
- [ ] **Step 3: Run.** Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 4: Review Focus tests 1 and 3.**
- [ ] **Step 5:** Task-done tier. Commit: `feat(share): on a phone the trip card and Right now are one card; contacts fold; the first departure is stated before the trip`.

---

### Task 4: Photos second, everywhere (R2)

**Files:**
- Modify: `P/page.tsx`, `P/journal-polaroids.tsx` (empty state, the Journey link), their tests
- Create: `P/lately.tsx` and a pure builder for it under `lib/share/`, with tests
- Reference: `prototype/share-recent`, file `P/recent-variants.tsx` and `P/page.tsx`; pictures `/tmp/share-audit/variants/recent/a.*.png`

**Interfaces:**
- Consumes: Task 3's section keys and order declarations.
- Produces: the recent slot's section key, reported for Tasks 5 and 7.

- [ ] **Step 1: Failing tests** for R2: the section order on phone and on desktop during the trip (first-screen card(s), recent slot, map, route), with the recent slot spanning both columns on desktop; the three contents of the slot by Journal state; "Lately" built from yesterday's day title and at most three plans only with daily plans on, the last finished leg only with Transport on, absent on day 1 and with neither dial; the slot absent before the trip; the Share page's link to the Journey page absent while the Journal is empty.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. "Lately"'s leg line uses the polish batch's place and verb rules (`sharePlaceName`, "arrived"/"landed" as the existing status helper words them). Expected: PASS.
- [ ] **Step 3: Review Focus tests 1 and 2.**
- [ ] **Step 4:** Task-done tier. Commit: `feat(share): photos come second on every screen; links without photos get Lately`.

---

### Task 5: Desktop fills its gaps (R6)

**Files:**
- Modify: `P/page.tsx`, `P/right-now-card.tsx`, `P/share-tally.tsx` (or its use), their tests
- Reference: `prototype/share-after`, the `?d=y` parts of `P/page.tsx`, `P/right-now-card.tsx`, `P/after-variants.tsx`; pictures `/tmp/share-audit/variants/after/y.*.png` and `compare.desktop-gaps.*.png`

**Interfaces:**
- Consumes: Tasks 3 and 4's section keys.

- [ ] **Step 1: Failing tests** for R6: on desktop during the trip the Right now card has a "next" block (next Stop and when; the next Transport only with Transport on) that is present when today's plan list is short or absent and absent from the phone layout; the tally sits under the map where the map is beside the plain route list (daily plans off) and not elsewhere; neither appears before or after the trip.
- [ ] **Step 2: Run.** Expected: FAIL. Implement with layout (the block fills remaining height; no measuring in script). Expected: PASS.
- [ ] **Step 3: Review Focus test 1.**
- [ ] **Step 4:** Task-done tier. Commit: `feat(share): on desktop the Right now card and the map column fill their spare space`.

---

### Task 6: The route starts at today (R3)

**Files:**
- Modify: `P/day-by-day.tsx`, `P/day-by-day-client.tsx`, `P/stop-at-probe.ts` if needed, `P/page.tsx` (only what it passes to Day by day), `P/share-rows.tsx` (dropping the repeated Transport from an open Stop's day list), their tests
- Reference: `prototype/share-route`, option a in `P/day-by-day.tsx`, `P/day-by-day-client.tsx`, `P/page.tsx`; pictures `/tmp/share-audit/variants/route/a.*.png` and `compare.*.png`

**Interfaces:**
- Consumes: the "today" link targets from Task 3's card.

- [ ] **Step 1: Failing tests** for R3: the "Earlier" row lists finished Stops by name, opens to show them and their Transport as today, and is absent when nothing is finished; the current Stop opens at today with its earlier days folded behind one row whose text counts them (absent on its first day); a travel day opens both Stops with today's row labelled between them, with Transport on and with Transport off; a Transport appears once (its card), and an open Stop's day list has no Transport row for it, while the polish batch's rules for a check-in after an arrival still hold; picking a folded Stop from the phone menu and from the desktop sidebar opens "Earlier" (or the Stop) and scrolls to it; the first-screen card's today link lands on today's row; before and after the trip, and with daily plans off, the route is as before this task.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. The scroll-spy from the polish batch keeps working with folded Stops (a folded "Earlier" row is one probe target). Expected: PASS.
- [ ] **Step 3: Review Focus tests 2, 3 and 5.**
- [ ] **Step 4:** Task-done tier. Commit: `feat(share): the route opens at today, folds what is finished, and shows each Transport once`.

---

### Task 7: After the trip, and the promo (R5)

**Files:**
- Modify: `P/page.tsx`, `P/journal-polaroids.tsx`, `P/day-by-day.tsx` (the compact after-trip rows), `P/share-cta.tsx`, `P/share-tally.tsx`, `lib/share/trip-card-view.ts` (the dates line), their tests
- Create: an after-trip photo grid component under `P/`, with tests (share what it can with Task 2's grid; say in the report what was shared)
- Reference: `prototype/share-after`, option b in `P/after-variants.tsx`, `P/page.tsx`, `P/day-by-day.tsx`; pictures `/tmp/share-audit/variants/after/b.*.png` and `compare.after.*.png`

**Interfaces:**
- Consumes: Task 2's grid pieces, Tasks 3 to 6's section keys.

- [ ] **Step 1: Failing tests** for R5: the after-trip order at phone and desktop; every shared photo present, grouped behind a coloured Stop tile, three and six columns; "See the whole journey" present only with photos; the grid absent with no Journal or an empty one; tally beside the map on desktop and stacked on a phone, the map present on a phone; the compact route rows' text ("Rome · 2–7 Jan · 5 nights", once each, no "Done"), each still opening; the dates line; the promo as one line with a link, the same text before, during and after the trip.
- [ ] **Step 2: Run.** Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3: Review Focus tests 1 and 4.**
- [ ] **Step 4:** Task-done tier. Commit: `feat(share): after the trip the page leads with every photo; the promo is one line`.

---

### Task 8: Pictures and gates (main session)

- [ ] With Task 1's stub: `npm run dev:audit`, then `SHARE_AUDIT_OUT=/tmp/share-audit/batch-2 npm run audit:share` under `caffeinate -i`; confirm the run made no map picture request to Google.
- [ ] Read the phone and desktop folds for all five audiences at all seven moments; fix regressions through the fix loop.
- [ ] Before/after per part (R1 to R6) on the audit page, publish.
- [ ] Once per branch: full vitest with `.claude/**` excluded through a config (CLI `--exclude` does not reach the config's projects), `npm run build`, `npm run test:integration`.
- [ ] Final whole-branch review; one fix wave; wait for Cam's word. Nothing merges while he is flying or asleep.
