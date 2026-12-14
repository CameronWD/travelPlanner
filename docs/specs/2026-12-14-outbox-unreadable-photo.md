# The Outbox gets past a broken photo, and the Share link loses its "New" pill

Agreed 2026-12-14. Closes Feedback notes `cmxn1g7po000008jgix964ojd` (Outbox)
and `cmxlrggvm000008lelfyu4r4u` (pill), both written on Main.

## Problem

Seven **Outbox** items sat on one iPhone, all "Waiting for signal", with a
connection. The oldest, a Snack, said "Last try: This phone can’t read the
photo any more." The drain holds every item behind one that is backing off,
and an unreadable photo never gets better, so nothing was ever sent.

The likely cause of the unreadable photo is ours. On iPhone Safari a Blob read
out of IndexedDB and saved back under the same key can become unreadable after
a reload (WebKit bugs 240216, 235687). The drain re-saves the whole item,
photo included, on every try. This is inferred, not reproduced.

Separately, the coral "New" pill on a Share link's Journal photos appears a
moment after the page draws, and reads as a glitch.

## What changes

### Outbox

1. **An unreadable photo stops blocking.** An item whose photo the phone can't
   read becomes "Couldn't send" with the reason "This phone can’t read the
   photo any more." The Outbox carries on to the next item. Every other
   thrown send still waits and holds the queue, as ADR 0082 says.
2. **Photos are stored as bytes**, apart from their items, so a status change
   never writes a photo again and a photo is read from storage once per app load, not on every
   listing. Nothing changes on screen.
3. **What is already on a phone is converted when the app opens.** A stored
   photo that can be read is converted. One that cannot is marked "Couldn't
   send". One whose read gives up after 5 seconds is left exactly as stored,
   shown as "Couldn't send" for that visit, and tried again at the next open.
4. **Save checks the photo.** After a Snack or Journal entry is saved to the
   Outbox the phone reads the stored photo back. If it is not all there the
   save is undone, the form stays open and says "That photo didn’t save on
   this phone. Pick it again." The same check runs when a photo is picked
   again.
5. **A Journal entry whose photo can't be read can have it picked again.** Its
   caption and its "off Share links" setting are kept. No other waiting
   Journal entry can change its photo.
6. **A Snack whose photo can't be read** can have one picked again in its edit
   sheet, or have the photo removed there and be sent without one. Saving it
   without doing either keeps the photo as it is.
7. **Fixing an item sends it.** Picking a photo again on a "Couldn't send"
   item puts it back to waiting.
8. **Discard on waiting items.** The Outbox sheet shows Discard on a waiting
   item, with its existing "Discard this?" confirmation. Not on one that is
   mid-send.
9. In the Outbox sheet an item whose photo can't be read shows no Try again
   (it cannot succeed) and says "Open it to pick the photo again, or discard
   it."

### Share link

10. **The "New" pill is removed** from Journal polaroids and from the journey
    page's photo grid and photo card. The "3 new since Friday" line and the
    last-visit tracking stay.

### Release notes

One for the Outbox and one for the pill, each ending "Thanks Cam."

## Docs (written with this spec)

- CONTEXT.md **Outbox**: the unreadable-photo case, and the one exception to a
  waiting Journal entry keeping its photo.
- ADR 0082 amendment 2026-12-14: bytes, the read-back, the conversion, and the
  refusal.
- ADR 0051 amendment 2026-12-14: counted, not tagged.

## Out of scope

- Recovering a photo that is already unreadable.
- Changing "Waiting for signal" to truer wording for other failures.
- Skipping past items that fail for any reason other than an unreadable photo.
- The Feedback note queue.

## Not verified

- That re-saving is what kills the photos. Items 1, 4 and 8 hold either way.
- That the other six photos on the affected phone are still readable.
