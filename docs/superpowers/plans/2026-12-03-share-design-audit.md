# Share Page Design Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local rig that photographs the Share link page for five audiences at seven trip moments on two trips, and a contact sheet of those shots ready to publish as the audit page.

**Architecture:** The real Trip is exported once from production to a git-ignored JSON snapshot and imported, unshifted, into the local database twice (a plain copy and a fake-photo copy). Trip moments are reached by moving the clock, not the Trip: a Node preload shim offsets `Date` in the local `next dev` server from a file the rig rewrites, and Playwright's clock pins the browser to the same instant. Capture reuses `scripts/layout-audit`'s profiles, slicing, collector and checks. No app source file changes.

**Tech Stack:** TypeScript, tsx, Prisma, Playwright 1.64 (WebKit + Chromium), sharp, vitest.

**Spec:** `docs/specs/2026-12-03-share-design-audit.md`

## Global Constraints

- Nothing is written to production. The only production contact is Task 1's `--export`, run once by the main session, never by a subagent. Subagents never import `scripts/load-env.ts` in anything they run and never pass `--prod`.
- Cam is the surprised Traveller. No code may select, print, log or store the inside of a Surprise. The export reuses the existing `SURPRISE` / `SURPRISE_STOP_OUTSIDE` filters in `scripts/preview-trip.ts` unchanged.
- No file under `app/`, `components/`, `lib/` or `server/` is modified. The rig lives in `scripts/share-audit/` plus `scripts/share-audit.ts`.
- Everything under `audit/` is git-ignored (snapshot, photos, clock file, manifest). Screenshot output goes outside the repo (`assertOutsideRepo`).
- Every script that writes to a database refuses unless `databaseHost(process.env.DATABASE_URL)` is `localhost`, `127.0.0.1` or `host.docker.internal` (Task 1's `assertLocalDb`).
- The capture rig refuses a non-local base URL (`assertLocalBaseUrl`) and a server that is not `next dev` (`assertNextDev`).
- Run vitest with `TZ=UTC` (as `npm test` does). Verification tiers per `CLAUDE.md`: inner loop `TZ=UTC npx vitest run <file>`; task done `TZ=UTC npx vitest related --run <changed files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. No `npm test`, no `next build` per task.
- Local commands that reach the database from the host need `DATABASE_URL` and `DIRECT_URL` rewritten from `host.docker.internal` to `localhost`.
- The two local Travellers on both audit Trips are the demo users `you@example.com` (owner) and `partner@example.com` (member). Cam's real name, email and numbers appear nowhere.
- Audiences (id, dials in order accommodation / transport / dailyPlans / journal / showTravellers / contacts): `family` 111111, `default` 111000, `following` 000110, `bare` 000000, `plans` 001110.
- Moments, in order: `before`, `first-leg`, `stop`, `changeover`, `transit`, `last-leg`, `after`.

## Review Focus

1. A Surprise Stop is the only candidate for a moment (the `stop` or `changeover` moment lands on it): the rig must pick a non-Surprise Stop, and fall back to the outside-only Stop only when no other exists. Test in Task 3.
2. The export meets a row whose JSON round trip loses type (a `Date`, a `Decimal`, a `null` date): the imported row must equal the exported one. Test in Task 1.
3. The clock file is missing, empty or garbage while the server runs: `Date` must behave as the real clock, never `Invalid Date`. Test in Task 2.
4. A Journal day on which the Trip has no Stop (a gap day): the plan still yields an entry and the setup does not throw. Test in Task 4.
5. A capture fails mid-run (page error, timeout): the run records it as a gap, carries on, and exits non-zero. Test in Task 6.

---

### Task 1: Export a Trip to a snapshot, import it locally unshifted

**Files:**
- Modify: `scripts/preview-trip.ts` (untracked today; this task commits it)
- Create: `scripts/preview-trip.test.ts`
- Modify: `.gitignore` (add `audit/`)

**Interfaces:**
- Produces, exported from `scripts/preview-trip.ts`:
  - `serializeSnapshot(s: SourceSnapshot): string` and `parseSnapshot(json: string): SourceSnapshot` (every `Date` column revived as `Date`; `Prisma.Decimal` columns revived as `Prisma.Decimal`).
  - `assertLocalDb(url: string | undefined): void` (throws unless the host is `localhost`, `127.0.0.1` or `host.docker.internal`).
  - `importSnapshot(opts: { dir: string; name: string; ownerEmail: string }): Promise<{ tripId: string; slug: string }>`: reads `<dir>/snapshot.json`, calls `buildPreviewPlan` with `shiftDays: 0`, writes the Trip (the existing transaction, with no Journal entries and no placeholder tickets), calls `assertLocalDb` first.
- CLI:
  - `--export <dir> --source <tripId> --prod [--photos-from <tripId>]`: read-only. Runs the existing source queries, writes `<dir>/snapshot.json`. With `--photos-from`, also saves that Trip's cover (`coverImageKey`) as `<dir>/photos/preview/cover.<ext>` and each Journal entry's photo as `<dir>/photos/preview/journal-<n>.<ext>` via `getStorage()`; reads only `id`, `photoId`, storage key, mime. Prints counts only, never row content. `--export` without `--prod` is allowed (local source).
  - `--import <dir> --owner-email <email> --name "<name>"`: calls `importSnapshot`. Refused together with `--prod`.
  - Existing flags keep working unchanged.

- [ ] **Step 1: Write the failing tests** in `scripts/preview-trip.test.ts`:
  - `parseSnapshot(serializeSnapshot(s))` deep-equals `s` for a fixture with one Stop, one Transport with `depAt`/`arrAt` as `Date`, one Cost with a Decimal amount, one Surprise Stop outside row, and a Trip whose `endDate` is `null`.
  - `assertLocalDb("postgresql://u:p@host.docker.internal:5432/trip")` and `...@localhost:5432/...` do not throw; `...@ep-x.aws.neon.tech/...` and `undefined` throw.
  - `buildPreviewPlan(parsed, { shiftDays: 0, ... })` keeps every Stop's `arriveDate` equal to the source's.
- [ ] **Step 2: Run** `TZ=UTC npx vitest run scripts/preview-trip.test.ts`. Expected: FAIL (`serializeSnapshot` is not exported).
- [ ] **Step 3: Implement.** Split `main()` into `loadSource(db, tripId)` (the existing queries, returning `SourceSnapshot` plus the skip counts) and the existing write path; add the two modes on top. Find Decimal columns from the Prisma types of the snapshot models rather than a hand list where practical. Add `audit/` to `.gitignore`.
- [ ] **Step 4: Run** the test again. Expected: PASS. Then the task-done tier on the changed files.
- [ ] **Step 5: Verify locally without production:** `npx tsx --conditions=react-server scripts/preview-trip.ts --export audit/selftest --source <id of local "Christmas in Europe 2026">` then `--import audit/selftest --owner-email you@example.com --name "Import selftest"`. Expected: a new Trip with the same Stop count and dates; delete it afterwards through the app or leave it named so. Record the command output in the report.
- [ ] **Step 6: Commit** `scripts/preview-trip.ts`, its test and `.gitignore`: `feat(preview-trip): export a Trip to a snapshot and import it locally unshifted`.

---

### Task 2: A fake clock for the local dev server

**Files:**
- Create: `scripts/share-audit/fake-clock.cjs`
- Create: `scripts/share-audit/fake-clock.test.ts`
- Create: `scripts/share-audit/clock-file.ts`
- Modify: `package.json` (script `dev:audit`)

**Interfaces:**
- `fake-clock.cjs`, loaded with `node --require`: reads the path in `SHARE_AUDIT_CLOCK_FILE`. The file holds one integer, an offset in milliseconds. `Date.now()` and `new Date()` (no arguments) return real time plus the offset; `new Date(x)`, `Date.UTC`, `Date.parse` and `instanceof Date` are untouched. The file is re-read at most once every 200 real milliseconds. Missing, empty or non-integer content means offset 0. With the env var unset the shim does nothing.
- `clock-file.ts`: `writeClock(file: string, fakeNow: Date, realNow?: Date): Promise<void>` (writes `fakeNow - realNow`), `clearClock(file: string): Promise<void>`.
- `package.json`: `"dev:audit": "NODE_OPTIONS='--require ./scripts/share-audit/fake-clock.cjs' SHARE_AUDIT_CLOCK_FILE=audit/clock next dev -p 3100"`.

- [ ] **Step 1: Write the failing tests** (each spawns `node --require <shim> -e "<print>"` with a temp clock file):
  - offset `86400000` → printed `Date.now()` is within 2s of real now + one day, and `new Date().getTime()` agrees.
  - `new Date("2026-12-04T00:00:00Z").toISOString()` is `2026-12-04T00:00:00.000Z` under any offset.
  - `new Date() instanceof Date` is `true`; `Object.prototype.toString.call(new Date())` is `[object Date]`.
  - file missing, empty, and containing `banana` → within 2s of real now, and `new Date().toISOString()` does not throw.
  - the file is rewritten while a child loops for 600ms → a later reading reflects the new offset.
  - env var unset → `Date === ` the original (print `Date.name` and compare `Date.now()` to `performance.timeOrigin + performance.now()` within 2s).
- [ ] **Step 2: Run** `TZ=UTC npx vitest run scripts/share-audit/fake-clock.test.ts`. Expected: FAIL (shim missing).
- [ ] **Step 3: Implement** the shim as a `Date` subclass that keeps the original as its prototype chain, and `clock-file.ts`.
- [ ] **Step 4: Run** the tests. Expected: PASS. Task-done tier.
- [ ] **Step 5: Prove it against the app.** Start `npm run dev:audit` (with the localhost-rewritten database URLs), find the local "Christmas in Europe 2026" Share link token in the database, `writeClock` to 2026-12-20T10:00:00Z, and fetch `/share/<token>`: the trip card pill must read `ON THE ROAD · DAY 17 OF 36` (case as rendered). Then `clearClock` and fetch again: the pill must show the before-the-trip or day-1 state for the real date. Put both pill texts in the report. If the shim does not reach the request handler (worker processes, Turbopack), report BLOCKED with what was observed; do not patch app code.
- [ ] **Step 6: Commit:** `feat(share-audit): a clock offset for the local dev server`.

---

### Task 3: Pick the seven moments from a Trip

**Files:**
- Create: `scripts/share-audit/moments.ts`
- Create: `scripts/share-audit/moments.test.ts`

**Interfaces:**
- Consumes: `SourceSnapshot` from `scripts/preview-trip.ts`.
- Produces:
  ```ts
  export type MomentId = "before" | "first-leg" | "stop" | "changeover" | "transit" | "last-leg" | "after";
  export interface Moment { id: MomentId; label: string; at: Date; why: string }
  export function pickMoments(s: SourceSnapshot): Moment[]
  ```
  Always seven, in the order above. Rules, using `lib/tz` helpers for zone maths:
  - `before`: 5 days before `trip.startDate`, 12:00 in the Home zone.
  - `first-leg`: midpoint of the earliest Transport by `depAt` whose arrival end is the first Stop (the flight, not a drive to the airport).
  - `stop`: 10:00 Stop-local on the second day of the non-Surprise Stop with the most scheduled Items among Stops of 3 nights or more; ties go to the earlier Stop.
  - `changeover`: 08:00 local on the depart date of a non-Surprise Stop whose next Stop is non-Surprise and arrives the same date; the first such pair after the `stop` moment's Stop, else the first in the Trip.
  - `transit`: midpoint of the longest Transport between two Stops (neither end Home).
  - `last-leg`: midpoint of the latest Transport by `depAt` that departs from the last Stop.
  - `after`: 2 days after `trip.endDate`, 12:00 in the Home zone.
  - `why` names what was picked (Stop or leg name and local time), never an Item title.
  - When only Surprise Stops qualify for `stop` or `changeover`, use one and say so in `why`.

- [ ] **Step 1: Write the failing tests** against a hand-built snapshot (Home in `Australia/Brisbane`; Stops A 2 nights, B 4 nights with three Items, C a Surprise 5 nights, D 3 nights; A→B same-day changeover; a drive Home→airport then a flight to A; a flight D→Home):
  - seven moments in order, each `at` a valid `Date`, strictly increasing.
  - `before.at` is `startDate − 5d` at 12:00 Brisbane; `after.at` is `endDate + 2d` at 12:00 Brisbane.
  - `first-leg.at` lies strictly inside the flight to A, not the drive.
  - `stop` picks B (not the longer Surprise C), day 2, 10:00 in B's zone.
  - `changeover.at` is 08:00 in A's zone on A's depart date.
  - `transit` picks the longest Stop-to-Stop leg; `last-leg.at` lies inside D→Home.
  - a snapshot whose only 3-night Stop is the Surprise still returns seven moments and `why` contains "Surprise".
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** `pickMoments`.
- [ ] **Step 4: Run.** Expected: PASS. Task-done tier.
- [ ] **Step 5: Commit:** `feat(share-audit): pick the seven trip moments from a snapshot`.

---

### Task 4: Stock photos and the fake Journal

**Files:**
- Create: `scripts/share-audit/fetch-photos.ts`
- Create: `scripts/share-audit/journal-plan.ts`
- Create: `scripts/share-audit/journal-plan.test.ts`
- Create: `scripts/share-audit/journal-store.ts`

**Interfaces:**
- `fetch-photos.ts` (CLI, `npx tsx scripts/share-audit/fetch-photos.ts`): downloads 40 images from `https://picsum.photos/seed/teepee-<n>/<w>/<h>.jpg` into `audit/photos/stock/photo-<nn>.jpg`, skipping files that exist. Shapes cycle 4:3 landscape (1600×1200), 3:4 portrait (1200×1600), 1:1 (1400×1400), 16:9 (1920×1080), 9:16 (1080×1920). Sends no headers beyond the default; no user or project detail in the request.
- `journal-plan.ts`:
  ```ts
  export interface PlannedEntry { date: string; author: 0 | 1; photo: number; caption: string }
  export function planJournal(o: { startDate: string; endDate: string; photoCount: number; placeFor: (date: string) => string | null }): PlannedEntry[]
  ```
  Deterministic. Days 1 to 3 give exactly 3 entries in total; by `endDate` the total is `min(photoCount, 40)`, spread across the trip with both authors, some days with two entries, some with one, a few with none. Each `photo` index is used once. Captions vary: about a third empty, the rest one to three short lines naming `placeFor(date)` or "On the way" when it returns `null`.
- `journal-store.ts`:
  ```ts
  export async function setJournalUpTo(o: { db: PrismaClient; tripId: string; authorIds: [string, string]; plan: PlannedEntry[]; photoDir: string; upTo: string }): Promise<number>
  ```
  Makes the Trip's Journal exactly the planned entries with `date <= upTo`: deletes entries (and their photo Attachments and stored files) beyond it, creates missing ones (Attachment `targetType: "JOURNAL"`, `targetId: date`, saved through `getStorage()` with `generateKey`), sets each entry's `createdAt` to 20:00 UTC on its date. Calls `assertLocalDb` first. Returns the entry count.

- [ ] **Step 1: Write the failing tests** for `planJournal` with a 36-day trip and `photoCount: 43`:
  - entries with `date <= start+2` number exactly 3; total is 40; `photo` values are unique and within `0..42`.
  - both authors appear; no (date, author) pair repeats; every date is within the trip.
  - at least one day has two entries and at least one has none.
  - a `placeFor` that returns `null` for one date still yields entries, and that date's non-empty captions say "On the way".
  - the same input twice gives the same output.
  - `photoCount: 5` gives 5 entries, 3 of them in the first three days.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `planJournal`, `fetch-photos.ts` and `setJournalUpTo`.
- [ ] **Step 4: Run.** Expected: PASS. Task-done tier.
- [ ] **Step 5: Run the fetch** and report the 40 files with their pixel sizes (`sharp(...).metadata()`), confirming a mix of portrait and landscape. If the host cannot be reached, report BLOCKED with the error; do not substitute generated blocks.
- [ ] **Step 6: Commit:** `feat(share-audit): stock photos and a planned fake Journal`.

---

### Task 5: Set up the two audit Trips and their ten Share links

**Files:**
- Create: `scripts/share-audit/audiences.ts`
- Create: `scripts/share-audit/audiences.test.ts`
- Create: `scripts/share-audit/setup.ts`

**Interfaces:**
- Consumes: `importSnapshot`, `parseSnapshot`, `assertLocalDb`, `placeFor` (Task 1 / existing); `pickMoments` (Task 3); `planJournal` (Task 4).
- `audiences.ts`:
  ```ts
  export type AudienceId = "family" | "default" | "following" | "bare" | "plans";
  export interface Audience { id: AudienceId; label: string; dials: { includeAccommodation: boolean; includeTransport: boolean; includeDailyPlans: boolean; includeJournal: boolean; showTravellers: boolean; includeContacts: boolean } }
  export const AUDIENCES: Audience[]   // the five rows in Global Constraints, in that order
  ```
- `setup.ts` (CLI, `npx tsx --conditions=react-server scripts/share-audit/setup.ts --dir audit`): idempotent. Removes any Trip named `Audit · real` or `Audit · photos` (with stored files), then:
  1. imports the snapshot twice under those two names, owner `you@example.com`, adds `partner@example.com` as a member;
  2. gives both demo users a mobile and a travel number that are obviously invented (`+61 400 000 001` style) so the Contacts dial has something to show;
  3. on `Audit · photos` only: sets the cover from `audit/photos/preview/cover.*` (the fields the app's own cover upload sets, including `coverAspect` and the small copy via `scripts/lib/cover-small-image.ts`);
  4. creates five Share links per Trip, labelled with the audience label, token `audit-<real|photos>-<audienceId>`;
  5. writes `audit/manifest.json`:
  ```ts
  export interface AuditManifest {
    trips: { key: "real" | "photos"; tripId: string; name: string; links: { audience: AudienceId; token: string; path: string; journeyPath: string }[] }[];
    moments: { id: MomentId; label: string; at: string; why: string }[];
    journal: { tripId: string; authorIds: [string, string]; plan: PlannedEntry[]; photoFiles: string[] };
  }
  ```
  `photoFiles` is `audit/photos/preview/journal-*` first, then `audit/photos/stock/*`, so the first three planned entries use the preview Trip's photos. `path` comes from `sharePath`.

- [ ] **Step 1: Write the failing test:** `AUDIENCES` has the five ids in order with exactly the dial values in Global Constraints, and no audience has `includeContacts` on with `showTravellers` off.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `audiences.ts` and `setup.ts`.
- [ ] **Step 4: Run.** Expected: PASS. Task-done tier.
- [ ] **Step 5: Run the setup** against the local database using the selftest snapshot from Task 1 if the production snapshot is not there yet (`--dir audit/selftest`), run it a second time to prove it is idempotent, and open one `path` from the manifest on `npm run dev:audit` to confirm it renders. Report the manifest's trip names, link count (10) and the seven `why` lines.
- [ ] **Step 6: Commit:** `feat(share-audit): two audit Trips, five audiences each`.

---

### Task 6: The capture rig

**Files:**
- Create: `scripts/share-audit/matrix.ts`
- Create: `scripts/share-audit/matrix.test.ts`
- Create: `scripts/share-audit.ts`
- Modify: `package.json` (script `"audit:share": "tsx --conditions=react-server scripts/share-audit.ts"`)

**Interfaces:**
- Consumes: `AuditManifest` (Task 5); `writeClock`, `clearClock` (Task 2); `setJournalUpTo` (Task 4); from `scripts/layout-audit`: `profileFor`, `assertLocalBaseUrl`, `resolveOutDir`/`assertOutsideRepo`, `captureSlices`, `COLLECTOR_SCRIPT`, `classify`, `assertNextDev`, `NEXT_DEV_OVERLAY_SELECTOR`, `crawlRoute`; from `scripts/lib/audit-browser`: `resolvePlaywright`, `gotoSettled`, `settle`.
- `matrix.ts`:
  ```ts
  export interface Shot { id: string; trip: "real" | "photos"; audience: AudienceId; moment: MomentId; device: string; theme: "light" | "dark"; page: "share" | "journey"; set: "main" | "extra" | "journey" }
  export function buildMatrix(): Shot[]
  export const EXTRA_DEVICES: DeviceProfile[]   // { id: "iphone-se", 375×667 WebKit phone }, and the existing "768"
  ```
  - `main`: 2 trips × 5 audiences × 7 moments × devices `iphone17-browser` and `1440`, light = 140.
  - `extra`: trip `photos`, audience `family`, moments `before`/`stop`/`after`, on `iphone-se` light, `768` light, and `iphone17-browser` + `1440` dark = 12.
  - `journey`: both trips, audience `family`, moments `stop` and `after`, `iphone17-browser` and `1440`, light = 8.
  - `id` is `<trip>.<audience>.<moment>.<device>.<theme>[.journey]`, unique.
- `scripts/share-audit.ts` (`npm run audit:share`), env `BASE_URL` (default `http://localhost:3100`), `SHARE_AUDIT_OUT` (default `/tmp/share-audit/<timestamp>`), `SHARE_AUDIT_ONLY` (substring filter on shot ids), `SHARE_AUDIT_CLOCK_FILE` (default `audit/clock`):
  1. guards: local base URL, out dir outside the repo, local database, `next dev` on first load.
  2. groups shots by moment. For each moment: `writeClock(file, at)`, wait 400ms, `setJournalUpTo` on the photos Trip with `upTo` = the moment's date in the Trip's Home zone (`before` → the day before the start, so zero entries).
  3. for each shot: a browser context with the profile, `colorScheme` from the theme, phones at `deviceScaleFactor: 2`; `page.clock.install({ time: at })` before navigation so client clocks agree; `gotoSettled`; confirm the server took the clock by reading the trip card pill once per moment and recording it; `captureSlices`; run the collector and `classify`.
  4. one resize drag (`crawlRoute`) per audience on trip `photos` at moment `stop`.
  5. writes `<out>/run.json`: `{ shots: (Shot & { files: string[]; fold: string; pill: string | null; findings: AutoFinding[] })[]; gaps: { id: string; error: string }[]; resize: ResizeRouteResult[]; moments }`. A failed shot becomes a gap; the run continues and exits 1 if any gap exists. Always `clearClock` at the end, including on failure.

- [ ] **Step 1: Write the failing tests** for `buildMatrix`: 160 shots; 140 `main`, 12 `extra`, 8 `journey`; ids unique; every `main` combination of trip × audience × moment appears on exactly the two devices; every `extra` shot is trip `photos`. And for the run loop, extracted as `runShots(shots, shoot)` taking an injected `shoot(shot)`: when `shoot` throws for one id the result has that id in `gaps`, the rest in `shots`, and `exitCode` 1; with no throws `exitCode` 0.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `matrix.ts` and `scripts/share-audit.ts`.
- [ ] **Step 4: Run.** Expected: PASS. Task-done tier.
- [ ] **Step 5: Smoke run** against `npm run dev:audit` with the Task 5 selftest setup: `SHARE_AUDIT_ONLY=photos.family npm run audit:share`. Expected: 14 main shots plus the extras and journey shots for that audience, no gaps, and seven different pill texts across the seven moments in `run.json`. Read two of the fold images (`before` and `stop`, phone) and confirm they show the right state and real photos in the fan. Report the pill texts and any gap.
- [ ] **Step 6: Commit:** `feat(share-audit): capture the Share page across audiences and moments`.

---

### Task 7: The contact sheet

**Files:**
- Create: `scripts/share-audit/sheet.ts`
- Create: `scripts/share-audit/sheet.test.ts`

**Interfaces:**
- Consumes: `<out>/run.json` (Task 6), `AUDIENCES`.
- `sheet.ts` (CLI, `npx tsx scripts/share-audit/sheet.ts --run <out> [--findings <file.json>]`), writes `<out>/sheet/`:
  - `img/<shot id>-fold.webp` and `img/<shot id>-full.webp`: the slices stitched top to bottom with sharp, phones scaled to 600px wide, desktops to 1200px, WebP quality 62. Total under 60 MB; if over, lower quality in steps of 6 to a floor of 44 and say so on stdout.
  - `index.html`: one self-contained page (inline CSS, no external requests, images by relative path, `loading="lazy"`). Structure: title and date; the four-point judging order from the spec; a "Ranked findings" list; then one section per audience (label and its six dials), inside it one block per moment (label, the `why` line, the pill text), inside it a row of four numbered cells: real phone, photos phone, real desktop, photos desktop. Each cell shows the fold image and links to the full image; automatic findings for that shot are listed under it. Extras and journey shots follow in their own sections; the resize results are a table at the end.
  - Numbering: shots are numbered 1..n in page order; exported as `numberShots(shots: Shot[]): Map<string, number>`.
  - `--findings` takes `{ ranked: { rank: number; title: string; kind: "order" | "polish" | "structure"; shots: number[]; detail: string }[]; byShot: Record<string, string[]> }` and renders `ranked` at the top (each linking to its shots) and `byShot[n]` beside shot n. Without it the ranked list reads "Not reviewed yet".
  - All text is HTML-escaped.
  - `export function renderSheet(run: RunFile, findings: FindingsFile | null): string`.

- [ ] **Step 1: Write the failing tests** for `renderSheet` and `numberShots` with a two-audience, two-moment fixture:
  - numbering follows audience order, then moment order, then real phone, photos phone, real desktop, photos desktop.
  - the HTML contains each audience label once as a heading and each shot's number.
  - a finding title containing `<script>` appears escaped.
  - with findings, the ranked item links to `#shot-<n>` for each of its shots; without, the page says "Not reviewed yet".
  - a moment with a gap shows "not captured" in that cell instead of an image.
  - the HTML contains no `http://` or `https://` URL.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS. Task-done tier.
- [ ] **Step 5: Build a sheet** from Task 6's smoke run, open `index.html` in Playwright at 402px and 1440px wide, and confirm images load and the page has no sideways scroll. Report the sheet's total size.
- [ ] **Step 6: Commit:** `feat(share-audit): a numbered contact sheet of the captures`.

---

### Task 8: Run the audit (main session, not a subagent)

Not a build task. The main session does these in order after Tasks 1 to 7 pass review.

- [ ] **Step 1:** Production export, once: `npx tsx --conditions=react-server scripts/preview-trip.ts --export audit --source cmtw8sgpw0001osqh3i54rx1o --photos-from cxoa099w69kiro5swwjldjfwl --prod`. Check the output is counts only.
- [ ] **Step 2:** `npx tsx scripts/share-audit/fetch-photos.ts` (if Task 4 has not already), then `setup.ts --dir audit`.
- [ ] **Step 3:** `npm run dev:audit`, then `npm run audit:share`. Re-run gaps with `SHARE_AUDIT_ONLY`.
- [ ] **Step 4:** Critique. Dispatch one reviewer per audience with the spec's judging order and that audience's shots (fold first, then full), each returning findings keyed by shot number; the main session reads the folds for `family` itself, merges, ranks, and writes `findings.json`.
- [ ] **Step 5:** `sheet.ts --run <out> --findings findings.json`; read the artifact `guide` (pages topic), publish the sheet directory with `publish_files`, private.
- [ ] **Step 6:** Once per branch: `npm test`, `npm run build`, `npm run test:integration`. Report to Cam with the link and the top findings.
