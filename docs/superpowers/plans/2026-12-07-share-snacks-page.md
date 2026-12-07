# Share link: recent Snacks and a Snacks page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The share page's Snack scoreboard shows the newest Snacks during the trip (highlights after it), and "See all" goes to a new `/share/[token]/snacks` page instead of a bottom sheet.

**Architecture:** Pull the tile model + tile component out of `snack-scoreboard.tsx` into `snack-tiles.tsx` so both the share-page section and the new page use them. Promote the sheet's filter + rows into a client `SnackBoard` on the new route `app/share/[token]/snacks/`, add a Newest|Best toggle there, then rewire the section to links and delete the sheet.

**Tech Stack:** Next.js (App Router, see `node_modules/next/dist/docs/`), React, Tailwind, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-07-share-snacks-page.md`

## Global Constraints

- Copy, exact: section/page title `Snack scoreboard`; pill `{n} tried`; link `See all {n}`; pending chip `Verdicts pending`; back link `Back to the trip`; sort toggle labels `Newest` / `Best`; filter group `All` + existing chips `{label} ({count})`.
- Recent tiles: **4** newest by `createdAt` (`sortSnacks(snacks, "newest")`).
- Row anchors: `id="snack-<snackId>"`. Deep link: `/share/${token}/snacks#snack-${id}`.
- New page gate: same as `/journey` — `notFound()` unless link found, `includeJournal`, and trip has `startDate`+`endDate`.
- No new Share-link switch; Verdict hiding rules unchanged (data already comes hidden-correct from `loadShareSnacks`).
- Verification tiers from CLAUDE.md: inner loop `TZ=UTC npx vitest run --config .vitest.gates.config.ts <files>`; task done `npx vitest related --run <changed src>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- Tests: plain vitest picks up stale `.claude/worktrees` copies — always use `--config .vitest.gates.config.ts` (untracked file; leave it).
- Zero comments unless the why is non-obvious. No features beyond the spec.

## Review Focus

1. **Highlight tapped while a Stop filter hides its row** (new page) → filter resets to All so the row exists and scrolls into view. Test in Task 2.
2. **Sticky top bar covers the anchored row** after hash scroll → rows carry `scroll-mt-20` (bar is `h-16`). Asserted in Task 2.
3. **After the trip with fewer than 3 qualifying Snacks** → section falls back to 4 newest rather than showing no tiles. Test in Task 4.
4. **Fewer than 4 Snacks during the trip** → shows however many exist (1–3), no empty slots. Test in Task 1.
5. **Newest Snack with Verdicts still hidden** → recent tile shows `Verdicts pending`, never a partial score. Test in Task 1.

---

### Task 1: Shared tile model and tile component

**Files:**
- Create: `app/share/[token]/snack-tiles.tsx`
- Test: `app/share/[token]/snack-tiles.test.tsx`

**Interfaces:**
- Produces:
  - `placeLine(s: SnackView): string` — moved verbatim from `snack-scoreboard-sheet.tsx`.
  - `interface SnackTileModel { key: string; label: string | null; tone: "best" | "worst" | "divisive" | "favourite" | null; snack: SnackView; score: ReactNode }`
  - `highlightTiles(snacks: SnackView[]): SnackTileModel[]` — moved from `snack-scoreboard.tsx` unchanged in behaviour (returns `[]` when `snackHighlights` is null).
  - `recentTiles(snacks: SnackView[]): SnackTileModel[]` — `sortSnacks(snacks, "newest").slice(0, 4)`, `label: null`, `tone: null`, score = `<ScoreChip score={combined} />` when `combined !== null`, else the dashed `Verdicts pending` chip (same classes as the sheet's).
  - `SnackTile({ tile, href }: { tile: SnackTileModel; href: string })` — the current tile markup (pill only when `label`, photo/placeholder, `line-clamp-2` name, `truncate` place line, score) rendered as a Next `<Link>` (cast `href as Route`) with `aria-label` `"{label}, {name}"` when labelled, else `"{name}"`. Classes as today's tile button (`pressable flex h-full w-full flex-col gap-2 rounded-2xl border-2 ...`).

- [ ] **Step 1: Write failing tests** in `snack-tiles.test.tsx`. Reuse the `snack()` factory from `snack-scoreboard.test.tsx` (copy it; it's test-local). Tests:
  - `highlightTiles`: the three Best/Worst/Most divisive + "favourite only when it differs from Best" cases, moved from `snack-scoreboard.test.tsx` (assert on returned `label` + `snack.name`; divisive renders `9 vs 2`).
  - `recentTiles returns the 4 newest, newest first`: 6 snacks with ascending `createdAt` → names of snacks 6,5,4,3.
  - `recentTiles returns all when fewer than 4`: 2 snacks → 2 tiles.
  - `a recent tile without every Verdict shows Verdicts pending, never a score`: render `<SnackTile>` of a `combined: null` snack → text `Verdicts pending`, no element matching a score chip.
  - `SnackTile is a link to href, labelled with label and name`: `getByRole("link", { name: "Best, Pretzel" })` has `href` `/share/tok/snacks#snack-sn1`; an unlabelled tile is `getByRole("link", { name: "Pretzel" })` with no pill text.
  - Move the "placeholder vs photo" and "bounds the tile text / pill on one line" tests here, against `SnackTile`.

