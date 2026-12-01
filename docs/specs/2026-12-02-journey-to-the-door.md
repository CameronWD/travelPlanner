# The journey out and home reaches the door

Agreed with Cam, 2026-12-02, from Feedback `cmx4fehl9000108jv7o8gqfmi` items 2
and 3 and its "adjust arrival" idea (item 1 shipped in `fe8923ef`).
Glossary: CONTEXT.md **Transport**, **Flag**, **Home base** (**Home address**).
Decision record: ADR 0030 gains an amendment for the Home address (H1–H4).

## J — The journey out and home is only complete at the Home base

Getting from the airport to the front door is part of the Trip and is a
Transport of its own. A Home end does **not** take a point: "drive Home → OOL,
then fly OOL → Denpasar" stays two legs joined by a Connection at OOL (the
feedback's "Home end with a point" idea is dropped).

- **J1 Complete means it reaches Home.** The journey out is the chain of
  Connections ending at the first Stop. It is complete only when its first leg
  departs the Home base. The journey home is the return leg (`findReturnLeg`)
  plus the Connections after it. It is complete only when its last leg arrives
  at the Home base. The journey out is checked whenever there is a Home base;
  the journey home only on a round trip.
- **J2 The Flag.** The existing missing-home Flags (`missing-home-outbound`,
  `missing-home-return`) also fire when a journey stops short at a point. The
  message names the point: "How are you getting home from BNE?" / "How are you
  getting to OOL?". With no leg at all, the current wording stays.
- **J3 The ready-made leg.** A short journey offers its missing leg, filled in:
  - Way home: from the journey's last point to Home. Leaves 45 min after a flight
    lands, or when a train, bus or ferry arrives. Arrives at departure plus the
    Travel time.
  - Way out: from Home to the journey's first point. Arrives 2 h before an
    international flight (the flight's ends are in different countries), 1 h
    before a domestic one, 15 min before a train, bus or ferry. Leaves at that
    arrival minus the Travel time.
  - Mode: **Walk** when home and the point are within walking distance by the
    same rule a Stop's Local travel mode walks a hop, otherwise **Car**.
  - The Travel time is looked up when it can be (within the daily routing
    allowance), otherwise estimated and labelled as estimated.
  - These are fixed defaults, not a setting. The Traveller changes the times or
    mode in the form before saving, and the saved leg is an ordinary Transport.
- **J4 Where it's offered.**
  1. The Summary Flag: **Add the leg home** / **Add the leg to OOL**, opening the
     Transport form filled in as J3.
  2. The Plan's Home bookend card: a dashed gap row where the journey stops
     short ("BNE → home · about 31 min drive · Add"), like the existing prompt
     for a Home base with no first leg.
  3. The Claude connection: `get_flags` carries the ready-made leg (from, to,
     mode, depAt, arrAt, estimated) so Claude can pass it to `add_transport`.
  The Day and Today views do not change.
- **J5 Matching the chain.** A Connection is found by the arriving leg's point
  matching the next leg's departure point (same text, ignoring case and spacing,
  or the same place ID). The journey out walks that rule backwards from the leg
  into the first Stop. Before deploying, the new Flag is checked read-only
  against the real Trip's legs: the OOL drive and VA 83, and Doha → BNE then
  BNE → Home. If text differs between legs that are really one chain, the fix is
  the data, reported to Cam, not a looser rule. Never open the Frankfurt Stop
  or a Day from 10 to 18 Dec.

## W — Walk is a Transport mode

- **W1** `WALK` joins `TRANSPORT_MODES`, with its own icon and label ("Walk"),
  everywhere a mode is listed: the form, Plan cards, Day and Today views, the
  share pages, the Claude connection's schemas and descriptions, booking import
  and filters.
- **W2** A Walk leg gets a walking Travel time the way a Car leg gets a driving
  one: looked up and kept, shown on its Plan card, offered in the form with
  "Set arrival to …", reported by the Claude connection, and checked by the
  "times shorter than its Travel time" Flag. Train, bus and ferry legs still get
  none.

## H — Home address

- **H1** The Home base may carry a **Home address**: a street address looked up
  to a point. Trip-wide, optional, clearable. The Home base's name is unchanged
  and still what's shown as "home".
- **H2** Seen only by the Travellers (owner and members alike): Trip Settings
  (where it's set), the Plan's Home bookend details, and the Claude connection.
  Never on a shared link, never in a share page's data, never in a Digest or
  notification. The address is its own columns: the Home base's own point
  (`homeLat`/`homeLng`, what Home ends resolve to for display and what
  `lib/share/lookup.ts` selects) is unchanged. Only Travel time lookups route to
  the address. Share pages never select the address columns and never show a
  Home-end distance or Travel time measured to it, and no route geometry ending
  at the address reaches a share page.
- **H3** When set, every Home-end distance and Travel time is measured to the
  Home address instead of the Home base's point: car and walk legs to or from
  Home, the long-driving-day Flag, and J3's ready-made leg. Changing or clearing
  it makes those Travel times be looked up again. The Home base's timezone is
  unaffected.
- **H4** `update_trip` gains `homeName` (renames the Home base only: its point,
  country and timezone stay) and `homeAddress` (a full address, geocoded like an
  Accommodation address; `null` clears it). The trip summary it returns includes
  both.

## A — Set arrival from the Travel time

- **A1** The Flag for a drive (or walk) whose times are shorter than its Travel
  time gets a second action beside Marked fine: **"Set arrival to 15:16"**
  (departure plus the Travel time, shown in the arrival end's zone). Only for a
  looked-up Travel time, as the Flag already is.
- **A2** On the Plan, the yellow "· longer than your times" line is tappable and
  offers the same action.
- **A3** The Claude connection's version of that Flag carries `suggestedArrAt`
  for `update_transport`.
- **A4** Arrival only. Departure never moves. The form's existing button stays.
- **A5** It saves through the same path as the form. A Transport save never
  re-dates a Stop, so a later arrival that no longer lines up with its Stop's
  dates gets the existing "times don't line up" Flag, never a moved Stop.

## Ship

- One branch, built with writing-plans and subagent-driven-development.
- One additive migration (the Home address columns). `WALK` needs none, since
  `Transport.mode` is a string.
- Commits that do the work carry `Resolves-Feedback: cmx4fehl9000108jv7o8gqfmi`.
  The note is resolved (site main) only once the deploy is live, with a
  Resolution covering items 1–3 and the adjust-arrival idea.
- Merge, push and beta: to be authorised by Cam at the end of the playback.
- After the deploy: set the real Trip's Home address through `update_trip` (Cam
  gives the address), then add the missing ends of the real journeys from the
  Flags if any are still short.
- Cam's steps, last of all: the phone offline check (trip-proofing spec, Cam's
  step 5), done once, after this branch's final deploy, on both phones.
