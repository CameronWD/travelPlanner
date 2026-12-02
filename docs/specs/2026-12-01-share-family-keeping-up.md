# Share link: family keeping up (2026-12-01)

Agreed with Cam on 2026-12-01. The Trip leaves 4 Dec; the Share link is how
family follows it. Everything here is on the public page `app/share/[token]`
and reads only what ADR 0051 allows.

## Decisions

### A. Right now

- **D1. Time line.** The Right now card leads with one line: the place's
  weekday and time, then the viewer's weekday and time ("Tue 21:42 in Rome ·
  Wed 06:42 for you"). 24-hour, as the page is today. The viewer half shows
  only in the browser and only when it differs from the place's wall clock
  (the existing `ViewerNow` rule). The old small corner clock goes.
- **D2. Probably asleep.** From 23:00 to 07:00 place-local, a moon and
  "probably asleep" sit beside the time line. Not shown mid-Transport or at
  home.
- **D3. Edges.**

  | Moment | Heading | Under it | Time line |
  |---|---|---|---|
  | Day 1, before the first Transport departs | "Leaving today" | "Flight to Singapore · departs 15:40" | none |
  | On a Transport | "Travelling to Rome" (as now) | "Flight · lands 14:20 local" (as now) | destination time: "It's 03:10 in Rome · 12:10 for you" |
  | Between Transports, not in a Stop (layover) | "On the way to Rome" | "Next flight departs 21:10" | destination time, as above |
  | In a Stop | "In Rome" (as now) | as now | D1 |
  | Last day, after the last Transport home has arrived | "Home again" | nothing | none |

  With the link's Transport dial off there are no Transports to read: the
  headings fall back to "Leaving today" / "On the way" with no times, and
  "Home again" cannot be known, so the last day reads as it does today.
  "On the move" remains only as the fallback when none of the rows apply.
- **D4. No clock at home.** The Home timezone is never sent to the browser
  or printed (existing floor). Before departure and after the return there
  is no time line.

### B. Map

- **D5. Progress on the map picture.** The static map image (shown before
  "Explore map") carries the trip's progress during the Trip: a larger
  "here" pin on the current Stop, travelled legs solid, legs ahead faint.
  Mid-Transport the leg in progress is highlighted and both its ends marked.
  Before: unchanged. After: every leg solid.
- **D6. Whole route.** The map stays framed on the whole route. "Explore
  map" still opens the live map.
- **D6a. Amended 2026-12-01 after the first real-browser look (Cam
  confirmed on seeing the picture).** On a Trip whose Stops sit in
  more than one part of the world (the real one has a Bali stopover before
  Europe) the whole-route picture is a smear: every European pin overlaps
  and the "here" pin cannot be told apart, which defeats D5. So the map
  *picture* frames one cluster of Stops, the same grouping the Trip cover
  and the Home route map already use (CONTEXT.md **Main cluster**): during
  the Trip, the cluster holding the current Stop (or the Stop being
  travelled to); before and after, the Main cluster. Stops outside it are
  named in a small chip on the picture ("+ Denpasar"). A cluster of one
  Stop, or a Trip with a single cluster, keeps the whole route. "Explore
  map" still opens the whole route. Still not zoomed to a city.

### C. Journal in three places

All of C sits behind the link's `includeJournal` dial (off by default,
unchanged). An entry kept off Share links is never selected for any of the
three places or the photo route. The Journal model does not change: one
entry per Traveller per arrived day, note and photo both optional.

- **D7. Latest.** "How it's going" (under Right now) shows the entries of
  the two most recent days that have any, newest first, on every width. No
  "N entries" toggle while Travelling. Cards keep the three-line teaser.
  After the Trip ("How it went") the phone grid of four stays, with
  "See the whole journey" under it.
- **D8. Last entry line.** Under the heading: "Last entry 2 hours ago",
  from the newest shared entry or photo's creation time. Relative, computed
  on the server per load; refreshed by D13.
- **D9. Journey button.** "See the journey so far" ("See the whole journey"
  after) links to the story page.
- **D10. In the route.** In an open Stop, each day shows that day's
  polaroids beneath its plan. A folded Stop with status past shows up to
  three photo thumbnails beside "Done".
