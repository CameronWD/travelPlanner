# Teepee health audit (Dec 2026) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce `docs/audits/2026-12-08-health-audit.md`, a three-part audit (design-system drift, design review, native readiness) with one ranked fix list. Also produce a private artifact page with the screenshots.

**Architecture:** Reuse the existing `npm run audit:layout` harness for screenshots. It gains a profile override and paid-host blocking. A new pure script, `scripts/design-drift.ts`, counts token drift reproducibly. Each Part is written as its own section file under `docs/audits/2026-12-08-health-audit/` by an independent task, then one task merges them and ranks the fixes. Tasks 2, 3 and 4 are independent. Task 5 needs Task 2's captures. Task 6 needs everything.

**Tech Stack:** Next 16 / React 19 / Tailwind 4, Playwright 1.64 (the existing harness), knip, tsx, vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-health-audit.md`

## Global Constraints

- **No app code changes.** The only code this branch touches is `scripts/layout-audit*` (Task 1) and the new `scripts/design-drift.ts` (Task 3).
- **Never run `npm run feedback:*`. Never read `.env.production.local`. Never run `next start`. `npm run build` runs once, in Task 6 only.**
- **Local DB only.** Before any seed, assert that `DATABASE_URL` in `.env` has host `localhost`, `127.0.0.1` or `host.docker.internal`, and abort otherwise.
- **Paid APIs off.** Start `next dev` with `GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT=` (all empty), and keep the harness blocking paid hosts (Task 1).
- **Screenshots never go into git.** Captures go to `/private/tmp/claude-501/s/136674893323/scratchpad/health-audit/` (outside the repo, so the harness accepts it).
- **Stage files by explicit path only.** `next dev` rewrites the CLAUDE.md/AGENTS.md block, and `AGENTS.md`, `.vitest.gates.config.ts` and `designhandover/` are untracked and not ours.
- **Light theme only.** Profiles are `iphone17-pwa` (402×874) and `1440` (1440×900).
- **Don't re-raise** anything decided in `docs/audits/2026-11-20-polish-decisions.md` or `docs/audits/2026-11-24-usage-decisions.md`. Read both before writing findings.
- **Every finding cites evidence:** a `file:line` (Parts 1 and 3) or a screenshot path relative to the capture dir (Part 2).
- **Vocabulary:** use `CONTEXT.md` terms (Phase, Stop, Leg, Traveller, Cost, …). It's "Phase", never "state" or "status" for a trip.
- **Plain, direct prose,** in the register of `docs/audits/2026-11-27-structure-audit.md`.
- **Verification tier per task:** `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>` when code changed. Docs-only tasks check their acceptance criteria instead.

## Review Focus

1. **A Phase trip that has drifted out of its Phase** (date-relative demo data). The harness already records it as a COVERAGE GAP. Task 2's coverage note must list any gaps, and Task 5 must not review that trip as if it were in the old Phase.
2. **Drift-script false positives:** hex inside SVG path data, tests, `globals.css` token definitions themselves, generated files. Task 3's tests pin the exclusions.
3. **A route that renders an error or a sign-in page** but still gets captured. Task 2 must open a sample of `-fold.png`s per set and list any capture that isn't the intended page.
4. **Maps showing their "didn't load" panel because keys are blanked.** This is expected and not a design finding. Task 5 must not report it.
5. **Findings that duplicate an earlier audit's open item.** Cite the earlier audit's ID instead of re-describing it.

---

### Task 1: Harness — profile override and paid-host blocking

**Files:**
- Modify: `scripts/layout-audit/config.ts` (profile lists ~264-267, `buildCaptureMatrix` ~340)
- Modify: `scripts/layout-audit.ts` (header docs CONFIGURATION block; `contextOptions`/context creation at ~360, ~851, ~895, ~943, ~987, ~1025, ~1038; env parsing ~1139)
- Test: `scripts/layout-audit/config.test.ts`

**Interfaces:**
- Produces: `parseProfiles(raw: string | undefined): string[] | undefined` in `config.ts`. Unset or blank returns `undefined`. Otherwise it trims and splits on commas, and throws `/unknown device profile/` for any id not in `PROFILES`.
- Produces: `buildCaptureMatrix(input: { …existing; profiles?: readonly string[] })`. When `profiles` is given, every set (deep, phase, empty, dark, overlay, loading) runs on exactly those profiles, in place of its own list. Overlay `only` filtering and keyboard variants still apply: keyboard variants only for phone profiles in the list. `print` keeps `PRINT_PROFILE`.
- Produces: `PAID_HOST_PATTERN: RegExp` in `config.ts`, matching `googleapis.com`, `gstatic.com`, `maps.google.com`, `nominatim.openstreetmap.org` and `anthropic.com` (and subdomains).
- Produces: env var `LAYOUT_AUDIT_PROFILES` (documented in the header CONFIGURATION block).

- [ ] **Step 1: Write failing tests in `config.test.ts`**
  - `parseProfiles(undefined)` and `parseProfiles("  ")` → `undefined`. `parseProfiles("iphone17-pwa, 1440")` → `["iphone17-pwa","1440"]`. `parseProfiles("iphone99")` throws `/unknown device profile/`.
  - `buildCaptureMatrix({ overlays: [], phaseTripsAvailable: ["travelling"], sets: new Set(["deep","phase","empty"]), profiles: ["iphone17-pwa","1440"] })`: every spec's profile id is one of those two, and both appear in each of the three sets.
  - Same call without `profiles`: the deep set still includes `mbp14` and `iphone12-pwa` (unchanged default).
  - `PAID_HOST_PATTERN` matches `https://maps.googleapis.com/maps/api/js?key=`, `https://fonts.gstatic.com/x`, `https://nominatim.openstreetmap.org/search` and `https://api.anthropic.com/v1/messages`, and does **not** match `http://localhost:3000/api/fx`.
  - Use the real Phase-trip key names from the `TripKey` type in `config.ts`.
