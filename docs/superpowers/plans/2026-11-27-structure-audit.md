# Structure Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ranked structural critique of TEEPEE in `docs/audits/2026-11-27-structure-audit.md` and a private Design canvas with first-pass redesigns of three screens and the overlay family.

**Architecture:** Evidence is gathered outside the repo in `AUDIT_DIR`: screenshots from the existing layout harness run against a scratch copy of production, plus usage figures, known pain and a code inventory of every overlay. One task reads all of it and writes the critique and a machine-readable canvas brief; later tasks build the canvas from that brief, one page each.

**Tech Stack:** Docker (`postgres:18`), `pg_dump`/`pg_restore` 18 (on PATH), Next dev server, the Playwright layout harness (`scripts/layout-audit.ts`), the Artifact tool's Design canvas type.

**Spec:** `docs/specs/2026-11-27-structure-audit.md`

## Global Constraints

- `AUDIT_DIR=/Users/cameronwilliams/teepee-audit/2026-11-27`. Everything that is not the two committed docs lives there. Nothing from it is copied into the repo.
- Scratch database: container `teepee-audit-db`, image `postgres:18`, host port `5433`, URL `postgresql://trip:trip@localhost:5433/trip_audit?schema=public` (called `SCRATCH_URL` below).
- Production is touched exactly twice, both read-only: one `pg_dump` (Task 1) and one `npm run usage:report` (Task 3). Never print a production URL or secret. Never run `feedback:resolve`, `feedback:accept`, `feedback:pull`, a seed, or `prisma migrate` against anything but `SCRATCH_URL`.
- The dev database (`travelplanner-db-1`) is never written to, reseeded or migrated.
- The dev server is always `next dev` on port 3000 (maps only load there), never `next start`. Never call a cron or job route on it. Never run the harness's `action` set.
- The committed audit doc contains no real booking references, amounts, addresses, phone numbers or people's names. Refer to things by kind ("a hotel Stop", "a flight with a layover").
- No app code changes. Harness code changes only if a whole set cannot run; then the CLAUDE.md task-done tier applies (`npx vitest related --run <files>`, `npx tsc --noEmit`, `npx eslint <files>`).
- Commit only the files a task names, by path. Never push.
- Domain words follow `CONTEXT.md` (Stop, Transport, thing to do, Traveller, Flag, Cost, Wishlist).

## Review Focus

- **The server reads the wrong database.** A reviewer expects proof, before any capture, that port 3000 serves the scratch copy: Task 2 records the `DATABASE_URL` host and port the server was started with and that `/trips` lists "Christmas in Europe 2026".
- **Real details leak into the repo.** Task 4 greps the audit doc for digits-heavy tokens, currency amounts and the Travellers' names before committing.
- **A blank picture is read as an empty screen.** Pictures live in R2 and may not load locally. Task 2 lists captures with failed image requests; Task 4 does not raise findings about them.
- **An overlay capture shows the wrong thing.** Recipes were written for the demo trip. Task 2 looks at every overlay capture and marks any that did not open the named overlay as a gap.
- **A finding has no evidence.** Every finding in Task 4 cites a capture file or a `file:line`; the reviewer rejects one that cites neither.

---

### Task 1: Scratch copy of production

**Files:**
- Create: `$AUDIT_DIR/start-server.sh`, `$AUDIT_DIR/README.md`

**Interfaces:**
- Produces: container `teepee-audit-db` serving `SCRATCH_URL`; `$AUDIT_DIR/start-server.sh` (starts `next dev -p 3000` from the repo with `DATABASE_URL` and `DIRECT_URL` both set to `SCRATCH_URL`); `$AUDIT_DIR/README.md` naming the trip's slug, id, date range, and the email of the Traveller to sign in as (Cam's account: the trip's owner).

