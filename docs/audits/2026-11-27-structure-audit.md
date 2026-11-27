# Structure audit, 27 November 2026

What the October and November features did to TEEPEE's structure: what is crowded,
buried or duplicated, and whether the overlays still behave as one family. Nothing in
the app changes before the trip; this is the to-do list for afterwards. Spec:
`docs/specs/2026-11-27-structure-audit.md`.

## 1. Summary

The ten highest-ranked findings, one line each (rank 1 gets in the way while travelling,
rank 2 while planning).

1. **S-12 (rank 1)** On a phone the Day view puts tonight's stay below the whole day's plan, folded shut, so the address and confirmation number are the last thing on the page; the Today view shows the same block open, straight after the plan.
2. **S-13 (rank 1)** A Day's travel-time warnings sit in one "Getting around" box under the last row, not between the two rows they are about, and the hop-mode control (how this hop is travelled) exists only inside that box.
3. **S-02 (rank 1)** The "8 open from the 19 Oct review" line renders at the top of Home in every Phase, so on the Travelling Home it sits above Now / next, which CONTEXT.md says the Today view leads with.
4. **S-26 (rank 1)** Whether the trip is Saved for offline is shown only in Settings, on the fourth phone screen of ten; Home never says it.
5. **S-01 (rank 2)** Home a week out has four separate to-do lists (the Review line, Next steps, Still to book, Reminders), and two of Next steps' four rows are Still to book's first two rows again.
6. **S-03 (rank 2)** The same Home counts "Next steps 4" on a phone and "Sort these out 50" on a desktop; Summary says 20 warnings and 27 notes; none of the counts agree.
7. **S-04 (rank 2)** The phone Home opens on a world-zoom map with every pin piled in one corner; the countdown starts at the bottom of the first screen. Desktop opens on the countdown and a chapter-zoomed map.
8. **S-14 (rank 2)** On a phone each Day row has an unlabelled Unschedule icon right beside the Directions arrow; on a desktop the same button says "Unschedule".
9. **S-08 (rank 2)** On a phone, "Import a booking" is the last thing on a Plan seven screens long; desktop has it in the header. The other Traveller started a Booking import 8 times this week.
10. **S-09 (rank 2)** On a desktop every booked Stop's largest control is a nights stepper, one tap from re-dating every later Stop.

## 2. How this was judged

The lens is a phone in a station first ("can I find the thing"), a desktop while planning
second. I looked at every capture marked `ok` in `captures.md`, all slices, both widths:
the 121 real-trip captures (the 16 keyboard variants on one contact sheet), the 9
demo-Phase captures and the 8 hand-captured form sets. Legal, help and changelog pages
were read at overview scale. `blank-pictures` captures (Print, Share, the 1440 Globe and
Wishlist maps) are not evidence, except the 1440 Wishlist header in S-18. Usage (one week, two
people) breaks ties and is cited where it does. Evidence paths are relative to the audit
folder: `deep/…` and `overlay/…` sit under `shots/shots/`, `phase/…` under
`shots-phase/shots/`, `extra/…` is `shots-extra/`.

Gaps. No Travelling-Phase capture exists (the demo trips drifted), so the travelling lens
rests on the real trip a week before departure plus the code and CONTEXT.md. Not captured:
the chapters menu, Add chapter, Make it fit, the Refund dialog, the admin route, and the
Wishlist's List view (seen only behind two desktop overlays). Desktop overlays are at
1512 px, not 1440. Phone captures of the hand-captured forms are Chromium, not WebKit.

## 3. Screens

Kinds: crowded, buried, duplicated, inconsistent. Rank: 1 gets in the way while
travelling, 2 while planning, 3 untidy.