- [ ] **Step 2:** `npx vitest run scripts/layout-audit/config.test.ts` → the new tests FAIL.
- [ ] **Step 3: Implement** `parseProfiles`, the `profiles` override and `PAID_HOST_PATTERN` in `config.ts`.
  - Wire `LAYOUT_AUDIT_PROFILES` through env parsing into `buildCaptureMatrix`.
  - After every `newContext(...)` in `layout-audit.ts`, call `await context.route(PAID_HOST_PATTERN, (r) => r.abort())`. Do it in one helper, `blockPaidHosts(context)`, not inline at each site.
  - Document the env var and the blocking in the header comment.
- [ ] **Step 4:** `npx vitest run scripts/layout-audit/config.test.ts` → PASS. Then `npx vitest related --run scripts/layout-audit/config.ts scripts/layout-audit.ts`, `npx tsc --noEmit` and `npx eslint scripts/layout-audit/config.ts scripts/layout-audit.ts scripts/layout-audit/config.test.ts` all pass.
- [ ] **Step 5: Commit** `feat(audit): layout audit takes LAYOUT_AUDIT_PROFILES and blocks paid hosts`.

### Task 2: Capture run (local seed + screenshots)

**Files:**
- Create: `docs/audits/2026-12-08-health-audit/capture-notes.md`
- No code.

**Interfaces:**
- Consumes: Task 1 (`LAYOUT_AUDIT_PROFILES`, paid-host blocking).
- Produces:
  - The capture dir `/private/tmp/claude-501/s/136674893323/scratchpad/health-audit/` with the harness's `manifest.json`, `findings.auto.json` and `shots/…` layout (see the `scripts/layout-audit.ts` OUTPUT header).
  - `capture-notes.md`: the exact commands run, the capture counts per set, coverage gaps, the Phase each trip actually showed, the Share token used, and any captures that aren't the intended page.

- [ ] **Step 1: DB guard.** Parse `DATABASE_URL` from `.env` and check its host is local (see Global Constraints). Then `docker ps` should show `travelplanner-db-1` healthy. Run `npx prisma migrate deploy`. Run `npm run db:seed:demo`. Do NOT use `scripts/load-env.ts`.
- [ ] **Step 2: Start the dev server in the background** with the paid keys blanked (Global Constraints): `PORT=3000 … npm run dev`. Wait until `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/` returns 200 or 307.
- [ ] **Step 3: Share link.** The `share` route needs a token. Read how `scripts/layout-audit.ts` resolves `{token}` (it's taken from the trip's settings page). If no Share link exists on EU Christmas 2026, create one through the app's Settings UI with Playwright, as `you@example.com` via the dev login, and record the token in the notes.
- [ ] **Step 4: Run the harness:**
  `LAYOUT_AUDIT_OUT=/private/tmp/claude-501/s/136674893323/scratchpad/health-audit LAYOUT_AUDIT_AUTH_STATE=/private/tmp/claude-501/s/136674893323/scratchpad/auth.json LAYOUT_AUDIT_SETS=deep,phase,empty,overlay LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440 npm run audit:layout`
  Then re-run any failed captures with `LAYOUT_AUDIT_ONLY=<ids>`; they merge into the same dir.
- [ ] **Step 5: Sanity pass.** Open at least one `-fold.png` per set per profile, and every Phase trip's home fold. List any capture that shows an error, a sign-in screen, or the wrong trip.
- [ ] **Step 6: Write `capture-notes.md`.** Stop the dev server. Commit only that file: `docs(audit): health audit capture notes`.

