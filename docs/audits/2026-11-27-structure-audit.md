# Structure audit, 27 November 2026

What the October and November features did to TEEPEE's structure: what is crowded,
buried or duplicated, and whether the overlays still behave as one family. Nothing in
the app changes before the trip; this is the to-do list for afterwards. Spec:
`docs/specs/2026-11-27-structure-audit.md`.

## 1. Summary

The ten highest-ranked findings, one line each (rank 1 gets in the way while travelling,
rank 2 while planning or is a minor cost while travelling).

1. **S-36 (rank 1)** Mid-trip, Home and the Day view are two versions of today, each missing what the other has: Home has Now / next, Directions back and tonight's stay open with its confirmation; the Day has the travel-time warnings and hop mode.
2. **S-12 (rank 1)** On a phone the Day view puts tonight's stay after the whole plan, folded shut, so the address and confirmation number are a scroll and a tap away; Home shows the same block open.
3. **S-13 (rank 1)** A Day's travel-time warnings sit in one "Getting around" box under the last row, not between the two rows they are about, and the hop-mode control exists only inside that box.
4. **S-26 (rank 1)** Whether the trip is Saved for offline is shown only in Settings, on the third phone screen; Home never says it.
5. **S-02 (rank 2)** The "8 open from the 19 Oct review" line sits on the Travelling Home between the trip header and the day line; What's new is hidden there, this line is not.
6. **S-01 (rank 2)** Home a week out has three lists of what to sort out (Next steps, Still to book, Reminders) plus the Review pointer, and two of Next steps' four rows repeat Still to book.
7. **S-03 (rank 2)** Counts disagree across the app: Next steps 4 on a phone, Sort these out 50 on a desktop, 20 warnings and 27 notes on Summary, "Next payment: Nothing due" beside "To pay · 4 left".
8. **S-04 (rank 2)** The phone Home a week out opens on a world-zoom map with every pin piled in one corner; the countdown starts at the bottom of the first screen.
9. **S-37 (rank 2)** Mid-trip, the desktop Home shows the next Transport (number, stations, departure time) beside tonight's stay; the phone Home has no such line.
10. **S-40 (rank 2)** The phone Day's only add control is at the foot of the plan, under the Getting around box; Plan (S-08) and Wishlist (S-18) bury theirs the same way.

## 2. How this was judged

The lens is a phone in a station first ("can I find the thing"), a desktop while planning
second. I looked at every `ok` capture, all slices, both widths: the real trip a week out
(123, keyboard variants on one sheet), 9 demo-Phase captures and 8 hand-captured form sets;
of a clone moved 21 days back so today is Day 15 of 36 (the Travelling phase), these routes:
Home, Day, Plan, Money, Checklists, Files, More, Journal, Summary, Calendar, Settings,
Reviews on a phone; Home, Plan, Day on a desktop; the Wishlist List view. In the clone,
dates that moved into the past (Book by, due dates, reminders, cached hop times) are
artefacts and were not ranked; only one Now / next state (09:30) exists. Usage (one week,
two people) breaks ties. Legal and help pages were read at overview scale. Not captured:
chapters menu, Make it fit, Refund, admin. Paths: `deep/` and `overlay/` under
`shots/shots/`, `phase/` under `shots-phase/shots/`, `extra/` is `shots-extra/`, `travel/`
is `shots-travelling/shots/deep/`, `travel-extra/` is `shots-travelling-extra/`.
The screenshots, a full copy of the production database taken on 27 Nov, and a date-shifted
clone of it stay on the owner's machine, outside the repository.

## 3. Screens

Kinds: crowded, buried, duplicated, inconsistent. Rank: 1 gets in the way while
travelling, 2 while planning or a minor cost while travelling, 3 untidy. Screen counts are phone viewports (874 pt),
measured from full-page captures or tiled heights.

