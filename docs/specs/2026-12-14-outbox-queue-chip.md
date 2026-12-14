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
