# Share page restructure, batch 2 (2026-12-04)

Cam picked these on 2026-12-04 from picture options on the Share page design
audit page (`docs/specs/2026-12-03-share-design-audit.md`): first phone screen
**b**, recent photos **a**, the route **a**, Journey page **b**, after the trip
**b**, desktop gaps **y**. They cover audit findings 1, 3, 4, 5, 6, 7, 9, 10,
11, 12, 13, 14, 15 and 16.

Built on top of polish batch 1 (`docs/specs/2026-12-04-share-polish-batch-1.md`),
whose wording and rules all stand. Where this spec moves or removes something an
earlier Share spec placed, this spec wins.

The options were built as throwaway prototypes, one branch each (named under each
part). They are the reference for layout and look. They are not merged: each
part is rebuilt properly, with tests, and without the `?v=` switch.

Nothing ships until Cam has seen real screenshots across all five audiences and
says so. Nothing merges while he is flying or asleep.

## What the page is judged against

Unchanged from the audit: (1) where are they right now and are they all right,
without scrolling; (2) what have they been up to; (3) what happens next; (4) the
whole trip.

## Rules that hold for every part

- A link's dials are respected exactly: nothing a link does not share appears.
  A part that uses plans, Transport, accommodation, the Journal, Travellers or
  contacts shows them only when that dial is on. No new database column is
  selected unless this spec says so.
- The Home timezone never reaches the browser. A Surprise's inside never
  appears. The Home address never appears.
- Phone means below `lg`; desktop means `lg` and up, as the page uses today.
- Motion follows the page's existing rules (reveal on scroll, reduced motion).

## R1. First phone screen: one card (findings 1, 4, 6, 7)

Reference: `prototype/share-first-screen`, option b.

**During the trip, on a phone**, the trip card and Right now are one coloured
card:

- status pill, trip name (smaller than today), the journey line with its three
  slots and night pips, exactly as the trip card draws them;
- then a paper panel inside the card holding what Right now holds: the time
  line ("Wed 10:00 in Paris · Wed 19:00 for you"), the compact weather card,
  today's day title and its first three plans with "+N more today" linking to
  today in the route, and tonight's stay. Each only when its dial allows it.
- The big "In Paris" headline and the "Night 2 of 4 · …" line are not repeated
  (the journey line says them). On a travel day the panel keeps its heading
  ("Travelling to …", "Travelling home") and its travel rows, because the
  journey line does not say those.
- The dates line, "N nights to go" and the Travellers stay in the card, below
  the panel.
- No photo strip in the card on a phone (the Journal follows straight after,
  see R2). Desktop keeps its photo strip.
- The dashed NEXT strip under Right now is gone on a phone: the journey line's
  next slot says it.

**Contacts**, at every width and every moment: one row in the card,
"Contact {names}", that opens to show the numbers. Closed by default.

**Before the trip**, at every width, when the link shares Transport: the card
states the first real departure in plain words under the journey line, "First
up" / "Flight to Denpasar" / "Fri 4 Dec · 17:50". "The first real departure" is
the first flight, train, bus or ferry of the trip, not a drive to the airport;
a trip whose only first leg is a drive names the drive. "First up" names only a
departure that can come before the first Stop: a leg of the journey into it, or
a leg from no Stop, not to Home, leaving on or before the first Stop's first
day. A later Stop-to-Stop leg or the flight home is never named, and neither is
the drive to the airport when the flight after it has no time. When no such
departure is recorded, and without Transport, the card says "Leaving Fri 4 Dec"
as today.

**Desktop** keeps the trip card and Right now as two cards side by side, as
today (R6 changes what fills them).

**After the trip** the card is the trip card as today, with R5's dates line.

## R2. Photos second, everywhere (findings 3, 11, 13)

Reference: `prototype/share-recent`, option a.

One order on phone and desktop, during the trip: the first-screen card(s), then
**the recent slot**, then the map, then the route. On desktop the recent slot is
a full-width row directly under the top row.

The recent slot holds:

- **Journal shared and has entries:** "How it's going", as it is today (the
  phone pile, the desktop row of five).
- **Journal shared, nothing posted yet:** the section heading and one line:
  "No photos yet. They'll show up here."
- **Journal not shared:** a small "Lately" strip built only from what the link
  shares: yesterday's day title and up to three of its plans (daily plans on),
  and the latest finished Transport leg, however long ago it was, "Train
  Frankfurt to Paris · arrived Tue 15 Dec 10:37" (Transport on). With neither dial on, or nothing to say (day
  1), the slot is absent.

Before the trip the recent slot is absent. After the trip see R5.

## R3. The route starts at today (findings 9, 15)

