# The second round of cuts

Agreed with Cam on 2026-12-19. No Feedback note is behind this. It is the
"Next to cut" list from `docs/specs/2026-12-14-remove-forks-and-chapters.md`,
judged by ADR 0085's test: a feature must be worth building twice.

## What changes

Seven features are removed from the site entirely, with no site-only
exception, and weather is slimmed. The Claude connection (the MCP) stays.

1. **Print** goes: the page at `/trips/<trip>/print` and everything only it
   used. Printing the Help page is a different thing and stays.
2. **Search** goes: the box, every search field and button that opened it,
   and ⌘K / Ctrl+K, which then does nothing. The "add an Item from a link"
   entry that only Search reached goes with it. Place typeahead, the Files
   filter and the Globe import filter are not Search and stay.
3. **What's around** goes: the sheet, its entry points on the Day view and
   the Today view, and the switch in a Trip's Settings. Wishlist ideas near
   the day (Day ideas) are a different thing and stay.
4. **Weather keeps one card.** The compact Weather card is the only size, on
   the Day view at every width, the Today view, the Tomorrow view and a Share
   link's Right now card. The large desktop card and the unused `mini` size
   go. On the desktop Day view the compact card sits where the large one sat.
5. **Summary** goes whole. Nothing on it is rehomed except Flags (below). The
   stat tiles and the cost per night for each Stop are accepted losses.
6. **Flags** are surfaced in Next steps and on the day they touch. While
   Travelling, Next steps still lists only what matters on the road, its
   count does not change, and "See all" opens every Flag, including the
   info-level ones with no date (a missing connection between Stops, a
   missing home connection, a very short stay, backtracking, rough Stops, a
   Hard end date approaching). A Flag that can be Marked fine can be Marked
   fine there.
7. **"Suggest activities"** goes: the row on the Wishlist's add menu and its
   dialog.
8. **Reviews** go: the tab, the line about the latest Review under Next
   steps, the Admin section that says who may start one, and the Claude
   connection's `review_trip`, `list_reviews` and `get_review` tools with
   their instructions. The connection's `review-plan` prompt stays: it asks
   the Traveller's own Claude to check the plan.
9. **Booking import** goes: the sheet, both ways into it on the Plan page,
   and Proposal mode in the Stop, Accommodation, Transport and Item forms.
   Those four forms otherwise behave exactly as they do today.
10. **TEEPEE then calls no model.** The Anthropic SDK, the key and model
    settings, the spend records' code and the AI spend line on Admin → Usage
    go. A new decision record says so: the Claude connection is the
    assistant.

## The database

1. Models and columns leave `schema.prisma` on the branch that stops using
   them. The database keeps them.
2. **No migration deletes rows.** Every `Review`, `Finding` and `AiUsage`
   row, each person's Review permission, each Trip's What's around switch and
   the nearby-places cache stay untouched in the database.
3. Each stage with schema changes has a second branch holding one migration
   that drops its tables and columns. It is held back and never merged
   without a fresh yes from Cam. Until then a stage can be reverted with its
   data intact.

## What stays readable

1. Usage records already stored under `print`, `summary`, `reviews`,
   `search-opened`, `booking-import-started`, `review-started` and
   `weather-detail-opened` still read with their labels on Admin → Usage.
   Nothing new is recorded under them.
2. Deleting a Trip or an Account still works while old Review, Finding and
   AiUsage rows for it sit in the database.

## How it ships

Three branches, stacked, safest first. Cam said on 2026-12-19 that each may
be merged to `main` and pushed once it has passed its checks, without asking
again. That does not cover the column-drop branches.

1. **Leaves:** Print, Search, What's around, the weather slim-down.
2. **Summary:** "See all" Flags on Travelling Next steps, then Summary.
3. **AI:** suggest activities, Reviews, Booking import, then the SDK and key.

One Release note per branch, dated at merge:

1. "Search, Print and What's around are gone, and the weather card is now
   one size on every screen."
2. "Summary is gone. The plan and Budget cover what it showed, and every
   Flag is under See all in Next steps."
3. "Reviews, Booking import and suggested activities are gone. To have
   Claude check a plan or read a booking, use the Claude connection."

Help loses its sections on Search, Summary, Reviews and Booking import and
gains one line pointing to the Claude connection for checking a plan and
reading a booking. The glossary entries for Summary, Review, Finding, Search,
What's around, Booking import and Proposal are deleted.

## Tested enough

1. Per task: related tests, `tsc`, lint. Per branch: the full suite, the
   local build, the integration tests.
2. Before-and-after captures with the layout audit on the local database,
   phone and desktop, for "Christmas in Europe 2026" and the demo Trip.
3. On the third branch, before-and-after screenshots of the Stop,
   Accommodation, Transport and Item forms, add and edit, phone and desktop.
   If any of them differs, the branch waits for Cam.
4. Before a test file is deleted, it is checked for cases about something
   that stays; those cases are kept.

A column-drop branch is never merged without a fresh yes from Cam.

## Accepted, not engineered around

- A phone may keep showing a saved Summary page offline.
- An old open page that calls a removed action gets an ordinary error.
- ⌘K does nothing.

## Not in this round

The two held Fork and Chapter column drops, Trip wrapped, Apple Watch steps,
and whether the evening Digest may send with the waiting line alone.
