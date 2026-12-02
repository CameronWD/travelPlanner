# Phone polish from the preview trip

Agreed with Cam, 2026-12-02, from his phone screenshots of the preview trip
("Christmas in Europe 2026 (preview)", day 6, Munich). Glossary: CONTEXT.md
**Weather card** (its small phone version).

## W — A small coloured weather card on the phone while Travelling

- **W1** On a phone while the Trip is **Travelling**, the Today view and the Day
  view show a small Weather card instead of today's white "4° / 0° · Snow" bar
  that opens to the full card.
- **W2** It is a smaller version of the full card: one flat fill in the
  condition's own colour (no sky/ground bands, no horizon), the scene's motif on
  the right (cloud and rain, snowflakes, sun…), the high and low, and the
  condition (with its chip, if any). No daylight hours, no "most useful fact",
  no chevron, nothing to open. About 90px tall. (Revised after Cam saw the
  first screenshots: the banded sky read as two random colours at this size.)
- **W3** Its other states follow the full card's in small: night ("now"),
  "Too far out", "No forecast right now", and the typical-reading mark.
- **W4** Everywhere else (desktop, and a phone while Planning) the full card is
  unchanged. The loading placeholder matches the small card's size.

## H — A tighter trip header on the phone

- **H1** Below `sm`, the travellers' avatars, the Share button and the bell sit
  on the dates line, right-aligned, instead of on a line of their own. On
  phones they are smaller — Share and bell 36px (still a 44px tap area),
  avatars 28px — and the currency badge is not shown, so the line fits on a
  375px phone. (Revised after the first screenshots: at full size they still
  wrapped.)
- **H2** On phones the date range drops the first year when the two dates are in
  the same or consecutive years ("27 Nov – 1 Jan 2027"). If the line still
  doesn't fit, the buttons wrap below as today.
- **H3** The gap between the header and the page below it drops from 40px to
  about 16px on phones. Desktop is unchanged.

## S — Share page

- **S1 Bug: sections that never appear.** Each section below the top one fades
  in once 15% of it is on screen. A section taller than about 6½ screens (a long
  day-by-day list) can never have 15% on screen at once, so it stays invisible
  and the page scrolls through empty space. A section now reveals as soon as any
  part of it enters the viewport. Sections stay in their current order (on a
  phone mid-trip: top card, Right now, Next, Journal, map, day-by-day list,
  sign-off).
- **S2** The Right now card's "+N more" becomes a button: tapping it shows the
  rest of today's things in place and turns into "Show less".

- **S3 Weather on the share page.** Mid-trip, while the Right now card names a
  Stop the Travellers are at ("In Munich"), it shows the small Weather card (W2)
  for that Stop and today, under the place. Nothing in the air, on a day no Stop
  covers, or before or after the Trip. No new share-link dial: every link shows
  it, as it shows the place. A Surprise Stop's outside already shows on share
  links, so its weather shows too.

## T — Today view

- **T1** The Tomorrow (next Transport) and Tonight cards side by side are the
  same height: both stretch to the taller one.

## L — Opening the app goes to the trip you're on

- **L1** When a signed-in Traveller opens the app at its front door (`/`, which
  the home-screen icon opens) and one of their Trips is **Travelling**, they
  land on that Trip's Home (the Today view) instead of the trips list.
- **L2** If more than one of their Trips is Travelling, the one they opened most
  recently (the last-trip cookie) wins; otherwise the one that started first.
- **L3** No Trip Travelling: the trips list, as today. A sign-in that carries
  its own destination (`callbackUrl`, an OAuth continuation) still goes there.
  Going to Trips inside the app always shows the list; only `/` redirects. A
  Trip in Recently deleted never counts.

## N — Now / next buttons

- **N1** On the Today view's **Now / next** card, Directions, Directions back and
  Day map sit in one row of three equal buttons, each a small icon above a short
  label (about 56px tall), so they never wrap. Directions keeps the dark primary
  look; the other two keep the light one.
- **N2** "Directions back" is relabelled **Back to stay** (it goes to tonight's
  stay).

## R — Second screenshot round

- **R1 Saved-for-offline moves into the day line.** On the phone Today view the
  "Not saved for offline yet · Save now" / saved line under the weather moves to
  the right end of the day line ("DAY 6 OF 36 · MUNICH"): small text, "✓ Saved"
  when saved, a "Save for offline" link when not. The weather card then sits
  directly above the Now / next card.
- **R2 The small Weather card opens.** On the phone Today and Day views, tapping
  the small card swaps it for the full compact card in place (daylight arc and
  hours, the most-useful fact); tapping again folds it back. It reads as a
  button (aria-expanded). The share page's small card does not open. (Revises
  W2's "nothing to open".)
- **R3 Less space above the trip name.** On phones the gap between the top bar
  and the trip name drops from about 40px to about 12px. Desktop unchanged.

## D — Desktop, from the third screenshot round

- **D1 Text is never clipped by its container.** The desktop Home's Travelling
  (countdown) tile clipped its big "6 of 36" because row 1 lets the tile shrink
  to the row's minimum and hides the overflow. Row 1 grows to fit its tiles'
  content; the tile next to it (Spend so far / Trip cost) stretches to match.
  Check every phase's countdown tile (Planning, Final prep, Travelling, Past;
  with and without a cover photo) at 1280 and 1440 wide.
- **D2 The share page's first row lines up.** On desktop the trip card (hero)
  stretches to the full height of the row it shares with the Right now card;
  its dates and travellers stay at the bottom.

## Ship

- One branch, built with writing-plans and subagent-driven-development.
- **Before merging to main:** phone-width screenshots of the small Weather card
  (and the header and Tomorrow/Tonight row) sent to Cam for a look, from the
  local gallery harness. Merge, push main, confirm live, push main:beta only
  once Cam has seen them and said so.
