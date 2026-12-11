# Performance batch 7: browser JavaScript — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Day and Trip home stop loading the edit dialogs' JavaScript until a dialog is opened; trip pages stop loading the fork switcher when it is hidden.
**Architecture:** Reuse `createLazyDialog` and `usePreloadWhenIdle` (components/ui/lazy-loader.tsx), exactly as `components/trip/itinerary-manager.tsx` already does. Measure with the per-route numbers the build already writes to `.next/diagnostics/route-bundle-stats.json`.
**Tech Stack:** Next.js 16.4 (Turbopack, `next/dynamic`), React 19 with the React Compiler, Vitest.
**Spec:** `docs/specs/2026-12-11-whole-site-performance.md` (Batch 7)

## Global Constraints
- No behaviour change: a dialog opens with the same content, focus and form state rules as today; only when its code arrives changes. A dialog that today keeps its state while closed must still do so after its first open.
- Offline: a lazily loaded chunk is cached by the service worker only once it has been fetched online (public/sw.js caches `/_next/static/*` cache-first; the offline warmer only collects scripts found in the HTML). So every place that lazy-loads a dialog also preloads it at idle with `usePreloadWhenIdle`, as components/trip/itinerary-manager.tsx (~:521) does.
- Stay static (do not lazy-load): `SnackFormSheet` (ADR 0082: snacks are written offline through the Outbox), `DetailsSheet` (the read-only path used offline), the Feedback launcher (it drains the offline feedback queue, ADR 0041).
- Read `node_modules/next/dist/docs/` on lazy loading before using `next/dynamic` (in this version `dynamic` imported from a Server Component does not code-split a Client Component: a `"use client"` wrapper is needed).
- Verification per task: `TZ=UTC npx vitest run <test files for the changed source>` (quote paths with brackets) + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs: do not use it. Never run the full suite or `next build` per task. Never connect to a database; never run a `feedback:*` script.
- Zero comments unless the WHY is non-obvious; no new JSDoc. Don't touch `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`.
- Baseline (uncompressed first-load JS, from the build of 2026-12-11): Trip home 1,517 KB, Day 1,485 KB, Plan 1,682 KB, Calendar 1,131 KB, /trips 1,063 KB, share 874 KB.

## Review Focus
1. A dialog whose chunk fails to load (offline, or a chunk from a replaced build) closes with the existing "Couldn't open that. Try again." toast and can be retried (Task 2 test).
2. The Item dialog opened from the Day add menu keeps whatever it kept across close and reopen before this change (Task 2 test).
3. Importing the Day entry link and the Day add menu must not import any of the three dialog modules (Task 2 import-graph test).
4. With forks off or outside the planning phase, no fork-switcher markup renders and the header has no layout shift when it does render (Task 3 test).
5. The measuring script fails loudly when the stats file is missing or a route is absent, rather than printing zeros (Task 1 test).

## Order
Tasks 1, 2 and 3 in parallel (disjoint files). Task 4 last.

---