Reference: `prototype/share-route`, option a.

During the trip, with daily plans shared:

- Finished Stops and the Transport between them fold into one row at the top of
  the route: "Earlier: Denpasar, Munich, Strasbourg, Frankfurt" with Show. Opened,
  it shows them exactly as the route shows them today.
- The current Stop is open, with **today first**; its earlier days fold into one
  row ("2 earlier days in Paris") above today.
- On a travel day both the Stop being left and the Stop being reached are open,
  with today's row under a "Today" label between them, so today is never
  missing from the route. On the departure evening of an overnight leg (the
  next Stop's first day is tomorrow) both Stops are open the same way, with
  today's row under the Stop being left.
- A Transport appears **once**: as its card between Stops. An open Stop's day
  list does not repeat it. A day whose only event is such a Transport shows no
  "Free day".
- Picking a Stop from the Stop menu (phone) or the sidebar (desktop) opens
  whatever is folded around it, including "Earlier", and scrolls to it.
- "Today in the route" links from the first-screen card land on today's row.

Before and after the trip the route is unfolded as today (R5 restyles it after).
With daily plans off the plain route list is unchanged. With daily plans off,
and before and after the trip, a refresh of the page never opens or closes
anything by itself.

## R4. Journey page: contact sheet (findings 5, 14)

Reference: `prototype/share-journey`, option b.

- The page opens as a grid of small photos grouped by Stop: three across on a
  phone, six on desktop. During the trip the newest group is first and photos
  run newest first inside a group; after the trip everything runs from the
  start.
- Each group has a Stop heading: name, dates, photo count, in the Stop's colour.
- Tapping a photo opens it large in place, with its caption, who posted it and
  when, and Previous / Next (buttons, and left / right arrow keys). Closing
  returns to the same place in the grid.
- A bar at the top stays put while scrolling: "Back to the trip", and, during
  the trip, the current Stop, named only on days strictly inside a stay.
- Photo thumbnails carry "New" for photos the viewer has not seen.
- Authors are shown by first name whatever the "Who's going" dial says, as the
  glossary defines Journal attribution.
- After the trip the page ends with a closing card: "Home again", nights, Stops,
  countries, and a button back to the trip.
- No photos: the page says "No photos yet." with the button back, and the Share
  page does not link to the Journey page while the Journal is empty.
- One frame per photo.

## R5. After the trip: photos are the story (findings 10, 16)

Reference: `prototype/share-after`, option b.

Order, at every width: trip card; **every shared photo** in a grid grouped by
Stop (three across on a phone, six on desktop), each group behind a coloured
Stop tile, with "See the whole journey"; then the tally (nights, Stops,
countries) beside the map on desktop and stacked on a phone; then the route as
a compact list.

- The trip card's dates line reads "Fri 4 Dec – Fri 8 Jan · 35 nights".
- The map shows at every width (today a phone loses it after the trip).
- The compact route: one row per Stop, "Rome · 2–7 Jan · 5 nights", dates and
  nights said once, no "Done" badges, each Stop still opening to its days, as
  fold-out rows. It has no Stop menu and no sidebar.
- The photo grid links each photo to the Journey page. A Stop tile's name never
  breaks mid-word: a long word steps the name down a size, as the trip card does.
- A link with no Journal, or an empty one, skips the photo grid.
- **The promo** (finding 16) is one line with a link at the foot of the page, at
  every moment, with one message that does not change between during and after
  the trip.

## R6. Desktop: fill the gaps (finding 12)

Reference: `prototype/share-after`, option y.

During the trip, desktop only:

- The Right now card keeps the trip card's height. When its own content ends
  early, the space below shows what is next: the next Stop and when, and the
  next Transport when the link shares it. On a leaving day it gives the next
  Stop and when without the leg, which the Stop line already says.
- On the last Stop the block reads "Next: Home" with when ("Leaving Sat 19
  Dec", "Leaving tomorrow", "Leaving today") and, with Transport shared, the
  journey home's first real departure. Never the Home address. On the last leg
  home there is no block.
- Where the map sits beside the plain route list and ends earlier than it, the
  tally (nights, Stops, countries) sits under the map. On a link with every
  itinerary dial off the map there no longer sticks while scrolling: it fills
  its column with the tally instead.
- No card is left with a large empty block at 1440px for any of the five audit
  audiences at any of the seven audit moments.

## The capture rig

The rig must stop calling Google for the map picture: on 2026-12-04 its captures
used up the production map key's daily allowance. In captures the map picture is
a local stand-in; nothing else about the page changes.

## Not in this batch

Findings 2, 8 and 24. The two "eyeball" items from batch 1 (the airport clock
line, the day-1 map chip) wait for Cam's answer.