- [ ] **Step 1:** `mkdir -p "$AUDIT_DIR"`; confirm ports 3000 and 5433 are free.
- [ ] **Step 2:** `docker run -d --name teepee-audit-db -e POSTGRES_USER=trip -e POSTGRES_PASSWORD=trip -e POSTGRES_DB=trip_audit -p 5433:5432 postgres:18`; wait for `pg_isready -h localhost -p 5433`.
- [ ] **Step 3:** Dump production without echoing the URL: read `DIRECT_URL` from `.env.production.local` into a shell variable in the same command and run `pg_dump --format=custom --no-owner --no-acl -f "$AUDIT_DIR/prod.dump" "$URL"`. Expected: exit 0, a non-empty file. One attempt; if it fails with P1001-style unreachable, wait 20s and retry once (Neon idle-suspend).
- [ ] **Step 4:** `pg_restore --no-owner --no-acl -d "postgresql://trip:trip@localhost:5433/trip_audit" "$AUDIT_DIR/prod.dump"`. Expected: exit 0 (warnings about extensions or roles are recorded in the README, not fixed).
- [ ] **Step 5:** With `DATABASE_URL` and `DIRECT_URL` set to `SCRATCH_URL`, run `npx prisma migrate status`. Expected: up to date. If migrations are pending, run `npx prisma migrate deploy` against `SCRATCH_URL` only.
- [ ] **Step 6:** Query the scratch database for the Trip named "Christmas in Europe 2026": slug, id, start and end dates, its Stops' date ranges, and its owner's email. Write them to `$AUDIT_DIR/README.md`.
- [ ] **Step 7:** Write `start-server.sh` and `chmod +x` it. Delete `$AUDIT_DIR/prod.dump`.
- [ ] **Step 8:** Verify: `psql "$SCRATCH"` row counts for `Trip`, `Stop`, `Item`, `Transport`, `Cost` are all above zero, and the dump file is gone.

### Task 2: Screenshots

**Files:**
- Create: `$AUDIT_DIR/shots/` (real trip), `$AUDIT_DIR/shots-phase/` (demo phases), `$AUDIT_DIR/captures.md`

**Interfaces:**
- Consumes: Task 1's `start-server.sh` and `README.md`.
- Produces: `$AUDIT_DIR/shots/manifest.json`, `$AUDIT_DIR/shots-phase/manifest.json`, and `$AUDIT_DIR/captures.md`: one row per capture with `id | route or overlay | profile | file paths | status (ok, gap, wrong-overlay, blank-pictures) | note`.

Read the header comment of `scripts/layout-audit.ts` (lines 1–200) first; it documents every setting and trap.

- [ ] **Step 1:** Start the server with `start-server.sh` in the background; record in `captures.md` the database host and port it was started with. Sign in as the email from the README: `POST http://localhost:3000/api/auth/dev-login` with `{"email": …}` from a Playwright request context and save its `storageState` to `$AUDIT_DIR/auth.json`. Load `/trips` with it and confirm "Christmas in Europe 2026" is listed. Stop if it is not.
- [ ] **Step 2:** Pick `LAYOUT_AUDIT_DAY` (a mid-trip day with several things to do and a Transport) and `LAYOUT_AUDIT_CHECKIN_DAY` (a day with an Accommodation check-in) from the scratch database.
- [ ] **Step 3:** Run:

```bash
BASE_URL=http://localhost:3000 \
LAYOUT_AUDIT_OUT="$AUDIT_DIR/shots" \
LAYOUT_AUDIT_AUTH_STATE="$AUDIT_DIR/auth.json" \
LAYOUT_AUDIT_SETS=deep,overlay \
LAYOUT_AUDIT_DEEP_TRIP="Christmas in Europe 2026" \
LAYOUT_AUDIT_DAY=<day> LAYOUT_AUDIT_CHECKIN_DAY=<checkin> \
LAYOUT_AUDIT_ONLY="/iphone17-pwa-light,/1440-light" \
npm run audit:layout
```

