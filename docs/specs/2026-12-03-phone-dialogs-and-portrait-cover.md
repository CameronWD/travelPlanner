# Phone dialogs and the portrait cover (2026-12-03)

Agreed with Cam on 2026-12-03. Four changes. No Feedback note is closed by this.

## A. A portrait cover between 640px and 1023px

Between `sm` and `lg` the Trip Home is the phone layout beside the desktop
sidebar, and the cover was a full-width band 192px tall: a portrait photo was
cropped to a strip about four times wider than tall.

- A portrait cover (`showsPortraitCoverFrame`) gets the phone treatment at every
  width below `lg` (1024px), not just below `sm`:
  - Planning and Final prep: the white-framed polaroid in the countdown.
  - Sketching and Past: the small frame beside the trip name.
- The full-width band is hidden for a portrait cover across the same range.
- Landscape, square and unknown-aspect covers keep the band. Nothing changes
  from `lg` up.

## B. Save/Cancel is not pinned on a phone

Below `sm` (640px) a dialog's footer is the last thing in the scroll body: the
Traveller scrolls down to it. This holds with the keyboard open or closed, and
for every dialog, through the shared `DialogFooter`. A dialog too short to
scroll looks as it does today. From `sm` up the footer stays docked.

This reverses decision 4 ("Footer stays docked") of
`docs/specs/2026-10-11-phone-keyboard-sheets.md` for phones.

## C. A form does not open the keyboard by itself on a phone

Below `sm`, opening a dialog puts focus on no text field, whether it adds or
edits. The keyboard appears only when the Traveller taps a field. The rule lives
in the shared dialog, so a new form inherits it.

These keep opening with the keyboard, because typing is the only thing to do in
them: Search (the command palette), place search, Add a stop on the Plan, the
New trip flow, and inline renames (the Day title) and editing a checklist row.

From `sm` up nothing changes: the first field is focused as today.

## D. Time fields stay inside their column

iOS Safari gives a native `time` and `datetime-local` input a minimum width of
its own, so in a narrow column the field's box ran off the right of the sheet
(seen on the Item form's Start time and End time). The shared `Input` gives
those two types the treatment `date` already has. An empty time field reads
muted, as an empty date field does.

Cam confirms this one on his phone: it cannot be reproduced outside iOS Safari.
