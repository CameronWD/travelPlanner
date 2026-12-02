# Share page follows the clock, plus six leftovers (2026-12-03)

Agreed with Cam on 2026-12-03. Eleven items carried over from earlier sessions;
four share one root cause, one is obsolete, six are independent.

## A. The Share page follows the clock everywhere

CONTEXT.md **Share link** already says a link follows the same clock as
"Where you are" on the **Today view**. Two things break that today, both in
`app/share/[token]/page.tsx`:

- the clock (`whereYouAre`) is only asked on days the calendar gives a Stop,
  so never on a **Gap day**;
- when the clock says "in no Stop", the page falls back to the calendar's Stop.

Both go. The clock is asked on every During day and its answer is final.

| Situation | Right now card and trip card | Map picture, live map, route |
|---|---|---|
| A1. Home again day, after the last Transport home has landed | "Home again" (unchanged) | As the After stage: every Stop done, none current, none opened, no "here" |
| A2. In the air, on a layover, or on any leg of a connection | Unchanged headings | No "here". The journey under way is the pair *Stop left → Stop heading to*: both emphasised in the picture, the line between them heavy, every leg before it travelled. The live map shows no "They're here" and draws that leg solid and heavier |
| A3. Gap day, before the Transport departs | "In Munich", Munich's clock, the leaving line (below), **no Weather card** | Munich is current, not Done |
| A4. Gap day, no timed Transport in the handover | Both cards read "On the way to Bangkok" | As A2, Munich → Bangkok |
| A5. Day 1, outbound Transport not marked as from the Home base, before it departs | "Leaving today · Flight to Munich · departs 09:40" | First Stop not current, nothing travelled |

- **Leaving line.** "Leaving today" (with mode, destination and time) only when a
  Transport out of the Stop departs today. When the journey's first timed
  Transport departs on a later date, the line is "Leaving Sunday" (that date's
  weekday). With no timed Transport, on or after the depart date, it stays
  "Leaving today". The trip card's line uses the same words.
- **Stop statuses go by position, not date.** Stops before the current Stop (or
  before the Stop being headed to) are done; the rest are ahead. A Changeover
  day no longer ticks the arriving Stop "Done" before anyone is there.
- A1 never applies to a one-way Trip (no journey home).
- A5 never prints the origin of an unmarked Transport.
- Out of scope: "They're here" on the Home pin; a pin at a layover airport.

## B. Next row

The phone's Next row shows the first timed Transport of the journey from the
current Stop to the next Stop (`shareJourneys(...).between[i]`), not the first
Transport whose origin is the current Stop. A journey with no timed Transport
keeps today's fallback: the first leg's mode and the next Stop's arrive date.

## C. Weather heading

The compact Weather card renders no hidden "Weather" heading; only the regular
card keeps its `h2`. The `<section aria-label="Weather">` stays on all sizes.
Fixes the Share page's Right now card and the Today view, where today's plan
was filed under "Weather". The Day view on a phone loses one heading stop.

## D. Chromium overshoot on a jump

A jump that opens a different Stop overshoots about 128px in Chromium, then
snaps back. Known cause: `AnimatePresence`'s `mode` flips `sync` → `popLayout`
in the same render that removes the folded card, so the folded card is never
measured and stays in flow for its 120ms exit.

- First, measure each entry point in Chromium (today link, page hash, desktop
  Stop index, phone Stop picker). The known cause explains only the first two.
- Fix: a two-step open. One render sets the jump mode with no change to which
  Stops are open; the next opens the Stop and sets the scroll target. Both
  land before paint. The Show/Hide fold is untouched, and the jump `shown`
  variant keeps `height: "auto"`.
- If the index or picker overshoot for another reason, that is reported, not
  guessed at.

## E. In-app Journal thumbnails

- `GET /api/attachments/:id?size=sm` serves the Journal photo's small WebP copy
  when it has one, the full photo otherwise. Access checks are unchanged.
- The three thumbnails (Today view's Journal, Journal entry view, Journal
  editor) ask for `?size=sm`. The link they open stays the full photo.
- Offline: when a `?size=sm` request is neither cached nor reachable, the
  service worker answers from the saved full copy at the plain URL.

## F. Off-frame chip and the Google logo

- The off-frame chip sits top left on the Share page's map picture
  (`RouteMapPreview`) and on the Trip cover's route snapshot
  (`CoverRouteSnapshot`). This replaces spec 2026-12-01 F-C's "stays bottom left".
- Both pictures are checked in a real browser at 320px and at 1024px or wider.
  Where the Google logo or attribution is cut off by cropping, the whole
  picture is shown instead.

## G. `npm test` exit code

An interval started by one test must not fire after that test ends. The suite
exits 0 when every test passes. No change to app behaviour.

## Dropped

"Mid-flight rows strike through by the destination's clock": strikethrough was
removed from the Share pages on 2026-12-01 and is banned by
`app/share/[token]/share-style-bans.test.ts`.

## Not in this batch

The open Feedback note `cmx4fehl9000108jv7o8gqfmi`; making the Right now plan
box tappable.

## Verification

- A, D and F need a real browser pass (Playwright, Chromium and WebKit) against
  the scratch database with a faked clock. jsdom cannot see D or F.
- No screenshot may include the Frankfurt Stop (a Surprise): element shots
  only, and refuse any shot whose text contains "Frankfurt".
- No Feedback note is tied to this work, so no `Resolves-Feedback:` trailer.
