# Offline support is read-only, with proactive auto-warming of the active trip's key pages

A traveller who loses signal abroad needs to *read* their itinerary — not edit it. Trip data is server-rendered into the page HTML, so a page the browser has cached carries its data with it; no separate data-sync layer is needed. The existing service worker (`public/sw.js`) already uses a **network-first** strategy for page navigations, meaning any page visited while online is cached and served as an offline fallback automatically. We build on that by (a) proactively warming the active trip's key pages the moment a traveller opens the trip — via a `tripOfflinePaths` helper and an `OfflineWarmer` client component mounted in the trip layout — so the cache is populated before signal drops, and (b) surfacing offline state app-wide with an `OfflineBanner` driven by a `useOnlineStatus` hook so the traveller always knows they are offline and that their view is read-only.

## Considered Options

- **Explicit "Download for offline" button.** The traveller taps a button to cache the trip before leaving. Rejected for v1: it is a manual step that travellers routinely forget, and the whole point is that the warm should be invisible and automatic.
- **Offline editing with a mutation queue and sync.** Allow writes offline, queue them, and replay on reconnect. Rejected: large in scope, requires conflict-resolution logic for concurrent edits, and is well outside the goal of read access for v1.

## Consequences

- Edits (creating/updating Stops, costs, checklists, etc.) fail while offline. v1 signals this via the banner alone — per-action "can't edit offline" toasts are **explicitly deferred**: implementing them would require touching every mutation site across the app, and the cost was judged too high for the signal gained at this stage. This is a recorded choice, not an oversight.
- File attachments were originally excluded from the warm set; ADR 0043 narrows this — they are now warmed through the authenticated same-origin serve route.
- The service worker is production-only (it is not registered in `next dev`). Offline behaviour is therefore testable via `next build` and a local production server or a deployed environment — not the development server.

## Amendment — 2026-10-01: the banner plus one shared offline message at the point of failure

The Consequences above say v1 signals a failed offline edit "via the banner
alone" and defers per-action "can't edit offline" toasts. The offline audit
of 2026-10-01 (`docs/audits/2026-10-01-offline-audit.md`) found the banner
was not enough on its own — not because per-action copy was missing, but
because the failure a Traveller actually saw at the point of the edit never
named the connection ("Something went wrong — nothing was changed. Try
again."), and two Plan handlers did not catch a rejected action at all: one
left an optimistic change on screen, the other threw into the Plan error
boundary for an action that changed nothing.

What changes:

- **One shared message.** `failureMessage(fallback)` in
  `components/ui/failure-message.ts` returns "You're offline. Plan changes
  need a connection." when `navigator.onLine === false` at the moment of the
  failure, otherwise the caller's own generic wording. `useServerAction`
  (`components/ui/use-server-action.ts`) and the Plan editor's
  rejected-action toast (`toastRejected()` in
  `components/trip/itinerary-manager.tsx`) both use it. The offline copy is
  one string in one place; no mutation site carries its own.
- **The two Plan handlers fail like their siblings.** `handleAssign` wraps
  `assignStopToChapter` in try/catch, reverts the optimistic chapter move
  and toasts; `handleSuggestChapters` catches inside its transition and
  toasts instead of reaching `plan/error.tsx`.
- **Saved for offline is visible.** The Trip you last opened is still warmed
  automatically; the Trip's Settings page now says whether that finished
  ("Saved for offline · 2h ago" / "Saving…" / "Not saved yet") with a "Save
  again" retry (`lib/offline-status.ts`,
  `components/trip/settings/saved-for-offline.tsx`). The warm set grows to
  Today, Money, Calendar and the cover photo (ADR 0043, amended the same
  day).

What does not change: **per-action toasts — distinct copy per mutation site
— are still not pursued**, for the reason given above (every mutation site
would need touching for little extra signal; the shared message gives the
one fact that matters). Offline editing and a mutation queue remain out of
scope; a "Download for offline" button remains rejected; cache clearing on
session expiry stays a follow-up (ARCH-TEN-12).

## Amendment — 2026-11-30: Home says whether the trip is saved