### Trip home

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-01 | A week out, Home carries three lists of what to sort out, Next steps (4), Still to book (10) and Reminders, plus the one-line Review pointer. Next steps' third and fourth rows ("Book … now: its book-by date has passed") are Still to book's first two rows, worded differently. Quick actions sit between Still to book and Reminders. Direction: one list (see section 7). | duplicated | About three screens from the header to the last Reminder. | Next steps and Reminders merge into "Sort these out"; Still to book stays a separate card below it with the same rows again. | `deep/home/deep/iphone17-pwa-light-part2.png`, `-part3.png`, `deep/home/deep/1440-light-part2.png` | 2 |
| S-02 | On the Travelling phone Home the Review line ("8 open from the 19 Oct review", a five-week-old Review) sits between the trip header and the day line. The Now / next card is still whole on the first screen, so it is a small oversight rather than a block: the line above it, `page.tsx:278`, hides What's new on the Travelling phone Home, and the Review line on line 279 has no such rule. CONTEXT.md's Today view leads with the day line and Now / next. | crowded | About 60 pt above the day line. | Full-width bar at the very top, above "Hey Cam". | `travel-extra/home-phone-fold.png`, `travel/home/deep/1440-light-fold.png`, `app/(app)/trips/[tripId]/page.tsx:279` | 2 |
| S-03 | Counts disagree. Phone Next steps says 4, desktop Sort these out says 50 for the same trip; Summary says 20 warnings and 27 notes; Checklists says 12 to do; Reviews says 8 open; the rail's Plan badge says 47. Desktop Home's "Next payment: Nothing due" sits beside Money's "To pay · 4 left", and Next steps' "Add booking confirmations (10)" sits beside Still to book's "10", which counts something else. Direction: one count, the merged list's, on both widths. | inconsistent | "4" badge. | "50" badge. | `deep/home/deep/iphone17-pwa-light-part2.png`, `deep/home/deep/1440-light-fold.png`, `deep/summary/deep/iphone17-pwa-light-fold.png`, `deep/budget/deep/1440-light-fold.png` | 2 |
| S-04 | A week out, the phone Home's first screen is a world-zoom route map: the Stops pile up as overlapping pins in one corner and one pin sits far away. The countdown hero starts at the bottom of that screen. Desktop leads with the countdown, then a map fitted to the main cluster with Route / "{region} · N stops" / Whole trip chips. (While Travelling the phone Home has no map; this is the Planning / Final prep layout, drawn a week out, in Final prep.) | inconsistent | Map first, countdown second. | Countdown first, useful map. | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/home/deep/1440-light-fold.png`, `components/trip/home/desktop/route-map-tile.tsx:88` | 2 |
| S-05 | The same hero says "7 days to go" on a phone and "7 sleeps to go" on a desktop and on the Trips list. Built 30 Nov, spec D18. | inconsistent | "days" | "sleeps" | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/home/deep/1440-light-fold.png` | 3 |
| S-06 | On the demo Past and Sketching trips, the phone Home's first screen is the What's new card and the cover; "That's a wrap" starts on the third screen. | buried | As described. | Not captured. | `phase/home/past/iphone17-pwa-light-fold.png`, `phase/home/sketching/iphone17-pwa-light-fold.png` | 3 |
| S-07 | A Past trip's Home still offers Reminders with "Add Reminder". | crowded | Last card. | Not captured. | `phase/home/past/iphone17-pwa-light-end.png` | 3 |
| S-36 | Mid-trip, Home and the Day view each show today's plan in full, row for row, with a way into the same journal (on the Day a prompt and a "Write an entry" button, not the open editor), and each holds something the other lacks. Home: the Now / next card (Directions, Directions back, Day map), tonight's stay open with address, confirmation and Copy. Day: the weather, the travel-time warnings with "This is fine" and hop mode, and tonight folded. Standing in a station there is no one screen for today. Home was opened 45 times this week and the Day 39 (usage), so both are where people look. Only the 09:30 Now / next state was captured. | duplicated | Home about four screens, Day about two and a half. | Home: Today tile, Day map, Next transport, Tonight; Day: plan, weather, Tonight folded. | `travel-extra/home-phone-full.png`, `travel-extra/day-phone-full.png`, `travel-extra/home-phone-row-open.png` | 1 |
| S-37 | The desktop Travelling Home shows "Next transport" (mode, number, stations, departure time) beside "Tonight's stay". The phone Home has no such line: its Now / next card shows the next timed thing today and, per CONTEXT.md, reaches the next departure only once today's timed things are over. The evening before a travel day, tomorrow's train is on the Day strip but not on the phone Home. Only the 09:30 state was captured. | buried | Absent. | Next to Tonight's stay. | `travel/home/deep/1440-light-part2.png`, `travel-extra/home-phone-full.png` | 2 |
| S-42 | A week out, the phone Home's first screen states the date range and the currency twice, in the trip header and again in the hero. | duplicated | Twice. | Once each. | `deep/home/deep/iphone17-pwa-light-fold.png` | 3 |

### Plan

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-08 | "Import a booking" is a header button on desktop, but below lg the header pills move after the list, so on a phone the only Import button follows the last Stop and the return Home card, about three and a half screens down; the round + opens Add a stop only. That was deliberate (`components/plan/plan-header-actions.tsx:81`, "deviation 6" of the phase-3 plan), made before Booking import was in daily use: the other Traveller started one 8 times this week, all on Plan (usage). | buried | End of page. | Header, beside Add a stop. | `components/plan/plan-header-actions.tsx:81`, `deep/plan/deep/iphone17-pwa-light-end.png`, `deep/plan/deep/1440-light-fold.png` | 2 |
| S-09 | Every scheduled Stop card's largest control is a nights stepper (minus, "4n", plus), shown on Stops that are booked, and mid-trip on Stops already behind you. A longer stay pushes later Stops forward only where they would overlap, stopping at a Pinned Stop; a shorter one moves nobody (ADR 0038 rule 3). Still, one stray tap changes a booked stay's dates and can shift what follows. | crowded | The phone row shows a nights pill, not the stepper. | Stepper on every Stop card except the Surprise one, past ones included. | `deep/plan/deep/1440-light-part2.png`, `travel/plan/deep/1440-light-fold.png` | 2 |
| S-10 | Stop cards count their things to do as "20 plans" and ideas as "2 ideas"; CONTEXT.md's word is "thing to do", and "plan" already means the itinerary arrangement. | inconsistent | "· 20 pl…" under the Stop name. | "20 plans" chip. | `deep/plan/deep/1440-light-part2.png`, `deep/plan/deep/iphone17-pwa-light-part2.png` | 3 |
| S-11 | An open Stop on desktop gives half its width to an empty dashed "Add an idea" box the full height of the stay card beside it. | crowded | Not applicable (Stop opens as a sheet). | As described. | `deep/plan/deep/1440-light-fold.png` | 3 |
| S-38 | Mid-trip, Plan and the Calendar Agenda open at the trip's first day with no mark for today. On a phone the current Stop is about two screens down the Plan and the Agenda starts fourteen days back. | buried | Opens at day 1. | Opens at day 1. | `travel/plan/deep/iphone17-pwa-light-fold.png`, `travel/plan/deep/1440-light-fold.png`, `travel/calendar/deep/iphone17-pwa-light-fold.png` | 2 |

### Day

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-12 | Tonight's stay comes after the whole Day plan, the Getting around box and the add control, and starts folded: the address, confirmation number and check-in time need a tap. Mid-trip it is at the foot of the second screen; on the check-in day the check-in row shows only a file link. The Travelling Home shows the same stay open, with Copy and Directions back, straight after the plan. The fold is a decision: spec 2026-09-29 D1 ("Tonight card expands in place") and DAY_VIEW §2's right-column place (`tonight-card.tsx:15`). This finding argues for overturning D1 on a phone while Travelling: show it open near the top, as Home does. | buried | Foot of the page, folded. | Second in the right column, under the weather, folded. | `travel-extra/day-phone-full.png`, `travel-extra/home-phone-full.png`, `travel/day-checkin/deep/iphone17-pwa-light-part3.png`, `components/trip/day/tonight-card.tsx:15`, `components/trip/day/day-slot.tsx:136` | 1 |
| S-13 | Travel-time warnings for the day are collected in a Getting around box under the last row, not between the two things they are about: mid-trip, a warning about the first two rows is read after the sixth. The hop-mode menu (Automatic / Walk / Public transport / Drive) appears only on a warning or inside the folded "All hops". (The clone's hop times may be live or missing; the finding is the box's place, not its numbers.) | buried | Box after the last row. | Same, at the foot of the plan card. | `travel-extra/day-phone-full.png`, `deep/day-checkin/deep/iphone17-pwa-light-part3.png`, `extra/hop-mode-phone.png` | 1 |
| S-14 | Each row has two icon buttons side by side: a directions arrow and an unlabelled calendar-cross that unschedules the row. On a desktop the second is labelled "Unschedule". An Undo toast follows (`components/trip/unschedule-item-button.tsx:43`), so a slip is recoverable. | inconsistent | Icon only. | Icon and word. | `travel-extra/day-phone-fold.png`, `travel/day/deep/1440-light-fold.png`, `components/trip/unschedule-item-button.tsx:43` | 3 |
| S-15 | A week out, the weather card fills about a sixth of the first phone screen above the plan. While Travelling it folds to one line, as CONTEXT.md's Day view says. | crowded | Full card before; one line while Travelling. | Right column. | `deep/day/deep/iphone17-pwa-light-fold.png`, `travel-extra/day-phone-fold.png`, `components/trip/day/day-slot.tsx:66` | 3 |
| S-16 | Desktop Day has two add controls, "Add to this day" in the header and "Add something else" at the foot of the plan. Built 30 Nov, spec D8. | duplicated | One (see S-40). | Two. | `deep/day/deep/1440-light-fold.png`, `deep/day/deep/1440-light-part2.png` | 3 |
| S-17 | Tapping a row's title opens the full edit form until the trip is Travelling, and on a desktop always. On a Travelling phone it opens the read-only sheet with Edit one step further, as designed (CONTEXT.md Today view). The desktop never gets the read-first sheet. | inconsistent | Form before Travelling, details sheet after. | Always the form. | `travel-extra/home-phone-row-open.png`, `components/trip/day-entry-link.tsx:53` | 3 |
| S-40 | The phone Day's only add control is "Add to this day" at the foot of the plan, under the Getting around box; the phone header has none. On the second most opened screen it repeats the pattern of S-08 (Plan) and S-18 (Wishlist): on a phone, `PageHeader` actions disappear below md and the add control drops to the end of the list. | buried | Foot of the plan. | Header button. | `travel-extra/day-phone-full.png`, `deep/day-checkin/deep/iphone17-pwa-light-part3.png`, `components/ui/page-header.tsx:73` | 2 |
| S-41 | The Day's travel-time card is titled "Getting around", which is also the name of a Category of thing to do (GETTING_AROUND in CONTEXT.md). Built 30 Nov, spec D4. | inconsistent | Same. | Same. | `travel-extra/day-phone-full.png` | 3 |

### Wishlist

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-18 | On a phone the only add control is the "Add an idea" menu after the last idea card in List view; Map view has none, and the header has only Share and the bell. Desktop has "Add an idea" in the header in both views (it is a `PageHeader` action, hidden below md). | buried | List view only, at the bottom. | Header button. | `travel-extra/wishlist-list-phone.png`, `travel-extra/wishlist-list-desktop.png`, `app/(app)/trips/[tripId]/wishlist/page.tsx:353`, `components/ui/page-header.tsx:73` | 2 |
| S-19 | The List view stacks four bands before any idea: the Near chips, the List / Map switch on a row of its own, the Globe suggestions line, then the cards. Each card is about a quarter of a phone screen: category, edit pencil, overflow, title, near-Stop, place, the three-way vote and "Schedule this", so two ideas fill about 0.6 of a screen and the List view with its bands runs to about 1.3 screens. Card actions differ by width (phone: pencil and overflow; desktop: notes, pencil and delete). Mid-trip the chips still default to All rather than today's Stop. Cam's Feedback note `cmwvw7t6d000408grxu3cx9hn` asks for a redesign. | crowded | About a quarter of a screen per card; the add menu below them. | Three-column grid at 1440 with a dashed Add tile; list or map, never both. | `travel-extra/wishlist-list-phone.png`, `travel-extra/wishlist-list-phone-2.png`, `travel-extra/wishlist-list-desktop.png` | 2 |
| S-20 | "Add an idea, Type it in" opens the full Item form, with Stop "No stop yet", Date, Start and End time, though an idea is the unscheduled form; scheduling has its own dialog. | crowded | Same form. | Same form. | `overlay/wishlist-add/iphone17-pwa-light.png`, `overlay/wishlist-add/mbp14-light.png` | 3 |

### Money

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-21 | Exchange rates are a card on the desktop; on a phone they appear only inside the All costs dialog, mid-trip included, when converting a price matters most. "Split with 2" is a desktop-only header action. | buried | Inside All costs. | Right column. | `components/money/to-pay-panel.tsx:265`, `components/ui/page-header.tsx:73`, `travel/budget/deep/iphone17-pwa-light-fold.png`, `deep/budget/deep/1440-light-part2.png` | 2 |
| S-22 | "Where it goes" is a dropdown on a phone and a three-way switch on a desktop; Summary repeats its category totals as "Budget summary". | duplicated | Dropdown. | Switch. | `deep/budget/deep/iphone17-pwa-light-part2.png`, `deep/budget/deep/1440-light-fold.png`, `deep/summary/deep/iphone17-pwa-light-end.png` | 3 |

### Summary

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-23 | About ten phone screens: four stat tiles, a world map, "Itinerary at a glance" (a third itinerary after Plan and Calendar), 47 Flags as one card each (20 warnings, 27 notes, each walking-time one with its own "This is fine"), then Budget summary. Most warnings repeat what each Day's Getting around box already says; none are grouped by day. Opened twice this week (usage). | crowded | About ten screens. | Flags in one column across two-thirds of the width, the last third empty. | `deep/summary/deep/iphone17-pwa-light-part8.png`, `-part10.png`, `-end.png`, `deep/summary/deep/1440-light-part4.png` | 2 |
| S-24 | A Past trip's Summary still offers "Make it fit". | crowded | Under Trip health. | Not captured. | `phase/summary/past/iphone17-pwa-light-part4.png` | 3 |

### Calendar

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-25 | On a phone Calendar opens in Agenda: every day of the trip in full, about eighteen screens, a second day-by-day reader beside Days. It is the one place a check-in row shows the stay's confirmation number (see S-12). Agenda as the phone default is by design (DESIGN-BRIEF C6), written before Days became a tab. Mid-trip it still starts at day 1 (S-38). | duplicated | Agenda, about eighteen screens. | Month grid; the second month needs the arrow. | `deep/calendar/deep/iphone17-pwa-light-fold.png`, `-part14.png`, `deep/calendar/deep/1440-light-fold.png` | 2 |

### Checklists

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-27 | Checklists opens on Reminders, including an "Earlier" group of past ones still showing "Got it"; the Pre-trip / Packing / Shopping switch starts on the third phone screen. Reminders also appear on Home and in each Stop's extras. Each phone checklist row carries four icon buttons (up, down, edit, delete). Mid-trip the Earlier group is longer (partly the clone's moved dates). | buried | Third screen. | Below a full-width Reminders card. | `deep/checklists/deep/iphone17-pwa-light-part3.png`, `travel/checklists/deep/iphone17-pwa-light-part3.png`, `overlay/stop-extras/mbp14-light.png` | 2 |

### Files

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-28 | About thirty files over seven phone screens, grouped by kind (Stops, Things to do, Transport, Accommodation) and named by upload filename, with no date order or search. Mid-trip it still leads with "Booking confirmations to add" and puts the coming days' tickets nowhere in particular. A Day row links its own files, so this is the fallback, but it is the only list of everything. | crowded | About seven screens. | Three-column grid. | `deep/files/deep/iphone17-pwa-light-part5.png`, `travel/files/deep/iphone17-pwa-light-fold.png`, `deep/files/deep/1440-light-part3.png` | 2 |

### Settings

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-26 | Whether the trip is Saved for offline ("Saved for offline · 2h ago", "Not saved yet", "Save again") is shown only in Settings, on the third phone screen. Home and the Trips list never say it, and it decides whether anything works in a station with no signal. The app-wide OfflineBanner says you are offline, not whether the trip is saved. The Settings placement came from ADR 0016's amendment; the ADR's first aim was a warm that is "invisible and automatic", so a Home line partly reverses that, deliberately. (The captures read "Not saved yet" because the service worker registers only in production, `components/pwa-register.tsx:23`.) | buried | Third screen. | Right column, second screen. | `app/(app)/trips/[tripId]/settings/page.tsx:234`, `deep/settings/deep/iphone17-pwa-light-part3.png`, `travel-extra/home-phone-full.png` | 1 |
| S-29 | Settings runs about six phone screens mixing trip details, three feature switches, offline, Travellers (with each one's phone and emergency contact), share links, the digest, the calendar feed, two driving-estimate tuning numbers and the danger zone. The Travellers' contact details sit near the end; they are entered in Account. Direction: Travellers and their contacts open from the trip header's avatars; the switches and driving estimates fold under "More settings". | crowded | About six screens. | Two columns. | `deep/settings/deep/iphone17-pwa-light-part5.png`, `deep/settings/deep/1440-light-fold.png`, `deep/account/none/iphone17-pwa-light-part2.png` | 2 |

### Shell and navigation

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-30 | The phone tab bar is Home, Plan, Days, Money, More; More holds ten: Calendar, Summary, Reviews, Wishlist, Journal, Checklists, Files, Activity, Settings, Help (ADR 0061 kept it for eight). Mid-trip the Home's quick actions reach Journal, Files and Checklists in one tap, so More matters less while travelling. Cam opened More 6 times this week, Settings 3 of them (usage). Direction: Settings moves to the trip header, Help to the account menu, leaving eight. | buried | Ten-row sheet. | Everything in the rail. | `overlay/mobile-more/iphone17-pwa-light.png`, `travel-extra/home-phone-full.png` | 3 |
| S-31 | The floating Feedback button covers content on every screen: the Next steps count on the phone Home, a Stop's nights pill on the phone Plan, a row's icons on the phone Day, a row chevron on desktop Home. Direction: move it into the account menu on trip pages, or dock it in the tab bar's More. | crowded | Over content. | Over content. | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/plan/deep/iphone17-pwa-light-fold.png`, `travel-extra/day-phone-fold.png`, `deep/home/deep/1440-light-fold.png` | 2 |
| S-32 | Activity is a flat list of the last 100 changes with field-by-field diffs, not grouped by day; about nine phone screens. Opened once this week (usage). | crowded | About nine screens. | Long single column. | `deep/activity/deep/iphone17-pwa-light-part4.png`, `deep/activity/deep/1440-light-fold.png` | 3 |
| S-39 | Mid-trip the Journal page shows an empty editor (text box, photo, share switch) for every day so far, newest first, about seven and a half screens on day 15; the same editor also sits on Home, and the Day shows a prompt and a "Write an entry" button for it. | duplicated | About seven and a half screens of empty editors. | Not judged. | `travel/journal/deep/iphone17-pwa-light-fold.png`, `travel-extra/home-phone-full.png` | 3 |

