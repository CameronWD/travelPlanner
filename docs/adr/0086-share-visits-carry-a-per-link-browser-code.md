# 0086. Share visits carry a per-link browser code, a country and a device

## Status
Accepted (2026-12-15). Amends ADR 0078 for Share links only. Decided with Cam (`docs/specs/2026-12-15-share-visits.md`). Amended 2027-01-02 (below).

## Context

Share pages are the most-opened pages in TEEPEE and nothing TEEPEE owns can say so. Vercel Web Analytics on production, 15 Nov to 15 Dec 2026, counted 430 opens of `/share/[token]` and 153 of `/share/[token]/journey`, against 357 of the busiest Trip home. About 90% came from Australia and 98% were on phones. Production held 3 Share links on 3 Trips.

Vercel cannot say more. It strips the Share token on purpose (`components/analytics.tsx`), so it cannot say which Share link was opened, and its visitor id resets daily, so it cannot say how many people there are or whether they come back.

ADR 0078 promised that Usage records nothing about a signed-out visitor and holds no identifier beyond the signed-in account. That promise stands for Usage. It leaves no way to count visits to a page that, by design, has no signed-in visitor.

## Decision

Share visits are a separate record from Usage, in their own table, with their own closed lists.

1. **What one record holds (R1).** The Share link and its Trip by plain id (no relation, so a record outlives a removed link), the page (`share`, `journey`, `snacks` or `wrapped`), whether it starts a new visit, when by the server's clock, the country, the device (`phone`, `tablet` or `computer`), whether it was one of the Trip's own Travellers signed in, and a visitor code: a random code the browser makes up and keeps in local storage for that one link, under a key that includes the link's `shareRefParam` hash, so it differs on every link. It never holds the IP address, the user agent, the token, the link's label, a user id, a referrer or free text.
2. **Where the facts come from (R2).** The browser sends the token, the page, the visitor code and whether this starts a visit. The server works out the link, the Trip, the country (Vercel's `x-vercel-ip-country` header), the device (reduced from the user agent to one word, then discarded) and the Traveller mark.
3. **What counts (R3).** A visit is the Share page's existing 30-minute window. The first record in a visit is marked as starting it, and each page records at most once per visit. Recording happens in the browser after the page has painted, so a link preview records nothing. A failure is dropped.
4. **The endpoint (R4).** Public and rate-limited. An unknown token, a malformed body and recording switched off all answer as success, so it cannot be used to test whether a token exists. The Usage recording switch also turns it off.
5. **Lifecycle (R7).** Kept 180 days by the same nightly clean-up as Usage. Removing a link or a Trip leaves its records.

ADR 0078 stands for Usage. It is amended only so far as Share links are concerned: a signed-out visitor to a Share link is counted, as a Share visit, with a per-link code, a country and a device.

## Alternatives

- **Count opens with no code.** Rejected. It cannot say how many people opened a link or whether they came back, which is the question Vercel could not answer.
- **Vercel custom events.** Rejected. Custom events appear to need a paid Vercel plan (not verified). Vercel's visitor id resets daily, so returning visitors still could not be counted. And a second party would hold per-link figures.
- **A first-open notice or banner.** Rejected. It puts a banner between a visitor and the photos for the sake of a visit count. The Share page footer says it counts visits, with a link to the privacy page, and the privacy page says what is held.
- **Add Share visitors to Usage.** Rejected. Usage's promise is that it is only ever about a signed-in Traveller. Widening it would break that promise for every other Usage record; a separate record keeps both promises readable.

## Consequences

- TEEPEE has a second recording path, with its own closed lists and its own clean-up. Widening what a Share visit holds is a migration and a change to this ADR.
- The privacy page gains a Share visits item and its Usage statements are narrowed to Usage. The Share page footer says "Teepee counts visits to this page." with a link to the privacy page.
- Counts start at deploy. A Traveller sees a few totals for each link and an Admin sees counts by day, country and device, never single records.
- Vercel's earlier totals are imported once, as data in a migration, and shown in Admin as one "Before recording began" line for all links together. They are never added to a link's counts.

## Amended 2027-01-02

The closed set of pages grew by one, `wrapped` (Trip wrapped on a Share link, `docs/superpowers/specs/2027-01-02-trip-wrapped.md`). Nothing else about what a Share visit holds changed. The wrapped page is a full-screen player with no footer, so its closing card carries the footer's visit-counting line and Privacy link.