Expected: a manifest with captures for every route in `ROUTES` (`scripts/layout-audit/config.ts:156`) on both profiles and the overlay recipes. A non-zero exit from findings is fine; a run that captured nothing is not.
- [ ] **Step 4:** Re-run failures once with `LAYOUT_AUDIT_ONLY` narrowed to their ids (the run merges). Anything still failing is a gap.
- [ ] **Step 5:** Stop the server. Start plain `npm run dev` on port 3000 against the dev database (see the memory note: `.env` names `host.docker.internal`; override `DATABASE_URL` and `DIRECT_URL` to the same credentials on `localhost:5432`). Run the harness with `LAYOUT_AUDIT_SETS=phase`, `LAYOUT_AUDIT_OUT="$AUDIT_DIR/shots-phase"`, `LAYOUT_AUDIT_AUTH_STATE="$AUDIT_DIR/auth-dev.json"`, the same `LAYOUT_AUDIT_ONLY`. A phase trip that has drifted or is missing is recorded as a gap; the dev database is not reseeded. Stop the server.
- [ ] **Step 6:** Look at every overlay capture and one capture per route. Write `captures.md`, marking `wrong-overlay` where the picture is not the named overlay and `blank-pictures` where images failed to load.
- [ ] **Step 7:** Verify: `captures.md` has a row for every id in both manifests, and a count line: ok / gap / wrong-overlay / blank-pictures.

### Task 3: Usage, known pain and feature delta

Runs alongside Task 2 (no shared files).

**Files:**
- Create: `$AUDIT_DIR/usage.txt`, `$AUDIT_DIR/known-pain.md`, `$AUDIT_DIR/feature-delta.md`

**Interfaces:**
- Produces: `usage.txt` (the report as printed); `known-pain.md` (rows: `source | screen | complaint | still open? (yes/no/unknown, with the commit or file that settles it)`); `feature-delta.md` (rows: `date | feature | screens and overlays it landed on`).

- [ ] **Step 1:** `npm run usage:report -- christmas-in-europe-2026 --tz Australia/Brisbane > "$AUDIT_DIR/usage.txt"`. One run. Expected: screen-open and action counts.
- [ ] **Step 2:** `known-pain.md`: the three open notes in `docs/feedback/inbox.md` (with ids), then every item in `docs/audits/2026-11-20-polish-audit.md`, `2026-11-20-polish-decisions.md` and `2026-11-23-consistency-sweep.md` that was deferred, declined or left open. Check each against the code or `git log` before calling it still open.
- [ ] **Step 3:** `feature-delta.md` from `git log --merges --since=2026-10-09 --format='%ad %s' --date=short`: one row per user-visible feature, naming the route (`app/(app)/…`) and component files it touched (`git show --stat <merge>`).
- [ ] **Step 4:** Verify: every merge since 2026-10-09 is either a row or listed under "not user-visible".

### Task 4: Overlay inventory

Runs alongside Tasks 2 and 3.

**Files:**
- Create: `$AUDIT_DIR/overlay-inventory.json`

**Interfaces:**
- Produces: an array of `{ id, file, line, title, primitive, job, phoneForm, desktopForm, trigger, openedFrom, harnessId }` where `primitive` is one of `Dialog | FormDialog | ConfirmDialog | Sheet | Popover | other`, `job` is one of `read | edit | confirm | menu | explain`, `phoneForm` and `desktopForm` are one of `bottom-sheet | full-sheet | centred-dialog | popover | side-panel | menu`, `openedFrom` is the screen label, and `harnessId` is the matching id in `scripts/layout-audit/overlays.ts` or `null`.

- [ ] **Step 1:** Read the five primitives in `components/ui/` (`dialog.tsx`, `form-dialog.tsx`, `confirm-dialog.tsx`, `sheet.tsx`, `sheet-depth.tsx`, `popover.tsx`) and note how each renders on a phone and on a desktop.
- [ ] **Step 2:** `grep -rnE "<(Dialog|FormDialog|ConfirmDialog|Sheet|Popover)\b" components app --include='*.tsx'` (skip tests). One inventory entry per distinct overlay a Traveller can open (a wrapper used in six places is one entry with six `openedFrom` values, written as separate entries only when their content differs). Include dropdown menus and any hand-rolled overlay that uses none of the five.
- [ ] **Step 3:** Fill `harnessId` from `overlays.ts`.
- [ ] **Step 4:** Verify: every file the grep lists is accounted for by an entry or by a line in a `skipped` array with a reason; the JSON parses.

