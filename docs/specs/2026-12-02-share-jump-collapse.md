# Share page: a jump no longer flattens the Stop cards (2026-12-02)

Agreed with Cam in session, 2026-12-02. No Feedback note.

## What was wrong

1. **Every Stop card collapses on a jump.** On the Share page's route list, the
   Right now card's "All N days in X ↓" link, the desktop Stop index and the
   phone Stop picker all "jump": they open a Stop and scroll to it. The jump
   flips the fold variants from `toggle` to `jump`, and the `jump` version of
   `shown` set only `opacity`. Every card already on the page re-resolved to a
   target with no `height`, so Motion animated the dropped height to 0: the
   open card went 401px → 4px, folded cards 110px → 28px, and the scroll ran
   out near the bottom of a page that had become too short.
   Reproduced in Chromium and WebKit at 390×844 and 1440×900.
2. **"+1 moreAll 4 days in Munich ↓".** In the Right now card's plan box the
   "+N more" button and the today link are both inline with no row of their
   own, so on a day with more than five plans they run together.
3. **Landing offset.** With (1) fixed, a jump that opens a *different* Stop on
   a phone in Chromium lands the day row about 20px above the aim (4px from
   the top, not 24px); desktop about 8px. Cause not yet known.

## What it does now

1. A jump leaves every card that is already on the page at its height. Only the
   Stop being opened changes. Toggle (Show/Hide) keeps its fold exactly as it
   is (MOTION.md S7).
2. The plan box ends in one footer row: "+N more" (or "Show less") on the
   left, the today link pushed to the right, a gap above. With no "+N more"
   the link sits alone on the left. If the two do not fit on one line the link
   wraps underneath.
3. A jump lands the target 24px under the top of the viewport (the existing
   aim), within the existing 8px tolerance, whichever Stop it opens.

## Out of scope

Any change to copy, to the desktop layout of the Right now card beyond the
footer row, or to the toggle fold.
