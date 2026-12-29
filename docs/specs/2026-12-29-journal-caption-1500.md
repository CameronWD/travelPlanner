# A Journal caption can be 1500 characters

Agreed with Cam on 2026-12-29.

## What changes

1. **The limit.** A Journal entry's caption may be up to 1500 characters (was 500). The editor, the server action and the Outbox all enforce the same number. No migration: the column is unbounded text.
2. **The status line.** The line that reads "Saved · 12 / 1500" (label and count together, one status line) moves from the top right of the entry, beside the date, to directly under the caption box, right-aligned. This applies wherever the caption box appears: a new entry, a posted entry being edited, and an entry waiting in the Outbox. The date stays alone at the top.
3. **Display.** A caption shows whole on every in-app surface (Journal page, Today card, Home strip viewer). No clamp, no "read more". Share links are untouched: polaroids keep their teaser clamp and the journey page shows the caption whole.
4. **Words.** The Help guide says "up to 1500 characters". ADR 0081's "500 characters" aside is corrected. The glossary's Journal entry reads "an optional caption under it, as short or as long as the day deserves". Code comments and tests that quote 500 follow the new number.

## What stays

- The photo is the entry; one photo per Traveller per day (ADR 0081).
- An entry already over the limit can be saved only by shortening it, or unchanged; that rule now sits at 1500.
- A phone on an out-of-date copy of the app keeps the 500 limit until it updates.
- No new ADR.

## Proof

- Phone-width screenshots, shown to Cam before the branch is called finished: the Today card and the Journal page each with a full 1500-character caption, and the status line under the box while typing.
- Gates once at the end: full unit suite, `build:local`, integration when the local database is up.

## Out of scope

More than one photo per day. Any clamp or "read more" control.