### Forms (Transport, Item, Cost)

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-33 | Editing a booked flight that is one leg of a Connection shows 23 controls before Save on a phone (counting the six mode buttons as one): mode, From, Departure point, To, two times, airline, flight number, seat, terminal, gate, booking ref, Position in plan, Booking state, cost and currency, Settlement, Paid, You paid and its currency, Date paid, Notes, files. "From" (a Stop) and "Departure point" (a place search) ask for the origin twice. The details a traveller looks up (flight number, seat, terminal) start on the second screen. Ticking "This flight includes a layover" inserts five fields, and its "Second flight number" sits above the first flight's "Flight number". | crowded | About four screens. With the viewport shortened to stand in for a keyboard, two fields show between the title and a three-button footer (`overlay/transport-edit/iphone17-pwa-light-kbd.png`). | Two columns, still scrolls. | `extra/transport-edit-flight-connection-phone-full.png`, `extra/transport-edit-flight-layover-box-phone-full.png`, `extra/transport-add-desktop-full.png` | 2 |
| S-34 | Cost on a form takes two shapes: the Item form shows an open Cost field (placeholder "0.00" and the currency code) when empty; the Transport form shows a folded "+ Add cost". The booking reference is labelled three ways: "Booking ref · only people on the trip see this" (Transport), "Booking reference" (Item), "Booking confirmation" (Accommodation). | inconsistent | Same. | Same. | `extra/item-edit-phone-full.png`, `extra/transport-add-phone-full.png`, `overlay/accommodation-add/mbp14-light.png` | 3 |
| S-35 | Add forms say "Save this … first, then reopen it to attach files" (Transport, Marker) or "to add a photo" (Item), so attaching a ticket to a new leg is save, close, find, reopen. | buried | Same. | Same. | `extra/transport-add-phone-full.png`, `overlay/item-add/mbp14-light.png`, `overlay/marker-add/mbp14-light.png` | 3 |
| S-43 | On the Cost part of a form, the Settlement switch ("Paid before you go" / "Paid on the trip") sits directly above a separate "Paid" tick box, so it reads as two payment states; Settlement is when it will be paid, Paid is whether it has been. | inconsistent | Same. | Same. | `extra/cost-edit-paid-phone.png`, `extra/transport-edit-flight-connection-phone-full.png` | 3 |