- [ ] **Step 2: Run, expect FAIL** — `TZ=UTC npx vitest run --config .vitest.gates.config.ts "app/share/[token]/snack-tiles.test.tsx"` → module not found.

- [ ] **Step 3: Implement `snack-tiles.tsx`** per Interfaces. Do not yet change `snack-scoreboard.tsx` or the sheet (they keep their own copies until Task 4 removes them; `placeLine` stays exported from the sheet until then).

- [ ] **Step 4: Run, expect PASS**, then task-done checks.

- [ ] **Step 5: Commit** — `feat(share): snack tile model with recent tiles`

---

### Task 2: `SnackBoard` — the page's filter, sort and rows

**Files:**
- Create: `app/share/[token]/snacks/snack-board.tsx` (`"use client"`)
- Test: `app/share/[token]/snacks/snack-board.test.tsx`

**Interfaces:**
- Consumes: `highlightTiles`, `SnackTile`, `placeLine` from `../snack-tiles`.
- Produces: `SnackBoard({ snacks, chips }: { snacks: SnackView[]; chips: ShareSnackChip[] })`.

Layout (top to bottom): title `<h1>` `Snack scoreboard` + `{n} tried` pill (same pill classes as the section); highlights `<ul aria-label="Highlights">` (same responsive row/grid classes as today's section; omitted when `highlightTiles` is empty) of `SnackTile` with `href="#snack-<id>"`; a `role="group" aria-label="Filter by Stop"` chip row (sheet's markup); a `role="group" aria-label="Sort"` with two `aria-pressed` buttons `Newest` / `Best` (same pill style as the chips), default `Newest`; the `<ul aria-label="All snacks">` list using the sheet's `SnackRow` markup moved here, each `<li id={`snack-${id}`}` with `scroll-mt-20` added. One column, `lg:grid-cols-2`. When `snacks` is empty, render only the title and a `<p>` `No Snacks yet.` instead of highlights/controls/list.