**Acceptance:**
- The manifest has captures in `deep`, `phase`, `empty` and `overlay` at both profiles.
- Every Phase (sketching, planning, final-prep, travelling, past) has a home capture, or a listed coverage gap.
- No file under the repo was written except `capture-notes.md`.

### Task 3: Part 1 — design-system drift

**Files:**
- Create: `scripts/design-drift.ts`, `scripts/design-drift.test.ts`
- Modify: `package.json` (add `"audit:drift": "tsx scripts/design-drift.ts"`)
- Create: `docs/audits/2026-12-08-health-audit/part1-drift.md`

**Interfaces:**
- Produces: `scanSource(file: string, text: string): DriftHit[]`, where `DriftHit = { file: string; line: number; kind: DriftKind; raw: string }` and `DriftKind = "hex" | "rgb" | "arbitrary-spacing" | "arbitrary-size" | "arbitrary-radius" | "arbitrary-text" | "arbitrary-color" | "arbitrary-z" | "arbitrary-shadow" | "inline-style-px" | "duration-ms"`.
- Produces: `summarise(hits: DriftHit[]): { byKind: Record<DriftKind, number>; byFile: { file: string; count: number }[] }`, with `byFile` sorted descending.
- CLI: `npm run audit:drift [-- --json <out>]` scans `app/**/*.{tsx,ts,css}` and `components/**/*.{tsx,ts,css}`, and prints the summary. It excludes `*.test.*`, `app/globals.css`'s `@theme`/`:root` token definitions, and hex inside an SVG `d=`/`path` attribute.

- [ ] **Step 1: Write failing tests in `design-drift.test.ts`:**
  - `className="p-[13px] text-[15px] rounded-[28px] z-[60] bg-[#ff6b4a] shadow-[0_1px_2px_rgba(0,0,0,.1)]"` yields one hit each of `arbitrary-spacing`, `arbitrary-text`, `arbitrary-radius`, `arbitrary-z`, `arbitrary-color` and `arbitrary-shadow`, with the correct `line`.
  - `style={{ width: 12 }}` and `style={{ marginTop: "8px" }}` → `inline-style-px`.
  - `const c = "#1d1d1b"` → `hex`. `<path d="M10 10 L20 20" fill="#000"/>` → no hit for the `d` value (fill still counts as hex).
  - `transition={{ duration: 0.3 }}` / `duration-[250ms]` → `duration-ms`.
  - `p-4 text-sm rounded-xl` → no hits.
  - A `.test.tsx` file path → `[]`.
