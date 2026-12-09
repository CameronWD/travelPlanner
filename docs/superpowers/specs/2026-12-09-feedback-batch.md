# Feedback batch — 2026-12-09

Eight open Main Feedback notes, one spoken bug, and three clock-dependent tests.
Glossary changes for this batch are already in CONTEXT.md (**Connection**,
**Verdict** incl. **Didn't have it**, **Skipped**).

Out of scope: `cmx4fehl…` and `cmxdg19v…` (already fixed on main, pushed
2026-12-09; resolve after deploy), and needs-review `cmx85oinc…`.

## 1. Day view swipe makes the page wider than the screen (spoken, no note)

On iPhone Safari, swiping days on the Day view sometimes zooms the page out
with blank space down the right. Cause: `DayHeadingTrack`
(`components/trip/day/day-carousel.tsx`) mounts the neighbour day's header at
`left-full` / `right-full` and translates the track; it is hidden only by
`clip-path`, which does not stop it adding to the document's scroll width.

- The heading area clips horizontal overflow: `overflow-x: clip` with
  `overflow-clip-margin` matching the 0.75rem sideways bleed `HEADING_CLIP`
  allows. Not `overflow: hidden` (makes a scroll container, would clip the top
  bleed).
- Done when: mid-swipe (neighbour header mounted, track translated), the
  document's `scrollWidth` equals the viewport width at a phone width.

## 2. A Connection leg shows its partner's files apart from its own (`cmx9r9mha000008ig17fx4yt8`)

Data was right (each boarding pass on its own leg); the grey "on BKK → MUC"
tag read as "filed on the wrong leg".

- Wherever a leg's files are listed with its booking partner's
  (`components/trip/attachment-links.tsx`, `components/trip/details-sheet.tsx`,
  `components/trip/day-entry-link.tsx`, the plan page), the leg's own files
  come first; the partner's follow in a separate, quieter group headed
  **"Rest of this booking"**, each file named by its leg ("Bangkok → Munich").
- A leg with no partner files shows no such group. MCP read shapes unchanged.

## 3. Share page: the pile's back photos load straight away (`cmxgcl3z8000008k1ll6hvznw`)

The "How it's going" pile on a phone (`app/share/[token]/journal-polaroids.tsx`)
loads only the front card eagerly; the two behind are `loading="lazy"` and
Safari leaves them blank. All pile photos load eagerly. The existing pulse
placeholder stays.

## 4. Share page: snack tiles show each Traveller's score (`cmxgclxf2000108k1vx4grkuj`)

- Every snack tile on the share page (scoreboard and the snacks board) shows
  each Traveller's avatar with their score, not one combined number.
- Best / Worst are still chosen by the combined score; Divisive is still
  chosen as today. Only what the tile shows changes.
- A Traveller who answered **Didn't have it** shows beside the others with
  "Didn't have it" in place of a score (see 7).

## 5. Share page: a strip of more photos under the pile (`cmxgcredr000008ii02rd96uh`)

Under the phone pile, before "See the journey so far": a row of up to 4 small
square photos from the next entries after the pile. When more entries remain
beyond those, the last square is dimmed with "+N" (N = entries not shown in
pile or strip). The whole row opens the journey, as the button does. No strip
when there are no entries beyond the pile. Desktop unchanged.

## 6. Share page: a Snack appears only once every Traveller has answered (`cmxfu1z5u000508jn517rzllu`)

- On a Share link a Snack is listed only once every Traveller has given a
  Verdict (a score or Didn't have it). Applies to the scoreboard, the "N
  tried" count, "See all N", the snacks board and its highlights.
- "Verdicts pending" tiles therefore no longer appear on share.
- In-app Snacks unchanged.

## 7. Snacks: Skipped (was "Didn't have it"; renamed 2026-12-09 at Cam's request) (`cmxfu4c6j000207l369lrb5n0`)

- Where a Traveller gives a Verdict, they can instead choose **Didn't have
  it**; they can later change it to a score, or a score to Didn't have it.
- It counts as having answered: for the share rule (6) and for the "you see
  others' scores once you've given yours" rule.
- It carries no score and is left out of the combined score; a Snack whose
  every answer is Didn't have it has no combined score (it can't be Best,
  Worst or Divisive).
- Shown beside the other Travellers' scores wherever they are shown — in-app
  Snacks page and highlights, share tiles — never silently dropped.
- Works through the Outbox like any Verdict. (There is no MCP Verdict tool; none is added.)
- Schema change: a Verdict's score becomes optional, with a flag (or
  equivalent) for Didn't have it. Migration needed.

## 8. "3 nights", not "3n" (`cmxgcmpky000208k18mo41v03`)

- `components/plan/mobile/mobile-stop-row.tsx`: "3 nights", "1 night",
  "~3 nights" for a rough Stop.
- `app/share/[token]/day-by-day.tsx`: "3 nights" / "1 night".
- `components/trip/home/phase-sketching.tsx`: "~3 nights" / "~1 night".
- Fork compare table and compare text keep "Nn".

## 9. Skipped and Not today on a day's Items (`cmxgcsgyj000008l5z15n9vyh`)

- On the Today view and the Day view, a scheduled Item on today or an earlier
  day offers **Didn't do it**, with two outcomes:
  - **Skipped** — stays on its day, struck through and muted; can be
    un-skipped. Left out of what the Share link says the Travellers have been
    up to (its "recent"/right-now content).
  - **Not today** — moves off its day: back to its Stop's things to do, or to
    another day the Traveller picks within the Stop.
    A placed Wishlist copy taken back is removed and its idea stays on the
    Wishlist — the existing unschedule behaviour.
- Not offered on future days, nor to a Traveller **surprised** by the Item.
- Both are **Activity** (recorded, notify the partner) and have Undo like
  other Item moves.
- No "done" state.
- Schema change: an Item gains a skipped marker. Migration needed. MCP item
  tools can read and set it.

## 10. Clock-dependent tests

Pin the clock (`vi.useFakeTimers` / `vi.setSystemTime`) in:

- `app/share/[token]/page.test.tsx` — "on a leaving day the block names the
  next Stop and when, without the leg the Stop line already gives (T5-M1)"
- `components/trip/transport-form-dialog.test.tsx` — "defaultDate is ignored
  when editing", "an untouched edit sends exactly what it sent before"

Test-only; no app change.

## Commits

Each item's commit carries `Resolves-Feedback: <id>` where it has one. No
`feedback:resolve` until Cam confirms the deploy.

## 12. Verdict layout alignment (added 2026-12-09 after phone screenshots)

Every Verdict row reads the same: avatar and name on the left, the score or Skipped chip on the right of the same line, and Change aligned under the avatar. The picker's Skipped is a full-width 11th choice shaped like the number buttons. On share tiles every avatar and chip pair is centred on one line with even spacing, and the Skipped chip is the same height as a score chip.