The Considered Options above reject an explicit "Download for offline" button,
and the 2026-10-01 amendment repeats that "a 'Download for offline' button
remains rejected". For two Phases that is now overturned: in **Final prep** and
**Travelling**, Home carries an `OfflineLine`
(`components/trip/home/offline-line.tsx`) that reports the save ("Saved for
offline · 2h ago", "Saving for offline…", "Not saved for offline yet") and
offers a manual **Save now** when the trip has never been saved or the last
save is older than 24 hours (`OFFLINE_LINE_STALE_MS`). Those are the two
moments a Traveller is about to lose signal or already has, and a line that
only reports is no help to someone who wants to know before boarding. Planning
and the other Phases show no line.

What does not change: the automatic warm on opening the trip is the way a trip
gets saved, `WARM_FRESH_MS` (6 hours) still governs when it skips its page
paths, and "Save now" is the same request as Settings' "Save again", disabled
without a controlling service worker. The Settings row remains the full
account of what was saved; the line links to it.

## Amendment — 2026-12-11: a change re-saves four pages; every page waits for six hours and a change, or a day

The 2026-11-30 amendment says `WARM_FRESH_MS` (6 hours) still governs when the
automatic warm skips its page paths. In practice that meant every page was
re-downloaded whenever the last save was over six hours old, changed or not,
and again 30 seconds after any change: about 2,500 whole-page renders a week in
production, more than real page loads (spec
`docs/specs/2026-12-11-whole-site-performance.md`, Batch 4).

The rule now (`lib/offline-warm-policy.ts`):

- **A change** (the newest visible Activity differs from the one the last full
  save picked up) re-saves only Trip home, Plan, today and tomorrow — 30
  seconds after the last change while the Trip is open, or as soon as it is
  opened. The other pages wait for the next full save.
- **A full save** (every page) happens when the build changed, a page failed
  last time, the Traveller taps "Save now" / "Save again", the last full save
  is over 6 hours old and something changed since it, or the last full save is
  over 24 hours old (`WARM_MAX_AGE_MS`).
- A page missing from the device's cache is fetched whenever the warmer runs;
  today and tomorrow are re-fetched when the Trip's day rolls over. Files and
  the cover are unchanged.
- "Saved for offline · <time>" and both clocks follow full saves only.

Accepted trade-off (Cam, 2026-12-11): an offline copy of a page other than
Trip home, Plan, today and tomorrow can be up to 6 hours behind a recorded
change, and up to 24 hours behind a change the activity log does not record
(Snacks, Journal text, exchange rates, reviews, share settings). Like the
six-hour rule before it, those limits are checked only when the warm-up runs
(the Trip is opened, the tab is returned to, a change arrives, the day rolls
over, or Save is tapped), so a device that runs none of those keeps its older
copy longer. Online is unaffected: pages are always fetched from the server first, every page opened
online refreshes its own saved copy, and "Save again" re-downloads everything.
No schema change: the change marker is the one the trip layout already sends,
already filtered by Surprise visibility (ADR 0072).

## Amendment — 2026-12-12: a new deploy re-saves four pages; every page waits for six hours

Until now a save made under a different build forced a full save on the next
open, so every deploy cost every device a whole re-save (spec
`docs/specs/2026-12-12-neon-egress.md`, section A). The phone keeps the scripts
of the current build and the one before it, so a saved page survives one
deploy.

The rule now (`lib/offline-warm-policy.ts`):

- **A new build** re-saves only Trip home, Plan, today and tomorrow, once per
  build: a `nowBuild` mark beside the other warm marks records the build the
  last save of those four pages ran under.
- **A full save** under a new build waits until the last full save is 6 hours
  old (`WARM_FRESH_MS`), changed or not. Every other trigger is unchanged:
  "Save now" / "Save again", no save, a failed page, a change after 6 hours,
  and 24 hours (`WARM_MAX_AGE_MS`).

Accepted cost: two or more deploys inside 6 hours can leave a long-tail saved
page (any page other than the four) readable but not interactive offline until
the next full save, because its scripts are two builds old and no longer held.
