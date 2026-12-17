# Tomorrow view and slow taps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the phone's Tomorrow tab its own screen in the Today view's shape, opened from a held copy, and make any slow tap between sections show a skeleton after 300ms.

**Architecture:** A new route `/trips/[tripId]/tomorrow` renders a server component fed by its own loader, which reuses the Today loader's building blocks for a different date. A client hook turns the existing navigation-pending state into "which skeleton, if any", and the trip layout's page slot draws it. The Home preloader is generalised to keep a list of pages loaded.

**Tech Stack:** Next 16.4.6 (read `node_modules/next/dist/docs/` before using any Next API), React 19, Prisma 7, Vitest + Testing Library, Tailwind tokens from `app/globals.css`.

**Spec:** `docs/specs/2026-12-17-tomorrow-view-and-slow-taps.md`. Section numbers below (A3, B2, C3) are the spec's.

## Global Constraints

- Glossary terms are capitalised as `CONTEXT.md` has them: Tomorrow view, Today view, Day view, Stop, Transport, Item, Hop, Next steps.
- Exact copy: title `Tomorrow`; lead card label `First up tomorrow`; empty lead `Nothing timed tomorrow`; button `Add to tomorrow`; link `Open the full day`; plan card heading `Tomorrow’s plan`; freshness line `Updating…`.
- No `loading.tsx` and no `template.tsx` is added anywhere (ADR 0063; `app/route-conventions.test.ts` enforces it).
- Surprise visibility: every read goes through the same viewer-scoped visibility the Today loader uses (ADR 0072). Nothing hidden from the viewer may appear, be counted, or be named.
- "Tomorrow" is `addDays(tripTodayISO(stops, trip.homeTimezone), 1)`, never the device's date.
- Zero comments unless the why is non-obvious. No JSDoc. No features beyond the spec.
- No schema change. No new dependency.
- Never run `npm run db:seed*`, `feedback:*`, or anything importing `scripts/load-env.ts`. Never run `next build` or the full suite per task.
- Per-task verification: `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`.
- Commit only your own paths. Never `git stash`, `git checkout`, `git reset`.

## Review Focus

