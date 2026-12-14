# A photo is checked when it is picked

Agreed with Cam on 2026-12-14. Follow-up to
`docs/specs/2026-12-14-outbox-unreadable-photo.md`, where he said "Ideally it
prompts us the photo won't work when we select it". No Feedback note is behind
this.

## Today

In the Journal's new entry and in the Snack form, picking a photo only shows a
preview. The phone reads and shrinks the photo when the Traveller taps Post or
Save, so that is the first moment a photo that will not work is noticed.
Shrinking never fails loudly: when it cannot shrink a photo it keeps the
original, so only reading the bytes proves a photo can be used.

## What changes

1. **Where.** A new Journal entry, picking a photo again on a waiting Journal
   entry, and the Snack form's "Take a photo" and "Choose a photo" (adding a
   Snack and editing a posted one). No other picker changes.
2. **When.** The phone reads and shrinks the photo as soon as it is picked,
   not at Post or Save.
3. **While checking.** The photo area says "Getting photo ready…" and shows no
   preview of the photo being checked. Post (Journal) and Save (Snack) are
   disabled until the check finishes. The rest of the form still works.
4. **Refused: the phone can't read it.** The message is "This phone can’t read
   that photo. Pick another."
5. **Refused: still too big after shrinking.** The existing
   `oversizeUploadMessage` wording, shown at pick time.
6. **On a refusal.** The refused photo never appears. A photo already picked
   stays; otherwise the form stays on its empty photo state. Everything typed
   is kept. The message shows by the photo area.
7. **Not checked.** A file whose bytes read fine but which is a corrupt image.
8. **Save still checks.** The read-back check on saving to the Outbox stays.
9. **Post and Save use the prepared photo** and do not shrink it again.
10. **Picking again during a check:** the newest pick wins; the older one is
    dropped, whatever its outcome.
11. **Removing the photo or cancelling during a check** abandons the check
    quietly.
12. **A refused Snack photo** leaves the Snack saveable without one.
13. One **Release note**, thanking Cam.

## Not in scope

- Trip cover, profile picture, booking attachments, Feedback pictures and
  booking import pickers.
- Detecting corrupt images.
- A timeout on the check.
- Glossary or ADR changes: this is timing and wording, not a new concept.