### Trip home

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-01 | A week out, Home carries four lists of things to do: the Review line, Next steps (4), Still to book (10) and Reminders. Next steps' third and fourth rows ("Book … now: its book-by date has passed") are the first two rows of Still to book, worded differently. Quick actions sit between Still to book and Reminders. | duplicated | Six phone screens from the header to the last Reminder. | Next steps and Reminders merge into "Sort these out"; Still to book stays a separate card below it with the same rows again. | `deep/home/deep/iphone17-pwa-light-part2.png`, `-part3.png`, `deep/home/deep/1440-light-part2.png` | 2 |
| S-02 | The Review line ("8 open from the 19 Oct review") renders above every Phase's Home, with no Phase check, so it also tops the Travelling Home, above Now / next. CONTEXT.md's Today view leads with the day line and Now / next. | crowded | Takes the first row under the trip header. | Full-width bar at the very top. | `app/(app)/trips/[tripId]/page.tsx:279`, `deep/home/deep/iphone17-pwa-light-fold.png` | 1 |
| S-03 | The counts disagree: phone Next steps says 4, desktop Sort these out says 50 for the same trip, Summary's Flags tile says 20 warnings and 27 notes, Checklists says 12 to do, Reviews says 8 open. Each counts a different source, and nothing says which list is the whole truth. | inconsistent | "4" badge. | "50" badge. | `deep/home/deep/iphone17-pwa-light-part2.png`, `deep/home/deep/1440-light-fold.png`, `deep/summary/deep/iphone17-pwa-light-fold.png` | 2 |
| S-04 | The phone Home's first screen is a world-zoom route map: the Stops pile up as overlapping pins in one corner and one pin sits far away. The countdown hero starts at the bottom of that screen. Desktop leads with the countdown, then a map zoomed to the current Chapter with Route / Chapter / Whole trip chips. | inconsistent | Map first, countdown second. | Countdown first, useful map. | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/home/deep/1440-light-fold.png` | 2 |
| S-05 | The same hero says "7 days to go" on a phone and "7 sleeps to go" on a desktop and on the Trips list. | inconsistent | "days" | "sleeps" | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/home/deep/1440-light-fold.png` | 3 |
| S-06 | On the demo Past and Sketching trips, the phone Home's first screen is the What's new card and the cover; "That's a wrap" starts on the third screen. | buried | As described. | Not captured (phone-only Phase set). | `phase/home/past/iphone17-pwa-light-fold.png`, `phase/home/sketching/iphone17-pwa-light-fold.png` | 3 |
| S-07 | A Past trip's Home still offers Reminders with "Add Reminder". | crowded | Last card. | Not captured. | `phase/home/past/iphone17-pwa-light-end.png` | 3 |

### Plan

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-08 | "Import a booking" is a header button on desktop, but on a phone `PageHeader` hides `actions` below md, so the only Import button is after the last Stop and the return Home card, seven screens down; the round + opens Add a stop only. This was deliberate (`plan-header-actions.tsx:81`, "deviation 6" of the phase-3 plan), made before Booking import was in daily use: the other Traveller started one 8 times this week, all on Plan (usage). | buried | End of page. | Header, beside Add a stop. | `components/ui/page-header.tsx:73`, `deep/plan/deep/iphone17-pwa-light-end.png`, `deep/plan/deep/1440-light-fold.png` | 2 |
| S-09 | Every scheduled Stop card's largest control is a nights stepper (minus, "4n", plus), shown on Stops that are booked and a week away. One tap re-dates every later Stop (ADR 0038). | crowded | The phone row shows a nights pill, not the stepper. | Stepper on every Stop card except the Surprise one. | `deep/plan/deep/1440-light-part2.png`, `-part3.png` | 2 |
| S-10 | Stop cards count their things to do as "20 plans" and ideas as "2 ideas"; CONTEXT.md's word is "thing to do", and "plan" already means the itinerary arrangement. | inconsistent | "· 20 pl…" under the Stop name. | "20 plans" chip. | `deep/plan/deep/1440-light-part2.png`, `deep/plan/deep/iphone17-pwa-light-part2.png` | 3 |
| S-11 | An open Stop on desktop gives half its width to an empty dashed "Add an idea" box the full height of the stay card beside it. | crowded | Not applicable (Stop opens as a sheet). | As described. | `deep/plan/deep/1440-light-fold.png` | 3 |

### Day

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-12 | Tonight's stay comes after the whole Day plan and the Getting around box, and starts folded: the address, confirmation number and check-in time need a tap on the chevron. On the check-in day it is on the fourth phone screen. The check-in row in the plan shows only a file link; the Calendar agenda shows the confirmation number on the same row; the Today view shows the stay open with a Copy button. Tap-to-expand was decided in spec 2026-09-29 D1 (from a Feedback note); the card's place below the plan and its starting folded were not, and the later Today view chose open. | buried | Bottom of page, folded. | Top of the right column, still folded. | `deep/day-checkin/deep/iphone17-pwa-light-part3.png`, `components/trip/day/day-slot.tsx:136`, `components/trip/day/tonight-card.tsx:36`, `deep/calendar/deep/iphone17-pwa-light-part14.png` | 1 |
| S-13 | Travel-time warnings for the day are collected in a Getting around box under the last row, not between the two things they are about, so "Tight … only 15 min, but it's a ~17 min walk" is read three rows after the lunch it concerns. The hop-mode menu (Automatic / Walk / Public transport / Drive) appears only on a warning or inside the folded "All hops (2)". One warning reads "0 min, and it's a ~0 min walk". | buried | Box after the last row. | Same, at the foot of the plan card. | `deep/day-checkin/deep/iphone17-pwa-light-part3.png`, `extra/hop-mode-phone.png`, `extra/hop-mode-desktop.png` | 1 |
| S-14 | Each row has two icon buttons side by side: a directions arrow and an unlabelled calendar-cross that unschedules the row. On a desktop the second is labelled "Unschedule". Whether an Undo follows was not seen; checking that would settle whether this is rank 1. | inconsistent | Icon only. | Icon and word. | `deep/day/deep/iphone17-pwa-light-part2.png`, `deep/day/deep/1440-light-fold.png` | 2 |
| S-15 | A week out, the weather card fills about a sixth of the first phone screen above the plan. While Travelling it folds to one line (`day-slot.tsx:66`), as CONTEXT.md's Day view says, so this is a Planning-only cost. | crowded | Full card. | Right column. | `deep/day/deep/iphone17-pwa-light-fold.png`, `components/trip/day/day-slot.tsx:66` | 3 |
| S-16 | Desktop Day has two add controls, "Add to this day" in the header and "Add something else" at the foot of the plan. | duplicated | One. | Two. | `deep/day/deep/1440-light-fold.png`, `deep/day/deep/1440-light-part2.png` | 3 |
| S-17 | Tapping a row's title opens the full edit form until the trip is Travelling, and on a desktop always. This is deliberate (CONTEXT.md Today view), but a week out, checking a seat means opening a form with six mode buttons and a Delete. | inconsistent | Form before Travelling, details sheet after. | Always the form. | `components/trip/day-entry-link.tsx:53` | 3 |

### Wishlist

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-18 | On a phone the only add control is the "Add an idea" menu after the last idea card in List view; Map view has none, and the header has only Share and the bell. Desktop has "Add an idea" in the header in both views. | buried | List view only, at the bottom. | Header button. | `components/trip/wishlist-board.tsx:342`, `deep/wishlist/deep/iphone17-pwa-light-fold.png`, `deep/wishlist/deep/1440-light-fold.png` | 2 |
| S-19 | The page stacks five bands before any idea: Near chips, the List / Map switch, the Globe suggestions line, then the grid or the map, then (phone) the Add menu. Each idea card carries category, title, near-Stop, place, the three-way vote, "Schedule this", edit and delete. With two ideas the page is mostly chrome. Cam's Feedback note `cmwvw7t6d000408grxu3cx9hn` asks for a redesign. | crowded | Map view half the first screen, rest empty. | List or map, never both, on a 1440 screen. | `deep/wishlist/deep/iphone17-pwa-light-fold.png`, `overlay/add-from-globe/mbp14-light.png`, `overlay/schedule-item/mbp14-light.png` | 2 |
| S-20 | "Add an idea, Type it in" opens the full Item form, with Stop "No stop yet", Date, Start and End time, though an idea is the unscheduled form; scheduling has its own dialog. | crowded | Same form. | Same form. | `overlay/wishlist-add/iphone17-pwa-light.png`, `overlay/wishlist-add/mbp14-light.png` | 3 |

### Money

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-21 | Exchange rates are a card on the desktop; on a phone they appear only inside the All costs dialog. "Split with 2" is a desktop-only header action. | buried | Inside All costs. | Right column. | `components/money/to-pay-panel.tsx:265`, `components/ui/page-header.tsx:73`, `deep/budget/deep/iphone17-pwa-light-fold.png`, `deep/budget/deep/1440-light-part2.png` | 2 |
| S-22 | "Where it goes" is a dropdown on a phone and a three-way switch on a desktop; Summary repeats its category totals as "Budget summary". | duplicated | Dropdown. | Switch. | `deep/budget/deep/iphone17-pwa-light-part2.png`, `deep/budget/deep/1440-light-fold.png`, `deep/summary/deep/iphone17-pwa-light-end.png` | 3 |

### Summary

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-23 | Sixteen phone screens: four stat tiles, a world map, "Itinerary at a glance" (a third itinerary after Plan and Calendar), 47 Flags as one card each (20 warnings, 27 notes, each walking-time one with its own "This is fine"), then Budget summary. Most warnings repeat what each Day's Getting around box already says; none are grouped by day. Summary was opened twice this week (usage). | crowded | 16 screens. | Flags in one column across two-thirds of the width, the last third empty. | `deep/summary/deep/iphone17-pwa-light-part8.png`, `-part10.png`, `-end.png`, `deep/summary/deep/1440-light-part4.png` | 2 |
| S-24 | A Past trip's Summary still offers "Make it fit". | crowded | Under Trip health. | Not captured. | `phase/summary/past/iphone17-pwa-light-part4.png` | 3 |

### Calendar

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-25 | On a phone Calendar opens in Agenda: every day of the trip in full, 26 screens, a second day-by-day reader beside Days. It is the one place a check-in row shows the stay's confirmation number (see S-12). Agenda as the phone default is by design (DESIGN-BRIEF C6), written before Days became a tab. | duplicated | Agenda, 26 screens. | Month grid; January needs the arrow. | `deep/calendar/deep/iphone17-pwa-light-fold.png`, `-part14.png`, `deep/calendar/deep/1440-light-fold.png` | 2 |

### Checklists

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-27 | Checklists opens on Reminders, including an "Earlier" group of past ones still showing "Got it"; the Pre-trip / Packing / Shopping switch starts on the fourth phone screen. Reminders also appear on Home and in each Stop's extras. Each phone checklist row carries four icon buttons (up, down, edit, delete). | buried | Fourth screen. | Below a full-width Reminders card. | `deep/checklists/deep/iphone17-pwa-light-part3.png`, `deep/checklists/deep/1440-light-part2.png`, `overlay/stop-extras/mbp14-light.png` | 2 |

### Files

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-28 | 31 files over twelve phone screens, grouped by kind (Stops, Things to do, Transport, Accommodation) and named by upload filename, with no date order or search. A Day row links its own files, so this is the fallback, but it is the only list of everything. | crowded | 12 screens. | Three-column grid, six screens. | `deep/files/deep/iphone17-pwa-light-part5.png`, `deep/files/deep/1440-light-part3.png` | 2 |

### Settings

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-26 | Whether the trip is Saved for offline ("Not saved yet", "Save again") is shown only in Settings, fourth phone screen. Home and the Trips list never say it, and it is the thing that decides whether anything else works in a station with no signal. The Settings placement is deliberate (ADR 0016, amended); Home was not considered then, and Home is where the app opens with no connection. | buried | Fourth screen of ten. | Right column, second screen. | `app/(app)/trips/[tripId]/settings/page.tsx:234`, `deep/settings/deep/iphone17-pwa-light-part3.png` | 1 |
| S-29 | Settings runs ten phone screens mixing trip details, three feature switches, offline, Travellers (with each one's phone and emergency contact), share links, the digest, the calendar feed, two driving-estimate tuning numbers and the danger zone. The Travellers' contact details sit on the sixth screen; they are entered in Account. | crowded | 10 screens. | Two columns, five screens. | `deep/settings/deep/iphone17-pwa-light-part5.png`, `deep/settings/deep/1440-light-fold.png`, `deep/account/none/iphone17-pwa-light-part2.png` | 2 |

### Shell and navigation

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-30 | The phone tab bar is Home, Plan, Days, Money, More; More holds ten: Calendar, Summary, Reviews, Wishlist, Journal, Checklists, Files, Activity, Settings, Help. While travelling, Checklists (packing), Files and Journal are daily, two taps away. Cam opened More 6 times this week (Settings 3, Checklists, Reviews, Summary 1 each) (usage). ADR 0061 kept the More sheet for eight routes; it now holds ten. | buried | Ten-row sheet. | Everything in the rail. | `overlay/mobile-more/iphone17-pwa-light.png`, `deep/more/deep/iphone17-pwa-light-fold.png` | 2 |
| S-31 | The floating Feedback button covers content on every screen: the Next steps count on the phone Home, a Stop's nights pill on the phone Plan, a row chevron on desktop Home. | crowded | Over content. | Over content. | `deep/home/deep/iphone17-pwa-light-fold.png`, `deep/plan/deep/iphone17-pwa-light-fold.png`, `deep/home/deep/1440-light-fold.png` | 2 |
| S-32 | Activity is a flat list of the last 100 changes with field-by-field diffs, not grouped by day; fifteen phone screens. Opened once this week (usage). | crowded | 15 screens. | 10 screens. | `deep/activity/deep/iphone17-pwa-light-part4.png`, `deep/activity/deep/1440-light-fold.png` | 3 |

### Forms (Transport, Item, Cost)

| id | finding | kind | phone | desktop | evidence | rank |
|---|---|---|---|---|---|---|
| S-33 | Editing a booked flight that is one leg of a Connection shows 23 controls before Save on a phone (counting the six mode buttons as one): mode, From, Departure point, To, two times, airline, flight number, seat, terminal, gate, booking ref, Position in plan, Booking state, cost and currency, Settlement, Paid, You paid and its currency, Date paid, Notes, files. The details a traveller looks up (flight number, seat, terminal) start on the second screen. Ticking "This flight includes a layover" inserts five fields, and its "Second flight number" sits above the first flight's "Flight number". | crowded | Four screens of fields. With the viewport shortened to stand in for a keyboard, only From and Departure point show between the title and a three-button footer (`overlay/transport-edit/iphone17-pwa-light-kbd.png`). | Two columns, still scrolls. | `extra/transport-edit-flight-connection-phone-full.png`, `extra/transport-edit-flight-layover-box-phone-full.png`, `extra/transport-add-desktop-full.png` | 2 |
| S-34 | Cost on a form takes two shapes: the Item form shows an open Cost field ("0.00 AUD") when empty; the Transport form shows a folded "+ Add cost". The booking reference is labelled three ways: "Booking ref · only people on the trip see this" (Transport), "Booking reference" (Item), "Booking confirmation" (Accommodation). | inconsistent | Same. | Same. | `extra/item-edit-phone-full.png`, `extra/transport-add-phone-full.png`, `overlay/accommodation-add/mbp14-light.png` | 3 |
| S-35 | Add forms say "Save this … first, then reopen it to attach files" (Transport, Marker) or "to add a photo" (Item), so attaching a ticket to a new leg is save, close, find, reopen. | buried | Same. | Same. | `extra/transport-add-phone-full.png`, `overlay/item-add/mbp14-light.png`, `overlay/marker-add/mbp14-light.png` | 3 |

### Routes with no structural finding

- **Today** (`/today`): renders the same screen as Home at this Phase (`deep/today/deep/iphone17-pwa-light-fold.png`); the Travelling Today view was not captured (section 2).
- **Reviews**: one long column of Finding cards with Apply / Open the day / Dismiss and a History list; long but orderly (`deep/reviews/deep/iphone17-pwa-light-fold.png`). Its open count is part of S-03. The `feedback-reviews` overlay captures are the Feedback panel, not this page.
- **Journal**: a single "Opens on day 1" card until the trip starts (`deep/journal/deep/iphone17-pwa-light-fold.png`).
- **More** (`/more`): the same ten destinations as the More sheet, as cards (`deep/more/deep/1440-light.png`); see S-30.
- **Trips list, Globe, Account, New trip**: no finding beyond S-29's note that contact details are entered in Account and shown in trip Settings (`deep/trips/none/iphone17-pwa-light-fold.png`, `deep/globe/none/iphone17-pwa-light-fold.png`, `deep/account/none/iphone17-pwa-light-part2.png`, `deep/new-trip/none/1440-light-fold.png`).
- **Help (both), What's new, Privacy, Terms, not found, landing page**: long reading pages, read at overview scale; nothing structural.
- **Print, Share**: `blank-pictures` (maps failed locally); not judged.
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
| confirm | hand-built Dialog | bottom sheet | centred dialog | 9 | `delete-paid`, `delete-stop`, `delete-trip`, `drop-stop`, `duplicate-trip`, `fork-discard`, `leave-new-trip`, `packing-delete-template`, `promote-fork` |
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
| O-01 | Menus have two phone forms. The two busiest phone menus, Stop actions and Add to this day, are bottom sheets with a drag handle (`DragSheetContent`, part of the 22 Nov phone-sheets work); the other 15 menus, including hop mode, Add an idea, a To pay row's menu and the Traveller menu, are still small anchored menus. Share and Assign to chapter are Dialogs that are only a list of buttons. | `overlay/stop-menu-phone/iphone17-pwa-light.png`, `overlay/day-add-sheet-phone/iphone17-pwa-light.png`, `extra/hop-mode-phone.png`, `overlay/share-trip/iphone17-pwa-light.png` | 2 |
| O-02 | Three breakpoints decide phone versus desktop: Dialog switches at 640 px (`lib/viewport.ts`), the docked Sheet and Add to this day at 768 px, the Stop sheet and Stop actions at 1024 px. A 700 px window gets centred dialogs but phone menus and a full-screen Stop. | `overlay-inventory.json` `primitives`, `components/day/day-add-menu.tsx:94` | 3 |
| O-03 | Five confirm styles: ConfirmDialog (20), nine hand-built Dialogs (delete-stop with a preview of what goes, delete-trip and promote-fork with typed confirmation, duplicate-trip with a name field, delete-paid with a refund question per Cost), and FormDialog's inline "Discard changes?" panel. They look alike in the captures; the difference is that the nine re-implement focus, footer and pending state. | `overlay/delete-stop/mbp14-light.png`, `overlay/delete-trip/iphone17-pwa-light.png`, `overlay/duplicate-trip/mbp14-light.png` | 3 |
| O-04 | 22 overlays that hold forms are plain Dialogs, so a backdrop tap or a downward swipe throws away what was typed; the 7 FormDialogs ask first. Among the 22: the Cost editor, Refund, Add a Stop, Booking import and Marker form. | `components/ui/form-dialog.tsx:99`, `components/money/refund-dialog.tsx`, `overlay/other-cost-add/iphone17-pwa-light.png` | 2 |
| O-05 | Add Reminder is a dialog on a phone and an inline form on the desktop Checklists page; Edit Reminder is a dialog at both widths. | `overlay/reminder-add/iphone17-pwa-light.png`, `overlay/reminder-add-desktop/mbp14-light.png`, `overlay/reminder-edit-desktop/mbp14-light.png` | 3 |
| O-06 | The same Notes and Attachments content is built twice: a Dialog on phones (`card-notes`, `card-attachments`) and a Popover from 640 px (`notes-popover`, `attachments-popover`). The Globe's attachment popover stays a popover on a phone. | `components/trip/card-action-cluster.tsx:158`, `components/trip/card-action-cluster.tsx:175`, `components/trip/note-thread.tsx:226` | 3 |
| O-07 | What's around and Feedback use the same docked Sheet; Feedback is non-modal (the page stays usable), What's around is modal with a scrim, though both float bottom-right as cards. | `components/trip/whats-around-sheet.tsx:148`, `overlay/feedback/mbp14-light.png` | 3 |

### The read-only overlays, in depth

Seventeen overlays exist to show something. Seen together, they do not agree on what
"read" means.

- **Read and nothing else.** `day-map`, `plan-route-map`, `item-photo`, `feedback-picture`
  and `details-sheet` only show. `details-sheet` is the model: the Travelling phone's
  read-first view of a Transport, stay or thing to do, with Edit one tap further
  (`components/trip/day-entry-link.tsx:53`). It is offered only while Travelling or Past on
  a phone; everywhere else the same tap opens the form.
- **Read that writes.** Four read overlays carry add, edit or delete inside them, so
  further dialogs open on top: `stay-detail` (Edit, Delete, Add a stay, notes, costs,
  files), `idea-detail` (a Pick a day menu and Edit, a menu over a dialog), `stop-extras`
  (Add a reminder, Bring back, edit pencils; `overlay/stop-extras/mbp14-light.png`) and
  `all-costs` (each row's menu opens Partly paid, Refund, Edit, Delete). `wishlist-suggest`
  is filed as read but is an adder (pick a Stop, add suggestions) and belongs with edit.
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
at most one button that hands over to editing or to another app.

### The proposed rule

One form per job per width, switching at 768 px (md), the width where the tab bar gives
way to the rail. Today Dialog, FormDialog and ConfirmDialog switch at 640 px
(`lib/viewport.ts:2` and the `sm:` classes in `components/ui/dialog.tsx`); moving them to
768 px is a change inside those two files with no per-overlay edit, and only windows
between 640 and 768 px would see a difference. Counts are by form, over the 102 overlays in
the family, ignoring that band.

| job | phone | desktop | why | already comply | would change |
|---|---|---|---|---|---|
| read | bottom sheet; full sheet for maps and the Stop | centred dialog; full size for maps | It is what 13 already do. A read overlay carries at most one action, Edit (or Open in maps), which swaps to the edit overlay; adding and deleting live in the edit overlay. | 13 (`day-map`, `plan-route-map` and the 11 read Dialogs) | 4 by form: `notes-popover` and `attachments-popover` become the Dialog the phone already uses (one component instead of two), `whats-around` becomes a centred dialog, `stop-sheet` is rebuilt on Dialog size full. 4 by behaviour: `stay-detail`, `idea-detail`, `stop-extras`, `all-costs` lose their in-place writes. |
| edit | bottom sheet | centred dialog | Already the form of 29 of 32. Every one goes through FormDialog so a stray tap or swipe asks before discarding. | 7 fully (the FormDialogs); 22 more by form | 22 Dialogs move onto FormDialog (no visual change). Named exceptions: `feedback` stays a non-modal docked card (writing while looking at the page is its point); `currency-picker` and `location-picker` stay anchored pickers inside a form. Desktop Add Reminder (inline today) becomes the same dialog as Edit Reminder. |
| confirm | short bottom sheet | small centred dialog | All 29 already look like this. One component, ConfirmDialog, given a body slot for a preview list, a typed name or a single field, so the nine hand-built ones stop re-implementing focus and footer. | 20 entries (29 call sites) | 9: `delete-paid`, `delete-stop`, `delete-trip`, `drop-stop`, `duplicate-trip`, `fork-discard`, `leave-new-trip`, `packing-delete-template`, `promote-fork` |
| menu | bottom sheet (action sheet, drag handle) | anchored menu | Thumb reach, and the direction the app already took for its two busiest menus. One responsive menu component (DropdownMenu from md, the drag sheet below) converts the rest without touching their items. | 4: `day-add-sheet`, `stop-actions` with `card-actions-menu` as its desktop half, `more-sheet`, `search-panel` | 19: the 15 DropdownMenus and 2 popover menus change their phone form; `share-chooser` and `assign-chapter` become anchored menus on desktop. |
| explain | inline (`<details>` or a dismissable card) | inline | Explanation should sit next to what it explains; the app already does this 24 times. | 0 overlays (24 inline uses) | 0; `welcome` is the one named exception, a first-run greeting. |

By form, 75 of the 102 already comply, 23 would change, and 4 are named exceptions. A
further 31 would swap primitive with no visible change (22 onto FormDialog, 9 onto
ConfirmDialog). Considered and rejected: a desktop side panel for read. `Sheet` has a
`side="right"` variant, but no caller uses it, so adopting it would change 15 overlays to
gain one thing (keeping the Plan visible), which no capture showed being missed.

## 5. Known pain carried in

Every row of `known-pain.md` still open ("yes", "probable", "by decision", "undecided"):

| known pain | screen | maps to |
|---|---|---|
| Feedback `cmwvw3cz9000108l97q28lohy`: "Open in Google Maps / Apple Maps" should be more obvious | Trip home | S-04. The Final-prep Home's only map is the world-zoom one with no maps button; the Travelling Home, where the map link lives (`components/trip/home/phase-travelling.tsx:294`), was not captured, so whether the note is met needs a phone during the trip. |
| Feedback `cmwvw7t6d000408grxu3cx9hn` (still "unknown"): Wishlist "everything stacked" | Wishlist | S-18, S-19, S-20, and canvas page 1 |
| K3: weather card stays light in dark theme | Day | not structural |
| S7 at 320 px: the Feedback button covers the sunset time | Day | S-31 |
| Account: digest service status shown to every Traveller | Account | not structural (a permission question) |
| Schedule Item: "Pick another date" is coral and reads as an error | Wishlist | not structural; visible in `overlay/schedule-item/iphone17-pwa-light.png` |
| Overlapping things to do read "only 0 min" | Day, Summary | S-13 (the "~0 min walk" line in the Getting around box) |
| `flagHardEndDate` keeps stored date wording | warnings | not structural (by design) |
| Money: Place dot takes the Chapter colour | Money | not structural |
| Money: Transport cost has no mode tile | Money | not structural |
| Plan: leg pill uses a plane icon (undecided) | Plan | not structural |
| Files: confirmations use the paperclip tile (undecided) | Files | not structural |
| Trip home: SpendSoFarCard compact is hand-built | Trip home (travelling) | not structural |
| Activity: lines with no mode tile (undecided) | Activity | not structural |
| Wishlist, Calendar agenda: Stop names with no colour (undecided) | Wishlist, Calendar | not structural; the Wishlist redesign (canvas page 1) can settle it |
| Trip home, Day, Trips list have no PageHeader (by design) | several | not structural |
| Home (Travelling) "not seen" in a browser | Trip home | S-02; the gap in section 2 |

Rows marked "unknown" in `known-pain.md` (keyboard over Save on two phone sheets: the shortened-viewport capture keeps Save visible on Transport edit but leaves two fields of room, which a real keyboard may not match; the 800 ms
tap delay, layout shifts, the cramped Feedback panel, the Deep Review confirmation and the
rest) need a phone or a browser to settle and are not counted as findings here.

## 6. Ranked list

Every rank 1 and rank 2 finding, in order. Within a rank, screens opened more this week
come first (Trip home 45 screens, Day view 39, Plan 34, Money 8, Calendar 5, Settings 4,
Checklists, Wishlist, Summary 2 each), then overlay-wide work.

**Rank 1: gets in the way while travelling**

1. S-12 Day: tonight's stay at the bottom, folded; show it open near the top, as the Today view does.
2. S-13 Day: travel-time warnings and hop mode in a box at the foot; put each between its two rows.
3. S-02 Trip home: the Review line above Now / next on the Travelling Home.
4. S-26 Settings: Saved for offline only in Settings; surface it on Home.

**Rank 2: gets in the way while planning**

5. S-01 Trip home: four to-do lists, one repeating another.
6. S-03 Trip home: counts that disagree (4, 50, 20 + 27, 12, 8).
7. S-04 Trip home: world-zoom map first on a phone, countdown second.
8. S-14 Day: unlabelled Unschedule icon beside Directions on a phone.
9. S-08 Plan: Import a booking at the foot of the phone Plan (8 imports this week).
10. S-09 Plan: nights stepper as the biggest control on booked Stops.
11. S-31 Shell: the Feedback button over content.
12. S-30 Shell: ten destinations in More.
13. S-21 Money: exchange rates and Split with N hidden on a phone.
14. S-25 Calendar: a 26-screen Agenda duplicating Days.
15. S-29 Settings: ten mixed sections; Travellers' contacts on screen six.
16. S-27 Checklists: Reminders first, lists on screen four.
17. S-18 Wishlist: no add control on a phone except at the foot of List view.
18. S-19 Wishlist: five stacked bands before any idea.
19. S-23 Summary: 16 screens, 47 ungrouped Flags, third itinerary.
20. S-28 Files: 31 files by kind over twelve screens.
21. S-33 Forms: 23 controls before Save on a flight.
22. O-01 Overlays: two phone forms for menus.
23. O-04 Overlays: 22 form overlays that discard without asking.

## 7. What goes on the canvas

1. **Wishlist.** Always: Cam's Feedback note `cmwvw7t6d000408grxu3cx9hn` asks for it, and it
   has two rank 2 findings (S-18, S-19). The List view was never captured on its own, so
   the "now" shots include the two desktop overlays that show it behind them.
2. **Day.** It holds two of the four rank 1 findings (S-12, S-13) and is the second most
   opened screen; Cam changed day 358 times this week by keyboard, chip, swipe and arrow
   (usage). It is the screen that will be in a hand in a station.
3. **Trip home.** Home and Settings each hold one rank 1 finding. Usage breaks the tie:
   Home was opened 45 times this week, Settings 4, and the Settings finding (S-26) is fixed
   on Home anyway. Home also carries three rank 2 findings (S-01, S-03, S-04) and took 22
   feature landings since 9 October, more than any screen but Plan.

Plan, with the most feature landings (27), has only rank 2 and 3 findings and reads
cleanly on both widths, so it stays off the canvas.