Scrolling to a row — port the sheet's tested approach, don't rely on the hash alone (a hash scroll can fire before React re-renders an unfiltered list):
- State `focusSnackId: string | null`. An effect on `[focusSnackId, filter]` finds `[data-snack-row="<id>"]` in the list ref and calls `scrollIntoView({ block: "start" })` (exactly the sheet's effect).
- Clicking a highlight tile (onClick on its wrapper `<li>`): `setFilter(ALL)` + `setFocusSnackId(tile.snack.id)`. The tile's `href="#snack-<id>"` stays (keeps it a real link), but the effect does the scroll.
- On mount, if `location.hash` matches `#snack-<id>`, `setFocusSnackId(id)` — covers the cross-page deep link from the share page whether or not this Next version scrolls to the hash itself (the implementer of Task 3 checks `node_modules/next/dist/docs/` for Link hash-scroll behaviour and notes the finding in the commit).

- [ ] **Step 1: Write failing tests** (move the relevant ones from `snack-scoreboard-sheet.test.tsx` / `snack-scoreboard.test.tsx`):
  - `heads the page and counts every Snack tried` — `heading` level 1 `Snack scoreboard`, `3 tried`.
  - `lists newest first by default` — `Newest` `aria-pressed=true`; row order by `createdAt` desc.
  - `Best ranks all-in Snacks by combined score with pending last` (from existing test).
  - `filters by a Stop chip` (from sheet test).
  - `lists each Verdict with its author, score and comment` / `places a Gap-day Snack On the way` / `shows the small copy of a Snack's photo` (moved).
  - `each row is anchored and clears the sticky bar` — `li#snack-sn1` exists and has class `scroll-mt-20`.
  - `highlight tiles link to their row on the page` — Best tile `href` is `#snack-<bestId>`.
  - `tapping a highlight while a Stop is filtered resets to All and scrolls to its row` — stub `Element.prototype.scrollIntoView` with a `vi.fn()` (as `snack-scoreboard-sheet.test.tsx` does); filter Vienna, click the Munich-snack Best tile → `All` `aria-pressed=true`, the Munich row is in the list, and `scrollIntoView` was called with that row as `this` (`mock.contexts`).
  - `scrolls to the row named by the URL hash on load` — set `window.location.hash = "#snack-sn2"` before render → `scrollIntoView` called once, on the `sn2` row. Reset the hash in `afterEach`.
  - `does not scroll with no hash and no tap`.
  - `with no Snacks shows only the title and No Snacks yet.`

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `SnackBoard`.**
- [ ] **Step 4: Run, expect PASS**, task-done checks.
- [ ] **Step 5: Commit** — `feat(share): snack board with filter, sort and anchored rows`

---

### Task 3: Route `/share/[token]/snacks`

**Files:**
- Create: `app/share/[token]/snacks/page.tsx`
- Test: `app/share/[token]/snacks/page.test.tsx`

**Interfaces:**
- Consumes: `SnackBoard` (Task 2); `findShareLink` (`@/lib/share/lookup`); `loadShareSnacks(tripId, token, { showPhoto })` (`@/lib/share/snacks`); `ShareTopBar`, `ShareFooter`, `ShareVisitProvider`, `ShareRefresh`; `shareRefParam`.
- Produces: default export `SnackPage({ params })`, `generateMetadata`, `dynamic = "force-dynamic"`, `viewport` — mirroring `app/share/[token]/journey/page.tsx`.

Shape: copy `journey/page.tsx`'s gate, metadata, viewport and chrome. Body inside `<main>` (same classes): a `max-w-[1100px] mx-auto` wrapper containing the sticky back bar (reuse journey-story's sticky bar markup with a `Back to the trip` `Button asChild variant="secondary" size="md"` + `ArrowLeft`, href `/share/${token}`; no current-Stop label), then `<SnackBoard snacks chips />`. Data: `loadShareSnacks(trip.id, token, { showPhoto: shareLink.showTravellers })` — exactly the share page's call.

- [ ] **Step 1: Write failing tests**, mocking like `journey/page.test.tsx` (`findShareLink`, `next/navigation` `notFound` throwing `NEXT_NOT_FOUND`, `@/lib/share/snacks` `loadShareSnacks`):
  - `404s when the link is missing` / `when includeJournal is off` (and `loadShareSnacks` not called) / `when the trip has no dates`.
  - `loads Snacks with the link's showTravellers as showPhoto` — `toHaveBeenCalledWith("t1", "tok", { showPhoto: false })`.
  - `renders the board and a Back to the trip link to the share page` — link `href` `/share/tok`, heading `Snack scoreboard`.
  - `metadata is noindex and titled by the trip`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the page.**
