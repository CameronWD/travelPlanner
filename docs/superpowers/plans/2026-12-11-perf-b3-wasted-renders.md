# Performance batch 3: renders nobody asked for — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Opening a page stops firing server requests nobody uses, and an edit stops re-rendering the page twice.
**Architecture:** A production-build audit counts the requests a page fires by itself. Then: link prefetch off except where ruled; no `router.refresh()` after an action that already revalidates; the unread dot cleared through a shared client store; sidebar counts fetched by the client only when the sidebar is shown.
**Tech Stack:** Next.js 16.4 (`<Link prefetch>`, route handlers, server actions), React 19 (`useSyncExternalStore`), Playwright (already used by `scripts/*-audit.ts`), Vitest.
**Spec:** `docs/specs/2026-12-11-whole-site-performance.md` (Batch 3)

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before using any Next API (this version differs from older ones). Facts already checked against 16.4.6: prefetch does nothing in `next dev`; a default (`"auto"`) prefetch of a dynamic route with no `loading.tsx` on the new part of the tree is two small requests (route tree, then head), each a function invocation and a proxy run; `prefetch={false}` disables it, on hover too; any `revalidatePath` in a server action makes the action's response re-render the whole current route from the root, so a `router.refresh()` after it is a second full render.
- The batch-2 memo rules still bind (docs/superpowers/plans/2026-12-11-perf-b2-repeated-reads.md, Global Constraints): `cache()` readers keep names and signatures; primitives as keys; never mutate a cached result.
- No behaviour change beyond what each task states. Existing tests keep passing unedited except where a task names the change.
- Verification per task: `TZ=UTC npx vitest run <test files for the changed source>` + `npx tsc --noEmit` + `npx eslint <changed files>`. `vitest related` hangs: do not use it. Never run the full suite or `next build` per task (Task 1's script is run by the controller). Never connect to a database except the local one; never run a `feedback:*` script; no paid APIs (blank `GOOGLE_MAPS_SERVER_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`, `ANTHROPIC_API_KEY`, `NOMINATIM_CONTACT` and block those hosts in Playwright).
- Zero comments unless the WHY is non-obvious; no new JSDoc; fix doc comments the change makes false.
- Don't touch `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`.
- No Day `loading.tsx` (owner, 2026-12-11; ADR 0063 stands). Tap feedback is client-side, through `components/navigation/navigation-pending.tsx`.

## Review Focus
1. A page whose optimistic UI relied on the removed `router.refresh()` must still end in the right state after the action (Task 2 tests).
2. Two bells mounted at once: marking read through one clears the other; a newer activity brings the dot back (Task 3 tests).
3. Below 1280px, and with no Trip, the counts are never fetched (Task 4 test).
4. A non-member asking the counts route for a Trip gets 404, never counts (Task 4 test).
5. The audit must classify a tap-free page load's requests correctly, and must never count the offline warmer's fetches (Task 1 test and setup).

## Order
Tasks 1, 2, 3, 4 in parallel (disjoint files). Task 5 after the owner's decision and after Task 4 (shares `sidebar-nav.tsx`) and Task 3 (shares `notification-bell.tsx`). Task 6 last.

---

### Task 1: Prefetch audit
**Files:** Create `scripts/prefetch-audit.ts`, `scripts/prefetch-audit/classify.ts`, `scripts/prefetch-audit/classify.test.ts`; `package.json` script `"audit:prefetch": "tsx --conditions=react-server scripts/prefetch-audit.ts"` (match how `audit:share` / `offline-audit` are declared, whichever this script's imports need).
**What it does:** against a local production build (`next build` + `next start`), loads pages in a browser with no interaction and counts the server requests each fires, by kind and route.
- Setup: copy `scripts/offline-audit.ts`'s approach (header comment :7-26 and its session handling): local database only, a minted AuthSession cookie, `assertLocalBaseUrl` (scripts/layout-audit/config.ts), paid hosts blocked. If the session minting can be shared, move it to `scripts/lib/audit-session.ts` with an import-only change to offline-audit; otherwise duplicate it and say so.
- Browser context: `serviceWorkers: "block"` (the offline warmer must never run), viewport 390×844 unless the scenario says otherwise. Record every request with `request.allHeaders()`.
- Scenarios, each in a fresh context, `goto` then network idle then 3 s of quiet: Trip home; Day (today); Plan; Calendar; `/trips`; Day at 1280×800. Trip ref and day from flags (`--trip <ref> --day YYYY-MM-DD`), `BASE_URL` default `http://localhost:3100`.
- **Produces** (`scripts/prefetch-audit/classify.ts`, pure):
```ts
export type RequestKind = "document" | "route-tree-prefetch" | "head-prefetch" | "loading-boundary-prefetch" | "full-prefetch" | "action" | "route-handler" | "asset" | "other";
export function classify(req: { method: string; url: string; headers: Record<string, string>; resourceType: string }): { kind: RequestKind; route: string };
export function summarise(reqs: ReturnType<typeof classify>[]): { kind: RequestKind; route: string; count: number }[];
```
  - Rules: header `next-router-segment-prefetch: /_tree` → route-tree-prefetch; `next-router-prefetch: 1` with `next-router-state-tree` containing `metadata-only` → head-prefetch, otherwise loading-boundary-prefetch; `rsc: 1` with no prefetch header on a GET → full-prefetch; `next-action` header → action; path under `/api/` → route-handler; `/_next/static/` and other static files → asset; a navigation request → document. `route` is the pathname with the trip ref replaced by `:trip`, a `/day/<date>` date by `:date`, and the `_rsc` query dropped.
- Output: a table per scenario (kind × route × count) and totals of non-asset requests; `--out <file.json>` and `--compare <file.json>` like `scripts/perf-measure.ts`.
- [ ] **Failing tests** (`classify.test.ts`): one request of each header shape maps to its kind; `_rsc` is stripped and the trip ref and date are normalised; `summarise` groups and counts.
- [ ] Implement; verify (tests, tsc, eslint — do not run the script end to end; the controller does). Commit `feat(perf): audit:prefetch — the server requests a page fires by itself, against a production build`.

### Task 2: No `router.refresh()` after an action that already revalidates
**Files and sites** (line numbers are pointers; confirm by reading the action each calls):
- `components/**/booking-confirmation-marker.tsx` (~:15, :22) and `nothing-to-attach-switch.tsx` (~:38): `setNothingToAttach` → `revalidateTrip(…, "plan", "journal")` (server/actions/booking-confirmation.ts ~:33).
- `set-arrival-button.tsx` (~:19) and `itinerary-manager.tsx` (~:1426): `setTransportArrival` → `updateTransport` → `revalidateTrip(…, "plan", "money", …)` (server/actions/transport.ts ~:505-519).
- `settings/trip-details-form.tsx` (~:118): keep `router.replace(next)`, drop only the refresh (`updateTrip` → `revalidateTrip(tripId, "trip")`).
- `reviews/review-run-panel.tsx` (~:67): its comment says `pending` relies on the refresh landing inside the transition. Remove the refresh only if a test shows the buttons stay disabled until the new state renders; otherwise leave it and say so in the report.
- Keep: `review-poller.tsx`, `share-visit.tsx`, `trip-refresher.tsx` (none follows an action).
- For each site: read the action and confirm it revalidates a scope (lib/revalidate.ts `SCOPE_PAGES`) covering what the component shows on every success path; if a path returns success without revalidating, keep the refresh on that path and report it.
- [ ] **Failing tests**, one per component in its existing test file: the action succeeds → `router.refresh` is not called; the component's optimistic state still ends correct (the switch's `onChange`, the marker going away when the server re-renders it, the rename still navigating).
- [ ] Implement; verify; commit `perf: an action that revalidates is not followed by a second refresh`.

### Task 3: The unread dot clears on the client
**Files:** Create `components/trip/unread-store.ts` (+ test). Modify `components/trip/notification-bell.tsx`, `components/trip/mark-read-on-view.tsx` (find by name), `server/actions/activity.ts` (+ tests of each).
**Today:** the bell is mounted in five places at once (trip layout, desktop Home header, each Day header slot, the Day top bar, the trip header trailing); each keeps its own `cleared` state (~:60-68) and calls `markAllRead` then `router.refresh()`, re-rendering the layout and page to clear a dot.
**Produces:**
```ts
// components/trip/unread-store.ts ("use client")
export function markTripRead(tripId: string, readAt: string): void;
export function useShownUnread(tripId: string, unreadCount: number, newestAt: Date | string | null): number;
```
- A module-level `Map<tripId, readAt>` read through `useSyncExternalStore`. `useShownUnread` returns 0 when there is a stored `readAt` and (`newestAt` is null or `newestAt <= readAt`); otherwise the server's `unreadCount`. So a later render carrying a newer activity shows the dot again, and a router-cache payload older than the mark stays cleared.
- `markAllRead` (server/actions/activity.ts ~:8-20) returns `ok({ readAt })` with the timestamp it wrote (ISO string); its existing callers and result handling otherwise unchanged. It still does not revalidate.
- The bell and `mark-read-on-view` call `markTripRead(tripId, readAt)` on success and no longer call `router.refresh()`. Find what the bell uses as "newest activity time" (the recent-activity list it already receives); if it receives none, add the newest `createdAt` as a prop from where the unread count is read (lib/trip-shell-reads.ts / lib/activity-reads.ts) and say which.
- [ ] **Failing tests:** store — a stored mark suppresses the count; a newer `newestAt` un-suppresses; marks are per Trip. Bell — two bells mounted for one Trip: after a successful mark through one, both show no dot and `router.refresh` was not called; a failed mark leaves the dot. `mark-read-on-view` — marks through the store, no refresh. Action — returns `readAt` equal to what it wrote.
- [ ] Implement; verify; commit `perf(activity): marking read clears every bell without re-rendering the page`.
- [ ] Amend `docs/adr/0063*.md` with a dated note: "every mutation revalidates or refreshes" has this exception, and why.

### Task 4: Sidebar counts only when the sidebar is shown
**Files:** Create `app/api/trips/[tripId]/nav-counts/route.ts` (+ `route.test.ts`), `components/shell/use-nav-counts.ts` (+ test). Modify `app/(app)/trips/[tripId]/layout.tsx` (~:24, :171, :185), `components/shell/sidebar-nav.tsx` (~:21), `components/shell/rail-trip.tsx` (~:8-16), `components/shell/app-shell-rail.tsx` (~:85) or `sidebar.tsx` (whichever owns the trip rows), and their tests. Delete `components/shell/sidebar-nav-counts.tsx` and move what its test covered to the route test.
**Today:** the layout passes async server components (`sidebarNavCounts(trip.id)`) into a client publisher, so the server computes the counts (`loadNavCounts`, `loadMoneyDueCount`: about 12–15 database operations) on every trip-layout render, though the sidebar shows only at 1280px and wider.
**Design:**
- `GET /api/trips/[tripId]/nav-counts` (trip **id**, guard like `app/api/trips/[tripId]/route-snapshot/route.ts`: `requireUser()` + `requireTripAccess(tripId)`), returns `{ Plan: number; Wishlist: number; Money: number }` from `Promise.all([loadNavCounts(id), loadMoneyDueCount(id)])`, `Cache-Control: private, no-store`. A non-member gets the same 404 the guard gives elsewhere.
- `SidebarNavCounts` becomes `Partial<Record<"Plan" | "Wishlist" | "Money", number>>`; a row renders its count span only when the number is > 0 (same class as today).
- `useNavCounts(tripId: string | null, stamp: number | null): SidebarNavCounts` — fetches only when `useMediaQuery("(min-width: 1280px)") === true` (components/ui/use-media-query.ts) and `tripId` is set; refetches when `[tripId, stamp]` changes; keeps the last numbers while refetching; clears on a Trip change; a failed fetch leaves the last numbers.
- `RailTrip`: `counts?: …ReactNode map` is replaced by `countsStamp?: number`. The layout passes `countsStamp={renderedAt}` (the `Date.now()` it already takes ~:185, hoisted) and no longer imports or calls `sidebarNavCounts`. The stamp changes exactly when the layout re-renders (document load, refresh, a revalidating action), which is when today's counts change.
- Accepted consequences (tell them in the report, do not work around them): at 1280px and wider the counts appear one round trip after the page and one round trip after each edit; a page saved for offline at that width shows no counts.
- [ ] **Failing tests:** route — returns the three counts for a member; 404 for a non-member; `no-store`. Hook — no fetch below 1280px; no fetch with a null Trip; fetch at ≥1280px; refetch on a stamp change; keeps the last numbers during a refetch; clears on a Trip change. `layout.test.tsx` — `loadNavCounts` and `loadMoneyDueCount` are not called by the layout. Sidebar tests use numbers.
- [ ] Implement; verify; commit `perf(shell): sidebar counts are fetched only when the sidebar is shown`.

### Task 5: Prefetch only on the phone tabs; day links report a pending navigation
Owner's rulings (2026-12-11): prefetch stays on the four phone tabs only (Home, Plan, Days, Money); off for every other link, including Day neighbours, the Home "today" link, the `/trips` cards and the trip switcher. No Day `loading.tsx`. Day links inside page content give the app's existing client-side pending feedback.
**Files:** `components/navigation/app-link.tsx` (+ test), `components/ui/tab-bar.tsx` (+ test), and every link site below (+ the tests beside them); `eslint.config.mjs` (+ `eslint.config.test.ts`).
- `AppLink`: `prefetch` defaults to `false` (destructured default, passed through to `next/link`); an explicit value passes through unchanged.
- `TabBar`'s link (components/ui/tab-bar.tsx ~:77, used by `MobileTabBar` and `AppTabBar`) passes `prefetch="auto"`. Nothing else passes a truthy `prefetch`.
- **Day destinations that are plain `next/link` today become `AppLink`** (so a tap reports to `components/navigation/navigation-pending.tsx` and the Days tab lights at once): `components/trip/month-grid.tsx` (~:244), `components/trip/agenda-view.tsx` (~:70), `components/plan/day-section.tsx` (~:471), the Journal page's day links (`app/(app)/trips/[tripId]/journal/page.tsx` ~:168), `components/snacks/snacks-board.tsx` (~:189), `components/trip/home/desktop/today-tile.tsx` (~:51), `components/trip/home/now-next-card.tsx` (~:34), `components/trip/day-map-panel.tsx` (~:38), the Flag and Next-step links to a day (`flag-list.tsx` ~:72, :187; `next-steps-list.tsx`), and the Files and Reviews rows that link to a day. Where the tapped element has room for it, give it the same pending treatment an existing `AppLink` caller uses (`pendingClassName`; find how the Dock, sidebar or More sheet style a pending link and reuse that class, do not invent a new style). If `AppLink` cannot be used somewhere (a Server Component that must stay one is fine — `AppLink` is a client component and can be rendered from it; a place outside `NavigationPendingProvider` is not), keep `next/link` with `prefetch={false}` and say where and why.
- **Every other plain `next/link` to an in-app route in the trip area and shell gets `prefetch={false}`:** the More sheet (`components/trip/mobile-tab-bar.tsx` ~:120), `components/ui/dock.tsx`, `components/shell/sidebar-nav.tsx`, `sidebar.tsx`, `sidebar-footer.tsx`, `account-menu.tsx`, `app/(app)/trips/[tripId]/more/page.tsx`, `trip-switcher.tsx`, `back-to-trip-card.tsx`, `components/trips/trip-card.tsx`, `past-trip-card.tsx`, `next-step-chip.tsx`, `components/trip/day/day-arrow.tsx`, the Day strip's chips (`day-strip.tsx` ~:263), and the in-page section links (grep `from "next/link"` under `components/` and `app/(app)/`). Those already rendered through `AppLink` need no prop (the new default covers them); remove nothing else.
- Leave alone: links on share pages (`app/share/**`), external links, the landing/sign-in pages, error and not-found files.
- **Lint rule** so it cannot drift back: in the UI zones of `eslint.config.mjs`, a `no-restricted-syntax` selector that flags a JSX `<Link …>` (imported from `next/link`) with no `prefetch` attribute, scoped to `components/{trip,plan,snacks,money,shell,trips,ui,navigation}` and `app/(app)`; with a probe in `eslint.config.test.ts` the way existing rules there are probed. `AppLink` itself is the one place that renders `Link` with a computed `prefetch`.
- Offline is unaffected: the service worker never caches prefetch or RSC requests (lib/offline.ts), and the offline warmer fetches whole documents.
- [ ] **Failing tests:** `app-link.test.tsx` — default `prefetch` is `false`; an explicit `"auto"` passes through. `tab-bar.test.tsx` — its links get `"auto"`. One test per converted day-link component that it renders an `AppLink` (tapping it calls the navigation-pending `begin` — follow how existing AppLink tests assert that) and has prefetch off. `day-strip.test.tsx` and `day-arrow` — prefetch off. Trip card and trip switcher — prefetch off. Most `next/link` test mocks spread unknown props onto `<a>`; assert through a `data-prefetch` attribute set in the mock. The lint probe: a bare `<Link href>` in a UI zone is an error; `<Link href prefetch={false}>` is not.
- [ ] Implement; verify (also `npx eslint components app` for the new rule: zero errors). Commit `perf(nav): prefetch only on the phone tabs; a tapped day link lights the Days tab at once`.

### Task 6 (controller): measure and gate
- [ ] `npm run build`, `next start -p 3100` against the local database, `npm run audit:prefetch` before (on `perf/2026-12-11`) and after; `npm run perf:measure -- … --compare` for both fixture trips (expect about 12–15 fewer operations on trip pages that do not read Flags themselves); `npm run audit:nav` on dev.
- [ ] Branch gate; merge into `perf/2026-12-11` with the numbers in the merge message if the bar in the spec is met.
