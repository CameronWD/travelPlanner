# Building the audit's rank 1 and rank 2 findings

30 November 2026. Answers `docs/audits/2026-11-27-structure-audit.md`: all 25 rank 1 and
rank 2 findings, agreed with Cam in one interview. Rank 3 findings wait until after the
trip (4 Dec to 8 Jan), except where one falls out of a decision here (S-16, S-41).

No schema change. No change to what any form saves. Phone means below `md` unless a
decision says otherwise; "while Travelling" is the Travelling Phase.

## Decisions

### D1. Home is today; the Day view is any day (S-36)

- While Travelling, Home is the one screen for today. The Day view shows any day and gets
  a "Today" mark on today, and no Now / next card.
- Home and the Day draw the plan from the same rows, so hop connectors (D4), "This is
  fine" and hop mode look and behave the same on both.
- Home gains the one-line weather (on the day line) and the hop connectors.

### D2. Order of the Travelling phone Home (S-36, S-37)

1. Day line, carrying the one-line weather and the Saved for offline line (D5).
2. Now / next, unchanged.
3. Two compact cards: Next transport, Tonight's stay.
4. Today's plan with hop connectors.
5. Next steps (D6).
6. Quick actions.
7. Spend so far, then Day ideas / Nearby Wishlist.

Removed from the Travelling phone Home: the "Where you are" card, the two link buttons at
the foot (Day, Calendar), Today's journal editor (reachable from Quick actions), the
separate Still to book and Upcoming payments cards (folded into Next steps).

- **Next transport card (S-37):** mode tile, number, from and to, departure time; opens the
  details sheet. Shown when the next Transport that has not departed leaves today or
  tomorrow; otherwise absent. (The "today or tomorrow" window was filled in by Claude, not
  asked.)
- **Tonight's stay on Home is always compact:** name, "night N of M", confirmation with
  Copy. On the check-in day it adds the address, check-in time and a Directions button.
  Tapping opens the details sheet (address, Directions back, files, Edit). It does not
  expand in place.

### D3. Tonight's stay on the Day view (S-12)

Phone, while Travelling only. Overturns spec 2026-09-29 D1 for that case.

- Near the top of the Day, above the plan.
- On the check-in day: open, with address, check-in time, confirmation with Copy,
  Directions, files.
- On later nights: one line ("Tonight: {name} · night 3 of 4") that expands in place.
- Before the trip, after it, and on a desktop: unchanged.

### D4. A connector on every hop (S-13, and S-41 for free)

Mock-up: https://claude.ai/artifact/6fzaMSprAiErNSYD6EKRpC (option A).

- Between each pair of consecutive rows that have a hop: a slim connector with the mode
  and the time ("12 min walk"). Tapping it opens the hop mode menu (Automatic, Walk,
  Public transport, Drive).
- A hop with a warning is the same connector, widened and coloured, with the warning in
  words, "This is fine" and the mode control.
- The "Getting around" box and its folded "All hops" list are removed, on phone and
  desktop, on the Day and on Home.
- Summary keeps its Flags (D12).

### D5. Saved for offline on Home (S-26)

Amends ADR 0016.

- Phone and desktop Home, in Final prep (under the countdown) and Travelling (day line).
  Not in Sketching, Planning or Past. Not on the Trips list.
- Saved within the last day: one quiet line, "Saved for offline · 2h ago"; tapping opens
  the offline section of Settings.
- Never saved, or saved more than a day ago: "Not saved for offline yet" (or the age) with
  a "Save now" button that saves in place.
- The automatic warm is untouched.

### D6. One list and one count: Next steps (S-01, S-03)

- One list named "Next steps" on phone and desktop, replacing phone Next steps, desktop
  "Sort these out", the Still to book card and the Reminders card on Home, in every Phase
  that shows them.
- At most five rows, ranked: overdue book-by dates, payments due, Reminders due today or
  tomorrow, things still to book, confirmations and files to add.
- More than two like things group into one row that opens that group's full list.
- One badge, the same on both widths: the number of individual things. "See all" opens
  everything.
- Reminders not yet due leave Home (they stay on Checklists and in each Stop).
- Summary, Checklists, Reviews and the rail's Plan badge keep their own counts; none is
  called Next steps.

