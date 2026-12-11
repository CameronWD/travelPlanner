# Performance batch 4: the offline warm-up fetches what is worth fetching — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The offline warm-up stops re-downloading every page after each edit and every six hours regardless of change, without a schema change.
**Architecture:** One pure function decides, from what the device recorded at its last saves and what the layout says now, which page documents to fetch. `OfflineWarmer` calls it in place of its current "all pages or none" decision. The change marker is the `changeStamp` the trip layout already passes.
**Tech Stack:** React 19 client component, Cache API, localStorage (lib/offline-status.ts), Vitest.
**Spec:** `docs/specs/2026-12-11-whole-site-performance.md` (Batch 4, amended 2026-12-11) — read it; it states the rule and the accepted trade-off.

## Global Constraints
- No schema change, no server change, no service-worker change (`public/sw.js` untouched). The trip layout keeps passing `changeStamp` as it does.
- Unchanged behaviours: an unforced run on a Save-Data / slow connection does nothing; "Save now" / "Save again" fetches every page; a new build fetches every page; files and the cover (which paths, the size caps, the cache-hit skip); the asset scan; what counts as a page failure; the preload of the edit dialogs after a successful page save (batch 7); sign-out clearing everything under `teepee.offline.*`; the 30-second debounce after a change while the Trip is open (`STALE_WARM_DELAY_MS`).
- New constants in `lib/offline.ts` beside `WARM_FRESH_MS` (6 h): `WARM_MAX_AGE_MS = 24 * 60 * 60 * 1000`.
- "Now set" = Trip home, Plan, today's Day page, tomorrow's Day page (the same four `tripOfflinePaths` already orders first; today/tomorrow exist only while they are inside the Trip's warm window).
- The displayed "Saved for offline · <time>" and the 6-hour / 24-hour clocks follow FULL saves only: a run that fetched only the now set must not move them.
- Verification per task: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <test files for the changed source>` + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs: do not use it. Never run the full suite or `next build`. Never connect to a database; never run a `feedback:*` script.
- Zero comments unless the WHY is non-obvious (a freshness rule is such a WHY); no new JSDoc; fix doc comments the change makes false.
- Don't touch `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`.

## Review Focus
1. A Traveller who taps "Save now" always gets every page, whatever the policy says (Task 2 test).
2. A partial (now-set) run must never push the full-save clock or the displayed saved time forward, or the full save could be postponed forever by a stream of edits (Task 1 and Task 2 tests).
3. A page that failed to save last time is fetched again on the next run, as today (Task 2 test).
4. A device that has never fully saved, or whose saved pages were evicted, fetches everything (Task 1 test).
5. A Traveller being surprised: the marker compared is the viewer-filtered `changeStamp`, nothing else (Task 2: no new prop from the layout).

---

### Task 1: The warm policy as a pure function
**Files:** Create `lib/offline-warm-policy.ts`, `lib/offline-warm-policy.test.ts`. Modify `lib/offline.ts` (the constant only).
**Produces:**
```ts
export interface WarmPolicyInput {
  pages: readonly string[];            // page documents in fetch order (no files, no cover)
  nowSet: readonly string[];           // the subset that is Trip home, Plan, today, tomorrow
  cached: ReadonlySet<string>;         // page paths the device's cache holds
  forced: boolean;                     // "Save now" / "Save again"
  sameBuild: boolean;
  pagesFailed: boolean;                // the last run lost a page
  now: number;
  savedAt: number | null;              // last FULL save
  savedStamp: string | null;           // changeStamp at the last full save
  nowStamp: string | null;             // changeStamp at the last now-set (or full) save
  nowDay: string | null;               // the Trip's "today" at the last now-set (or full) save
  changeStamp: string | null;          // from the layout, now
  today: string | null;                // the Trip's today, now
}
export interface WarmPlan { fetch: string[]; full: boolean }
export function planWarm(i: WarmPolicyInput): WarmPlan;
```
Rules, in order (`fetch` always keeps the order of `pages`):
1. **Full** (`fetch` = every page, `full: true`) when any of: `forced`; `!sameBuild`; `savedAt === null`; `pagesFailed`; `now - savedAt >= WARM_MAX_AGE_MS`; `now - savedAt >= WARM_FRESH_MS` and `changeStamp !== savedStamp`.
2. Otherwise **partial** (`full: false`): `fetch` = the now set if it is due, plus every page not in `cached`. The now set is due when `changeStamp !== savedStamp && changeStamp !== nowStamp` (a change not yet picked up), or `today !== null && today !== nowDay` (the day rolled over).
3. Nothing due and nothing missing → `fetch: []`, `full: false`.
- `null` stamps compare by equality like any other value (a Trip with no Activity has `null` both times: unchanged).
- [ ] **Failing tests**, one per row (26 pages: Home, today, tomorrow, 10 sections of which Plan is one, 13 other days; all cached unless stated; `savedAt` = 1 hour ago unless stated):

| Case | Expect |
|---|---|
| never saved (`savedAt` null) | all 26, full |
| "Save now" with everything fresh | all 26, full |
| new build | all 26, full |
| last run lost a page | all 26, full |
| nothing changed, saved 1 h ago | nothing |
| nothing changed, saved 7 h ago | nothing |
| nothing changed, saved 25 h ago | all 26, full |
| changed, saved 1 h ago, not yet picked up | the 4 now-set pages, partial |
| same change again after the now set was saved (`nowStamp` = `changeStamp`) | nothing |
| a second, newer change after that | the 4 now-set pages, partial |
| changed, saved 7 h ago | all 26, full |
| day rolled over (`today` ≠ `nowDay`), nothing changed | the 4 now-set pages, partial |
| one section page missing from the cache, nothing changed | that 1 page, partial |
| changed AND a section page missing, saved 1 h ago | 5 pages in `pages` order, partial |
| Trip with no Activity (`changeStamp` and `savedStamp` both null), saved 7 h ago | nothing |
| today/tomorrow outside the Trip (now set is Home and Plan only), changed | those 2 pages |
- [ ] Implement; verify. Commit `feat(offline): a pure policy for which pages a warm-up fetches`.

### Task 2: The warmer follows the policy
**Files:** `components/offline-warmer.tsx`, `lib/offline-status.ts`, their tests (`components/offline-warmer.test.tsx`, `lib/offline-status.test.ts`), `components/trip/settings/saved-for-offline.test.tsx` if it depends on changed status fields; docs.
**Consumes:** `planWarm` from Task 1.
**Today** (read both files in full first): the warmer decides pages are due when `forced || !sameBuild || !isWarmFresh(savedAt) || pagesFailed || pagesStale || <first page missing from the cache>`, and then fetches EVERY page; a change seen while mounted calls `markPagesStale` and, 30 s after the last change, runs the warm, which therefore fetches everything.
**Change:**
- `lib/offline-status.ts`: persist three more values per Trip alongside what is stored now (same `teepee.offline.` key prefix, so sign-out still clears them): `savedStamp`, `nowStamp`, `nowDay`. A FULL run with no page failure records `savedAt = now`, `savedBuild`, `savedStamp = nowStamp = changeStamp`, `nowDay = today`. A PARTIAL run with no page failure records only `nowStamp = changeStamp` and `nowDay = today`; it must not touch `savedAt`, `savedBuild` or `savedStamp`. A run with a page failure records the failure as today and none of the stamps. Reading tolerates the new values being absent (a device upgraded from the previous build: treat as null).
- `components/offline-warmer.tsx`: the warmer needs the Trip's `today` (the layout already computes it for `tripOfflinePaths`; pass it as a prop if the warmer does not receive it, and say so) and which of its page paths are the now set (derive from the paths the same way `tripOfflinePaths` orders them — Home, Plan, `/day/<today>`, `/day/<tomorrow>` — or have `lib/offline.ts` export a helper that returns them; do not guess from position). Probe the cache for every page path (`caches.match` per path) to build `cached`. Call `planWarm` and fetch exactly `plan.fetch`; files and the cover follow the existing rules whenever the warmer runs.
- A change seen while mounted: keep the 30-second debounce, then run the warm; the policy decides (normally the now set). `markPagesStale` / `pagesStale` are no longer what forces a full run: remove them if nothing else uses them, keeping the in-memory guard that stops a run that started before a change from recording that change as picked up (a change that lands mid-run must still be picked up by the next run — record the `changeStamp` the run STARTED with).
- The counts the status row shows (`total`, `saved`, incomplete) keep meaning "of everything this Trip should have saved, how much is held": a partial run must not make a complete save look incomplete or the reverse. Work out from the existing code how `saved`/`total` are computed and keep them truthful; say what you did.
- The batch-7 preload of the edit dialogs stays at the point where a run records a page save with no failures (full or partial).
- Docs: a short dated amendment to `docs/adr/0043*.md` (or 0016, whichever states the six-hour rule today) giving the new rule and the accepted trade-off, pointing at the spec. Fix the header comments in `lib/offline.ts`, `lib/offline-status.ts` and the warmer that describe when pages are re-fetched.
- [ ] **Failing tests** (in `components/offline-warmer.test.tsx`, following that file's existing setup for the Cache API, service-worker control, connection info, timers and the forced path): a change seen while mounted fetches, after the debounce, only Home, Plan, today and tomorrow, and does not move the saved time; a second run with the same change fetches nothing; more than 6 hours after the last full save with a change pending fetches every page and moves the saved time; more than 6 hours with nothing changed fetches nothing; more than 24 hours fetches everything; "Save now" fetches everything in every one of those states; a page failure during a partial run is retried on the next run and the saved time is unchanged; opening the Trip with a `changeStamp` different from the one at the last full save fetches the now set at the idle callback; a status stored by the previous build (no new fields) behaves as "never picked up" without throwing. In `lib/offline-status.test.ts`: a partial save leaves `savedAt`, `savedBuild` and `savedStamp` untouched; a full save sets all of them; the new keys are removed by the sign-out clear.
- The existing tests that pin "a change re-saves every page" and "re-saves once per few hours regardless of change" (`components/offline-warmer.test.tsx`, roughly the blocks titled "once per few hours" and "a change to the Trip"; `lib/offline-status.test.ts` stale-marking tests) describe the behaviour this task changes: rewrite those to the new rule and list each rewritten test. Every other existing test in those files must pass unedited (file counting, saved-copy detection, assets, controller, constrained connection, deploy, the batch-7 dialog preload).
- [ ] Implement; verify (also run `components/trip/settings` and `components/trip/home` tests, which read the offline status). Commit `perf(offline): after a change the warm-up fetches Home, Plan, today and tomorrow; a full save waits for six hours and a change, or a day`.

### Task 3 (controller): check and gate
- [ ] Documents fetched per scenario, from Task 1's table: after an edit 26 → 4; six hours with nothing changed 26 → 0; six hours after a change 26 → 26 (was 26); day rollover 26 (if over six hours) → 4.
- [ ] `npm run audit:offline` against a local production build: every check still passes.
- [ ] Branch gate; merge into `perf/2026-12-11`. After a deploy, the production measure is the count of `accept: */*` document requests per route (`vercel metrics vercel.request.count … -q 'httpAccept = "*/*"'`), about 2,500 a week before.
