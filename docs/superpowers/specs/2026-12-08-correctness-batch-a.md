# Correctness, batch A: spec

Agreed with Cam on 2026-12-08. The source is the health audit (`docs/audits/2026-12-08-health-audit.md`, H-01 and H-11) plus item 1 of Feedback note `cmx4fehl9000108jv7o8gqfmi`. CONTEXT.md is updated: **Chapter** now has the seam-day rule, and **Projected end** has the rough-range rule.

## 1. Chapter seam day (H-01)

**The bug.** Chapter bands appear off by one Stop on Plan, Jump to and Summary. Here is how it happens:

- A Chapter's end date is its last Stop's departure day, so consecutive Chapters share a day. For example, Lapland runs 7–11 Dec and Bavaria 11–15 Dec.
- Date membership is inclusive and takes the first Chapter by start date. A Stop arriving on 11 Dec therefore lands in Lapland.
- The Day view and costs dated 11 Dec do the same.
- Firm-up trims the seam, but the next Stop write re-widens it.

**The rule (glossary).** A **seam day** is the travel day shared by consecutive Chapters.

- Sharing it is not an overlap.
- The seam day, and anything placed on it, belongs to the Chapter being **arrived in**. That covers a Stop arriving, the Day, and a cost dated that day.

**Required behaviour:**

- **Membership.** Date membership (`chapterForDate` and everything built on it: `chapterForStop`, `spanContributors`, the Day view model, budget roll-ups) resolves a date covered by two Chapters to the one that **starts later**.
- **Overlap check.** `chaptersOverlap` treats exactly one shared day, where one Chapter's end equals the next one's start, as *not* an overlap. Sharing more is still an overlap, so Chapter create and update stop refusing touching bands.
- **Span writers.** These keep end = last depart day: `chapterSpan`, `recomputeChapterSpans`, and `firmUpSegment`'s direct write.
- **Firm-up.** `firmUpTrip`'s seam trim is removed, so there is one representation. Existing trimmed rows remain valid, because they have no shared day.
- **Known, accepted effect.** A Transport crossing a seam now counts as between-legs travel, not inside the earlier Chapter's Budget total.

**Tests must cover:**

- recompute on two adjacent Chapters
- a Stop arriving on a seam day
- the Day view on a seam day
- a cost on a seam day
- the overlap edge: one shared day is allowed, two are refused

## 2. Trips with a start date and only rough Stops (H-11)

**The bug.** Take a Trip with a start date but no soft end date, where all its Stops are rough. Alpine Road Loop in the demo is an example. Its screens contradict each other:

- The header and Summary say "No dates yet".
- The Home hero says "20 weeks to go · 0 nights · 6 stops".
- The route panel says "No stops yet".

**The rule (glossary, Projected end).** Such a Trip is not date-less. It shows its range from start to **projected end**, marked **rough**, and its nights are the rough nights.

**Required behaviour:**

- **Places that describe when the trip is** show "start–projected end · rough", using the existing date-range formatters with a "rough" marker, and use the rough-nights total. These places are:
  - the trip header (`app/(app)/trips/[tripId]/layout.tsx`)
  - the Home hero (`countdown-hero.tsx`)
  - the desktop Home header (`home-header.tsx`)
  - the Home nights stat (`lib/home-stats.ts`)
  - the Trips list card date line (`lib/travel-stats-loader.ts`)
  - Summary (`summary/page.tsx`)
  - Summary's body shows what it can for rough Stops, rather than the "No dates yet" empty state.
- **Places that need dated days** keep their gate: Calendar, Budget's date view, Flags, Day, and the holiday ranges. For a Trip *with* a start date, their empty state's wording becomes "Give your stops dates" with a Firm up action, instead of "No dates yet".
- **Home route panel.** The title no longer says "No stops yet" when Stops exist.
- **Unchanged:**
  - Print and Share, which still need full dates.
  - Fully date-less (Sketching) Trips, which still say "No dates yet".
  - Mixed Trips, where trailing rough Stops come after a scheduled one. That is out of scope.

**Tests must cover:**

- the header and Summary range
- the nights count
- the Home route panel title
- the Calendar or Budget empty-state wording for a start-dated rough Trip
- Sketching Trips, which must be unchanged

## 3. Leg order within a gap (Feedback `cmx4fehl…`, item 1)

**The bug.** On Christmas in Europe 2026, the trip overview listed VA 83 (Fri 4 Dec 17:50, Home → Denpasar Stop) above the drive to OOL (14:45, Home → place "Gold Coast Airport (OOL)", with no Stop on its arrival end). The Day view orders them correctly.

`lib/leg-order.ts` `orderLegsInGap` already sorts timed Legs by departure instant. The fault is in how the outbound and return gaps are assembled before sorting:

- the Plan overview, `components/trip/itinerary-manager.tsx:1313-1323` (`headJoinsBookend` / `tailJoinsBookend`)
- MCP `get_trip_plan` (`orderPlanLegs`)

**Required behaviour:**

- **Ordering.** Every Leg in the same gap, including the outbound and return bookend gaps, is ordered by departure instant (UTC), then arrival. This holds on the Plan overview and in MCP `get_trip_plan`.
- **Reproduce first.** Build a test with the note's shape: a Home → place drive with no Stop end, plus a flight Home → Stop 1 that departs later. Do the same for the return end.
- **No trailer.** Commits carry **no** `Resolves-Feedback:` trailer, because items 2 and 3 of the note (a Home end with a place, and a Home base settable through MCP) stay open.

## Out of scope

- Everything else in the audit.
- Items 2 and 3 of the Feedback note.
- Mixed rough and scheduled Trip ranges.
- Print and Share for rough Trips.
