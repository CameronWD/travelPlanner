# The Outbox says what it is actually doing

Agreed with Cam on 2026-12-14, after his Outbox sat on "Waiting for signal" for
minutes on 5G: an entry was between tries, the ones behind it were waiting their
turn, and every one of them claimed to have no signal.

1. **The mark on a waiting thing says why it waits.**

   | Situation | Mark |
   |---|---|
   | The phone is offline | Waiting for signal |
   | Online, and its last try to send failed | Trying again soon |
   | Online, otherwise | In queue |
   | Being sent | Sending… (unchanged) |
   | The app is out of date | Needs app update (unchanged, wins over the above) |
   | Not sent | Couldn't send (unchanged) |

   This holds everywhere the mark shows: the Outbox sheet, a waiting Snack, a
   waiting Journal entry, the Journal strip on Trip home.

2. **"Try now" in the Outbox sheet.** Shown above the list when the phone is
   online, the app is not out of date, and at least one thing is waiting. It
   skips the wait between tries and sends straight away.

3. **Opening the app tries straight away.** A wait between tries left over from
   an earlier visit no longer holds the Outbox up when the app is opened.

4. One Release note, thanking Cam.

"Queue" is on the glossary's avoid list as a name for the Outbox. "In queue" is
the mark's wording, confirmed by Cam; the thing is still the Outbox.

## A posted Journal entry looks posted

Added the same day: Cam's own posted entry was a permanently open form (caption
box, counter, Save), so it read as still being edited.

5. **Posted view.** A Traveller's own posted entry shows its polaroid and, beneath
   it, the caption as plain text. No caption box, no counter, no save status, no
   Save button.
6. **Edit.** An "Edit" button under the caption (or "Add a caption" when the entry
   has none) swaps the text for the caption box with the counter, Cancel and Save.
   Save returns to the posted view once it has saved; a refused save stays in the
   box with the reason. Cancel puts the caption back as it was and returns to the
   posted view, without asking.
7. **The "Keep off Share links" switch stays on the posted view**, outside Edit,
   and still takes effect at once.
8. **The photo is unchanged**: tapping the polaroid opens it, with "Remove photo".
9. An edit carried over from a waiting entry that was sent while its caption was
   being changed still opens in the caption box as an unsaved change.
10. One Release note.