### Task 5: The critique

**Files:**
- Create: `docs/audits/2026-11-27-structure-audit.md`, `$AUDIT_DIR/canvas-brief.json`

**Interfaces:**
- Consumes: everything Tasks 2–4 produced, plus `DESIGN-BRIEF.md` Part C for what each screen must keep.
- Produces: the audit doc, and `canvas-brief.json`:

```json
{
  "pages": [
    {
      "id": "wishlist",
      "kind": "screen",
      "title": "Wishlist",
      "nowShots": { "phone": ["<abs path>"], "desktop": ["<abs path>"] },
      "findings": [{ "id": "S-07", "text": "…" }],
      "mustKeep": ["…"],
      "direction": "one paragraph: what the redesign should try"
    }
  ],
  "overlayFamily": {
    "groups": [{ "job": "read", "shots": ["<abs path>"], "notes": "…" }],
    "rule": [{ "job": "read", "phone": "bottom-sheet", "desktop": "side-panel", "why": "…" }]
  }
}
```

`pages` has exactly three entries: `wishlist` first, then the two highest-ranked screens that are not Wishlist.

- [ ] **Step 1:** Read `captures.md`, then every capture marked `ok` (all slices of each page, both profiles). Read `usage.txt`, `known-pain.md`, `feature-delta.md`, `overlay-inventory.json`.
- [ ] **Step 2:** Write the audit doc with these sections, in this order:
  1. **Summary**: the ten highest-ranked findings, one line each.
  2. **How this was judged**: the lens, the evidence, the gaps (from `captures.md`), in under 200 words.
  3. **Screens**: one subsection per route, each a table `id | finding | kind (crowded / buried / duplicated / inconsistent) | phone | desktop | evidence | rank`. Rank is `1` (gets in the way while travelling), `2` (gets in the way while planning), `3` (untidy). Usage breaks ties and is cited when it does.
  4. **Overlays**: the inventory as a table grouped by job; the inconsistencies (same job, different primitive or behaviour); the read-only overlays in depth; the proposed rule, one row per job.
  5. **Known pain carried in**: each still-open row of `known-pain.md` mapped to a finding id or marked "not structural".
  6. **Ranked list**: every rank 1 and 2 finding in order, as the to-do list.
  7. **What goes on the canvas**: the three screens and why those.
- [ ] **Step 3:** Write `canvas-brief.json`. `mustKeep` comes from `DESIGN-BRIEF.md` Part C checked against the capture, not from memory.
- [ ] **Step 4:** Privacy check on the doc: grep for currency symbols followed by digits, tokens of six or more letters-and-digits mixed, `@`, and the Travellers' first names (from the scratch database). Rewrite any hit.
- [ ] **Step 5:** Verify: every finding row has a capture filename or `file:line` in `evidence`; `canvas-brief.json` parses and every path in it exists.
- [ ] **Step 6:** Commit:

```bash
git add docs/audits/2026-11-27-structure-audit.md
git commit -m "docs(audit): structure audit after the October and November features"
```

### Task 6: Canvas with the Now boards

**Files:**
- Create: `$AUDIT_DIR/canvas/project/canvas.json` and the Now artboards under `$AUDIT_DIR/canvas/project/`; `$AUDIT_DIR/canvas-url.txt`

**Interfaces:**
- Consumes: `canvas-brief.json`; the TEEPEE design system at `https://claude.ai/artifact/TNpfazHznqmsHFr6Qz1iCy`.
- Produces: a private Design canvas titled "TEEPEE structure audit, Nov 2026" whose URL is in `canvas-url.txt`; four pages with ids `wishlist`, `screen-2`, `screen-3`, `overlays`; the design system installed under `project/ds/teepee/`; on each screen page a phone Now board and a desktop Now board (the uploaded screenshots) at the left, one sticky note per finding beneath them, and the area to the right of x = 2200 left empty for the redesign.

Follow the Design type's own instructions (returned when the canvas is created) for file shapes, asset upload and the design-system install; they override anything here about mechanics. Do not verify by rendering.