### Routes with no structural finding

- **Today** (`/today`): the same screen as Home in every Phase captured, Travelling included (`travel/today/deep/iphone17-pwa-light-fold.png`).
- **Reviews**: one long column of Finding cards with Apply / Open the day / Dismiss and a History list; long but orderly (`travel/reviews/deep/iphone17-pwa-light-fold.png`). Its open count is part of S-03. The `feedback-reviews` overlay captures are the Feedback panel, not this page.
- **More** (`/more`): the same ten destinations as the More sheet, as cards (`travel/more/deep/iphone17-pwa-light-fold.png`); see S-30.
- **Trips list, Globe, Account, New trip**: no finding beyond S-29's note that contact details are entered in Account (`deep/trips/none/iphone17-pwa-light-fold.png`, `deep/globe/none/iphone17-pwa-light-fold.png`, `deep/account/none/iphone17-pwa-light-part2.png`, `deep/new-trip/none/1440-light-fold.png`).
- **Help (both), What's new, Privacy, Terms, not found, landing page**: long reading pages, read at overview scale; nothing structural.
- **Print, Share**: Print is `blank-pictures`; Share was not judged.
- **Admin**: a gap (the scratch user cannot open it).

## 4. Overlays

`overlay-inventory.json` lists 103 overlays. The command palette is left out of the family
(it is a search tool with its own rules), leaving 102. Forms: "bottom sheet" is the phone
sheet up to 90 % of the height; "full sheet" fills the screen; "centred dialog" is the
desktop modal; "menu" and "popover" are anchored to their trigger; "not offered" means the
overlay does not exist at that width.

