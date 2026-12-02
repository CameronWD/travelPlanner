# Share link trip card (2026-12-02)

Build the trip card (the first card on a Share link page) to the approved design in
`designhandover/HANDOVER.md` and `designhandover/trip-card-reference.html`. The handover is
the source of truth for markup, spacing, sizes, copy and the States table. This spec records
only the decisions made on top of it. Where they differ, this spec wins.

Replaces `app/share/[token]/share-hero.tsx`: its route-map polaroid, black progress bar,
big countdown and live dot all go.

## Decisions

**D1. One source of "now".** The card's state comes from the existing `rightNowMoment`
(`lib/share/right-now.ts`), the same function that drives the "Right now" card, so the two cards
can never disagree. A new pure function (unit-tested against the handover's States table) maps
the moment plus trip data to the card's view: state, pill, the three slots (before / here /
next), line ends, pips and footer.

| Moment | Card state |
|---|---|
| before the trip | Before |
| `stop`, `leaving` | At a Stop. `leaving` = all pips solid, here-line "Leaving today", next slot "from today" |
| `leg` | In transit, badge = that leg's mode |
| `layover` | In transit, badge = the next leg's mode |
| `home` / after the trip | After |

**D2. Contact details stay.** When the link's contacts dial is on, the "Contact details" list
(mobile, travel number per Traveller) is kept inside the card, below the footer row, in the
new type scale (names 600, details 500). It is the only place the share page shows them.

**D3. No countdown, no card motion.** Remove the big count, `ShareCountdown` (from this card),
its pending script, the polaroid drop-in and the live dot. The Before pill counts days:
`12 DAYS TO GO`, singular `1 DAY TO GO`. Keep the page-level entrance `tp-share-hero-in`
(already reduced-motion safe) so the card enters like every other card.

**D4. Photo fan uses the Journal section's cards.** Same source as the Journal section
(`buildJournalCards`: newest first, `hiddenFromShares` already excluded), same photo URLs, so
the browser fetches each once. First photo eager, the rest `loading="lazy"` +
`decoding="async"`. No fan when the link doesn't share the Journal or there are no photos.
The fan links to the Journal section.

**D5. Journal photo small copies (share page only).** Mirror the cover small-copy pattern
(spec 2026-10-06 §H / 2026-10-08 §E):
- The Journal editor uploads a ~480px WebP alongside the full photo, stored at `${storageKey}-sm`.
- New nullable column on Attachment (e.g. `smallKey`); null = no small copy. Prisma migration.
- The share journal-photo route takes `?size=sm`, serves the small copy, and falls back to the
  original when there is none. All existing scoping checks apply unchanged.
- The trip-card fan **and** the share Journal section polaroids use `?size=sm`.
- An operator backfill script (sharp, like `scripts/archive/backfill-cover-small-run.ts`) for
  existing Journal photos. Cam runs it against production after deploy; never run by an agent.
- In-app Journal thumbnails are out of scope (stay parked).

**D6. Trips that are not a Gold Coast round trip.**
- No Home base: Home's name is "Home"; the house circle stays.
- Round trip off: the last day stays "at a Stop" (no "on the way home"). After the trip the
  pill reads `TRIP OVER · D DAYS`, the pin sits on the last Stop with the small line
  "Where it ended", the before slot is the Stop before it (`WERE IN`, its nights), the line
  stops at the pin, footer "All N nights done".

**D7. Edge cases.**
- Over 14 nights at a Stop: no pips; keep "Night k of n".
- Overnight legs: stay in transit until the leg's arrival time; next slot "arriving tomorrow",
  or "back tomorrow" when it ends at Home.
- Legs with no times, a day between Stops with no current Stop (`layover` with no leg, or
  `none` mid-trip): in transit towards the next Stop. Badge = mode of the leg into that Stop,
  else a generic arrow mark labelled "Travelling". Next small line "arriving today" when that
  Stop's arrive date is today, else "from Tue 1 Dec".

**D8. Pips are ink**, as designed. Colour means "which Stop" everywhere else, and a pip in the
card's own hue would vanish.

**D9. Desktop rows unchanged.** During: card beside "Right now", same height. Before: card
alone, sticky, beside the route list. After: card beside the tally. The card is
`height: 100%` of its cell in every stage; spare height goes around the photos, or the trip
name grows (to 84px) when there is no fan.

**D10. Styling.** A co-located `trip-card.module.css` (the repo's first CSS module) holds the
card's CSS: container queries, `cqi` clamps, custom properties. Colours come from the existing
tokens (`--hue-*`, coral, ink, paper), never copied hex. The Stop colour is
`stopHue(stop.sortOrder)`, the same as the rest of the share page. `share-style-bans.test.ts`
is extended to scan `.css` files in `app/share/[token]` for raw hex. The share page is
light-only, so there is no dark pass.

**D11. Fonts.** Bricolage Grotesque and Plus Jakarta Sans are already loaded through `next/font`
in `app/layout.tsx` (variable weights). Nothing to add.

## Acceptance

The handover's acceptance checks, plus:
- The trip card and "Right now" never show contradicting states at the same "now".
- Contact details still show on a link with the contacts dial on.
- The fan and the share Journal section load `?size=sm`. A photo with no small copy still shows.
- One-way and no-Home-base trips render per D6.

## Out of scope

- In-app Journal thumbnails.
- The open Feedback note `cmx4fehl9000108jv7o8gqfmi` (overview leg ordering, Home-end place,
  Home address over MCP). Separate work.
- The parked items in `CURRENT.md` (Home again day map, layover "here", etc.).
