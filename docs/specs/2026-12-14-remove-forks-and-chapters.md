# Forks and Chapters are removed

Agreed with Cam on 2026-12-14. No Feedback note is behind this.

## Why

TEEPEE is heading for a Swift app beside the site, with every Traveller
feature on both and kept in step (see "Decided, not built here"). Each feature
that stays is therefore built twice. Forks and Chapters are the two features
most tangled into the planning code, and nobody uses either:

- Production (read on 2026-12-14): 9 Trips, 0 Forks, 0 Chapters, 0 Trips with
  Chapters switched on, 0 of 44 Stops placed in a Chapter.
- Forks are already hidden from every Traveller: `lib/what-if.ts` sets
  `WHAT_IF_PLANS_HIDDEN = true`, so every page already shows the Plan and the
  Compare screen is already unreachable from the app.
- Chapters are opt-in per Trip and off by default.

## What changes

Two stages, each on its own branch, Forks first (a Chapter carries a fork id,
so Chapters come out more easily afterwards).

### Stage 1: Forks

1. Everything about Forks goes: the Fork switcher, the variant banner, the
   Promote dialog, the Compare screen and table, the "what-if plans" setting
   on a Trip, the seven Fork actions, the copy/compare/promote libraries, and
   every `forkId` parameter, prop and query filter in the app and the MCP.
2. A Trip has one Plan. "Real plan" stops being a term.
3. The Compare address (`/trips/<trip>/compare`) returns not-found. An old
   link carrying `?plan=<id>` opens the Plan, as it already does today.
4. Activity entries written in the past about a Fork still read as they did
   ("what-if plan"); nothing in the Activity table is deleted.
5. No Release note: Forks were already hidden, so a Traveller sees no change.
6. A decision record (ADR 0085) says Forks and Chapters are removed and sets
   the test for later cuts: a feature must be worth building twice.

### Stage 2: Chapters

1. Everything about Chapters goes: the Chapters switch and manager in a
   Trip's Settings, the Chapter form, the bands and dividers on the Plan, the
   Chapter chips and counts on Trip home, the by-Chapter breakdown on Money,
   the per-Chapter roll-ups on Summary, the country suggester, the six
   Chapter actions, the three MCP Chapter tools (`add_chapter`,
   `update_chapter`, `assign_stop_to_chapter`) and the Chapter fields in the
   MCP's reads.
2. A Trip's Stops are one flat list in their existing order, rough or dated,
   exactly as a Trip with Chapters off reads today.
3. Activity entries written in the past about a Chapter still read as they
   did.
4. One Release note: "Chapters are gone: a trip now reads as one plan, start
   to finish."

### The database, both stages

A production deploy runs pending migrations before the new code serves, so a
column cannot be dropped in the deploy that stops using it. Each stage ships
twice:

1. **Code deploy.** The code and `schema.prisma` stop knowing the tables and
   columns. A migration deletes the rows (Fork rows, which cascade to their
   Stops, Transport, Accommodation, Items, Costs and Chapters; then Chapter
   rows and each Stop's Chapter link) and leaves the tables and columns in
   place.
2. **Column drop.** A separate branch holding one migration that drops them.
   It merges only after the code deploy has been live on main for a few quiet
   days.

## Tested enough

1. Per task: related tests, `tsc`, lint. Per branch: the full suite, the local
   build, the integration tests.
2. Before-and-after captures with the layout audit (`npm run audit:layout`,
   which blocks the paid hosts) on the local database, phone and desktop:
   "Christmas in Europe 2026" (no Forks or Chapters: must not change at all)
   and "EU Christmas 2026" (the demo Trip, which has 2 Forks and 4 Chapters
   locally: its Plan must not change in stage 1, and loses only its Chapter
   furniture in stage 2). Cam sees them before anything merges.
3. Each stage spends at least a day on beta with Cam and Xanni using it.
4. Each column drop waits for a few quiet days on main.

Nothing is merged to `main`, pushed or deployed without Cam saying so.

## Decided, not built here

- **Order of the larger effort:** prune, then an API, then the Swift app, then
  sharing TEEPEE more widely.
- **The site stays** as the planner and the way in for anyone without an
  iPhone. Everything a Traveller can do exists on both the site and the Swift
  app.
- **Admin** becomes its own section of this app, outside the Traveller shell:
  same sign-in, designed for a wide screen only (it still loads on a phone),
  never rebuilt in Swift. Nothing on Account, the avatar or the You tab shows
  the Admin queue; a push is the only signal. That needs a new push for a
  Feedback note arriving at Needs review, which sends none today.
- **Next to cut:** Print, Search, the weather detail, Summary, Reviews,
  Booking import, "suggest activities" and What's around. Open with them:
  where Flags live once Summary and Reviews go, and the MCP's Review tools,
  which run the same server-side AI.
- **Parked:** Checklists, Globe, Wishlist, Surprises; Journal, Snacks, Share
  link pages, Activity and Calendar until the trip is over; who the wider
  audience is.
