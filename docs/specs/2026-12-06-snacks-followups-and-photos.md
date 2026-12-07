# Snacks follow-ups, Snacks on Share links, photo caching

Agreed with Cam on 2026-12-06. Glossary: CONTEXT.md **Snack**, **Verdict**, **Share link** (both updated this session). Follow-up list: `docs/open.md` § Snacks (SN-01..SN-13).

## A. Photo caching

Today every photo goes `/api/attachments/<id>` → 302 → a presigned R2 URL signed with the current time. The redirect is reusable for 240 s; after that a new presign yields a new URL, so the browser's cache (keyed by URL) misses and the photo downloads again. The service worker does not keep these either: an `<img>` following a redirect to R2 gets an opaque response, which `shouldStoreResponse` rejects. Net effect: photos re-download on nearly every visit.

- Presign with a signing time rounded down to the start of the current UTC day, valid for 2 days (`expiresIn` 172800 s; R2 caps at 7 days). The same object signed with the same options yields the same URL all day.
- The 302's `Cache-Control` is `private, max-age=<seconds until the next UTC midnight>`, so the browser reuses the redirect until the URL would change, and never past the presign's own validity.
- The presigned object response's `Cache-Control` (signed into the URL) becomes `private, max-age=86400, immutable`. Safe because an Attachment id never changes content (a replaced file is a new id).
- Applies to the session route (`app/api/attachments/[id]`) and the Share-link route (`app/share/[token]/journal-photo/[attachmentId]`) alike. Accepted trade-off: someone who already holds a photo URL — a removed member, a viewer of a revoked or rotated Share link — can keep opening that photo for up to 2 days. Cam: only he, his partner and Share link viewers see photos; caching matters more on a patchy trip connection.
- This replaces spec 2026-10-06 §H's 240 s trade-off. Update the comment in `lib/presign-redirect.ts` and the Share route's shorter-cache rationale accordingly.
- The trip cover route (`/api/trips/<id>/cover`) gets the same stable signing if it presigns through the same helper; no other behaviour of the cover changes.
- The offline save path (`?offline=1`) keeps streaming a 200, but now sends the same `private, max-age=86400, immutable` header as the photos.
- The feedback pictures route (`app/api/feedback-pictures/[id]`) shares `serveAttachment`, so it gets the same caching. That is harmless because those pictures never change.

## B. Item photo small copies

