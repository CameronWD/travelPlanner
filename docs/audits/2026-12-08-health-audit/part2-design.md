# Health audit, part 2: design review

Date: 8 Dec 2026. Branch: `audit/health-2026-12`.

The question was: where can design improve, does every page make sense,
and where is there empty space? This part answers it page by page.

## How this was done

Every capture in the deep, Phase, empty and overlay sets was read from the
screenshots taken for this audit (see `capture-notes.md`). Two profiles were
read: `iphone17-pwa` (phone) and `1440` (desktop). The Planning Phase comes
from the second capture run (Alpine Road Loop). All other captures come from
the main run.

Screenshot paths are relative to the capture directory they came from. A
path marked *(planning)* is in the planning capture directory. Every other
path is in the main one. Screenshots are not in git.

Not findings, by agreement:

- A map that says it didn't load, or its fallback panel. The Maps key was
  blank on purpose. An empty box the fallback leaves behind is noted once,
  in Cross-page patterns.
- Anything already decided in `2026-11-20-polish-decisions.md` or
  `2026-11-24-usage-decisions.md`.

A finding that repeats an open item from an earlier audit gives that item's
ID: `S-` and `O-` from the structure audit, letters such as `P5` from the
polish audit, and `D-` from part 1.

Severity:

- **broken**: shows wrong facts, or hides or blocks something.
- **rough**: works, but reads badly, wastes the screen or fits the Phase
  poorly.
- **nit**: a small thing.

Finding IDs here are `P2-nn`.

---

## Trip pages, deep set (EU Christmas 2026, Travelling, Day 3 of 35)

### Home — `/trips/[id]`

**Makes sense?** Yes on the phone. The page leads with what matters mid-trip.
Desktop is less sure of the Phase.

Per Phase:

- **Sketching (Japan someday).** Mostly. The pink "Someday" stamp cover
  comes before the hero on the phone. The desktop money card has nothing to
  say.
- **Planning (Alpine Road Loop).** No. The page states three different facts
  about its own dates and Stops.
- **Final prep (Blue Mountains by rail).** Partly. The phone cover is a large
  flat slab that pushes the hero below the fold, and the primary action is
  still "Add a place" three days out.
- **Travelling (EU Christmas, Great Ocean Road).** Yes. The issues are the
  ones listed under the deep findings below.
- **Past (Spirit of Tassie).** Partly. A cover comes first on the phone, and
  desktop still offers "+ Add a stop".

Findings:

- **P2-01 · broken · both · Planning.** Alpine Road Loop contradicts itself
  on one screen.
  - The phone header says "No dates yet". The hero says "20 weeks to go ·
    0 nights · 6 stops". The route panel says "No stops yet — Give your
    stops dates to see the route".
  - On desktop the sidebar says "20 weeks to go" and the body says "Europe ·
    6 stops".
  - Summary for the same trip says "No dates yet" (P2-19, P2-23).
  - Paths *(planning)*: `shots/deep/home/deep/iphone17-pwa-light-fold.png`,
    `shots/deep/home/deep/iphone17-pwa-light-part2.png`,
    `shots/deep/home/deep/1440-light-fold.png`.
- **P2-02 · rough · desktop · Travelling.** The header primary is
  "+ Add a stop" on Day 3 of 35, and the same button appears on Past.
  Mid-trip and after the trip, adding a Stop is not the job.
  - Paths: `shots/deep/home/deep/1440-light-fold.png`,
    `shots/phase/home/past/1440-light-fold.png`.
- **P2-03 · rough · desktop · Travelling.** The page has a lot of half-used
  space.
  - A What's new card sits above the hero.
  - The cover polaroid is a flat blue gradient.
  - The right column under Day map is empty beside Next steps.
  - "Today's journal" is a full-width card that holds one small button.
  - A full-width black "Add a snack" bar sits at the foot of the page.
  - Paths: `shots/deep/home/deep/1440-light-fold.png`,
    `shots/deep/home/deep/1440-light-part2.png`,
    `shots/deep/home/deep/1440-light-end.png`.
