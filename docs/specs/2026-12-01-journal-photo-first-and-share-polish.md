# Journal is photo-first; share page polish

Agreed with Cam, 2026-12-01, from his reaction to the "What Family Sees" gallery.
Glossary: CONTEXT.md **Journal**. Decision record: ADR 0081.

## J — A Journal entry is its photo

- **J1** One entry per Traveller per day (ADR 0058 stands). An entry is a photo
  with an optional caption. No entry exists without a photo.
- **J2** Schema: `JournalEntry.photoId` required and unique, FK to the Attachment.
  `body` is the caption, optional (empty string when none), max
  `JOURNAL_NOTE_MAX` (500, unchanged). The `(tripId, date, authorId)` unique key stays.
- **J3** Migration, in this order:
  1. A photo-only day gains a `JournalEntry` with an empty caption.
  2. The entry's photo is the Traveller's **earliest** Journal photo for that day.
  3. Their other Journal photos for the day are deleted, and each one's storage
     key is recorded in `DeletedBlob` (swept later by `sweep:blobs`).
  4. Text-only entries are deleted.
  5. `photoId` becomes `NOT NULL`.
  `hiddenFromShares` carries over on existing entries. A new entry made from a
  photo-only day starts with it off.
- **J4** Editor (Journal page and wherever else it's used):
  - With no entry, the day offers only **"Add your photo of the day"**.
  - Uploading the photo creates the entry, and the caption box appears.
  - Replacing the photo keeps the caption.
  - Removing the photo removes the whole entry, after a confirm: "Remove your
    entry for this day? Your photo and caption go."
  - "Keep off Share links" stays, on the entry.
  - The legacy extra-photos list goes, since the migration leaves no extras.
- **J5** Every reader (Journal page, day view, share loader, story page, "New"
  counts, "Last entry") reads entries with their photo from the entry row, not
  by joining Attachments on `(date, uploader)`. A share-link photo is served
  only for a visible entry, as now.
- **J6** The demo seed and test fixtures give every Journal entry a photo.

## S — Share pages

- **S1 No strikethrough anywhere on the share pages.** Neither the Right now
  card nor the route's day rows strike done rows. The struck/`done` machinery
  and the Home-again strike-by-Home's-clock logic are removed.
- **S2 "How it's going" on a phone is a pile:** the newest up to 3 entries,
  fanned and overlapping, newest on top and fully visible, the rest peeking out
  behind with alternating tilts. No sideways scroll. Tapping the pile opens the
  story page at the latest day. "Last entry …" and "See the journey so far" stay.
  **Desktop is unchanged** (polaroids beside the text).
- **S3 A day's polaroids in the route, on a phone:** one row, sized to fit the
  width, slightly overlapping with alternating tilts. Three or more overlap more
  and never wrap. Tapping one opens the story page at that day. The 3 thumbnails
  on a folded past Stop are unchanged.
- **S4 Story page ("The journey so far"):** oldest first. A Stop heading
  (name and dates), then for each day with posts a day heading (date, plus the
  Day title when the link shares daily plans), then that day's polaroids: stacked
  full width on a phone, side by side on desktop. Each polaroid shows the author
  and caption, with no date. Tapping a photo opens it full size. "Jump to latest"
  stays. It must be able to land on a given day (S2, S3).
- **S5 In transit, the Right now card shows the journey, not a day plan.** In
  the air or on a layover, the card lists the journey's legs, one row each:
  departure time, mode and destination, and a status: *landed HH:MM*, *in the
  air*, or *departs in Xh Ym* / *departs HH:MM*, then a closing "Lands {place}
  HH:MM" line. Once arrived, the card is the arrival Stop's day again.
- **S6 Clock line:** on a layover it shows the time where they are, from the
  landed leg's `arrTimezone` ("It's 23:00 in Bangkok · Sun 02:00 for you"),
  falling back to the destination's clock when that leg has none. In the air it
  shows the destination's clock as now. No "probably asleep" cue in either.

## Ship

- One branch, built with writing-plans and subagent-driven-development.
- The migration is rehearsed on the local scratch DB (seeded text-only entries
  and a multi-photo day): check what's deleted and kept.
- One deploy, no Neon rehearsal: Cam isn't using the Journal yet. It's the
  `docs/DEPLOY.md` §4b hazard #1 shape, taken knowingly.
- Cam authorised the whole thing: merge to `main`, push `main`, confirm it's
  live, then push `main:beta`. After that, reshoot the gallery.

## F — Feedback folded into this branch

- **F1** (Feedback `cmx4fehl9000108jv7o8gqfmi`, item 1): between two Stops (and
  before the first or after the last), legs list in **time order** wherever a gap's
  legs are listed: the Plan overview, the Claude connection's trip plan, and the
  share route. Rule: the positions the timed legs hold, in their stored order, are
  refilled with those timed legs sorted by departure instant, ties broken by
  arrival instant, then by stored order. Untimed legs keep their positions. So the
  14:45 drive to OOL comes before the 17:50 VA 83, and the return's BNE → Home drive
  after the Doha → BNE flight. Items 2 and 3 of that note (a point on a Home end,
  Home base address through the Claude tools) and the "adjust arrival" idea are not
  part of this branch.
