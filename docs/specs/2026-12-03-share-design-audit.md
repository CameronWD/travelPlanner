# Share page design audit (2026-12-03)

Agreed with Cam on 2026-12-03. Cam flies 2026-12-04; the family follows
Christmas in Europe 2026 on Share links until 2027-01-08.

This spec covers the audit rig, the captures and the audit page. Each batch of
fixes Cam approves afterwards is its own run of the pipeline.

## Purpose

Make the Share link page good for the family to look at during the trip. The
signed-in app is out of scope here: it is audited through Cam's Feedback notes
while he travels, with no screenshot matrix until he is home.

## What the page is judged against

As a family member opening the link on a phone, in this order:

1. Where are they right now, and are they all right: place, local time there,
   weather, what they are doing today. Answered without scrolling.
2. What have they been up to: the latest photos, newest first, one thumb
   movement away.
3. What happens next: the next Stop, the next Transport, and when.
4. The whole trip: map, Day by day, tally.

Anything that pushes 1 and 2 below the first phone screen is a finding. Before
the trip starts 2 does not exist and 3 takes its place.

## Depth

Polish (spacing, type, alignment, truncation, thin and empty states, consistency
between cards and the seams between them) and restructure (section order,
merging, folding) are both allowed. A structural change is always chosen by Cam
from picture variants; it is never built on the auditor's judgement alone.

## Subjects

Everything is captured locally. Nothing is written to production.

- One read-only production export, authorised by Cam on 2026-12-03:
  - the real Trip "Christmas in Europe 2026", with Surprise insides filtered in
    the queries so they are never loaded and never printed (the filter
    `scripts/preview-trip.ts` already has);
  - the Journal photos (three) and cover of "Christmas in Europe 2026 (preview)".
- `scripts/preview-trip.ts` gains a cross-database mode: export from production
  to a git-ignored snapshot, import that into the local database with its real
  dates. A moment is reached by moving the local dev server's clock (and the
  browser's), not by shifting the Trip, so time-of-day states are exact and no
  app source changes.
- A second set of local copies carries a believable Journal built from about 40
  free-licence travel photos in mixed portrait and landscape shapes, both
  Travellers posting, growing from 3 entries early in the trip to about 40 late.
  The photos live in a git-ignored folder and are never committed or deployed.
- Cam is the surprised Traveller on this Trip. No step may look up, print or
  screenshot the inside of a Surprise.

## Matrix

Five audiences (Share link dials):

| # | Audience | Accom. | Transport | Daily plans | Journal | Who's going | Contacts |
|---|---|---|---|---|---|---|---|
| 1 | Close family | on | on | on | on | on | on |
| 2 | Default link | on | on | on | off | off | off |
| 3 | Following along | off | off | off | on | on | off |
| 4 | Bare | off | off | off | off | off | off |
| 5 | Plans without logistics | off | off | on | on | on | off |

Seven moments: before the trip, first leg, at a Stop, Changeover day, in transit
between Stops, last leg, after the trip. Moments that differ only by time of day
need the clock pinned locally.

Two trips: the real copy and the fake-photo copy.

Devices:

- a standard iPhone (WebKit) and a 1440px desktop (Chromium) for all 70 states;
- a small phone (iPhone SE width), a tablet width and dark mode for Close family
  at three moments (before, at a Stop, after);
- one drag from 2560px down to 320px per audience.

`/share/[token]/journey` is included.

The rig extends the existing `scripts/layout-audit` harness: its device
profiles, its automatic layout checks and its rule that it only ever runs
against a local `next dev`.

## Output

One private artifact page:

- grouped by audience, then moment; phone beside desktop; real beside fake;
- every shot numbered, with findings beside it;
- a ranked list at the top: breaks of the order above first, then polish;
- Contact details appear from the fake copy only, so Cam's real numbers never
  leave the laptop.

Cam replies by number.

## Shipping (for the fix batches that follow)

- Polish lane: findings Cam ticks are built in a batch, before and after shots
  are added to the page, merged on his "ship it".
- Restructure lane: two or three variants as pictures, Cam picks, it is built,
  re-shot across all five audiences, merged on his word. Straight to main unless
  he asks for beta on that change.
- Nothing merges while Cam is flying or asleep. If he approves nothing before
  the flight, nothing ships before it.

## Not in scope

The open Feedback note `cmx4fehl9000108jv7o8gqfmi`, the Surprise gaps and the
other after-the-trip follow-ups stay parked.