- **P2-04 · nit · phone · Travelling.** "Save for offline" sits alone on its
  own line under the Day line, as small grey text that is easy to miss.
  - Path: `shots/deep/home/deep/iphone17-pwa-light-fold.png`.
- **P2-05 · rough · phone · Sketching, Final prep, Past.** A gradient or
  stamp cover leads the phone Home.
  - Final prep has a flat green slab of about 220 px, and the hero falls
    below the fold.
  - Sketching has a pink "Someday JAPAN SOMED…" stamp that cuts off the
    trip name.
  - Past has an orange gradient.
  - The decided part is S6 (no trip name in the Sketching phone header). The
    cover order is not decided.
  - Paths: `shots/phase/home/final-prep/iphone17-pwa-light-fold.png`,
    `shots/phase/home/sketching/iphone17-pwa-light-fold.png`,
    `shots/phase/home/past/iphone17-pwa-light-fold.png`.
  - **Earlier audit:** S-06.
- **P2-06 · rough · both · Sketching.** The phone and desktop disagree on
  the same Phase.
  - The phone hero says "Firm up →". Desktop says "Pick your dates".
  - The phone action is "Add a place". Desktop says "Add a stop".
  - Paths: `shots/phase/home/sketching/iphone17-pwa-light-fold.png`,
    `shots/phase/home/sketching/1440-light-fold.png`.
- **P2-07 · rough · desktop · Sketching.** The yellow Trip cost card shows
  "$0" and "Next payment: Nothing due" on a trip with no dates.
  - Next steps leaves a big empty area below its few items.
  - Path: `shots/phase/home/sketching/1440-light-fold.png`.
- **P2-08 · rough · both · Final prep.** The Home primary action is "Add a
  place" three days before the trip.
  - Paths: `shots/phase/home/final-prep/iphone17-pwa-light-part1.png`,
    `shots/phase/home/final-prep/1440-light-fold.png`.
- **P2-09 · broken · phone · Past.** The map-fallback route list is cut off
  after the fifth Stop, which hides "Devonport (return)".
  - Path: `shots/phase/home/past/iphone17-pwa-light-part2.png`.
- **P2-11 · rough · desktop · Final prep, Travelling, empty.** The rail cuts
  off its last item ("Reviews") when the trip name wraps to two lines.
  - Paths: `shots/phase/home/final-prep/1440-light-fold.png`,
    `shots/phase/home/travelling/1440-light-fold.png`,
    `shots/empty/home/empty/1440-light-fold.png`.
  - **Earlier audit:** S4 (polish).

### Plan — `/trips/[id]/plan`

**Makes sense?** Yes. The phone is clean. On desktop the Chapter bands
mislabel Stops.

Per Phase:

- **Sketching.** Yes.
- **Planning (Alpine).** Yes. "Runs over 3 nights", "Make it fit",
  Chapters and steppers all read well on both profiles.
- **Final prep.** Yes, but the phone is one card on an otherwise blank page.
- **Travelling.** Yes.
- **Past.** Partly. The planning tools are still on show.

Findings:

- **P2-12 · broken · both · Travelling.** Chapter bands are off by one Stop.
  - "LAPLAND 2 stops 7–11 Dec" includes Munich.
  - "BAVARIA · 1 stop · 11–15 Dec" sits above London (15–21).
  - "BRITISH ISLES 2 stops 15–29" sits above Dublin and Paris.
  - "FRANCE & ITALY" sits above Rome alone.
  - The desktop Jump to list and Summary's Itinerary at a glance group the
    Stops the same way.
  - A Stop that arrives on the day a Chapter ends lands in that Chapter.
    The cause is a rule, not the seed data: the Chapter self-heal gives
    adjacent Chapters a shared day, and the inclusive date check puts that
    day's Stop in the earlier one. The report has the code trail ("Why the
    Chapter bug happens") and the fix (H-01).
  - Paths: `shots/deep/plan/deep/iphone17-pwa-light-part2.png`,
    `shots/deep/plan/deep/1440-light-part3.png`,
    `shots/deep/summary/deep/1440-light-part2.png`,
    `shots/overlay/delete-stop/1440-light.png`.