### The inventory, by job

| job | primitive | phone | desktop | count | overlays |
|---|---|---|---|---|---|
| read | Dialog | bottom sheet | centred dialog | 11 | `all-costs`, `card-attachments`, `card-notes`, `details-sheet`, `feedback-picture`, `idea-detail`, `item-photo`, `stay-detail`, `still-to-book`, `stop-extras`, `wishlist-suggest` |
| read | Dialog (size full) | full sheet | centred dialog | 2 | `day-map`, `plan-route-map` |
| read | hand-rolled Radix | full sheet | not offered (inline) | 1 | `stop-sheet` |
| read | Popover | not offered | popover | 1 | `notes-popover` |
| read | Popover | popover | popover | 1 | `attachments-popover` |
| read | Sheet (docked) | bottom sheet | floating card | 1 | `whats-around` |
| edit | FormDialog | bottom sheet | centred dialog | 7 | `accommodation-form`, `chapter-form`, `item-form`, `reminder-form`, `schedule-item`, `stop-edit`, `transport-form` |
| edit | Dialog | bottom sheet | centred dialog | 22 | `add-from-globe`, `add-stop`, `adjust-dates`, `booking-import`, `checklist-edit-item`, `cost-editor`, `cover-uploader`, `file-move`, `file-title`, `fork-create`, `fork-rename`, `globe-share`, `make-it-fit`, `marker-form`, `name-dialog`, `other-cost-editor`, `packing-save-template`, `paid-how-much`, `rate-cell`, `refund`, `sign-in`, `surprise-for` |
| edit | Popover (field picker) | popover | popover | 2 | `currency-picker`, `location-picker` |
| edit | Sheet (docked, non-modal) | bottom sheet | floating card | 1 | `feedback` |
| confirm | ConfirmDialog | short bottom sheet | centred dialog | 20 (29 call sites) | `confirm-admin-errors`, `confirm-admin-people`, `confirm-attachment`, `confirm-calendar-feed`, `confirm-chapters`, `confirm-checklist-delete`, `confirm-cost-editor`, `confirm-globe-view`, `confirm-invite` (2), `confirm-item-form`, `confirm-itinerary` (8), `confirm-journal` (2), `confirm-marker-form`, `confirm-note-delete`, `confirm-reminder-delete`, `confirm-review`, `confirm-shopping-delete`, `confirm-to-pay`, `confirm-wishlist`, `sign-out-offline` |
| confirm | hand-built Dialog | bottom sheet | centred dialog | 9 (9 call sites) | `delete-paid`, `delete-stop`, `delete-trip`, `drop-stop`, `duplicate-trip`, `fork-discard`, `leave-new-trip`, `packing-delete-template`, `promote-fork` |
| menu | DropdownMenu | menu | menu | 15 | `apply-template`, `card-actions-menu`, `chapters-menu`, `checklist-move`, `day-picker`, `day-section-add`, `hop-mode`, `idea-picker`, `notifications`, `plan-switcher`, `share-day-picker`, `to-pay-row-menu`, `traveller-menu`, `trip-switcher`, `wishlist-add-menu` |
| menu | Sheet (drag handle) | bottom sheet | menu | 1 | `day-add-sheet` |
| menu | Sheet | bottom sheet | not offered | 2 | `stop-actions` (its desktop form is `card-actions-menu`), `more-sheet` (the tab bar is phone-only) |
| menu | Dialog used as a menu | bottom sheet | centred dialog | 2 | `assign-chapter`, `share-chooser` |
| menu | Popover | popover | popover | 2 | `more-ideas`, `trips-overflow` |
| menu | hand-rolled portal | not offered | popover | 1 | `search-panel` |
| explain | Dialog | bottom sheet | centred dialog | 1 | `welcome` |

Explanation is otherwise done inline: 24 `<details>` blocks across 13 files. `welcome` is
the only overlay whose job is explaining.

### Where the family breaks