1. **The Trip's day rolls over while a Tomorrow copy is held.** The copy rendered for the 18th must not show under "Tomorrow" on the 18th. Test in Task 5.
2. **A second tap while the skeleton shows, or a navigation that never lands.** The skeleton follows the newest destination, and the old page comes back when pending clears without a URL change. Test in Task 4.
3. **A Surprise hidden from the viewer is tomorrow's first timed thing.** The lead card names the next visible thing, or `Nothing timed tomorrow`. Test in Task 1.
4. **`/tomorrow` opened when there is no tomorrow** (not Travelling, the Trip's last day, a date-less Trip). It redirects to the Trip's Home and never renders. Test in Task 2.
5. **Tomorrow is a Changeover day.** The title line names the Stop the Day view's heading names for that date, and the Transport card shows the departure. Test in Task 1.

---

### Task 1: The Tomorrow loader

**Files:**
- Create: `lib/tomorrow-first-up.ts`, `lib/tomorrow-first-up.test.ts`
- Create: `lib/tomorrow-view-loader.ts`, `lib/tomorrow-view-loader.test.ts`
- Read first: `lib/travelling-home-loader.ts` (the whole file), `lib/now-next.ts`

**Interfaces:**
- Produces:

```ts
// lib/tomorrow-first-up.ts
export type FirstUp =
  | { kind: "none" }
  | { kind: "item"; id: string; time: string; title: string }
  | { kind: "departure"; transportId: string; time: string; label: string };
export function firstUpTomorrow(i: { timed: NowNextTimed[] }): FirstUp;

// lib/tomorrow-view-loader.ts
export type TomorrowView = {
  date: string;            // ISO, the Trip's tomorrow
  dayNum: number;
  totalDays: number;
  stopName: string | null;
  dayTitle: string | null;
  holidays: string[];
  dayWeatherInput: ReturnType<typeof buildDayWeatherInput>;
  firstUp: FirstUp;
  transportCard: ReturnType<typeof buildNextTransportCard>;   // only a Transport leaving on `date`
  stayCard: ReturnType<typeof buildTonightCard>;               // the night of `date`; null on the last day
  dayPlan: /* same type the Today view's Timeline takes */;
  hasEntries: boolean;
  hopsView: /* same type as TravellingExtras["hopsView"] */;
  itemDirections: /* as Today */;
  attachmentsByTarget: /* as Today */;
  editor: /* as Today, built for `date` */;
  today: string;
  freeForm: boolean;
  thingsToDo: /* as Today */;
  wishlistIdeas: /* as Today */;
  nearby: /* as Today */;
};
export const loadTomorrowView: (tripId: string, userId: string | null) => Promise<{ kind: "none" } | ({ kind: "tomorrow" } & TomorrowView)>;
```

`NowNextTimed` is the existing type in `lib/now-next.ts`. Fill the `/* … */` types from what `loadTravellingLeadUncached` and `loadTravellingExtrasUncached` return; do not invent parallel types.

- [ ] **Step 1: Failing tests for `firstUpTomorrow`** in `lib/tomorrow-first-up.test.ts`: empty `timed` → `{ kind: "none" }`; an Item at 10:00 and a departure at 06:51 → the departure; two entries at the same time → the departure; a skipped Item is never passed in (the caller filters, as Today's `tomorrows` does), so assert the function returns the earliest of what it is given.
- [ ] **Step 2: Run** `npx vitest run lib/tomorrow-first-up.test.ts` — FAIL, module missing.
- [ ] **Step 3: Implement** `firstUpTomorrow`. Pure, no I/O.
- [ ] **Step 4: Failing tests for the loader** in `lib/tomorrow-view-loader.test.ts`, following the mocking style of the existing `lib/travelling-home-loader` tests:
  - not Travelling → `{ kind: "none" }`; the Trip's last day → `{ kind: "none" }`; a date-less Trip → `{ kind: "none" }`.
  - Travelling, day 12 of 35 → `date` is the Trip's today + 1, `dayNum` 13, `totalDays` 35.
  - Review Focus 3: tomorrow's 09:00 Item is inside a Surprise hidden from the viewer and a visible Item is at 11:00 → `firstUp` is the 11:00 Item; with only the hidden one → `{ kind: "none" }`.
  - Review Focus 5: tomorrow is a Changeover day → `stopName` equals what `dayHeading` (`lib/day-view-model.ts`) names for that date; `transportCard` is the departure.
  - `transportCard` is null when the next Transport leaves the day after tomorrow.
  - `stayCard` carries the address and check-in time only when `date` is its check-in day.
- [ ] **Step 5: Run** — FAIL.
- [ ] **Step 6: Implement** `loadTomorrowView`, wrapped in React `cache()`. Reuse the Today loader's read and builders (`buildDayModel` for `date`, `buildDayEntryEditor`, `buildNextTransportCard`, `buildTonightCard`, `buildDayWeatherInput`, the hop and ideas reads). Where a builder is private to `travelling-home-loader.ts`, export it from there rather than copying it. Do not change what the Today loader returns.
- [ ] **Step 7: Run** both test files — PASS. Then the per-task verification.
- [ ] **Step 8: Commit** `feat(tomorrow): the Tomorrow view's loader`.

### Task 2: The Tomorrow page

**Files:**
- Create: `app/(app)/trips/[tripId]/tomorrow/page.tsx`, `app/(app)/trips/[tripId]/tomorrow/error.tsx` (copy the shape of `day/error.tsx`)
- Create: `components/trip/tomorrow/tomorrow-view.tsx`, `components/trip/tomorrow/first-up-card.tsx`, with `.test.tsx` beside each
- Modify: `lib/page-title.ts` (a title for the page), and any test that enumerates trip routes (`app/route-conventions.test.ts`, `app/page-widths.test.ts`) if it fails
- Read first: `components/trip/home/phase-travelling.tsx`, `components/trip/home/now-next-card.tsx`, `app/(app)/trips/[tripId]/(home)/page.tsx` (how Next steps is built and passed)

**Interfaces:**
- Consumes: `loadTomorrowView`, `TomorrowView`, `FirstUp` (Task 1).
- Produces: `<TomorrowView tripId slug view nextSteps />` (server component); `<FirstUpCard firstUp dayMapHref />`; the page's root element carries `data-trip-tomorrow` and `data-tomorrow-date={view.date}`.

- [ ] **Step 1: Failing tests** for `FirstUpCard`: label `First up tomorrow`; a departure shows its time and label; `{ kind: "none" }` shows `Nothing timed tomorrow`; a Day map link to `dayMapHref`; no directions link.
- [ ] **Step 2: Failing tests** for `TomorrowView` (render with a fixture `TomorrowView`):
  - an `h2` reading `Tomorrow`; under it the long date, `Day 13 of 35` and the Stop name.
  - order of sections by `data-testid`: `tomorrow-title`, `first-up`, `tomorrow-cards`, `tomorrows-plan`, `add-to-tomorrow`, next steps, ideas, `open-full-day`.
  - plan card heading `Tomorrow’s plan`; with `hasEntries` false, the empty state `Nothing planned`.
  - `Add to tomorrow` opens the add flow with `view.date` (use the mechanism `QuickActions` / the Day view's add menu already use for a dated add; find it via `components/navigation/use-add-param.ts`).
  - `Open the full day` links to `tripPath(slug, "/day/" + view.date)`.
  - none of these appear: Now / next, Journal, Snacks, `Something unplanned`, What's around.
- [ ] **Step 3: Failing test** for the page (Review Focus 4): `loadTomorrowView` → `{ kind: "none" }` calls `redirect(tripPath(slug))`.
- [ ] **Step 4: Run** — FAIL.
- [ ] **Step 5: Implement.** The page: `requireTripAccess`, load, redirect or render `<TomorrowView>`. Next steps is the same list the Home passes to `PhaseTravelling`; extract the Home page's builder into a shared function if it is inline, without changing Home's output. Rows use the same `Timeline` props as Today so a tap reads details first (A5). Compact cards reuse `NextTransportCard` and `TonightCompactCard`. Weather streams in its own `Suspense` as on Today. Phone column at every width (A7): no `lg:` grid.
- [ ] **Step 6: Run** the tests — PASS. Per-task verification.
- [ ] **Step 7: Commit** `feat(tomorrow): the Tomorrow view page`.

### Task 3: The tab, the lit state and Usage

**Files:**
- Modify: `components/trip/mobile-tab-bar.tsx` and its test
- Modify: `lib/usage/screens.ts`, `lib/usage/labels.ts` and their tests
- Modify: `components/trip/nav-icons.ts` only if a label map needs it

**Interfaces:**
- Consumes: the route `/trips/<ref>/tomorrow` (Task 2). `MobileTabBar` keeps its props `{ tripId, phase, tomorrow }`.
- Produces: `UsageScreen` gains `"tomorrow"`, label `Tomorrow`.

- [ ] **Step 1: Failing tests:** while Travelling with `tomorrow` set, the Tomorrow tab's href is `tripPath(ref, "/tomorrow")`; it is lit on that path; Days is not lit there; Days is lit on `/day/<tomorrow's date>` and Tomorrow is not (A6). `screenForPath("/trips/x/tomorrow")` → `"tomorrow"`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** The Days match no longer needs its `p !== tomorrowHref` exclusion.
- [ ] **Step 4: Run** — PASS. Per-task verification.
- [ ] **Step 5: Commit** `feat(tomorrow): the Tomorrow tab opens the Tomorrow view`.

### Task 4: A slow tap shows a skeleton

**Files:**
- Create: `lib/navigation/skeleton-for.ts`, `lib/navigation/skeleton-for.test.ts`
- Create: `components/navigation/pending-skeleton.tsx`, `components/navigation/pending-skeleton.test.tsx`
- Create: `components/navigation/list-skeleton.tsx`
- Modify: `components/navigation/navigation-progress.tsx` and its test
- Modify: `app/(app)/trips/[tripId]/layout.tsx` (wrap the page slot)
- Read first: `components/navigation/navigation-pending.tsx`, `docs/adr/0063-sibling-navigation-holds-the-current-page.md`

**Interfaces:**
- Produces:

```ts
// lib/navigation/skeleton-for.ts
export type SkeletonShape = "home" | "day" | "list";
export function skeletonFor(currentPathname: string, pendingPathname: string | null): SkeletonShape | null;

// components/navigation/pending-skeleton.tsx
export const PENDING_SKELETON_DELAY_MS = 300;
export function usePendingSkeleton(): SkeletonShape | null;   // null until the delay has passed
export function PendingSkeleton({ children }: { children: React.ReactNode }): React.ReactElement;
```

- [ ] **Step 1: Failing tests for `skeletonFor`:**
  - `null` pending → `null`.
  - `/trips/a/plan` → `/trips/a/budget` → `"list"`.
  - `/trips/a/plan` → `/trips/a` → `"home"`; → `/trips/a/tomorrow` → `"home"`.
  - `/trips/a/plan` → `/trips/a/day/2026-12-18` → `"day"`.
  - `/trips/a/day/2026-12-17` → `/trips/a/day/2026-12-18` → `null` (B4).
  - same pathname (a search-param or hash change) → `null` (B4).
  - either path outside `/trips/<ref>/…`, or the two refs differ → `null`.
- [ ] **Step 2: Failing tests for `PendingSkeleton`** (fake timers, a test provider for the pending context):
  - under 300ms pending: children visible, no skeleton.
  - past 300ms with shape `"day"`: `[data-day-slot-skeleton]` shown, children present in the DOM but `hidden`.
  - `"home"` renders `HomeSkeleton`; `"list"` renders `ListSkeleton` with `aria-busy="true"`.
  - Review Focus 2a: pending changes from `/day/…` to `/budget` while shown → the list skeleton replaces the day one without the children flashing back.
  - Review Focus 2b: pending clears with no URL change → children visible again.
- [ ] **Step 3: Failing test for `NavigationProgress`:** when `skeletonFor` gives a shape for the pending navigation the bar stays hidden past the delay; for a day-to-day move it still shows.
- [ ] **Step 4: Run** — FAIL.
- [ ] **Step 5: Implement.** `PendingSkeleton` keeps `children` mounted under `hidden` so a cancelled navigation loses no state. In the trip layout it wraps `<SectionTransition>{children}</SectionTransition>` inside `OutboxProvider`. `ListSkeleton` is three `tp-pulse` blocks in the visual language of `HomeSectionSkeleton`. Leave `SLOW_NAVIGATION_FALLBACK_MS` and `PENDING_NAVIGATION_TIMEOUT_MS` alone (B6).
- [ ] **Step 6: Run** — PASS. Per-task verification.
- [ ] **Step 7: Commit** `feat(nav): a slow tap between sections shows a skeleton`.

### Task 5: Tomorrow from the held copy

**Files:**
- Modify: `components/trip/home-preloader.tsx` and its test
- Modify: `app/(app)/trips/[tripId]/layout.tsx` (what the preloader is given)
- Modify: `components/trip/home/home-freshness.tsx` only to accept a storage key; its test
- Create: `components/trip/tomorrow/tomorrow-day-guard.tsx` and test
- Modify: `components/trip/tomorrow/tomorrow-view.tsx` (mount the freshness line and the guard)
- Modify: `lib/offline.ts` and its test (the warm-up's paths and now set)
- Read first: `docs/adr/0083-trip-home-shows-the-copy-it-holds-then-refreshes.md`, `components/saved-copy-line.tsx` or wherever `SavedCopyLine` lives (it already compares a rendered day against the Trip's zone)

**Interfaces:**
- Consumes: `TomorrowView` component and `data-tomorrow-date` (Task 2).
- Produces: `HomePreloader({ hrefs }: { hrefs: string[] })` (replaces `homeHref`); `HomeFreshness({ renderedAt, storageKey? })`; `TomorrowDayGuard({ date, zone, children })`.

- [ ] **Step 1: Failing tests for the preloader:** each href in `hrefs` is prefetched with `kind: "full"`; the href equal to the current pathname is skipped while the others still load; the existing visibility, offline, save-data and 30-second floor tests hold for each href.
- [ ] **Step 2: Failing tests for the layout's choice:** Travelling with a tomorrow inside the Trip → `hrefs` is `[home, home + "/tomorrow"]`; otherwise `[home]` (C1).
- [ ] **Step 3: Failing tests for `TomorrowDayGuard`** (Review Focus 1): with the clock set so the Trip zone's today + 1 equals `date` → children shown; with the clock one day on → children not shown, `HomeSkeleton` shown, and `requestTripRefresh` called once.
- [ ] **Step 4: Failing tests for `lib/offline.ts`:** while Travelling with a tomorrow inside the Trip, `tripOfflinePaths` includes `${base}/tomorrow` and the now set includes it (C5); on the last day neither does.
- [ ] **Step 5: Run** — FAIL.
- [ ] **Step 6: Implement.** `TomorrowView` mounts `<HomeFreshness renderedAt storageKey="teepee:tomorrow-refresh-asked" />` above the title and wraps its body in the guard. The service worker (`public/sw.js`) is not changed (C4).
- [ ] **Step 7: Run** — PASS. Per-task verification.
- [ ] **Step 8: Commit** `feat(tomorrow): Tomorrow opens from the held copy`.

### Task 6: Words and the measuring harness

**Files:**
- Modify: `components/trip/help-guide.tsx` and its test
- Modify: `lib/release-notes.ts` and its test
- Modify: `docs/adr/0063-sibling-navigation-holds-the-current-page.md`, `docs/adr/0083-trip-home-shows-the-copy-it-holds-then-refreshes.md`
- Modify: `scripts/perf-measure.ts` (and `scripts/perf-measure/` if the page list lives there)

- [ ] **Step 1: Help guide.** Where it says Tomorrow opens tomorrow's day, say instead what the Tomorrow view shows and that "Open the full day" leads on. Add one sentence: a page that takes a moment shows a placeholder until it arrives. Update the test's expected strings.
- [ ] **Step 2: Release note** at the top of `RELEASE_NOTES`, `publishedAt: "2026-12-17T12:00:00Z"`, text: `Tomorrow has its own screen, laid out like Today, and a slow page now shows where you're headed while it loads.`
- [ ] **Step 3: ADR 0063** gains `Amended 2026-12-17` under Status: past about 300ms a move between a Trip's sections shows a client-drawn skeleton shaped like the destination in place of the progress bar; day-to-day and same-page moves are unchanged; the `loading.tsx` whitelist stands; why (the hold reads as a stall at two to three seconds from Europe). **ADR 0083** gains `Amendment 2026-12-17`: rule 2 also covers the Tomorrow view while Travelling; a held copy rendered for a day that is no longer the Trip's tomorrow is not shown; rule 1 stays Home only; Plan, Days and Money were offered and declined to keep load down.
- [ ] **Step 4: perf-measure** gains a `Tomorrow` page at `${trip}/tomorrow`, measured whenever the trip is Travelling (no new flag).
- [ ] **Step 5:** Per-task verification on the changed source files.
- [ ] **Step 6: Commit** `docs(tomorrow): help, release note, ADR amendments, perf harness`.

---

## After the tasks (main session)

- Whole-branch review.
- `npm test`, `npm run build:local`, `npm run test:integration`.
- D1: `npm run perf:measure` for Home and Tomorrow on the local Travelling trip. D2: count background requests from one visible trip page over ten minutes on `main` and on the branch.
- Screenshots to Cam: Tomorrow with a plan, with an empty day, on the last-but-one day, and the skeleton on a slowed tap.