- **P2-13 · rough · desktop · Travelling.** The empty dashed "Add an idea"
  box still fills the column beside Where you're staying.
  - Path: `shots/deep/plan/deep/1440-light-fold.png`.
  - **Earlier audit:** S-11.
- **P2-14 · rough · desktop · Travelling, Past.** Every day band shows the
  "Add a title" placeholder in display weight, louder than the date beside
  it.
  - Paths: `shots/deep/plan/deep/1440-light-part2.png`,
    `shots/phase/plan/past/1440-light-fold.png`.
  - **Earlier audit:** P5 (polish).
- **P2-15 · nit · both · Travelling.** The "7 plans" count chip.
  - Path: `shots/deep/plan/deep/1440-light-fold.png`.
  - **Earlier audit:** S-10.
- **P2-16 · rough · desktop · Past.** A finished trip still shows the
  following, which together make a trip that is over look editable:
  - "Runs over · Make it fit".
  - "Add a title" and "Add to…" on every day.
  - An "Add a stop" primary.
  - Path: `shots/phase/plan/past/1440-light-fold.png`.
  - **Earlier audit:** S-24 (same issue on Summary).
- **P2-17 · nit · both · Final prep, Past.** The eyebrow reads "Blue
  Mountains by rail 2026" while the trip is "Blue Mountains by rail".
  - Past reads "Spirit of Tassie 2026".
  - It is probably the Plan name, but it reads as a typo of the trip name.
  - Paths: `shots/phase/plan/final-prep/iphone17-pwa-light-fold.png`,
    `shots/phase/plan/past/iphone17-pwa-light-fold.png`.
- **P2-18 · nit · phone · Sketching.** Two smaller issues.
  - The phone hides the Stop notes that desktop shows.
  - "Set a home-by date" is a full-weight button for an optional step.
  - Path: `shots/phase/plan/sketching/iphone17-pwa-light-fold.png`.

### Summary — `/trips/[id]/summary`

**Makes sense?** Yes once a trip has dates. Flags are now grouped by day.
Without dates it is a dead end.

Per Phase:

- **Sketching.** No. It shows an empty state with no way out.
- **Planning (Alpine).** Partly. Stops are listed, then "No dates yet",
  which contradicts Home's "20 weeks to go" (P2-01).
- **Final prep.** Yes.
- **Travelling.** Yes, apart from P2-12.
- **Past.** Partly. Make it fit is still offered.

Findings:

- **P2-19 · rough · both · Sketching, Planning, empty.** "No dates yet" has
  no Set dates button. Money and Calendar have one in the same Phase.
  - Paths: `shots/phase/summary/sketching/iphone17-pwa-light-fold.png`,
    `shots/deep/summary/deep/iphone17-pwa-light-part2.png` *(planning)*.
- **P2-20 · rough · both · Travelling, Past.** The map fallback leaves a
  blank band under the map: about 150 px on the phone, and a gap before
  "Itinerary at a glance" on desktop.
  - Paths: `shots/deep/summary/deep/iphone17-pwa-light-part2.png`,
    `shots/deep/summary/deep/1440-light-part1.png`,
    `shots/phase/summary/past/iphone17-pwa-light-part2.png`.
- **P2-21 · nit · both · Travelling.** The Budget summary uses monospace
  figures. No other money figures in the app do.
  - Path: `shots/deep/summary/deep/1440-light-part2.png`.
- **P2-22 · rough · both · Past.** "Make it fit" is still shown on a
  finished trip.
  - Path: `shots/phase/summary/past/1440-light-fold.png`.
  - **Earlier audit:** S-24.