- [ ] **Step 2:** `npx vitest run scripts/design-drift.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Use a regex/line scanner, not an AST.
- [ ] **Step 4:** The tests PASS. Run the Task-done tier (vitest related, `tsc`, eslint) on the new files.
- [ ] **Step 5: Run it:** `npm run audit:drift -- --json /private/tmp/claude-501/s/136674893323/scratchpad/drift.json`. Run `npx knip --include files,exports,types` and keep the output.
- [ ] **Step 6: Write `part1-drift.md`,** with sections:
  1. **Token drift:** a table by kind, the top-20 files, and for the top 10 hotspots the nearest existing token each raw value should be (read `app/globals.css` `@theme`).
  2. **Primitives:** the catalogue in `COMPONENTS.md` and `DESIGN-BRIEF.md` §A6 vs `components/ui/*`. Cover missing, unused or used-once primitives (knip plus `grep -r` import counts), and hand-rolled lookalikes of Card, StatTile, StopBadge, Button, SectionHeader, empty states and sheets/dialogs. Every lookalike gets a `file:line`.
  3. **Overlays:** the current dialog/sheet/popover inventory vs structure audit §4 (`docs/audits/2026-11-27-structure-audit.md`). What changed since, and what still breaks the proposed rule.
  4. **Docs drift:** statements in `COMPONENTS.md`/`DESIGN-BRIEF.md` the code contradicts, with a citation for each.
  5. **Reproduce:** the exact commands.
- [ ] **Step 7: Commit** the script, the test, `package.json` and `part1-drift.md`: `feat(audit): design-drift script; health audit part 1`.

### Task 4: Part 3 — native readiness

**Files:**
- Create: `docs/audits/2026-12-08-health-audit/part3-native.md`
- No code.

**Interfaces:**
- Produces: `part3-native.md`, with sections:
  1. **API surface:** a table of every file containing `"use server"`, with the domain operations in it (exported function names grouped by noun: Trip, Stop, Leg/Transport, Accommodation, Item, Cost, Checklist, Journal, Share, …). For each operation, give its `/api/mcp` tool equivalent if one exists (read the MCP tool registry under `app/api/mcp` and/or `server/`). Add a coverage %, and say plainly which operations a native client has no way to reach today. Then a short verdict on whether the MCP tool layer could seed a REST/RPC app API, and what auth would need (better-auth sessions vs tokens; see `lib/auth/`, including `mcp-access`).
  2. **Logic location:** for each domain area, whether its rules live in pure `lib/` modules (no React/Next/Prisma import), in Prisma-bound `lib`/`server`, or inline in actions/components. Use import-graph evidence (`grep` for `react`, `next/`, `@/lib/db` imports in `lib/**`), and count the pure vs impure `lib` files.
  3. **Web-only dependencies:** service worker/offline outbox (`components/outbox`, `pwa-register`, `offline-*`), view transitions, Google Maps JS (`components/map`), motion (`motion` package + CSS keyframes in `globals.css`), Radix, PWA push (`app/api/push`), the command palette, print, plus anything else found. For each: where it's used (`file:line` or count), what the native equivalent is (SwiftUI/Kotlin), and a one-line note on how it would differ under React Native/Expo.
  4. **Spec readiness:** could a SwiftUI developer build the tokens, type scale, spacing, the category colour system and each primitive from `DESIGN-BRIEF.md` + `COMPONENTS.md` alone? List what's missing (states, sizes, motion specs, …).
  5. **Native-port risks, ranked:** at most 10.

- [ ] **Step 1:** Enumerate: `grep -rl '"use server"' app lib server components`. Read the MCP tool registration.
- [ ] **Step 2:** Write sections 1–5 with citations.
- [ ] **Step 3: Self-check.** Every `"use server"` file appears in the table (compare counts). Every section-3 row has a native equivalent.
- [ ] **Step 4: Commit** `part3-native.md` only: `docs(audit): health audit part 3, native readiness`.

### Task 5: Part 2 — design review

**Files:**
- Create: `docs/audits/2026-12-08-health-audit/part2-design.md`

**Interfaces:**
- Consumes: Task 2's capture dir and `capture-notes.md`.
- Produces: `part2-design.md`, in which every route captured for the deep trip gets a verdict block. A Phase-sensitive route gets one block, with a sub-line per Phase. The empty trip gets one block summarising empty states across routes. Overlays get a single section. Each block contains:
  - **Makes sense?** One line.
  - **Findings:** each with a severity (`broken` / `rough` / `nit`), the profile (`phone` / `desktop` / `both`), what's wrong (dead space, hierarchy, density, unclear primary action, inconsistency with a named sibling page), and the screenshot path(s).
  - **Earlier audit:** the ID, if the finding repeats an open item.

  It ends with **Cross-page patterns**: the 5–10 issues seen on several pages.

- [ ] **Step 1:** Read `capture-notes.md`, `polish-decisions.md`, `usage-decisions.md`, and the ranked list in the structure audit (§6).
- [ ] **Step 2:** For each route, view the `-fold.png` and `-part*.png` slices at both profiles (use the Read tool on images), then write its block. Use `findings.auto.json` hits as prompts, not as findings: confirm each one by eye.
- [ ] **Step 3: Self-check.** The route list in the file equals the set of `route` values in `manifest.json` for the deep set, and each Phase trip is covered.
- [ ] **Step 4: Commit** `part2-design.md` only: `docs(audit): health audit part 2, design review`.

### Task 6: Assemble report, ranked list, publish page (main session)

**Files:**
- Create: `docs/audits/2026-12-08-health-audit.md`

**Interfaces:**
- Consumes: `part1-drift.md`, `part2-design.md`, `part3-native.md`, `capture-notes.md`, the capture dir.
- Produces: the report and a private artifact URL.

- [ ] **Step 1: Write `docs/audits/2026-12-08-health-audit.md`:**
  - **Summary:** the 5 headline findings.
  - **How this was run:** links to the part files and capture notes.
  - Each Part as a short digest linking to its part file.
  - **Ranked fix list:** IDs `H-01…`, each with severity, reach (how many pages/files), the tag `carries to native` / `web-only`, a source link, and a suggested batch.
- [ ] **Step 2: Publish the page.** Call `guide` with the `pages` and `design` topics. Pick around 40–60 fold/part shots that back the findings, convert them to webp with `sharp`, and keep them in the scratchpad. Build an `index.html` grouped by page × Phase, with findings beside each shot and the ranked list at the top. Publish with `publish_files` (private).
- [ ] **Step 3: Branch verification tier.** Run `npm test`, then `npm run build`, then `npm run test:integration` (the local DB is up). Record the results in the final message.
- [ ] **Step 4: Commit** the report only: `docs(audit): health audit report 2026-12-08`.
