# Share visits

Amended 2026-12-15 after the branch review: the snack board is a third Share page.

Agreed with Cam on 2026-12-15. No Feedback note is behind this.

## Why

Share pages are the most-opened pages in TEEPEE and nothing TEEPEE owns can say so.
Vercel Web Analytics (production, 15 Nov to 15 Dec 2026) counted 430 opens of
`/share/[token]` and 153 of `/share/[token]/journey`, against 357 of the busiest Trip
home; about 90% from Australia, 98% on phones. But Vercel strips the token on purpose
(`components/analytics.tsx`), so it cannot say which Share link was opened, and its
visitor id resets daily, so it cannot say how many people there are or whether they
come back. **Usage** records nothing about a signed-out visitor (ADR 0078), and its one
Share action, `share-link-opened`, is only sent from a signed-in browser with no Trip.

Production held 3 Share links on 3 Trips on 2026-12-15, 2 with the Journal on.

## What changes

A new record, the **Share visit** (CONTEXT.md), separate from Usage.

### R1. What one Share visit holds

- The Share link (by id) and its Trip (by id). Plain ids, no relation: a record outlives
  a removed link.
- The page: `share` (`/share/[token]`), `journey` (`/share/[token]/journey`) or `snacks` (`/share/[token]/snacks`).
- Whether this record starts a new visit (R3).
- When, by the server's clock.
- A **visitor code**: a random code the browser makes up and keeps for that one link.
- The country (two letters, or none when unknown).
- The device: `phone`, `tablet` or `computer`.
- Whether it was one of that Trip's own Travellers, signed in.

It never holds the IP address, the user agent string, the token, the link's label, a
user id, a referrer, or free text. No column takes free text.

### R2. Where the facts come from

- The browser sends only: the token, the page, the visitor code, and whether this starts
  a new visit.
- The server works out the rest: the link and Trip from the token; the country from
  Vercel's `x-vercel-ip-country` request header; the device from the user agent, reduced
  to one of the three words and then discarded; the Traveller mark from the session (a
  signed-in user who is a member of the link's Trip).
- The visitor code is kept in the browser under a key that includes the link's existing
  `shareRefParam` hash, so it is different on every link. Rotating a link's address
  therefore starts new visitor codes; the link's counts carry on, because the link id
  does not change.

### R3. What counts as one open

The Share page already defines a visit (`lib/share/last-visit.ts`): coming back after
more than 30 minutes away starts a new one, and all pages of a link share it.

- The first record sent in a visit, from any page, is marked as starting it.
  **Opens of a link** is the count of those.
- Each page records at most once per visit. **Album opens** is the count of `journey`
  records. **Snack board opens** is the count of `snacks` records.
- Recording happens in the browser after the page has painted, never while a server page
  is being built, so a messaging app fetching a link preview records nothing.
- It is one request, sent once. A failure is dropped: no queue, no retry, nothing a
  visitor can see. A browser with storage blocked records nothing.

### R4. The endpoint

- Public, no sign-in needed. Rate-limited per client address with the existing limiter.
- A token that matches no link, a malformed body, or recording switched off all answer
  the same as success, so the endpoint cannot be used to test whether a token exists.
- The existing Usage recording switch (`readUsageRecording`) also turns Share visits off.
- Errors are reported to the error sink with a fixed message, as `/api/usage` does.

### R5. What a Trip's Travellers see

One line on each Share link's row in Trip settings (`share-links-panel.tsx`):

- `Opened 41 times by 6 visitors · last opened today`
- Singular forms: `Opened once by 1 visitor`, `Opened 3 times by 1 visitor`.
- Before any open: `Not opened yet`.
- "Last opened" reads as today, yesterday, a weekday within the last week, else a date.
- It counts opens (R3) and distinct visitor codes over the records held, and leaves out
  records marked as a Traveller's own. No country, device, page split or per-day figures.

### R6. What an Admin sees

A Share visits section on the Admin screen beside Usage, counts only, never single
records. For each Share link, grouped by Trip: opens, visitors, returning visitors (a
visitor code seen on more than one day), album opens, snack board opens, the Travellers' own opens as a
separate number, opens per day, and totals by country and by device. A link that has
been removed is listed as "A removed link" with its counts and no label.

### R7. Lifecycle

- Kept 180 days (`RETENTION_DAYS`), cleared by the same clean-up as Usage.
- Removing a Share link leaves its records for Admin; the Travellers' line goes with the
  row. Deleting a Trip leaves them too, like Usage.

### R8. Backfill from Vercel

- A one-off import of what Vercel Web Analytics holds for the three Share routes on
  production: opens per UTC day, per page, per country, per device, and distinct
  visitors per UTC day across all three pages (Vercel's visitor id is per day, so that figure
  is visitor-days).
- It covers whole UTC days up to the day before this is merged. Amended 2026-12-15: a
  further migration adds the deploy day itself, 2026-12-15, from 00:00 UTC to 16:15 UTC
  when recording went live, so nothing falls between the two.
- It ships as data in a migration, so it deploys with the code and is reviewed in the
  diff. It is kept apart from Share visits: Vercel cannot say which link.
- Admin shows it as one line, "Before recording began", for all links together, with its
  date range. It is never added to a link's counts or to the Travellers' line.
- It is cleared by the same 180-day rule.

### R9. Telling people

- The Share page footer, on all three pages, gains: `Teepee counts visits to this page.`
  followed by a `Privacy` link to `/privacy`.
- `/privacy` gains a Share visits paragraph saying what R1 holds and never holds, who
  reads it (R5, R6) and for how long (R7). Its existing statements that nothing is
  recorded about a signed-out visitor are narrowed to Usage.

### R10. Docs

- CONTEXT.md: the **Share visit** entry; **Usage** and **Share link** point to it.
- ADR 0086: Share visits carry a per-link browser code, a country and a device. It
  amends ADR 0078's "no identifier beyond the signed-in account" for Share links only,
  and records what was ruled out (counting opens with no code; Vercel custom events; a
  first-open notice).
- `docs/DEPLOY.md`: deploy order. The migration adds tables that the new code reads, so
  production must deploy before this code reaches beta or a preview.
- One Release note: `Each Share link now says how many times it has been opened, and by
  how many visitors.` Dated at merge time.

## Not in this cut

- Nothing for Travellers beyond the one line: no breakdown, no per-day figures.
- No visitor identity, no per-visit detail for anyone.
- Nothing in the MCP. Nothing in the Swift app yet; the line in R5 is the part that will
  be built there.
- The existing `share-link-opened` Usage action is left as it is.

## Expect

Counts start on the day this deploys. A current link's line starts at `Not opened yet`;
the earlier opens appear only in Admin's "Before recording began" line.