- **P2-23 · rough · desktop · Planning.** The page is six Stop cards and a
  dashed empty state, with the lower half of the screen bare.
  - Path *(planning)*: `shots/deep/summary/deep/1440-light-fold.png`.

### Today — `/trips/[id]/today`

**Makes sense?** Yes. It renders the same page as Home in every Phase
checked, so Home's findings apply here too.

Per Phase:

- **Sketching, Final prep, Travelling, Past.** Same as Home.
- **Planning (Alpine).** Same as Home, including P2-01.

Findings:

- None of its own. See P2-01 to P2-11.
  - Paths: `shots/deep/today/deep/iphone17-pwa-light-fold.png`,
    `shots/phase/today/past/1440-light-fold.png`.

### Day — `/trips/[id]/day/2026-12-19`

**Makes sense?** Yes. It is one of the better pages.

Per Phase:

- **Sketching.** Not applicable: a trip with no dates has no days.
- **Planning.** Not captured: Alpine has no dated days.
- **Final prep.** Yes.
- **Travelling.** Yes.
- **Past.** Partly. The weather card is written for a day still to come.

Findings:

- **P2-24 · nit · phone · Travelling.** "Tonight: The Bloomsbury Ho… ·
  night 5 of 6" cuts off the hotel name while the night count keeps its
  full width.
  - Path: `shots/deep/day/deep/iphone17-pwa-light-fold.png`.
  - **Earlier audit:** H2 (polish).
- **P2-26 · nit · both · Travelling.** "Nearby from your Wishlist" is a
  heavy shadowed button for a disclosure.
  - The day strip clips at both ends.
  - Desktop is short, and its lower half is empty. That is acceptable for
    one day.
  - Paths: `shots/deep/day/deep/iphone17-pwa-light-part1.png`,
    `shots/deep/day/deep/1440-light.png`.
- **P2-27 · rough · both · Past.** The weather card shows "Typical for Nov"
  as if it were a forecast, on a day that is over.
  - The journal block repeats the date.
  - Path: `shots/phase/day/past/1440-light-fold.png`.
- **P2-28 · nit · desktop · Final prep.** In the fog weather illustration,
  the white bars cross the sun arc and run off the edge of the card.
  - Path: `shots/phase/day/final-prep/1440-light-fold.png`.

### Day at check-in — `/trips/[id]/day/{checkin}`

**Makes sense?** Not reviewed. This page was not captured, because
`LAYOUT_AUDIT_CHECKIN_DAY` was not set (see `capture-notes.md`).

### Money — `/trips/[id]/budget`

**Makes sense?** Yes.

Findings:

- **P2-29 · nit · both.** The category key differs between profiles: the
  phone uses legend dots and desktop uses category icon tiles.
  - Paths: `shots/deep/budget/deep/iphone17-pwa-light-fold.png`,
    `shots/deep/budget/deep/1440-light-fold.png`.
- **P2-30 · nit · both.** Two smaller issues.
  - "On the trip $0" is a leading figure on Day 3.
  - To pay rows cut off their names.
  - Paths: `shots/deep/budget/deep/iphone17-pwa-light-fold.png`,
    `shots/deep/budget/deep/iphone17-pwa-light-part1.png`.

### Calendar — `/trips/[id]/calendar`

**Makes sense?** Yes. The phone Agenda is now one line per day.

Findings:

- **P2-31 · rough · desktop.** The page wastes space and hides today.
  - "Calendar" and "December 2026" are two large headings stacked one on
    the other.
  - Today's cell is barely marked.
  - The empty week of 1–5 Dec takes a full row.
  - Path: `shots/deep/calendar/deep/1440-light-fold.png`.
- **P2-32 · nit · phone.** The Agenda repeats the year on every row.
  - Today is marked only by a heavier border.
  - Transport lines are cut off (auto check: clipped-text).
  - Path: `shots/deep/calendar/deep/iphone17-pwa-light-fold.png`.

### Wishlist — `/trips/[id]/wishlist`