- [ ] **Step 4: Run, expect PASS**, task-done checks.
- [ ] **Step 5: Commit** — `feat(share): Snacks page of its own`

---

### Task 4: Section shows recent/highlights and links out; delete the sheet

**Files:**
- Modify: `app/share/[token]/snack-scoreboard.tsx`
- Modify: `app/share/[token]/snack-scoreboard.test.tsx`
- Modify: `app/share/[token]/page.tsx:843-844` (the `case "snacks"` render)
- Modify: `app/share/[token]/page.test.tsx` only if its snacks assertions break
- Delete: `app/share/[token]/snack-scoreboard-sheet.tsx`, `app/share/[token]/snack-scoreboard-sheet.test.tsx`

**Interfaces:**
- Consumes: `highlightTiles`, `recentTiles`, `SnackTile` from `./snack-tiles`.
- Produces: `SnackScoreboard({ token, stage, snacks }: { token: string; stage: ShareStage; snacks: SnackView[] })` — no longer a client component (no state left); drop `"use client"`.

Tiles: `stage === "after"` → `highlightTiles(snacks)`, falling back to `recentTiles(snacks)` when that is empty; otherwise `recentTiles(snacks)`. The list keeps `aria-label`: `"Highlights"` when showing highlights, `"Latest"` when showing recent. Each tile `href` `/share/${token}/snacks#snack-${id}`. `See all {n}` becomes a Next `<Link>` to `/share/${token}/snacks` with the old button's classes. In `page.tsx`: `<SnackScoreboard token={token} stage={stage} snacks={snackBoard.snacks} />` (use whatever the page already calls the token and stage variables).

- [ ] **Step 1: Rewrite `snack-scoreboard.test.tsx`** — delete the sheet/back-gesture/list tests (now covered in Tasks 1–2). Tests:
  - `heads the section and counts every Snack tried`.
  - `during the trip shows the 4 newest as Latest` — 6 snacks, `getByRole("list", { name: "Latest" })` holds 4 links, newest first.
  - `after the trip shows the highlights` — 3 all-in snacks, list `Highlights` has `Best, …` link.
  - `after the trip with fewer than 3 all in, falls back to the newest` — 2 all-in + 1 pending → list `Latest` with 3 links.
  - `tiles deep-link to their row on the Snacks page` — `href` `/share/tok/snacks#snack-<id>`.
  - `See all N links to the Snacks page` — `getByRole("link", { name: "See all 3" })` `href` `/share/tok/snacks`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**, update `page.tsx`, delete the sheet and its test, `grep -rn "snack-scoreboard-sheet\|SnackScoreboardSheet" app components lib` → no hits.
- [ ] **Step 4: Run** `snack-scoreboard.test.tsx` and `page.test.tsx` (note: `page.test.tsx` "T5-M1" is a known time-of-day flake, fails on main too) → PASS; task-done checks.
- [ ] **Step 5: Commit** — `feat(share): scoreboard shows latest Snacks and links to its page`

---

### Branch finish (main session, not a task)

`npm test` + `npm run build` (with `DATABASE_URL`/`DIRECT_URL` pinned to `postgresql://trip:trip@localhost:5432/trip?schema=public`) + `npm run test:integration` if the local DB is up. Screenshots of the share section (during) and the new page on phone width for Cam before merging — with Maps/Anthropic keys blanked. In the same pass: tap a Latest tile on the share page and confirm the Snacks page lands on that row, clear of the sticky bar.

Subagent briefs must say: you are a dispatched subagent — do not run `feedback:pull` or any session-start step; never `git stash`; work on branch `feat/share-snacks-page` in the main checkout (no worktrees).