- **D11. The story page.** `app/share/[token]/journey`: the same link, a
  second page. Oldest to newest; a heading per Stop (name, dates); each
  day's entries with the photo full width, the whole note and the author's
  display name (avatar photo only when `showTravellers` is on, as now).
  Days outside any Stop sit under the nearest Stop as the main page groups
  them. A "Jump to latest" button. Titled "The journey so far" while
  Travelling and "The whole journey" after. Same top bar and footer as the
  main page; no waiting-list card. Each entry has an anchor.
  404 when the link is missing, the dial is off, or the Trip has no dates.
  `noindex`, `force-dynamic`, light-only, like the main page.
- **D12. Tap.** Every polaroid and thumbnail, anywhere, is a link to the
  story page at that entry's anchor. No separate full-screen viewer.

### D. Fresh and new

- **D13. Quiet refresh.** The main page and the story page re-fetch their
  server content when the tab becomes visible again (if more than a minute
  since the last fetch) and every five minutes while visible. Scroll
  position and open Stops are kept.
- **D14. New since last visit.** The browser stores, per link (keyed by
  the hashed ref, never the raw token), when it last opened the page.
  Entries created after the stored time get a "New" tag in all three
  places, and the Latest strip says "3 new since Tuesday". First visit: no
  tags. The stored time advances when the visit ends (next load compares
  against the previous visit), so tags persist for the whole visit,
  including across D13 refreshes and onto the story page.
  Nothing about the viewer is sent to the server.
- **D15. No alerts.** No email or push to link holders.

### E. Smaller things

- **D16. Preview title.** The page title and link preview title are the
  Trip's name, not "Shared itinerary". Still `noindex`.
- **D17. Jump to a day.** Jumping to a Stop from the phone picker or the
  desktop Stops index scrolls every time. Known cause: the animation
  library's `measureAllKeyframes` calls `window.scrollTo(0, 0)` just after
  the jump starts and cancels the smooth scroll (with reduced motion every
  jump lands).
- **D18. Top bar.** The "Plan your own" / "Plan your own trip" buttons
  leave the top bar; the logo and "You're viewing a shared trip" stay. The
  waiting-list card stays the last section on the main page.

## Privacy

- The never-shared floor (ADR 0051) is unchanged. No new field of a
  Transport, Accommodation, Item, Stop or Traveller is selected.
- **New exposure, to be recorded as an ADR 0051 amendment:** the creation
  time of a shared Journal entry or photo reaches the page (D8, D14). D14
  needs the instant in the browser; D8 needs only the relative phrase.
- **Recorded in the same amendment:** a viewer's last-visit time lives on
  their device only.
- Surprise (ADR 0072): unchanged. The page still reads as a null viewer; a
  hidden Stop keeps its shell and its Items read "Surprise". Journal
  entries are not Surprise-scoped today and that does not change.
- D5 adds no data to the static map URL beyond which Stop is current and
  which legs are travelled, both already rendered on the page.

## Not in this

- More than one photo or entry per Traveller per day (deliberate).
- Alerts to family.
- A dark version of the share page.
- Any change to how a Traveller writes a Journal entry.

## Follow-ups (2026-12-01)

Four items parked at the end of the build; Cam asked for all of them to be
fixed on the same branch.

- **F-A. Home again day, the route.** On the Home again day the route's
  rows for that day are struck by Home's clock, the same as Right now's rows
  (final-wave F5). Computed on the server; the Home timezone is still never
  sent or printed. With no Home timezone the last Stop's clock stands.
- **F-B. An ended visit stays ended (D14).** A visit ends after more than 30
  minutes unseen. Leaving a tab that has been hidden longer than that, or a
  timer firing after the device slept, must not move the visit's "last
  seen" forward. A timer firing on a visible page after such a gap starts a
  new visit.
- **F-C. "Explore map" sits top right** of the map picture, so it cannot
  cover a southern pin (Bali on the whole-route picture on a phone). The
  off-frame chip sits top left, clear of the Google logo; see spec
  2026-12-03 F.
- **F-D. The title is the trip's name alone (D16).** The share page and the
  story page drop the app's " · Teepee" suffix, so the tab and a link
  preview read just the trip's name ("Shared itinerary" for an unknown
  link).

## Shipping

One branch (`feat/share-family-keeping-up-2026-12-01`). Checked in a real
browser at phone width against the mid-trip scratch copy before it is
reported finished. Not pushed to `main` or `beta` until Cam says so. Cam's
steps, last: turn on Journal and Show who's going on the family link; open
it on his phone.
