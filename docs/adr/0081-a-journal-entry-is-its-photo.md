# 0081 — A Journal entry is its photo; the text is the photo's caption

## Status
Accepted (2026-12-01). Builds on 0058 (one entry per Traveller per day), which stands.

## Context

The Journal was text-first. A `JournalEntry` row held a few lines of text, and
the day's photo was a separate Attachment filed against `(tripId, JOURNAL,
date)` and its uploader. Neither needed the other: a day could have text only,
a photo only (no `JournalEntry` row at all), or both, joined loosely by date and
author. Every reader, including the Journal page, the day view, the Share link's
latest strip, polaroids and story page, and the "New" counts, had to put the
pair back together itself.

Seeing the Share link's Journal, the operator decided the Journal is a record
in pictures: every entry has a photo, and text only ever describes it.

## Decision

1. **An entry is one `JournalEntry` row with a required, unique `photoId`**
   pointing at its Attachment. `body` is the optional caption (still up to
   `JOURNAL_NOTE_MAX` characters, 1500 since 2026-12-29). The
   database, not the application, refuses an entry without a photo, or a
   photo shared by two entries.
2. **Removing the photo removes the entry**, caption included, after a confirm.
   Replacing the photo keeps the caption.
3. **Data that breaks the rule is removed by the migration:** text-only entries
   are deleted. On a day where a Traveller has several Journal photos, the
   earliest becomes the entry's photo and the rest are deleted, with their
   storage keys recorded in `DeletedBlob` so `sweep:blobs` destroys them after
   the backup retention window, as for any other deleted Attachment.
   Photo-only days gain a `JournalEntry` row with an empty caption.
4. **Rejected: keep the loose link** and enforce "no entry without a photo" in
   the editor alone. It was a smaller schema change, but it left the rule in
   every reader rather than in one constraint, and left a caption row able to
   exist with nothing to describe.

## Consequences

- Readers load one row per entry, with its photo, instead of joining
  Attachments to entries by `(date, uploader)`.
- Adding a required column changes the write path the currently deployed build
  uses. The deploy follows `docs/DEPLOY.md` §4b for that shape; the spec
  records which.
- Text-only entries are gone for good. The operator judged there were none
  worth keeping.