### D7. Top of the phone Home before the trip, and the Review line (S-04, S-02)

- Planning and Final prep phone Home: countdown first; then the route map fitted to the
  main cluster with the desktop's chips (Route, "{region} · N stops", Whole trip); then
  Next steps.
- The Review line moves under Next steps in every Phase, on phone and desktop. It is not
  counted in the Next steps badge.

### D8. A round + in the phone header (S-40, S-08, S-18, and S-16 for free)

- One rule: a round + at the top right on a phone. One way to add: the + does it. Several:
  it opens a bottom sheet.
- Plan: sheet with Add a stop, Import a booking, and Add a chapter where Chapters are on.
  The buttons after the last Stop are removed.
- Day: + in the Day's top bar beside the bell, opening the existing "Add to this day"
  sheet. The foot button is removed, on the desktop too (S-16).
- Wishlist: + opens the Add an idea choices in List and Map view, including "Suggest from
  the Globe" (D15). The menu after the last card is removed.

### D9. Plan: the nights stepper and opening at today (S-09, S-38)

- The minus / plus stepper shows only on a Stop that is not Pinned, has no Booked
  Accommodation and has not ended. Every other Stop shows a plain "N nights" label; Edit
  Stop still changes it.
- While Travelling, Plan opens scrolled to the current Stop, which carries a "Today" mark;
  the Calendar Agenda opens at today. Earlier Stops and days stay visible above. Before
  and after the trip both open at the top.

### D10. The Feedback button (S-31)

"For the trip" (Cam): revisit afterwards.

- Phone: the floating button is removed; Feedback is the first row of the More sheet. The
  note still records the page underneath.
- Desktop: the button moves to the foot of the rail, beside the avatar.
- Outside a trip (Trips list, Globe, Account): in the account menu.
- The panel is unchanged.

### D11. Money and Checklists on a phone (S-21, S-27)

- Money: exchange rates are a card on the phone page and leave the All costs dialog.
  While Travelling the card sits near the top and leads with the current Stop's currency.
  "Split with N" is a button under the totals on a phone.
- Checklists: the page opens on the lists. Reminders become a fourth choice on the
  Pre-trip / Packing / Shopping switch. Past Reminders ("Earlier") start folded as one
  line with a count. On a phone each row's four icon buttons become one ··· button opening
  a sheet; desktop rows keep theirs.

### D12. Calendar and Summary (S-25, S-23)

- Calendar on a phone: Agenda stays the default, but each day is one line (date, Stop in
  its colour, a short count; a travel day names the leg and its time). Tapping a line
  opens that Day. The month grid stays as the other choice on the switch, and the choice
  is remembered on the device.
- Summary: Flags grouped by day, one expandable row per day with an "Open the day" link;
  warnings first, notes folded behind a count; "Itinerary at a glance" leaves the phone
  Summary for a link to Plan (desktop keeps it); desktop Flags use the full width in two
  columns. Stat tiles, map and Budget summary stay.

### D13. Files and Settings (S-28, S-29)

- Files: listed in trip order, grouped by Stop and day; while Travelling the page opens at
  "Today and tomorrow"; each file is titled by what it belongs to, with the filename as
  the second line; a search box over both names; the kinds become filter chips; "Booking
  confirmations to add" moves to the foot while Travelling.
- Settings: order is Trip details, Travellers with contacts, Sharing (share links,
  calendar feed), Offline, Digest, a folded "More settings" (the three feature switches
  and the two driving-estimate numbers), danger zone. Tapping the Travellers' avatars in
  the trip header opens a sheet with each one's phone and emergency contact.

### D14. The forms (S-33)

Reorder and fold only. Fields, validation and how a Connection's legs are stored do not
change.

- Transport form sections: Journey (open: mode, from, to, times), Travel details (open:
  carrier, number, seat, terminal, gate, booking reference), Cost (folded to one line),
  More (folded: Position in plan, Booking state, Notes, files).
- A folded section opens by itself when it holds an error or when the form was opened to
  edit something inside it.
- "From" and "Departure point" sit on one line as a pair under one label; the same for
  "To". They remain two values.
- The layover's "Second flight number" sits below the first flight's number.
- The Item and Accommodation forms fold their Cost and More fields the same way.

### D15. The Wishlist list (S-19)

