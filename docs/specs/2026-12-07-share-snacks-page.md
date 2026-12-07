# Share link: recent Snacks and a Snacks page of its own

Date: 2026-12-07 · Asked by Cam (in chat, no Feedback note)

## Why

The share page's Snack scoreboard always shows the same highlight tiles (Best,
Worst, Most divisive, favourites), so a returning visitor mid-trip sees nothing
new. "See all" opens a bottom sheet, which won't scale to the number of Snacks
we expect. The Journal already has its own share page (`/share/[token]/journey`);
Snacks get the same.

## Share page section (`app/share/[token]/snack-scoreboard.tsx`)

- Heading "Snack scoreboard" and the "N tried" pill stay.
- **During the trip:** the tiles are the **4 newest Snacks** (by when the Snack
  was added — `sortSnacks(..., "newest")`, same as the in-app Snacks page). Same
  polaroid tile: photo (or placeholder), name, place line, and the combined
  score chip — or "Verdicts pending" when not every Traveller has given a
  Verdict (Share-link Verdict rule unchanged).
- **After the trip:** the tiles are the highlights as today (Best, Worst, Most
  divisive, each Traveller's favourite). If there are too few qualifying Snacks
  for highlights (`HIGHLIGHTS_MIN`), fall back to the 4 newest.
- Tapping any tile navigates to `/share/[token]/snacks#snack-<id>`.
- "See all N" becomes a link to `/share/[token]/snacks`.
- The sheet (`snack-scoreboard-sheet.tsx`) and the history `pushState`/`popstate`
  handling are removed. `placeLine` moves somewhere both the section and the
  page can import it.

## New page `/share/[token]/snacks`

- Gated like `/journey`: `notFound()` unless the link exists and
  `includeJournal` is on (Snacks share with the Journal — no separate switch),
  and the trip has dates. Same chrome: `ShareTopBar`, `ShareVisitProvider` +
  `ShareRefresh`, `ShareFooter`, light theme, `noindex`, `force-dynamic`.
- Data from `loadShareSnacks(tripId, token, { showPhoto: showTravellers })`,
  exactly as the share page loads it.
- Layout, top to bottom:
  1. "← Back to the trip" link to `/share/[token]`.
  2. Title "Snack scoreboard" + "N tried" pill.
  3. Highlights row (Best / Worst / Most divisive / favourites), hidden when
     there are too few qualifying Snacks. Tapping a highlight scrolls to its
     row on this page.
  4. Controls: Stop filter chips (All + existing `chips`) and a sort toggle
     **Newest | Best**, default **Newest**.
  5. The list: the sheet's existing rows (photo, name, place, combined score or
     "Verdicts pending", each Traveller's Verdict + comment below). One column
     on phone, two on `lg`. Each row has `id="snack-<id>"` so the hash scrolls
     to it.
- Empty trip (no Snacks): a short empty state rather than a blank page.

## Addendum: tap a Snack's photo to see it bigger

- On the Snacks page, a row's photo thumbnail is a button. Tapping it expands
  that row in place: the full-size `photo.url` (not `smallUrl`) shows at the
  top of the card in the same polaroid frame as the thumbnail and tiles
  (`PolaroidPhoto`). The frame hugs the photo at its own aspect ratio, never
  cropped and never letterboxed: at most the card's width and at most
  `44svh` tall on phone (`lg: min(70vh,640px)`), centred. A wide photo runs
  full width; a square or tall one is narrower and centred. The name, place,
  combined score / "Verdicts pending" and every Verdict + comment stay below,
  unchanged.
- A close ✕ on the expanded photo (`aria-label="Close photo"`), or tapping the
  photo again, collapses it back to the thumbnail. One row open at a time:
  opening another closes the first.
- No Previous / Next. Rows without a photo are unchanged. Changing the filter
  or sort leaves an open row open if it is still listed.
- Arriving from a share-page tile (`#snack-<id>`) scrolls to the row but does
  not expand it.

## Out of scope

- The in-app Snacks page (`app/(app)/trips/[tripId]/snacks`) — unchanged.
- Day-grouped "story" layout for Snacks.
- Any new Share-link switch for Snacks.