- New Item photo uploads also make the ~480 px WebP small copy (`compressJournalSmall`'s settings), stored as the Attachment's `smallKey`, exactly as Journal and Snack photos do.
- The attachment route serves the small copy for `?size=sm` on Item photos too (today only `JOURNAL` and `SNACK`). An Item photo without a small copy serves the full one.
- Item thumbnails (`ItemPhotoThumb` in `components/plan/day-section.tsx`, `components/trip/item-card.tsx`, `components/trip/timeline.tsx`, `components/trip/item-form-dialog.tsx`) load the small URL. Wherever a full-size Item photo is opened, it still loads the full copy.
- Copying an Item photo (`lib/item-photo-copy.ts`, `lib/attachment-copy.ts`) copies its small copy too.
- No backfill: existing Item photos keep serving the full copy as their thumbnail.
- Full copies stay at 2048 px / ~1 MB / quality 0.82.

## C. Snacks on the Share link

- Shown when the link's scope includes the **Journal** — there is no separate switch. Off otherwise.
- A **Snack scoreboard** section sits directly after the Journal section on the Share page, during the Trip and after it. Absent when there are no Snacks to show.
- **Highlight tiles**, trip-wide: Best, Worst, Most divisive, and each Traveller's favourite — computed only from Snacks whose Verdicts are all in. Alongside, a count: "N tried" (every visible Snack). The tiles reuse the Snacks page's three-Snack minimum (`HIGHLIGHTS_MIN = 3`): until three Snacks have all their Verdicts, the scoreboard shows the count and the list only.
- **Ranked list**, collapsed by default ("All snacks"): each row shows the photo (small copy), name, where it was had (Stop name, then the "Where" line when there is one, e.g. "Munich · Viktualienmarkt stall"; a Gap-day Snack shows "On the way"), and each Traveller's score and comment under their display name. Ranked by average score, highest first. Snacks still waiting on Verdicts show "Verdicts pending" and sit last.
- **Filter chips by Stop** above the list: "All", then each Stop that has visible Snacks with its count, in trip order, then "On the way" for Gap-day Snacks. Filtering narrows the list only — the tiles stay trip-wide.
- **Hidden until everyone scores**: a Snack's Verdicts (scores and comments) appear on the link only once every Traveller on the Trip has given one. Withheld by the server, not merely hidden on screen.
- **Surprise**: the Share link is a viewer surprised by every live Surprise (ADR 0051). Snacks inside a live Surprise Stop are left out entirely until it is revealed.
- Photos come through a Share-link-scoped route — the existing Journal photo route extended to Snack photos, with the same token/scope checks — never the session route. `?size=sm` serves the small copy.
- Display names and attribution follow the Journal on the Share link.
- Follows the Share page's existing visual language and motion (see the other `app/share/[token]/` sections and `share-style-bans.test.ts`).

## D. Snacks follow-ups (docs/open.md § Snacks)

- **SN-11** Confirmed: the add/edit form stays the app's form dialog; the phone Today view keeps "Add a snack" after today's plan; Snacks stays in the More sheet; Snack photo upload/delete records no Activity. **Add** a short Snacks paragraph to the Help guide: what a Snack is, what a Verdict is, and that you see the other Traveller's Verdict only after giving your own.
- **SN-04** Scoring stays two taps (pick a number, then the button). The button reads "Give verdict" for a new Verdict and "Update verdict" when changing one. This supersedes the "one tap" line in `docs/specs/2026-12-05-snacks.md`.
- **SN-01** The sort pill's "Most divisive" reads "Divisive" on narrow (phone) widths so it no longer clips at 375 px.
- **SN-02** Highlight cards no longer truncate the Traveller's name beside the score at 390 px (let it wrap under the score).
- **SN-03** The Day picker shows in add mode too, when the Trip has more than one arrived day. Default: today, or the last day once the Trip has ended.
- **SN-05** Editing a Snack while a Surprise hides its Stop options keeps the stored Stop when the date is unchanged.
- **SN-06** Offline: the edit-mode message stops saying "Add this snack…"; Delete, Give/Update verdict and Remove my verdict get the same offline check as add.
- **SN-07** The add form's default Stop follows the server's rule (arriving Stop first) — share one function.
- **SN-08** A Snack whose date falls outside the Trip after its dates change can still be renamed (and otherwise edited) without moving its day first.
- **SN-09** `deleteSnack` removes the photo rows and the Snack in one transaction. A failed photo replacement does not leave the old photo orphaned in Files.
- **SN-10** `lib/snack-loader.ts` gets `import "server-only"`; the Day view's Snacks card uses a per-day heading id; remove copied comments in `app/(app)/trips/[tripId]/snacks/error.tsx`; `travelling-home-loader.ts` stops repeating the Journal's gate for Snacks; fix the misleading test title in `phase-travelling.test.tsx` (~110); add a direct test for `loadSnacks`' `stopContext`.
- **SN-12** Not code: Cam checks the add form with the iPhone keyboard and taking a photo from the camera after deploy.
- **SN-13** Replaced by sections A and B.

When the batch is done, update `docs/open.md` § Snacks to record what was done and drop the finished items.

## E. Scoreboard tile polish (agreed with Cam 2026-12-07, after screenshots)

- Share scoreboard tiles only (the list keeps full text):
  - The Snack name shows at most 2 lines and the place line at most 1 line, ending in "…" when cut.
  - A Snack with no photo shows the in-app Snacks placeholder in the photo's place (the cookie on a sun-tinted 4:3 frame, as `components/snacks/snack-card.tsx` `SnackPhoto` draws it), so every tile has the same shape.
  - The tile's label pill ("Best", "{name}'s favourite", …) stays on one line, ending in "…" if it doesn't fit.
  - A favourite tile is left out when its Snack is the same Snack as the Best tile's.
- In-app Snacks page: in a Verdict tile, a Traveller's name never breaks inside a word and never sits under the score. When the name and score don't fit on one row, the score moves to the next line.

## F. Scoreboard as a carousel with a sheet (Share page; agreed with Cam 2026-12-07)

- The section keeps its heading ("Snack scoreboard", "N tried"). The highlight tiles (Best, Worst, Most divisive, favourites, as in §E) sit in one sideways swipe row with the next tile peeking in, in the same pattern as the in-app highlights row (`components/snacks/snack-highlights.tsx`). Tiles keep their §E look.
- Tapping a tile opens a sheet over the page, scrolled to that Snack's row. The sheet holds what "All snacks" showed: the Stop chips ("All" first), the ranked list, every score and comment, and "Verdicts pending" last.
- A "See all N" button under the carousel opens the same sheet at the top. The old in-place "All snacks" disclosure goes away.
- The sheet closes with its close button, by tapping outside it, with Escape, and with the phone's back gesture (opening it adds a history entry; going back closes it and stays on the page).
- With fewer than 3 fully-scored Snacks (no tiles), the section shows the heading and the "See all N" button only.
- Photos in the sheet stay thumbnails; nothing opens full-size yet.
- Unchanged: the Journal switch, Verdicts hidden until everyone has scored, the Surprise rule, the Share photo route.
