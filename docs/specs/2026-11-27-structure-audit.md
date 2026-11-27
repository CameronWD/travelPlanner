# Structure audit, 27 November 2026

Agreed with Cam on 27 Nov 2026. Nothing in the app changes. The output is a ranked
to-do list for after the trip (freeze 30 Nov, trip leaves 4 Dec) and a Design canvas
of first-pass redesigns.

## Purpose

October and November added a lot: Booking state, Flags, Try lists, the AI Review,
Google maps and Travel times, Refunds, Travel details, Connections and layovers, paid
currency, files on things, drive Travel times. The question is where that accretion
shows: what is crowded, buried or duplicated, and whether the overlays still behave
as one family.

## Evidence

- **Data.** One read-only `pg_dump` of production (the direct URL in
  `.env.production.local`), restored into a scratch Postgres 18 container on this
  Mac. The dev database is untouched. Cam approved the production read on 27 Nov.
- **Screenshots.** `npm run audit:layout` on port 3000 against "Christmas in Europe
  2026", profiles `iphone17-pwa` and `1440`, light theme: every route (`deep` set)
  and every overlay (`overlay` set). The demo phase trips on the dev database cover
  Sketching, Travelling and Past (`phase` set).
- **Usage.** One read-only `npm run usage:report` run for the trip. A week of figures
  from two people: it breaks ties and does not drive the ranking.
- **Known pain.** The three open Feedback notes in `docs/feedback/inbox.md`, and what
  was left unactioned in `docs/audits/2026-11-20-polish-audit.md`,
  `2026-11-20-polish-decisions.md` and `2026-11-23-consistency-sweep.md`.

## The critique

- **Lens.** Travelling on a phone first ("standing in a station, can I find the
  thing"), planning on a desktop second. Usage decides ties: a heavily used feature
  three taps deep ranks above a rarely used one that only looks untidy.
- **Screens.** Each finding names the screen, what is crowded, buried or duplicated,
  the screenshot that shows it, and a rank.
- **Overlays.** Every overlay in the app, sorted by job (read, edit, confirm, menu,
  explain), with the primitive it uses on a phone and on a desktop, and where two
  overlays doing the same job behave differently. The read-only ones get the closest
  look. It ends in a proposed rule: which primitive each job gets.
- **Home.** `docs/audits/2026-11-27-structure-audit.md`. No real booking references,
  amounts, addresses or people's names in the committed file.

## The canvas

One private Design canvas with the TEEPEE design system installed, four pages:

1. Wishlist (always: Feedback note `cmwvw7t6d000408grxu3cx9hn` asks for the redesign).
2. The top-ranked screen from the critique that is not Wishlist.
3. The next-ranked screen.
4. The overlay family: a contact sheet of the overlays grouped by job, and the
   proposed rule drawn once.

Each screen page has "Now" screenshots (phone and desktop), the findings as notes,
and a first-pass redesign for Cam to argue with. No stop between critique and canvas.

## Out of scope

- No wholesale refresh of `DESIGN-BRIEF.md`.
- No Feedback note is closed; no `Resolves-Feedback` trailers.
- No `CONTEXT.md` change. Sheet, dialog and popover get defined only if Cam accepts
  the overlay rule.
- No app code changes. Harness changes only if a whole set cannot run; a single
  overlay that will not open on the real trip is recorded as a gap.

## Afterwards

The scratch container, the dump and the saved sign-in are removed. The screenshots
stay outside the repo.

## Changed during the run

The demo trips covered only Sketching and Past, so the Travelling phase was captured from a clone of the scratch copy with every date moved back 21 days; date artefacts were discounted. Desktop overlays were shot at 1512 px wide, because the harness has no 1440 overlay profile; the Transport, Cost and thing-to-do forms were hand-captured with a standalone script, with no harness change. The dump and the saved sign-ins were deleted, but the scratch container (the production copy and the clone) was kept for Cam to look at, at his request for a mid-trip version of the trip.
