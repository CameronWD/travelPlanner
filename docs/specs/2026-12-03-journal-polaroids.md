# Journal photos in the app are polaroids, shown whole

Agreed with Cam on 2026-12-03 after a four-option prototype (branch `prototype/journal-photo-whole`, variants A–D; he chose D, "the mix", with the changes below). No Feedback note is tied to this.

Where it applies: everywhere a Traveller sees a Journal photo inside the app. That is the Journal page, the Day view's Journal card, and "Today's journal" on the desktop Travelling Home; both other Travellers' entries and the viewer's own (editable) entry. Share links are not part of this (their polaroids are square; their journey view already shows photos whole).

## 1. The polaroid

- Every Journal photo is shown whole, at its own shape, inside a polaroid: white frame, ink border, hard shadow, and a strip under the photo with the Traveller's avatar, name and how long ago.
- A slight tilt, as if pinned, alternating direction between neighbouring entries.
- Photos stay digestible: the photo is never taller than a cap, and never wider than its space. Caps: 360px on the Journal page and on a phone; on the desktop Day view's Journal card 300px; in "Today's journal" 200px.
- Tapping the photo opens it full screen exactly as today: plain, no frame, no tilt.

## 2. The note

- On a phone the note sits under the polaroid.
- Where the entry has room (about 480px or more, which in practice is the desktop Day view and Home), the note sits beside the polaroid, to its right.
- **No note, more photo.** Where the note would have sat beside the polaroid and there is no note, the polaroid may grow into that space: its cap rises to 360px on the Day view and 260px in "Today's journal". The viewer's own entry does not grow, because its text box is always there.

## 3. The viewer's own entry

- The same polaroid, with the remove button on the photo's corner and the strip reading the viewer's name and when it was saved.
- Then a comfortable text box for the note (under the polaroid on a phone and in narrow slots, beside it where there is room), with the counter and "Keep off share links" as today.
- Everything the editor does today (add, replace, remove, autosave, the confirmations) is unchanged.

## 4. Desktop Journal page

- From `md` (tablet and up, where the page already had two columns) the day cards pack together in two columns like a pinboard, so a short day leaves no hole beside a tall one. Days read newest first down the left column, then down the right.
- Inside a day, two Travellers' entries stay side by side.

## 5. Desktop Day view

- The Journal card is no longer a tall card in the narrow right-hand column. It spans the full width beneath the day's plan, with one column per Traveller (the viewer's own entry first).
- On a phone the Day view's order does not change.

## 6. Desktop Home, "Today's journal"

- The viewer's entry and each other Traveller's entry sit side by side in a row.

## Not in this round

- Anything on Share links.
- The Share page layout change (the map moving beside "Right now"): its own session.

## 7. The weather credit moves inside the weather card (added 2026-12-03)

Cam wanted the loose "Weather by Open-Meteo" line gone. It cannot go entirely: the weather data's licence asks for a credit. So:

- The credit is no longer a separate line on the Day view or the Travelling Home.
- It sits inside the weather card's opened (expanded) view, as small as the app's type allows, in the muted colour.
- Where a weather card is always shown in full and has no opened state, the credit sits at the bottom edge inside that card, the same size.
- The wording stays "Weather by Open-Meteo".

## 8. After Cam saw the real build (2026-12-03)

- **Your own photo opens, and removing lives there.** The dashed "+" replace box under your own polaroid goes, and so does the "×" on the photo's corner. Tapping your own polaroid opens the photo in a dialog, whole, with a "Remove photo" button (the same confirmation as today) and a way to open it full size. Once removed, the "Add your photo of the day" prompt is back, which is how a photo is replaced. Other Travellers' photos open exactly as before.
- **A day with one entry uses the width.** On the Journal page, a day that shows only one entry lets it span the day card, so the note sits beside the photo instead of under it in a tall half-width column.
- **The note sits level with the photo.** Wherever the note is beside the polaroid, it is centred vertically against it, not pinned to the top.
- **No giant polaroids.** A photo is limited in width as well as height: never wider than 1.25 times its height cap.
- **The weather credit stays as built** ("Weather by Open-Meteo", last line inside the weather card), readable on the dark night card too.
