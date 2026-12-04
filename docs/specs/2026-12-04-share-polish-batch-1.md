# Share page polish, batch 1 (2026-12-04)

Cam picked these by number on 2026-12-04 from the Share page design audit
(`docs/specs/2026-12-03-share-design-audit.md`; findings on the audit page).
Fourteen small fixes, none of which moves a section. The bigger picked findings
(1, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16) wait for Cam to pick from
picture variants and are not in this batch.

Where a fix changes a string or rule an earlier spec pinned, this spec wins and
names what it supersedes. `designhandover/HANDOVER.md` is not edited.

Nothing merges until Cam says "ship it", with before and after pictures on the
audit page first.

## P17. The way home reads in order and says "home"

On any leg of the journey home (not only its last leg), the Right now heading
is "Travelling home".

In the Right now travel rows, a row whose local day differs from the row
before it is preceded by that day as its own small divider line ("Fri 8 Jan"),
above the row's time; it is not a prefix on the time. The first row carries no
day. The closing row of a journey home reads "Home 20:00"; its day, when it
differs, is printed the same way as any other row's.

The Right now clock line shows on any leg whose journey has no destination
Stop (the journey home and side trips included), for the place that leg lands.
There is no clock on any leg that lands in the Home timezone: the Home zone is
still never sent to the browser (share-family-keeping-up D4 stands).

The heading stays "Travelling to {Stop}" while the row reads "Flight to
{airport}".

## P18. Day lists

A check-in that the list moved later than its own time has an empty time cell
and the title "Check in from 14:00, {name}". "Moved" is decided by the same
rule that orders the list: its own time is earlier than the latest arrival into
its Stop that day. Supersedes four-followups lines 10-14 only in the printed
text; the position rule stands.

Untimed plans sit under a small "Any time" divider (the word the signed-in
Timeline uses), after the timed rows. The divider is in Day by day only.

## P19. Travel wording

- a. Only a flight "lands". Every other mode "arrives": "Bus · arrives 12:45
  local", "Arrives Frankfurt". A flight's arrival row in Day by day reads
  "Flight lands at {place}"; other modes keep "arrives at". Supersedes share-family-keeping-up D3 and
  journal-photo-first S5 for non-flights.
- b. A flight is named for where it lands, tidied by P20 ("Flight to Belfast
  City"), not for the Stop. Every other mode keeps the Stop's name. Amends
  share-clock-followups S4, everywhere S4 is applied, and makes the Day rows
  (`share-rows.tsx`) follow the same rule.
- c. "then Frankfurt today" and "then Frankfurt tomorrow" when the next Stop's
  arrive date is the card's day or the day after; the weekday otherwise.
- d. The trip card's next slot on a leaving day reads "arriving today" only
  when the next Stop arrives today, "arriving tomorrow" when it arrives the
  next day, and "from {date}" otherwise. Supersedes share-trip-card table
  line 22.
- e. While a leg is under way the clock line reads "Denpasar time 19:02 · Fri
  21:02 for you", not "It's 19:02 in Denpasar". At a Stop it is unchanged.
  When the place they are heading for is not one of the Trip's Stops (a layover
  airport), the line does not name it: "13:30 where they land · Thu 20:30 for
  you". On a layover (a Connection, whose place is never a Stop) it reads
  "13:30 where they are · Thu 20:30 for you". The server says which with an
  explicit lead ("time", "land", "here"), never by guessing from the name. So
  the three forms are: at or heading to a Stop ("Frankfurt time 10:47" /
  "Wed 10:00 in Paris"), landing somewhere that is not a Stop ("13:30 where
  they land"), and on a layover ("13:30 where they are"). A layover whose next
  place is a Stop keeps "It's 13:30 in {Stop}".

## P20. Place names

One display helper for a Transport's departure or arrival place on the Share
page: it drops a trailing "(XXX)" code and a "Terminal: x" tail, and puts a
name that is all capitals into title case ("DOHA HAMAD INTERNATIONAL" →
"Doha Hamad International"). Mixed-case names are left alone, and only a lone
three-letter code ("DOH") stays in capitals. The layover and change pills use
the same helper. Stored data is
not changed. On a Transport card the place and its time are joined with " · ".

## P21. No mid-word breaks in the trip card

Names in the trip card's three slots wrap at spaces only; a single word too
long for its column may still break, but is never hyphenated. Supersedes
HANDOVER line 118's `hyphens: auto`.

## P22. "WERE IN" becomes "BEFORE"

Supersedes HANDOVER lines 59 and 61 and share-trip-card D6. The other slot
labels are unchanged.

## P23. Weather card

In every compact card that shows the credit (the Share page, the Today view and
the Day view on a phone) the sunset time is never under the cloud or rain
drawing, and the drawing is not cut off at the card's edge on desktop. On a
snowy day the card drops the far hills. The "Weather by Open-Meteo" link gets a
proper tap area without getting bigger type. Mini and full-size cards are
unchanged.

## P25. Map

The pin for where they are is clearly different from the rest: the others are
small, the current one full size. When the place in focus is a cluster of one
Stop (day 1 in Bali), the picture frames the Trip's main cluster with the
off-frame chip, as it does at every other moment, instead of the whole world.
Supersedes share-family-keeping-up D6a for a cluster of one.

From `md` to below `lg` the frame has its own picture in its shape (5:2), so
nothing is cropped. When the Stop they are in, or heading to, is off the
picture, a highlighted chip (ink background, paper text) in the map's top-left
corner reads "Now in Denpasar" or "Heading to Denpasar", with any other
off-frame Stops following beside it as a short "+N" chip (never truncated; the
names stay in its screen-reader text) while the highlighted chip truncates, and
clear of the Explore map button; with no highlighted chip the ordinary "+ Ubud"
chip is as before; no pin is
emphasised. When that Stop is in the picture nothing changes. Only the Share
page opts in. Supersedes share-clock-followups S5's "Below `lg`
nothing changes".

## P26. Desktop route sidebar

It highlights the Stop the Travellers are in when the page opens, follows the
scroll (the Stop under a line 30% down the screen), and its highlight fades in
on its row instead of sliding.

## P27. Shorter Day by day

A plan's address prints only when it differs from the address printed just
above it that day. A row with no address does not reset the comparison; the
"Any time" divider does. A Transport card drops "arrives … your time" once the
leg has arrived, and clears itself when the leg arrives while the page is
open.

## P28. In-between widths

- The trip title is not squeezed into wrapping by the dates block from 600px.
- A folded Stop's summary wraps to two lines instead of cutting the country.
- Transport cards are the same width as each other from `md`.
- A layover pill wraps instead of cutting its duration.
- "2 plans" never breaks between the number and the word.
- The "Tonight" name wraps instead of being clipped.

## P29. Journal cards

- During the trip the five cards share the row's width, so the fifth is not
  cut off; after the trip the sideways scroller stays.
- A captionless card drops "Shared by …" only when the author's photo shows. Supersedes cover-fan-pile-strip, second round.
- The top card of the phone pile shows up to four caption lines.
- A day with one entry lets its card grow to 240px.

## P30. Tap targets

Journal thumbnails on Stop rows get a 44px tap area and 12px between them.
"Show" looks like "Hide" (the same bordered pill), and "Hide" sits in the
header's flow instead of over it.

## P31. Who's going

The avatars show at every card width: 28px below 600px and 36px from 600px. On a coral card an
avatar without a photo is paper-coloured with ink initials, so it does not
disappear into the card.

## Not in this batch

Findings 2, 8 and 24 (not picked). Sorting Transport rows across time zones
inside a day list (a second cause of P18) is left alone.
