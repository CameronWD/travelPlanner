# On the road: loose ends

Agreed with Cam on 2026-12-16 (UTC 2026-12-17), the session after
`docs/specs/2026-12-16-on-the-road.md` was merged. Six open points from that build.
None came from a Feedback note.

## L1. Quick add on the wide-screen Home

1. While the Trip is **Travelling**, the wide-screen Home's Today tile has a
   "Something unplanned" button in its header, beside the link to the day. It opens
   the same sheet as the phone's quick action and adds to today.
2. It is offered under the phone quick action's conditions: not when today is outside
   the Trip, and not when the whole day is a Surprise for the viewer.
3. Waiting **Unplanned** Items show under the tile's plan, including when nothing else
   is planned.

## L2. Nothing is Unplanned ahead of its day

1. When an Unplanned Item is moved to a day after the Trip's own today
   (`tripTodayISO`), or out of its day altogether, the mark is cleared. It is then
   Flagged like any Item.
2. Moves between today and earlier days keep the mark.
3. The mark does not come back by itself when the Item returns to today or earlier
   (this includes the Undo of a Stop's date change).
4. This holds for every way an Item's day changes: the edit form, dragging on the
   Plan, the Day view's move and unschedule, a Stop's dates shifting under it, and the
   Claude connection.
5. The edit form's "Unplanned" checkbox shows only on an Item that was added through
   the quick add and whose day (as the form now has it) is today or earlier. The
   server never sets the mark on an Item whose saved day is later than today or absent.
6. No clean-up of existing data.

## L3. Placeholder

1. The quick add's field hint reads "A place, or just a name".

## L4. The tag on the Plan

1. An Unplanned Item's row carries the muted "Unplanned" badge after its title in both
   Plan lists: the day rows of an open Stop on a wide screen, and the Stop sheet's day
   list on a phone.

## L5. The waiting row

1. A waiting Unplanned Item is drawn as a plan row, with no box: the title at its
   neighbours' weight, then one muted line with the "Unplanned" badge and the Outbox
   mark.
2. Discard, and Try again after a failed send, are small buttons on that line. The
   failure reason sits beneath.
3. Waiting rows come after the plan's last row. They sit under an "Any time" label
   when the plan has timed entries and no untimed Items of its own (the plan's own
   Any time group prints that label under the same condition, so the two never both
   show and a day of only untimed things has none).
4. This applies everywhere a waiting row shows: the Day view, the phone Today view and
   the wide-screen Today tile.

## L6. Help guide

1. The navigation section gains: "On the last day there's no Tomorrow, so Money takes
   its place."
2. The Day view's Unplanned passage gains: "Move it to a later day and it stops being
   Unplanned."
3. The travelling passage says the quick add is on the laptop Home's Today tile too.

## Not in this

- Editing or opening a waiting Item.
- A quick-actions row on the wide-screen Home beyond this one button.
- The hydration warning on reload with something waiting.

## Shipping

- Branch `fix/on-the-road-loose-ends`. No schema change, no Feedback trailers, no
  Release note (corrections to the release that announced the feature).
- Screenshots of L1, L4 and L5 to Cam before merging.
