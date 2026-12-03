# Cover in the countdown, the Share photo fan, the Journal pile, and the Days strip's today

Agreed with Cam on 2026-12-03 from four phone screenshots. No Feedback note is tied to this.

## 1. Portrait cover on the phone Trip Home

"Portrait cover" is the existing test: a cover photo whose known aspect is portrait (`showsPortraitCoverFrame`). Phone means below `sm`.

- **Planning and Final prep:** the small frame beside the trip name is not shown. The photo is a tilted polaroid on the right of the coral countdown card, beside the count. Cropped to fill at the cover's focal point: no blank strips. The card should not get taller for a short count ("1 sleep to go").
- **Sketching and Past:** the small frame beside the name stays, cropped to fill at the focal point instead of shown whole.
- **Travelling:** unchanged. No portrait cover on the phone.
- Landscape, square and unknown-aspect covers keep the full-width band. From `sm` up nothing changes. Desktop is untouched.
- The phone polaroid does nothing on tap, like the frame it replaces.

## 2. Photo fan on the Share trip card

- While a photo loads its frame is a soft pulsing paper-coloured block; the photo fades in when it has loaded. No pulse under reduced motion.
- A photo that fails to load leaves the fan and the rest close up. The browser's broken-image mark never shows.
- The white chin under each photo is about half its current height.

## 3. "How it's going" pile on the Share page (phone)

- The front card grows from 240px to about 300px, leaving room at each side.
- The two cards behind slide further out and tilt more, so a strip of each photo shows.
- The pile must not make the page scroll sideways.

## 4. Days strip

- The coral underline under today is removed.
- Today's chip is always filled coral, selected or not.
- The selected day is a lifted chip with a heavier ink outline: white normally, coral when it is also today.
- When no chip is today, nothing on the strip is coral.
- One component, so phone and desktop both change.

## Not in this round

- The cover following the latest Journal photo: parked.
- The open Feedback note `cmx4fehl9000108jv7o8gqfmi`: its own batch.

## How it ships

One branch. Cam sees phone screenshots of all four before the branch is finished, then beta before main.