### Task 1: Per-route JavaScript size from the build
**Files:** Create `scripts/js-bytes.ts`, `scripts/js-bytes/report.ts`, `scripts/js-bytes/report.test.ts`; `package.json` script `"perf:js": "tsx scripts/js-bytes.ts"`.
- Reads `.next/diagnostics/route-bundle-stats.json` (written by `next build`; read the file to learn its shape — it has, per route, `firstLoadUncompressedJsBytes` and the chunk list). No server, no browser, no database.
- Reports, in KB, for the routes `/trips/[tripId]`, `/trips/[tripId]/day`, `/trips/[tripId]/plan`, `/trips/[tripId]/calendar`, `/trips`, `/share/[token]` (find each route's exact key in the file): first-load JS and chunk count; and the size of the chunks common to the five signed-in routes ("shell").
- `--out <file.json>` writes `{ at, routes: [{ route, bytes, chunks }], shellBytes }`; `--compare <file.json>` prints before → after per route and exits 1 if any route grew by more than 1%.
- **Produces** (pure, in `scripts/js-bytes/report.ts`): `summarise(stats: unknown, routes: string[]): { routes: { route: string; bytes: number; chunks: number }[]; shellBytes: number }` (throws naming the route if one is missing or the shape is unexpected) and `compare(before, after): { route: string; before: number; after: number; grew: boolean }[]`.
- [ ] **Failing tests:** `summarise` on a small fixture (three routes, overlapping chunk lists) gives the right per-route bytes and shell; a missing route throws naming it; `compare` flags growth over 1% only.
- [ ] Implement; verify. Do not run a build. Commit `feat(perf): perf:js — first-load JavaScript per route from the build's own stats`.

### Task 2: Day and Trip home load the edit dialogs on demand
**Files:** `components/trip/day-entry-link.tsx`, `components/day/day-add-menu.tsx`, their tests (`day-entry-link.test.tsx`, `day-add-menu.test.tsx`, and any test that renders them with the dialogs mocked by module path: `timeline*.test.tsx`, `next-transport-card.test.tsx`), plus a new import-graph test.
**Today:** `day-entry-link.tsx` (~:5-7) statically imports `ItemFormDialog`, `TransportFormDialog` and `AccommodationFormDialog`; `day-add-menu.tsx` (~:11-12) statically imports `ItemFormDialog` and `TransportFormDialog`, keeps the Item dialog mounted while closed (~:133) and mounts the Transport dialog only while open (~:157). `components/trip/itinerary-manager.tsx` (~:118-128, :521) already lazy-loads the same dialogs with `createLazyDialog` and preloads them with `usePreloadWhenIdle`. Both files must change, or Day saves nothing.
- Replace the static dialog imports in both files with `createLazyDialog(() => import("…").then((m) => m.XFormDialog), <the same close adapter itinerary-manager uses>)` at module level, following itinerary-manager's pattern exactly.
- Call `usePreloadWhenIdle([...])` for the loaders in both components.
- State rule: find out what the Item dialog in `day-add-menu` keeps across close and reopen today (it stays mounted with `open={false}`). Preserve it: the lazy Item dialog there is not rendered until it has been opened once, and stays mounted from then on. Where a dialog is mounted only while open today, keep that.
- Leave `SnackFormSheet`, `DetailsSheet` and everything else in those files static.
- [ ] **Failing tests:** an import-graph test modelled on `components/trip/itinerary-manager.lazy-dialogs.test.tsx`: importing `day-entry-link` and `day-add-menu` loads none of `item-form-dialog`, `transport-form-dialog`, `accommodation-form-dialog`. A failed load closes with the toast and a second open retries (follow the lazy-loader's own tests). The Item dialog from the Day add menu keeps across close and reopen what it kept before (write the test against the current code first and see it pass, then keep it passing). Update existing tests that find the dialog synchronously to await it (`findBy…`); change no assertion about what the dialog shows.
- [ ] Implement; verify. Commit `perf(day): the edit dialogs load when first opened, and preload at idle`.

### Task 3: The fork switcher loads only when it is shown
**Files:** Create `components/trip/fork-switcher-lazy.tsx` (+ test). Modify `app/(app)/trips/[tripId]/layout.tsx` (~:28, :250) and `layout.test.tsx` (~:112).
**Today:** the trip layout (a Server Component) statically imports `ForkSwitcher` and renders it only when forks are enabled and the trip is in a planning phase; its chunk is still in every trip page's first load.
- `fork-switcher-lazy.tsx` is a `"use client"` wrapper exporting a component with the same props as `ForkSwitcher`, built with `next/dynamic(() => import("./fork-switcher").then((m) => m.ForkSwitcher))` with SSR left ON (it is a visible header control: `ssr: false` would shift the layout). The layout imports the wrapper instead; its condition is unchanged.
- [ ] **Failing tests:** the wrapper renders the switcher with the props passed through; the layout still renders it under the same condition and not otherwise (existing layout tests keep passing; update only the mock target at ~:112).
- [ ] Implement; verify. Commit `perf(shell): the fork switcher's code loads only when it is shown`.

### Task 4 (controller): measure and gate
- [ ] `npm run perf:js -- --out docs/perf/2026-12-11-js-baseline.json` on the current `.next` build (built before this batch); after applying Tasks 2 and 3, `npm run build` and `npm run perf:js -- --compare docs/perf/2026-12-11-js-baseline.json --out docs/perf/2026-12-11-b7-js.json`. Drop Task 3 if its chunk does not shrink.
- [ ] Branch gate; merge into `perf/2026-12-11` with the numbers if the bar in the spec is met.