- One band: the Near chips and the List / Map switch share a row; the switch is a
  two-icon toggle. The Globe suggestions line moves into the + sheet.
- Each idea is a compact row: category icon, title, near-Stop, the three-way vote. Tapping
  the row opens the idea's details, which hold Schedule this, Edit and Delete.
- Grouped by votes: "You both want this", "One of you wants this", "Not voted yet", and
  "Not for us" folded at the foot.
- While Travelling the chips start on the current Stop.
- Desktop keeps the three-column grid with the same grouping and the same actions.

### D16. Overlays (O-01, O-04)

- O-01: every menu is a bottom sheet with a drag handle on a phone and an anchored menu on
  a desktop, through one shared responsive menu component. "Share" and "Assign to
  chapter" become that menu. Unchanged: the notifications bell (a feed) and the
  desktop-only search panel.
- O-04: the 22 form overlays on plain Dialog get FormDialog's guard: closing with changes
  asks "Discard changes?"; closing with none does not. No visual change.
- Not now: one breakpoint for all overlays, merging the hand-built confirms, read overlays
  losing their writes.

### D17. How it goes out

- One branch off `main`, on top of `docs/structure-audit-2026-11-27`.
- Built in three batches, in this order: (1) Travelling Home and Day: D1 to D5, plus the
  Day's + from D8 and the Review line from D7; (2) the other screens: D6 to D15;
  (3) overlays: D16.
- Each batch goes to `main` when its checks pass, with `main:beta` pushed alongside
  ([[beta-follows-main]]). Cam: "do it all to main, just do sufficient checks".
- A batch that is not right stays off `main`.

## Checks

Per task: the tiers in `CLAUDE.md`.

Per batch, before the push:

- `npm test`, `npm run build`, `npm run test:integration`.
- A phone (iphone17-pwa) and desktop (1440) pass with Playwright over every screen the
  batch changed, light and dark: screenshots read by the reviewer against the decisions
  above, not just "it rendered".
- The Travelling screens are checked on the date-shifted clone in the `teepee-audit-db`
  container; the pre-trip screens on the local dev database.
- `npm run audit:nav` and the layout audit where the batch touches navigation or overlays.
- A whole-branch review on the strongest model before each push.

Never open, capture or describe the days of the Frankfurt Stop, in the real trip or the
clone. It is a Surprise for Cam.

## Records to update

- ADR 0016: amendment for the Home offline line (D5).
- ADR 0061: More now holds Feedback (D10).
- ADR 0065 / DAY_VIEW and spec 2026-09-29 D1: Tonight's stay on the Travelling phone Day (D3).
- DESIGN-BRIEF C6: the compact Agenda (D12).
- `CONTEXT.md`: Today view, Day view, Next steps, and the hop connector, in glossary terms only.
- The audit: mark each of the 25 with the decision that answers it.

### D18. The countdown counts weeks until it is under 30 days (added 30 Nov, outside the audit)

Cam asked for this during the build; it ships with batch 2.

- 30 days or more to go: whole weeks, rounded down ("8 weeks to go" for 62 days).
- 29 days or fewer: as before, "29 sleeps to go" down to "1 sleep to go", then "Today".
- Everywhere the countdown appears: the phone Home, the desktop Home tile, the Trips list line, and the screen-reader label.
- Phone and desktop say the same thing: "sleeps" on both (this also answers the audit's S-05, a rank 3 finding).

### D19. A Flag failure does not take Home down (added 30 Nov, outside the audit)

Cam approved this in the batch 3 fix round; it ships with batch 3. Two places run the Flag work while trip Home renders, and both now survive it failing:

- **Home's planning load.** If reading the Travel times or detecting the Flags fails, the error is logged and the load returns without Flag-derived Next steps. Everything else still shows: the dated Stops, the budget, payments, things to book, confirmations to add, Surprises to reveal and the checklist nudges. The Trips list's featured card reads the same load, so it gets the same fallback.
- **The Plan count in the trip layout's nav.** If loading the Flag rows or detecting the Flags fails, the error is logged and the count is 0; the Wishlist count still shows. Any other failure of the nav counts surfaces as before.
- Not covered: a failure of the whole planning load, or of anything outside the Flag work. Home does not yet render around those.