- [ ] **Step 1:** Create the canvas from the Design type (`https://claude.ai/artifact/QKN21svewxgyPb6SYRqWnd`) with the title above. Save the URL.
- [ ] **Step 2:** Read the design system's README and tokens and install it as the instructions say.
- [ ] **Step 3:** Upload each `nowShots` file as an asset. For a page captured in slices, upload the slices and stack them in one tall artboard.
- [ ] **Step 4:** Write `canvas.json` with the four pages and the Now artboards, then the artboard files, then the notes. On `overlays`, lay the `overlayFamily.groups` shots out as a contact sheet: one row per job, a `title1` note naming each row.
- [ ] **Step 5:** Verify by reading `project/canvas.json` back once: four pages, every board's file exists, no board overlaps another on its page.

### Tasks 7, 8, 9: One screen redesign each

Run in order (they share `canvas.json`). Task 7 is `wishlist`, Task 8 `screen-2`, Task 9 `screen-3`.

**Files:**
- Create: `$AUDIT_DIR/canvas/project/<page-id>-phone.dc.html`, `<page-id>-desktop.dc.html`
- Modify: `$AUDIT_DIR/canvas/project/canvas.json` (this page's boards only)

**Interfaces:**
- Consumes: the page's entry in `canvas-brief.json`; the canvas URL; the installed design system.
- Produces: a phone artboard (390×844 frame, taller if the screen scrolls) and a desktop artboard (1440 wide) to the right of the Now boards, plus one sticky note listing which finding ids the redesign answers and what it deliberately leaves alone.

- [ ] **Step 1:** Read the page's Now captures, its findings, `mustKeep` and `direction`. Read the design system's component notes for every component the screen shows.
- [ ] **Step 2:** Draw the phone redesign. Everything in `mustKeep` is present; each finding is either answered or named in the note as left alone. Use the design system's real components and tokens; placeholder content is plausible but invented (no real bookings or names).
- [ ] **Step 3:** Draw the desktop redesign to the same rules.
- [ ] **Step 4:** Re-read the live `canvas.json`, add this page's boards and note without moving anyone else's, publish.
- [ ] **Step 5:** Verify: each `mustKeep` item can be pointed at in both artboards' markup; each finding id appears in the note.

### Task 10: The overlay family page

**Files:**
- Create: `$AUDIT_DIR/canvas/project/overlay-rule.dc.html`, one `overlay-<job>.dc.html` per job
- Modify: `$AUDIT_DIR/canvas/project/canvas.json` (`overlays` page only)

**Interfaces:**
- Consumes: `canvas-brief.json` `overlayFamily`, the audit doc's Overlays section, the canvas URL.
- Produces: beside the contact sheet, one artboard stating the rule as a table (job, phone form, desktop form, why), and for each of the five jobs one example drawn to the rule at phone and desktop size, using a real overlay from the inventory as the subject (the read job uses a thing to do's detail).

- [ ] **Step 1:** Draw the rule board.
- [ ] **Step 2:** Draw the five example boards, one file each, publishing after each.
- [ ] **Step 3:** Verify: five jobs, each with a phone and a desktop example; the rule board's rows match `overlayFamily.rule` exactly.

### Task 11: Clean up and close

**Files:**
- Modify: `docs/audits/2026-11-27-structure-audit.md` (add the canvas link under "What goes on the canvas")

- [ ] **Step 1:** Stop anything listening on port 3000 that this work started. `docker rm -f teepee-audit-db`. Delete `$AUDIT_DIR/auth.json`, `$AUDIT_DIR/auth-dev.json` and `prod.dump` if present. Keep the screenshots.
- [ ] **Step 2:** Add the canvas URL to the audit doc; commit that file.
- [ ] **Step 3:** `git status --short` shows nothing from this work outside the two docs, the spec and this plan. If no harness code changed, the branch tier (`npm test`, `npm run build`) is skipped and the report says so; if it did, run it.
- [ ] **Step 4:** Report: the doc path, the canvas link, the gaps, and what Cam does next.