| id | inconsistency | evidence | rank |
|---|---|---|---|
| O-01 | Menus have two phone forms. The two busiest phone menus, Stop actions and Add to this day, are bottom sheets with a drag handle (`DragSheetContent`, part of the 22 Nov phone-sheets work); the other 15 menus, including hop mode, Add an idea, a To pay row's menu, the Traveller menu and the overflow menu on Transport, Stay and item cards, are still small anchored menus. Share and Assign to chapter are Dialogs that are only a list of buttons. | `overlay/stop-menu-phone/iphone17-pwa-light.png`, `overlay/day-add-sheet-phone/iphone17-pwa-light.png`, `extra/hop-mode-phone.png`, `overlay/share-trip/iphone17-pwa-light.png` | 2 |
| O-02 | Three breakpoints decide phone versus desktop: Dialog switches at 640 px (`lib/viewport.ts:2`), the docked Sheet and Add to this day at 768 px, the Stop sheet and Stop actions at 1024 px. A 700 px window gets centred dialogs but phone menus and a full-screen Stop. | `lib/viewport.ts:2`, `components/day/day-add-menu.tsx:94` | 3 |
| O-03 | Five confirm styles: ConfirmDialog (20), nine hand-built Dialogs (delete-stop with a preview of what goes, delete-trip and promote-fork with typed confirmation, duplicate-trip with a name field, delete-paid with a refund question per Cost), and FormDialog's inline "Discard changes?" panel. They look alike in the captures; the difference is that the nine re-implement focus, footer and pending state. | `overlay/delete-stop/mbp14-light.png`, `overlay/delete-trip/iphone17-pwa-light.png`, `overlay/duplicate-trip/mbp14-light.png` | 3 |
| O-04 | 22 overlays that hold forms are plain Dialogs, so a backdrop tap or a downward swipe throws away what was typed; the 7 FormDialogs ask first. Among the 22: the Cost editor, Refund, Add a Stop, Booking import and Marker form. | `components/ui/form-dialog.tsx:99`, `overlay/other-cost-add/iphone17-pwa-light.png` | 2 |
| O-05 | Add Reminder is a dialog on a phone and an inline form on the desktop Checklists page; Edit Reminder is a dialog at both widths. | `overlay/reminder-add/iphone17-pwa-light.png`, `overlay/reminder-add-desktop/mbp14-light.png`, `overlay/reminder-edit-desktop/mbp14-light.png` | 3 |
| O-06 | The same Notes and Attachments content is built twice: a Dialog on phones (`card-notes`, `card-attachments`) and a Popover from 640 px (`notes-popover`, `attachments-popover`). The Globe's attachment popover stays a popover on a phone. | `components/trip/card-action-cluster.tsx:158`, `components/trip/card-action-cluster.tsx:175`, `components/trip/note-thread.tsx:226` | 3 |
| O-07 | What's around and Feedback use the same docked Sheet; Feedback is non-modal (the page stays usable), What's around is modal with a scrim, though both float bottom-right as cards. | `components/trip/whats-around-sheet.tsx:148`, `overlay/feedback/mbp14-light.png` | 3 |

### The read-only overlays, in depth

Seventeen overlays exist to show something. Seen together, they do not agree on what
"read" means.

- **Read and nothing else.** `day-map`, `plan-route-map`, `item-photo`, `feedback-picture`
  and `details-sheet` only show. `details-sheet` is the model: the Travelling phone's
  read-first view of a Transport, stay or thing to do (when, ticket, address, Directions,
  notes) with one Edit button (`travel-extra/home-phone-row-open.png`,
  `components/trip/day-entry-link.tsx:53`). It is offered only while Travelling or Past on
  a phone; everywhere else the same tap opens the form.
