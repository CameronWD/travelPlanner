# Skipped, everywhere — spec (2026-12-09)

Follow-up to docs/superpowers/specs/2026-12-09-feedback-batch.md §9–10, which shipped Skipped and phone-only Didn't do it. CONTEXT.md **Skipped** is the authority.

## 1. Didn't do it on desktop
On desktop, tapping an Item opens the edit form, not the details sheet, so desktop can see a struck Skipped row but can't change it. The same Didn't do it control (components/trip/didnt-do.tsx `DidntDoChoice`) appears in the desktop Item edit form, under exactly the phone rules:
- a dated Item whose day has come shows "Didn't do it", with the choices Skipped / Not today (Back to things to do, a later day);
- a Skipped Item shows "Un-skip";
- a future day or an undated Item shows nothing, and a Traveller who is surprised by the Item never sees it.
Phone behaviour is unchanged. The eligibility logic (`didntDoFor`) is reused, not duplicated.

## 2. A Skipped Item stops counting as part of its day
It stays in the day's list, struck through, and that list is the place to un-skip it. It is left out of:
1. the Day plan card's "N things" count;
2. the day strip's dots and its accessible "N things planned" label;
3. the calendar counts: the month grid and the agenda view;
4. the Day map's pins, in the Day view and on Home while travelling;
5. the day's route and its Directions buttons (no routing through a Skipped Item).

"Nothing planned" appears only when every Item that day is Skipped or there are none, and the copy follows the existing count rules. Transport and Stays are unaffected (they can't be Skipped).

## Out of scope
Share (already excludes Skipped); MCP (already exposes skipped); Now / next (already excludes Skipped).

## 3. Follow-ups (Cam, 2026-12-09, after final review)
1. **Plan page**: a day's header ("N plans · N booked · N to book", components/plan/day-section.tsx `daySummary`) leaves Skipped Items out of every count. A Skipped Item's row on the Plan page is struck through like the Day view's (title struck, sr-only " (skipped)").
2. **Warnings**: the packed-day and tight-connection Flags ignore Skipped Items, so a skip can clear a warning.
3. **Day ideas**: a day whose Items are all Skipped counts as having nothing scheduled (free-form), so it offers Day ideas, and the struck rows stay visible.
4. **Print**: a Skipped Item prints struck through with "(skipped)" beside it.
