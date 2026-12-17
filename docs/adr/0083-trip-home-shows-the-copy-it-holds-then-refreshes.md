# 0083 — Trip home shows the copy it holds, then refreshes

## Status
Accepted (2026-12-07). Decided in the faster-Home grill
(`docs/specs/2026-12-07-faster-trip-home.md`). Amends ADR 0077 for Trip home only. Amends ADR 0063: Trip home
gets its own `loading.tsx`, inside the `(home)` route group so no sibling
page shows it.

## Context

ADR 0077 rejected stale-while-revalidate for navigations: an online Traveller
would see a stale private page first, and a partner's edits one visit late.
The Christmas 2026 trip measured what that costs abroad. The server and
database are in Sydney. Usage shows the phone Trip home's median appear time
went from about 0.5 s in Australia to 3–7 s in Europe (90th percentile 6–10 s),
while the Day view went to 1.6–2.9 s. Trip home is the screen opened most
while Travelling. Moving the database to Europe mid-trip was ruled out.

## Decision

Trip home only (`/trips/<trip>`, every Phase, phone and desktop):

1. **Opening the app on Trip home** is answered from its saved copy at once
   when the phone holds one, with no 4-second race. The network fetch
   carries on and refreshes the cache. The page shows "Updating…" and
   refreshes itself from the server, swapping in the fresh render when it
   lands. With no saved copy, ADR 0077's rules are unchanged.
2. **In the app,** Trip home is kept loaded in the background from every
   trip page and re-loaded every few minutes while the app is visible and
   online. Tapping Home shows the copy already loaded, and refreshes it in
   the background when it is older than about 30 seconds.
3. **Every other page keeps ADR 0077.**

## Considered options

- *Home and the Day view.* The Day view is the other screen used while
  travelling, but its day swipe makes background loading and refreshing
  harder to get right. Left for later.
- *Every page.* This overturns ADR 0077 wholesale. Rejected.
- *Move the database and servers to Europe for the trip.* A database move
  mid-holiday, slower share links for viewers in Australia, and home-routed
  roaming may cancel the gain. Rejected.

## Consequences

- On Trip home a Traveller can briefly see a copy that is minutes or hours
  old. The "Updating…" line says so until the fresh render lands. Their own
  unsent Outbox items show on top regardless.
- A partner's edit shows on Home one refresh late: seconds on a working
  connection.
- Background loading uses data while the app is visible. It never runs while
  the app is hidden, offline, or on a connection that asks to save data.
- Usage's appear time for Trip home now measures when the first copy shows,
  not when fresh data arrives.
- If a session expires without a sign-out on a shared device, the next person
  to open the app can briefly see the previous Traveller's saved Home at once
  (before, only on a slow network). It is dropped as soon as the server
  refuses it.

**Amendment 2026-12-10:** the Home preloader no longer re-preloads after an edit invalidates Home (spec 2026-12-10 P5), so tapping Home within 5 minutes of an edit renders fresh — accepted to cut CPU.

**Amendment 2026-12-12:** a page that has found itself older than the deployment asks the worker to skip rule 1 for its next load, so the reload asks the network first (spec `docs/specs/2026-12-12-stale-app.md`). ADR 0077's fallback to the saved copy on a slow or failed network still applies.

**Amendment 2026-12-17:** rule 2 also covers the Tomorrow view while Travelling. A held copy rendered for a day that is no longer the Trip's tomorrow is not shown. Rule 1 stays Home only. Plan, Days and Money were offered and declined, to keep load down. The offline warm-up's "now set" (Home, Plan, today, tomorrow) gains the Tomorrow view, so it can be read offline (spec 2026-12-17, C5). If the fresh copy does not arrive within the same 15-second give-up window Home uses, or the phone is offline, the dropped copy is replaced by a note that it is from an earlier day, linking to the real tomorrow's Day view, or back to the Trip's Home once that day is past the Trip's end; the guard re-checks the day at the Trip zone's midnight, on resume and on network changes.