- **Read that writes.** Four read overlays carry add, edit or delete inside them, so
  further dialogs open on top: `stay-detail` (Edit, Delete, Add a stay, notes, costs,
  files), `idea-detail` (a Pick a day menu and Edit, a menu over a dialog), `stop-extras`
  (Add a reminder, Bring back, edit pencils; `overlay/stop-extras/mbp14-light.png`) and
  `all-costs` (each row's menu opens Partly paid, Refund, Edit, Delete; it also holds the
  phone's only exchange rates, S-21). `wishlist-suggest` is filed as read but is an adder
  (pick a Stop, add suggestions) and belongs with edit.
- **Read as navigation.** `still-to-book` is a list whose rows take you elsewhere.
  `notifications` is filed as a menu but is a read-only feed.
- **Read in a different frame.** `stop-sheet` is the only overlay built on raw Radix: full
  screen, a Back arrow instead of the shared Close, its own actions button, and on desktop
  no overlay at all (the Stop opens inline). `whats-around` floats as a modal card on
  desktop.
- **The Day map** is the one read overlay that works the same at both widths and ends in
  real actions out of the app (Google Maps, Apple Maps):
  `overlay/day-map/iphone17-pwa-light.png`.

The pattern worth copying is `details-sheet` plus the Day map: an overlay that reads, with
one button, Edit, that hands over to editing, and its links out to another app in the content.

### The proposed rule

One form per job per width, switching at 768 px (md), the width where the tab bar gives
way to the rail. Today Dialog, FormDialog and ConfirmDialog switch at 640 px
(`lib/viewport.ts:2` and the `sm:` classes in `components/ui/dialog.tsx`); moving them to
768 px is a change inside those two files with no per-overlay edit, and only windows
between 640 and 768 px would see a difference. Counts are by form, over the 102 overlay
entries in the family, ignoring that band; confirms are also counted by call site.

| job | phone | desktop | why | already comply | would change |
|---|---|---|---|---|---|
| read | bottom sheet; full sheet for maps and the Stop | centred dialog; full size for maps; the Stop stays inline (not an overlay) | 14 already do this. A read overlay carries one button, Edit, which hands over to the edit overlay; links out (Directions, Open in maps, files) sit in the content. Adding and deleting live in the edit overlay. | 14: `day-map`, `plan-route-map`, the 11 read Dialogs, and `stop-sheet` (full sheet on a phone, inline on desktop) | 3 by form: `notes-popover` and `attachments-popover` become the Dialog the phone already uses (one component instead of two); `whats-around` becomes a centred dialog. 4 by behaviour: `stay-detail`, `idea-detail` and `stop-extras` lose their in-place writes to the edit overlays they already open (stay form, item form, reminder form); in `all-costs` a row opens Edit Cost, which already holds Paid, Refund and Delete, and the rates move onto the Money page (S-21). Primitive only: `stop-sheet` is rebuilt on Dialog size full, phone only. |
| edit | bottom sheet | centred dialog | Already the form of 29 of 32. Every one goes through FormDialog so a stray tap or swipe asks before discarding. | 29 by form (7 of them FormDialogs already) | 0 by form; 22 Dialogs move onto FormDialog (no visual change). Named exceptions: `feedback` stays a non-modal docked card (writing while looking at the page is its point); `currency-picker` and `location-picker` stay anchored pickers inside a form. Desktop Add Reminder (inline today) becomes the same dialog as Edit Reminder. |
| confirm | short bottom sheet | small centred dialog | All 29 entries (38 call sites) already look like this. One component, ConfirmDialog, given a body slot for a preview list, a typed name or a single field, so the nine hand-built ones stop re-implementing focus and footer. | 29 entries, 38 call sites by form | 0 by form; 9 entries (9 call sites) move onto ConfirmDialog: `delete-paid`, `delete-stop`, `delete-trip`, `drop-stop`, `duplicate-trip`, `fork-discard`, `leave-new-trip`, `packing-delete-template`, `promote-fork` |
| menu | bottom sheet (action sheet, drag handle) | anchored menu | Thumb reach, and the form the two busiest phone menus already use. One responsive menu component (DropdownMenu from md, the drag sheet below) converts the rest without touching their items. | 4: `day-add-sheet`, `stop-actions`, `more-sheet`, and `search-panel` (desktop-only, anchored) | 19 by form: the 15 DropdownMenus (including `card-actions-menu`, an anchored menu on phones for Transport, Stay and item cards) and 2 popover menus change their phone form; `share-chooser` and `assign-chapter` become anchored menus on desktop. |
| explain | inline (`<details>` or a dismissable card) | inline | Explanation should sit next to what it explains; the app already does this 24 times. | 0 overlays (24 inline uses) | 0; `welcome` is the one named exception, a first-run greeting. |

The Stop sheet stands in for a page (inline on desktop), so it keeps its actions menu; `wishlist-suggest` is counted as read by form but follows the edit rule.

By form, 76 of the 102 entries already comply (read 14, edit 29, confirm 29, menu 4),
22 would change (read 3, menu 19, `card-actions-menu` among them) and 4 are named
exceptions (`feedback`, the two field pickers, `welcome`). A further 32 would swap primitive with no visible change (22 onto
FormDialog, 9 onto ConfirmDialog, `stop-sheet` onto Dialog). Considered and rejected: a
desktop side panel for read. `Sheet` has a `side="right"` variant, but no caller uses it,
so adopting it would change 15 overlays to gain one thing (keeping the Plan visible), which
no capture showed being missed.

## 5. Known pain carried in

Every row of `known-pain.md` still open ("yes", "probable", "by decision", "undecided"):

| known pain | screen | maps to |
|---|---|---|
| Feedback `cmwvw3cz9000108l97q28lohy`: "Open in Google Maps / Apple Maps" should be more obvious | Trip home | Partly met while Travelling: the phone Home's Now / next card has Directions, Directions back and Day map, and the desktop Home's Day map tile has Google Maps and Apple Maps buttons (`travel-extra/home-phone-fold.png`, `travel/home/deep/1440-light-fold.png`). The Planning Home's map has none (S-04). |
| Feedback `cmwvw1co3000008l9qpwpn82w`: "Day map should start from the stay" | Day | met in code (merged 26 Nov, commit 5ce50327); open only until resolved |
| Feedback `cmwvw7t6d000408grxu3cx9hn` (still "unknown"): Wishlist "everything stacked" | Wishlist | S-18, S-19, S-20, and canvas page 1 |
| K3: weather card stays light in dark theme | Day | not structural |
| S7 at 320 px: the Feedback button covers the sunset time | Day | S-31 |
| Account: digest service status shown to every Traveller | Account | not structural (a permission question) |
| Schedule Item: "Pick another date" is coral and reads as an error | Wishlist | not structural; visible in `overlay/schedule-item/iphone17-pwa-light.png` |
| Overlapping things to do read "only 0 min" | Day, Summary | not structural; forwarded below |
| `flagHardEndDate` keeps stored date wording | warnings | not structural (by design) |
| Money: Place dot takes the Chapter colour | Money | not structural |
| Money: Transport cost has no mode tile | Money | not structural |
| Plan: leg pill uses a plane icon (undecided) | Plan | not structural |
| Files: confirmations use the paperclip tile (undecided) | Files | not structural |
| Trip home: SpendSoFarCard compact is hand-built | Trip home (travelling) | not structural |
| Activity: lines with no mode tile (undecided) | Activity | not structural |
| Wishlist, Calendar agenda: Stop names with no colour (undecided) | Wishlist, Calendar | not structural; the Wishlist redesign (canvas page 1) can settle it |
| Trip home, Day, Trips list have no PageHeader (by design) | several | not structural |
| Home (Travelling) "not seen" in a browser | Trip home | now seen in the clone: S-02, S-36, S-37 |

Rows marked "unknown" in `known-pain.md` stay unknown here except one: the "no gap" wording
(`lib/flags.ts:84` rewrites "only 0 min") does not cover the variant "0 min, and it's a
~0 min walk", which the Day shows (`deep/day-checkin/deep/iphone17-pwa-light-part3.png`).
The keyboard row (Save off screen on two phone sheets): the shortened-viewport capture keeps
Save visible on Transport edit with two fields of room, which a real keyboard may not match.
The 800 ms tap delay, layout shifts, the Feedback panel's width and the Deep Review
confirmation still need a phone.

**Forwarded, not structural.** A "~0 min walk" travel-time warning between two places that
are clearly apart (a travel-time bug). The phone Plan's return Home-base card says back a
day earlier than the last leg arrives (`deep/plan/deep/iphone17-pwa-light-end.png`). The
desktop Travelling Home's hero clips the big day number at the card's foot
(`travel/home/deep/1440-light-fold.png`).

## 6. Ranked list

Every rank 1 and rank 2 finding, in order. Within a rank, screens opened more this week
come first (Trip home 45 opens, Day view 39, Plan 34, Money 8, Calendar 5, Settings 4,
Checklists, Wishlist, Summary 2 each), then the forms and overlay-wide work.

**Rank 1: gets in the way while travelling**

1. S-36 Home and Day: two versions of today, each missing what the other has. Built 30 Nov, spec D1, D2.
2. S-12 Day: tonight's stay at the foot, folded; show it open near the top, as Home does. Built 30 Nov, spec D3.
3. S-13 Day: travel-time warnings and hop mode in a box at the foot; put each between its two rows. Built 30 Nov, spec D4.
4. S-26 Settings: Saved for offline only in Settings; say it on Home. Built 30 Nov, spec D5.

**Rank 2: gets in the way while planning, or is a minor cost while travelling**

5. S-02 Trip home: the Review line above the day line on the Travelling Home. Built 30 Nov, spec D7 (moved off the top of the Travelling Home, and now under Next steps on every Home with D6).
6. S-01 Trip home: three lists and a pointer, one repeating another. Built 30 Nov, spec D6.
7. S-03 Trip home: counts that disagree; show one. Built 30 Nov, spec D6.
8. S-04 Trip home: world-zoom map first on a phone, countdown second. Built 30 Nov, spec D7.
9. S-37 Trip home: the next Transport on the desktop Home, not on the phone. Built 30 Nov, spec D2.
10. S-40 Day: the phone's only add control at the foot of the plan. Built 30 Nov, spec D8.
11. S-08 Plan: Import a booking at the foot of the phone Plan (8 imports this week). Built 30 Nov, spec D8.
12. S-09 Plan: nights stepper as the biggest control on booked and past Stops. Built 30 Nov, spec D9.
13. S-38 Plan and Calendar: open at day 1 mid-trip, no mark for today. Built 30 Nov, spec D9.
14. S-31 Shell: the Feedback button over content. Built 30 Nov, spec D10.
15. S-21 Money: exchange rates and Split with N hidden on a phone. Built 30 Nov, spec D11.
16. S-25 Calendar: an eighteen-screen Agenda duplicating Days. Built 30 Nov, spec D12.
17. S-29 Settings: six screens of mixed sections; Travellers' contacts near the end. Built 30 Nov, spec D13.
18. S-27 Checklists: Reminders first, lists on the third screen. Built 30 Nov, spec D11.
19. S-18 Wishlist: no add control on a phone except at the foot of List view. Built 30 Nov, spec D8.
20. S-19 Wishlist: four stacked bands and tall cards. Built 30 Nov, spec D15.
21. S-23 Summary: ten screens, 47 ungrouped Flags, a third itinerary. Built 30 Nov, spec D12.
22. S-28 Files: thirty files by kind over seven screens. Built 30 Nov, spec D13.
23. S-33 Forms: 23 controls before Save on a flight. Built 30 Nov, spec D14.
24. O-01 Overlays: two phone forms for menus. Built 30 Nov, spec D16: hop mode, card actions, Move to list, Pick a day, a To pay row's menu, Apply Template, the shared page's stop picker and the account menu are sheets on a phone and anchored menus on a desktop, and Share and Assign to chapter are sheets on a phone. Left alone: Share and Assign to chapter stay centred dialogs on a desktop, because neither has a button to anchor to (one opens on an event, the other after its parent menu has closed); the menus that are never shown below 768px (the Day's section add, idea picker, more ideas, trips overflow, trip switcher), the What-if plan switcher (unreachable), the Chapters menu, the Plan, Wishlist and Day add menus (already sheets), and the notifications feed (a feed, and its CSS reads a Radix dropdown variable). Phone captures: the layout audit now opens card actions, a To pay row's menu, Move to list and Apply Template, besides hop mode and the account menu. Not captured by the layout audit: Pick a day (it sits inside the Plan's idea sheet and needs an idea to open), the shared page's stop picker (it needs a share token), Assign to chapter (it needs a rough Stop with Chapters on) and Share opened from More (shown only while Travelling; the audit's trip is in Planning), because the harness has no route or fixture that reaches them.
25. O-04 Overlays: 22 form overlays that discard without asking. Built 30 Nov, spec D16: a stray close (a tap outside, Escape, a swipe down) and the X now ask before throwing away typed changes, on add-stop, adjust-dates, booking-import, checklist-edit-item, cost-editor, file-move, file-title, globe-share, make-it-fit, marker-form, other-cost-editor, packing-save-template, paid-how-much, rate-cell, refund, sign-in and surprise-for, and on the reminder and schedule-item forms. Left alone: a Cancel button still discards without asking, because pressing it says so; add-from-globe and the cover uploader, where every change saves at once; the name dialog, which cannot be dismissed; and fork create and rename, which cannot be reached.

## 7. What goes on the canvas

The first-pass redesigns are on a private Design canvas at
https://claude.ai/artifact/B3tBGEHgSVk7XK3m4TEXfo. It has four pages: Wishlist, Day, Trip
home and Overlay family. On each screen page the screen as it is now sits on the left with
the findings as notes, and the first pass sits on the right. The Overlay family page shows
today's overlays by job on the left, and the proposed rule with one worked example per job
on the right. The "now" screenshots on it are of the real trip, so share the link with
care. Nothing on the canvas was rendered and checked before hand-over, so board heights are
estimates and a board may show a gap or a clipped foot.

1. **Wishlist.** Always: Cam's Feedback note `cmwvw7t6d000408grxu3cx9hn` asks for it, and it
   has two rank 2 findings (S-18, S-19), now judged on the List view the note is about.
2. **Day.** It holds two of the four rank 1 findings (S-12, S-13), shares S-36 with Home,
   and has S-40; it is the second most opened screen, and Cam changed day 358 times this
   week by keyboard, chip, swipe and arrow (usage). Its redesign is the Travelling Day.
3. **Trip home.** It shares S-36, the Settings finding S-26 is fixed on it, and it carries
   five rank 2 findings (S-01 to S-04, S-37). It is the most opened screen (45 this week)
   and took 22 feature landings since 9 October, more than any screen but Plan. Its
   redesign covers both the Travelling layout and the Planning / Final prep layout (one layout; drawn a week out, in Final prep). On the Planning / Final prep layout, Next steps, Still to book and due Reminders become one ranked list of at most five rows with a single count that matches desktop; the Review stays a one-line pointer under it.

Plan, with the most feature landings (27), has only rank 2 and 3 findings and reads
cleanly on both widths, so it stays off the canvas. The Travelling captures did not change
the choice.
