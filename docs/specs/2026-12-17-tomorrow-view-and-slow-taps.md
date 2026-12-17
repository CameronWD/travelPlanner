# The Tomorrow view, and a slow tap that looks alive

Date: 2026-12-17
Why: Cam, travelling in Europe. Two complaints. (1) The Tomorrow tab opens tomorrow's Day view, which reads as "just a day", not as the companion to Today. (2) A tap on anything holds the old page under a thin bar for two or three seconds and looks stalled. The server and database are in Sydney (ADR 0083); dropping server rendering would not shorten that trip, so the answer is to wait for Sydney less and to show the wait honestly.

Decided with Cam in the grill on 2026-12-17. Items marked *(ruling)* are Claude's, made where Cam's answers left a gap.

## A. The Tomorrow view

A1. A new screen, the **Tomorrow view**, at `/trips/<ref>/tomorrow`. The phone's Tomorrow tab opens it in place of tomorrow's Day view. "Tomorrow" is the day after the Trip's today.

A2. It exists only while the Trip is Travelling and tomorrow falls inside the Trip. Otherwise the tab is absent (as now) and the address sends the Traveller to the Trip's Home. *(ruling)*

A3. Top to bottom on a phone:
1. The title **Tomorrow**, and under it the date, "Day 13 of 35" and the Stop ("Thu 18 Dec · Day 13 of 35 · Strasbourg"), then tomorrow's Weather card. The Today view keeps its day line and gains no title, so the two tops differ at a glance.
2. The lead card, **First up tomorrow**: tomorrow's first timed thing or departure, whichever is earlier. With nothing timed it says "Nothing timed tomorrow". *(ruling)* It offers the Day map and no directions.
3. Two compact cards: the Transport that leaves tomorrow (absent when there is none) and tomorrow night's stay, with the address and check-in time when tomorrow is its check-in day (absent on the Trip's last day).
4. Tomorrow's plan, with a Hop between each pair of things that have one.
5. **Add to tomorrow**: one button that opens the normal add form with tomorrow's date filled in.
6. Next steps, the same list and count as everywhere else.
7. Ideas for the day, or from the Wishlist nearby.
8. **Open the full day**: a link to tomorrow's Day view, which is also the way on to the day after.

A4. Not on it: Now / next, Journal, Snacks, "Something unplanned", waiting Outbox rows, What's around, the Trip cover, What's new.

A5. Tapping a Transport, Accommodation or Item shows its details to read first, with Edit one step further, as on the Today view.

A6. The Tomorrow tab is lit on this screen. The Days tab is not. Tomorrow's Day view, reached from Days or "Open the full day", lights Days. *(ruling)*

A7. No wide-screen design. There is no entry to it at 1024px and wider; opened there by address it shows the phone column. *(ruling)*

A8. The Today view is unchanged, including Now / next naming an early departure as "Tomorrow 06:51 · Munich → Strasbourg".

## B. A slow tap shows a skeleton

B1. Moving between sections (a bottom tab, the rail, a link into a day, Plan, Money, anything in More) keeps the current page on screen for about 300ms, as ADR 0063 has it. A page that arrives inside that time swaps in exactly as now.

B2. Past 300ms the page area is replaced by a skeleton shaped like the destination, and the thin progress bar is not shown for that navigation. When the page lands it replaces the skeleton.

B3. Skeleton shapes *(ruling)*: Home and Tomorrow share the Home skeleton; the Day view uses the Day slot skeleton; every other page gets one generic list skeleton. No per-page skeleton files.

B4. Unchanged: a day-to-day move inside the Day view (the carousel holds its neighbours), and any navigation that stays on the same page (a search-param or hash change). Those keep the hold and the bar.

B5. The skeleton is drawn by the client from the navigation-pending state. No `loading.tsx` is added; ADR 0063's whitelist of `loading.tsx` files stands. *(ruling)*

B6. The six-second fallback to a full load on a weak signal is unchanged. Every screen width.

## C. Tomorrow opens from the copy the phone holds

C1. While the Trip is Travelling, the Tomorrow view is kept loaded in the background from every trip page alongside Home, under ADR 0083's rule 2: only while the app is visible and online, never on a connection that asks to save data, re-loaded every few minutes, and not re-loaded after an edit invalidates it (amendment 2026-12-10).

C2. Tapping Tomorrow shows the held copy at once, says "Updating…" and refreshes it when it is older than about 30 seconds. With no held copy, B applies.

C3. A held copy is shown only if the day it was rendered for is still the Trip's tomorrow. After the Trip's day rolls over it is dropped and B applies. *(ruling)*

C4. Opening the app straight onto the Tomorrow address follows ADR 0077, not ADR 0083's rule 1: only Home is answered from the saved copy on launch. *(ruling)*

C5. The offline warm-up's "now set" (Home, Plan, today, tomorrow) gains the Tomorrow view, so it can be read offline.

C6. Nothing else gets a held copy. Plan, Days and Money were offered and declined (Cam: Home and Tomorrow only, to keep load down).

## D. Measured before merge

D1. `npm run perf:measure` gains the Tomorrow view; its Prisma operations and server time are reported next to Home's.

D2. The background requests one visible trip page makes over ten minutes are counted before and after C1, and the difference is reported to Cam with the Hobby allowance from spec 2026-12-11 in mind.

## E. Words

E1. `CONTEXT.md`: a **Tomorrow view** entry; the **Today view** entry says the Tomorrow tab opens it.
E2. ADR 0063 is amended (B). ADR 0083 is amended (C).
E3. Help guide: Tomorrow, and what a slow tap shows.
E4. A Release note for the Tomorrow view.
E5. Usage records the Tomorrow view as its own screen.

## Out of scope

- Moving the servers or database.
- Held copies for any other page.
- A Tomorrow tile on the wide-screen Home.
- Stepping the Tomorrow view on to later days.

## How it ships

Branch `feat/tomorrow-view` off `main`. Screenshots of the Tomorrow view (plan, empty day, last-but-one day) and of a slow tap's skeleton go to Cam before the branch is reported finished. No schema change. No `Resolves-Feedback:` trailer: the note this grew from (`cmxpznu5l000108jtmw9x0el6`) is closed by the 2026-12-16 work once production is confirmed.