**Makes sense?** Yes.

Findings:

- **P2-33 · rough · phone.** The filter chip row runs under the List/Map
  toggle and cuts off "Ne…".
  - Path: `shots/deep/wishlist/deep/iphone17-pwa-light-fold.png`.
- **P2-34 · rough · desktop.** Card fills (teal, yellow, white) carry
  meaning, but nothing explains them, and the phone does not use them.
  - The last row is one card and the Add tile, with two thirds of the row
    empty.
  - Path: `shots/deep/wishlist/deep/1440-light-fold.png`.

### Checklists — `/trips/[id]/checklists`

**Makes sense?** No, mid-trip. The page fits the Phase poorly.

Findings:

- **P2-35 · rough · both · Travelling.** On Day 3 the page opens on
  Pre-trip, a wall of red "Overdue" labels.
  - One of them is "Pack… head to BNE airport · Overdue 6 Dec", for a trip
    that is already under way.
  - Paths: `shots/deep/checklists/deep/iphone17-pwa-light-fold.png`,
    `shots/deep/checklists/deep/1440-light-fold.png`.
- **P2-36 · rough · phone.** The add form is always open and takes most of
  a screen.
  - Path: `shots/deep/checklists/deep/iphone17-pwa-light-part1.png`.
- **P2-37 · nit · desktop.** The Pre-trip column has a big empty block
  under its form.
  - Cards are nested inside cards.
  - Path: `shots/deep/checklists/deep/1440-light-fold.png`.

### Files — `/trips/[id]/files`

**Makes sense?** Yes.

Findings:

- **P2-38 · nit · phone.** File cards have an empty action band at the
  bottom.
  - Path: `shots/deep/files/deep/iphone17-pwa-light-fold.png`.
- **P2-39 · nit · both.** Journal photos are titled with raw ISO dates
  ("Journal · 2026-12-31").
  - Path: `shots/deep/files/deep/1440-light-fold.png`.
- **P2-40 · nit · desktop.** The list of 32 booking confirmations stretches
  the full width, so names sit far from their actions.
  - Path: `shots/deep/files/deep/1440-light-part1.png`.

### Journal — `/trips/[id]/journal`

**Makes sense?** Yes.

Findings:

- **P2-41 · rough · both.** Each card shows its date twice ("Tue 8 Dec 2026
  / Tue 8 Dec 2026").
  - Paths: `shots/deep/journal/deep/iphone17-pwa-light-fold.png`,
    `shots/deep/journal/deep/1440-light-fold.png`.
- **P2-42 · rough · desktop.** The two-column layout reads out of order:
  31, 25 and 9 down the left, then 8, 7 and 6 down the right.
  - Path: `shots/deep/journal/deep/1440-light-fold.png`.

### Activity — `/trips/[id]/activity`

**Makes sense?** Yes. The desktop row layout is A1, already decided.

Findings:

- **P2-43 · rough · both.** Both Travellers' avatars (P and Y) are the same
  coral, so you cannot tell at a glance who did what.
  - The same pairing shows in the trip header and Notifications.
  - Paths: `shots/deep/activity/deep/iphone17-pwa-light-fold.png`,
    `shots/overlay/notifications/iphone17-pwa-light.png`.

### Settings — `/trips/[id]/settings`

**Makes sense?** Partly. The order suits a trip being set up, not one under
way.

Findings:

- **P2-44 · rough · both · Travelling.** The page still leads with the
  cover-photo picker on Day 3.
  - Path: `shots/deep/settings/deep/iphone17-pwa-light-fold.png`.
  - **Earlier audit:** G2 (decided: cover photo moved above the Trip details
    form), reopened for Travelling only. G2 suits a trip being set up; mid-trip
    the cover is the least likely thing to change.
- **P2-45 · rough · both.** Travellers appear twice in one card: first as a
  list, then again in the contacts section.
  - Path: `shots/deep/settings/deep/1440-light-fold.png`.
- **P2-46 · nit · phone.** The share-link card puts Edit on its own row.
  - Share and calendar-feed URLs are cut off on both profiles (auto check:
    clipped-text).
  - Path: `shots/deep/settings/deep/iphone17-pwa-light-part1.png`.
- **P2-47 · nit · both.** The Digest explanation is a wall of text.
  - Path: `shots/deep/settings/deep/1440-light-part1.png`.

### Reviews — `/trips/[id]/reviews`

**Makes sense?** Partly. The empty state offers no action, but this demo
hides the Review buttons, so that much is a capture artefact.

Findings:

- **P2-48 · nit · desktop.** The empty state is a full-width dashed box
  holding a small centred stack.
  - Path: `shots/deep/reviews/deep/1440-light-fold.png`.

### More — `/trips/[id]/more`

**Makes sense?** Yes, but you lose your place.

Findings:

- **P2-49 · rough · phone.** No tab is active on `/more`, though the other
  pages reached from More light the More tab. The same happens on What's
  new and trip Help.
  - Paths: `shots/deep/more/deep/iphone17-pwa-light-fold.png`,
    `shots/empty/more/empty/iphone17-pwa-light-fold.png`.
- **P2-50 · nit · both.** The More cards have no icons.
  - The desktop page repeats the rail beside it.
  - Path: `shots/deep/more/deep/1440-light-fold.png`.

### Trip help — `/trips/[id]/help`

**Makes sense?** Yes on desktop, where the contents list works.

Findings:

- **P2-51 · rough · phone.** The page opens on a cloud of about 28 chips
  that fills the first screen.
  - Some lines run long (auto check: line-too-long, 82 characters).
  - Path: `shots/deep/trip-help/deep/iphone17-pwa-light-fold.png`.

### Print — `/trips/[id]/print`

**Makes sense?** Yes.

Findings:

- **P2-52 · nit · both.** The page uses the old trip header with avatars,
  unlike the pages around it.
  - The trip name appears twice. This is an open note in the polish
    decisions, not a decision.
  - Path: `shots/deep/print/deep/1440-light-fold.png`.
- **P2-53 · rough · both.** The Route list leaves out the outbound and
  return legs, which Plan and the shared link both show.
  - Path: `shots/deep/print/deep/1440-light-fold.png`.

---

## Pages outside a trip (deep set)

### Landing — `/`

**Makes sense?** Yes. L3 is decided. No findings.

### Privacy — `/privacy` and Terms — `/terms`

**Makes sense?** Yes. Plain reading pages. No findings.

### Shared link — `/share/[token]`

**Makes sense?** Yes. This is one of the strongest pages.

Findings:

- **P2-54 · nit · desktop.** The hero has a blank band under its text.
  - Path: `shots/deep/share/none/1440-light-fold.png`.

### Trips list — `/trips`

**Makes sense?** Yes. The What's new card floating over the last card is B9,
already decided.

Findings:

- **P2-55 · rough · phone.** In the map-failed panel, "The rest of the page
  still works" is covered by the "Globe →" button.
  - Path: `shots/deep/trips/none/iphone17-pwa-light-part1.png`.
- **P2-56 · nit · desktop.** The Tally card's middle is mostly empty.
  - Path: `shots/deep/trips/none/1440-light-fold.png`.

### New trip — `/trips/new`

**Makes sense?** Yes. No findings.

### Account — `/account`

**Makes sense?** Yes. Whether every Traveller should see the Digest status
line is an open question in the polish decisions
(`docs/audits/2026-11-20-polish-decisions.md:110`), so it is not raised here.

Findings:

- **P2-57 · nit · phone.** The page opens on a navigation list ending in
  Sign out before any account content.
  - Path: `shots/deep/account/none/iphone17-pwa-light-fold.png`.
- **P2-58 · nit · both.** The empty-state headings ("No devices yet",
  "Nothing is connected yet.") are louder than the card titles above them.
  - Path: `shots/deep/account/none/1440-light-fold.png`.

### Globe — `/globe`

**Makes sense?** Barely, without the map.

Findings:

- **P2-59 · rough · both.** The map fallback is a thin strip in a tall slot.
  - Desktop leaves two thirds of the width empty.
  - The hint "Tap the map to drop a marker" is stranded far below, with no
    map to tap.
  - Paths: `shots/deep/globe/none/1440-light-fold.png`,
    `shots/deep/globe/none/iphone17-pwa-light-fold.png`.

### Help — `/help`

**Makes sense?** Yes. It is the same layout as trip Help, with the same chip
cloud on the phone (P2-51).

### What's new — `/whats-new`

**Makes sense?** Yes. No tab is active on the phone (P2-49).

### Admin — `/admin`

**Makes sense?** Not reviewable. The dev user is not an Admin, so the page
renders "Nothing here".

### Not found — `/trips/does-not-exist`

**Makes sense?** Yes. No findings.

---

## Empty trip ("Layout audit — empty")

**Makes sense?** Mostly. The empty states form one consistent family: a
dashed box with an icon tile, heading, short body and an action. The
exceptions below break that family. On desktop every empty state is a
full-width dashed box around a small centred stack, so each page is mostly
empty frame.

Findings:

- **P2-60 · rough · both.** Five pages break the empty-state pattern.
  - Summary's "No dates yet" has no action (P2-19).
  - Journal has no action.
  - Files stacks two dashed boxes.
  - Checklists puts its empty state outside a box, above a dashed form.
  - Activity says both "No changes yet" and "No activity yet".
  - Paths: `shots/empty/summary/empty/iphone17-pwa-light-fold.png`,
    `shots/empty/journal/empty/iphone17-pwa-light-fold.png`,
    `shots/empty/files/empty/1440-light-fold.png`,
    `shots/empty/checklists/empty/iphone17-pwa-light-fold.png`,
    `shots/empty/activity/empty/1440-light-fold.png`.
  - **Earlier audit:** D-11 (empty state built by hand).
- **P2-61 · rough · both.** Empty Home has three problems.
  - "3 things to tidy up" appears on a trip with nothing in it.
  - The stamp reads "LAYOUT AUDI…".
  - On the phone, the "Add a place" action is on the second screen.
  - Paths: `shots/empty/home/empty/iphone17-pwa-light-fold.png`,
    `shots/empty/home/empty/iphone17-pwa-light-part1.png`.
- **P2-62 · nit · desktop.** The short hero and the Trip cost card beside it
  are different heights. H4 decided that Home's desktop cards keep even
  heights in a row, so this looks like an H4 regression on the empty trip.
  - Path: `shots/empty/home/empty/1440-light-fold.png`.
  - **Earlier audit:** H4 (decided), possible regression.
- **P2-63 · nit · desktop.** Each empty state is a full-width dashed box
  with a small stack in the middle. Across the empty trip, most of every
  screen is frame.
  - Path: `shots/empty/wishlist/empty/1440-light-fold.png`.
- Rail clipping (P2-11) and the inactive More tab (P2-49) show here too.

---

## Overlays

**Makes sense?** Yes. Sheets, dialogs and menus are consistent:

- On the phone, a bottom sheet with a grab handle and a close button.
- On desktop, a centred dialog with Cancel and a black primary.
- Destructive actions say what else goes with them. The delete-stop dialog
  is a good model.

The "Suggestions aren't available" boxes in place forms come from the blank
Maps key and are not counted.

Findings:

- **P2-64 · rough · phone.** Notifications open as a dropdown with no scrim.
  The page shows through below "See all activity", so the panel looks like
  part of the page.
  - Path: `shots/overlay/notifications/iphone17-pwa-light.png`.
- **P2-65 · nit · both.** A notification reads "Partner added the
  + Switzerland what-if plan". The stray "+" comes from the plan name.
  - Path: `shots/overlay/notifications/1440-light.png`.
- **P2-66 · nit · phone.** In the More sheet, Help is the only coloured
  item (red) and no row has an icon.
  - Path: `shots/overlay/mobile-more/iphone17-pwa-light.png`.
- **P2-67 · nit · phone.** The template name "Winter Europe" is cut off in
  Apply template.
  - The Stop sheet cuts off the Stop name (auto check: clipped-text).
  - Paths: `shots/overlay/apply-template-phone/iphone17-pwa-light.png`,
    `shots/overlay/stop-sheet/iphone17-pwa-light.png`.
- **P2-68 · nit · desktop.** The Feedback panel opens on top of the floating
  What's new card on the Trips list.
  - Path: `shots/overlay/feedback/1440-light.png`.

---

## Cross-page patterns

1. **Map failure leaves holes.** Where the map would be, pages keep the
   space and fill it badly:
   - a blank band (Summary, P2-20);
   - a thin strip in a tall slot (Globe, P2-59);
   - a list cut off after five Stops (Past Home, P2-09);
   - text covered by a button (Trips, P2-55).

   There are also two fallback designs: the big "The map didn't load" tile,
   and the dashed "isn't available" panel. Part 1 found the same panel
   written twice. The fallback should take the height of its content.
   **Earlier audit:** D-11.

2. **The Phase doesn't reach the primary action.** The Home and Plan primary
   action stays the same whatever the Phase:
   - "+ Add a stop" mid-trip and after the trip;
   - "Add a place" three days out;
   - Make it fit on a finished trip;
   - Checklists opening on overdue Pre-trip tasks mid-trip;
   - Settings leading with the cover picker;
   - Summary's "No dates yet" with no Set dates button.

   See P2-02, P2-08, P2-16, P2-19, P2-22, P2-35 and P2-44.

3. **Covers lead the phone Home.** On Sketching, Final prep and Past, a
   gradient or stamp cover takes the first screen before the hero. On Final
   prep it pushes the hero below the fold. See P2-05.
   **Earlier audit:** S-06.

4. **Half-empty cards and columns on desktop.** Desktop has many boxes with
   little inside them:
   - yellow money cards with nothing to say (Trip cost "Nothing due",
     Tally);
   - the right column under Day map;
   - the "Add an idea" box;
   - full-width empty states around small centred stacks;
   - full-width cards holding one button.

   See P2-03, P2-07, P2-13, P2-56 and P2-63. Blank space at the foot of a
   Home card in an even-height row is not counted: H4 accepted it.

5. **Phone and desktop say different things.** The two profiles disagree on
   the same trip:
   - "Firm up" against "Pick your dates";
   - "Add a place" against "Add a stop";
   - legend dots against icon tiles;
   - Wishlist colours on desktop only.

   Alpine is the extreme case: the same screen disagrees with itself about
   whether the trip has dates. See P2-01, P2-06, P2-29 and P2-34.

6. **Things shown twice.** Several pages repeat the same information:
   - Journal dates on every card;
   - Travellers in Settings;
   - the trip name in Print;
   - "No changes" and "No activity" on empty Activity;
   - the More page beside the rail.

   See P2-41, P2-45, P2-52, P2-60 and P2-50.

7. **Navigation loses your place.** The desktop rail cuts off Reviews when
   the trip name wraps (P2-11, S4). On the phone, `/more`, What's new and
   Help light no tab (P2-49).

8. **Names cut off while counts keep their width.** Hotel names, To pay
   rows, transport lines and share URLs are cut off, while the counts or
   labels beside them keep their full width. See P2-24, P2-30, P2-32 and
   P2-46. **Earlier audit:** H2.

9. **Avatars can't tell Travellers apart.** Every Traveller avatar is the
   same coral, in the trip header, Activity and Notifications. See P2-43.

10. **Chapter grouping is off by one Stop.** The same wrong grouping shows
    on Plan, in Jump to and on Summary. It shows wrong facts, so fix it
    first. See P2-12.
