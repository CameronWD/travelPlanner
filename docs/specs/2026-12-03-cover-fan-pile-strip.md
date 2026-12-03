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

Amended 2026-12-03 after Cam saw screenshots of the first version (today filled, selected outlined): he preferred the selected day to stay coral.

- The coral underline under today is removed.
- The selected day is the filled coral chip, lifted, as it was before this batch.
- Today, when it is not the selected day, is a light coral tint (coral at low opacity) with the ordinary ink text.
- Today when selected looks like any selected day.
- The selected chip's outline and hard shadow are never cut off by the strip's scroll area, on any side. (They were clipped before this batch too.)
- One component, so phone and desktop both change.

## Amendments from the screenshot review (2026-12-03)

- The countdown polaroid's frame is solid white, not the translucent card colour it inherits inside the coral card.
- In the Journal pile the two back cards carry no random tilt of their own, only the pile's fixed fan, so both show.

## Second round from the screenshot review (2026-12-03)

- **Journal polaroids load like the fan.** Every Journal polaroid on the Share page has the fan's loading state. A photo that fails leaves its still block; the card stays, with its caption and link.
- **Less space above the Day view on a phone.** The Day view gets the same tighter top padding the other trip pages got on 2026-12-02 (spec phone-polish R3), which had left it out.
- **The pile clears the button.** The "How it's going" pile has enough room beneath it that no card overlaps "See the journey so far".
- **A polaroid with no caption says who shared it.** Where a Journal polaroid has no caption, the caption's place reads "Shared by <first name>", in the muted text colour. The first name is already on the page as the photo's alt text, so nothing new is revealed.

## Third round from the screenshot review (2026-12-03)

- **The Day view sits closer to the top bar on a phone.** After the second round there were 26px between the top bar and the day's first line; it is now about 14px.
- **The + and the bell in the phone top bar match the avatar.** On a phone Day view the top bar's + and notification bell are 36px circles, the avatar's size, with no hard shadow, and sit immediately left of the avatar: search, Globe, +, bell, avatar. The + is a solid ink circle; the bell is an outlined circle and keeps its unread badge. Each keeps a 44px tap area. The bell in the trip header on other pages, and the + anywhere else, do not change.

## Fourth round (2026-12-03)

- **The desktop countdown polaroid's frame is solid white**, like the phone one.
- **"How it's going" shows the most recent five entries.** While a trip is on, the Journal section on a Share link shows the five most recent entries, newest first, however many days they span (it used to show every entry from the two most recent days that had any). The desktop row fills with up to five; the phone pile still stacks the newest three of them. Once the trip is over the section still shows every entry.

## Fifth round (2026-12-03)

- **Journal polaroids are square.** Every Journal polaroid on a Share link (the "How it's going" pile and row, the after-trip grid, the polaroids inside Day by day) has a square photo window, like the trip card's photo fan, in place of the 4:3 landscape one. Phones mostly take portrait photos, and a 4:3 window cut those in half. The photo is still cropped to fill, around its centre. The journey view keeps showing each photo whole, at its own shape.

- **The in-app Journal shows each photo whole.** Where a Traveller reads a Journal entry in the app (the Journal page, and other Travellers' entries on a Day), the entry's photo is shown at its own shape with nothing cut off, in place of a 140px-tall cropped strip. It is capped at 480px tall so a portrait photo does not fill the screen on a wide display; tapping still opens the full photo. The small thumbnails where a Traveller writes or edits their own entry do not change.

## Not in this round

- The cover following the latest Journal photo: parked.
- The open Feedback note `cmx4fehl9000108jv7o8gqfmi`: its own batch.

## How it ships

One branch. Cam sees phone screenshots of all four before the branch is finished, then beta before main.
