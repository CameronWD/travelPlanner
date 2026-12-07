# Faster Trip home

Date: 2026-12-07 · Asked by Cam · Feedback note `cmxdg19v3000308lbowb37qp4`
("why does the site need to load when I click home?"); it closes when this is
live on main. ADR 0083 (amends ADR 0077).

## Why

Usage for Christmas in Europe 2026 (phone, live): Trip home's median appear time
was about 0.5 s in Australia and 3–7 s in Europe (90th percentile 6–10 s). The Day
view went to 1.6–2.9 s. The server and database are in Sydney, so distance sets
a floor. Trip home is about twice the Day view because the travelling loader
fetches everything before anything shows, and there is no loading screen, so a tap
on Home looks like nothing happened.

## A. Instant skeleton

- Trip home gets its own loading state: a Home-shaped skeleton (day line,
  Now / next box, two compact boxes, a plan box). Tapping Home switches to it
  at once.
- The skeleton is for Trip home only. Other trip pages (Day view, Journal,
  Snacks, …) must not show it when navigating between them. They keep today's
  behaviour.

## B. Loader split (travelling Home, phone and desktop)

- **Lead** (renders as soon as its own data is ready): the day line (Day N of M
  · Stop · Chapter, date, weather, holidays, offline and Outbox lines), Surprise
  reveal nudges, Now / next, and the Next transport / Tonight compact cards.
- **Streams in after, each behind its own placeholder:** Today's plan (needs
  costs, hops and the editor), Journal & Snacks, Next steps, ideas / Nearby
  Wishlist, and What's around.
- `loadTravellingHome` is split so the lead's data does not wait on costs,
  exchange rates, travel lookup, hop modes, marked-fine rows, the Journal or
  Snacks reads. Whatever the lead cards need to open their details stays
  correct; if that needs costs, the cost read joins the lead (it is one
  query), but the travel lookup, Journal and Snacks never do.
- The desktop travelling layout keeps working from the same reads, without
  querying twice on one request.
- No visual change to any section once loaded.

## C. Show the saved copy first, then refresh (Trip home only)

- **Opening the app on Trip home** (a full page load) is answered from the
  saved copy at once when the phone holds one: no 4-second race. The network
  fetch carries on and refreshes the cache. The page shows "Updating…" (in
  the existing saved-copy line style) and refreshes itself from the server.
  The line clears when the fresh render lands. With no saved copy, the ADR
  0077 behaviour is unchanged. If the refresh fails, the line says so the same
  way the saved-copy line does today.
- Applies only to Trip home's own path (`/trips/<trip>` and its old-slug
  forms that redirect). Every other page keeps ADR 0077.

## D. Keep Home loaded in the background

- While any page of a Trip is open, visible and online, Trip home for that
  Trip is loaded in the background: on arrival and then every 5 minutes. It
  never runs while the app is hidden, offline, or on a connection that asks to
  save data.
- Tapping Home then shows the loaded copy instantly, and refreshes it in the
  background if it is older than 30 seconds (same "Updating…" line).

## Measuring

- Usage's appear time for Trip home will measure when the first copy shows.
  Accepted; noted in ADR 0083.
- Before and after: compare Usage medians for Trip home and the Day view on the
  same days.

## Out of scope

- Day view and every other page (no show-first behaviour, no skeleton).
- Moving the server or database out of Sydney.
- Planning and Past Phase loaders (they get the skeleton and C/D, but not B).
