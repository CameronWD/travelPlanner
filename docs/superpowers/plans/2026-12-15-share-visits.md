# Share visits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record each open of a Share link in TEEPEE's own database, show a Trip's Travellers one line per link and an Admin the fuller counts.

**Architecture:** A new `ShareVisit` table written through a public endpoint, `/api/share-visit`, called once per page per visit from the browser after paint. Pure pieces (validation, device, the Travellers' line) live in `lib/share-visits/`; reads are two small server-only modules (per-link summary, Admin report). Vercel's old totals sit in two separate backfill tables that only the Admin report reads.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before writing route or page code), Prisma + Postgres, Vitest, Tailwind.

**Spec:** `docs/specs/2026-12-15-share-visits.md`. Read it; requirement numbers (R1 to R10) below refer to it.

## Global Constraints

- Branch `feat/share-visits`, in the main checkout. Commit per task. Never push.
- Local database only: `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip` on every Prisma CLI command. Never run `npm run db:seed*`, `feedback:*`, `usage:report` or anything importing `scripts/load-env.ts` (it forces the production env file).
- No column holds free text, the IP address, the user agent, the token, a label or a user id (R1).
- Pages are exactly `"share"` and `"journey"`. Devices are exactly `"phone"`, `"tablet"`, `"computer"`.
- Retention is `RETENTION_DAYS` from `lib/usage/lists.ts` (180). Do not copy the number.
- Code style: no comments unless the why is non-obvious, no JSDoc, no defensive checks for impossible cases, no features the spec does not name.
- Copy is exact where this plan quotes it. No em dashes in any copy.
- Verification per task: `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Inner loop: `npx vitest run <test file>`. Never run `npm test` or `next build` per task.
- Integration tests live in `test/integration/` and run with the local DB up; follow a neighbouring file there for setup and clean-up.

## Review Focus

1. Browser storage blocked or throwing (private window): nothing is recorded and nothing throws. Test in Task 3.
2. A tab left open for days: coming back after more than 30 minutes records a new visit; a reload inside 30 minutes records nothing more for that page. Test in Task 3.
3. A token that matches no link (revoked, or the old address of a rotated link): the endpoint answers 204 and writes no row. Test in Task 2.
4. A signed-in Traveller of a different Trip opens a link: the record is not marked as a Traveller's own. Test in Task 2.
5. "Last opened today" depends on the reader's own day: the server render and the browser must not disagree (no hydration error; a link opened at 23:50 reads "yesterday" ten minutes later). Test in Task 4.

---

### Task 1: Schema and the pure pieces

**Files:**
- Modify: `prisma/schema.prisma` (after `UsageSwitch`)
- Create: `prisma/migrations/20261217120000_share_visits/migration.sql`
- Create: `lib/share-visits/lists.ts`, `lib/share-visits/validate.ts`, `lib/share-visits/device.ts`
- Test: `lib/share-visits/validate.test.ts`, `lib/share-visits/device.test.ts`

**Interfaces:**
- Produces (`lists.ts`): `SHARE_PAGES = ["share", "journey"] as const`, `type SharePage`, `SHARE_DEVICES = ["phone", "tablet", "computer"] as const`, `type ShareDevice`, `SHARE_VISIT_MAX_BODY_BYTES = 1024`.
- Produces (`validate.ts`): `type ShareVisitWire = { token: string; page: SharePage; visitorCode: string; startsVisit: boolean }`, `parseShareVisit(raw: unknown): ShareVisitWire | null`, `countryFromHeader(value: string | null): string | null`.
- Produces (`device.ts`): `deviceFromUserAgent(ua: string | null): ShareDevice`.
- Produces (Prisma models):

```prisma
model ShareVisit {
  id          String   @id @default(cuid())
  shareLinkId String
  tripId      String
  page        String
  startsVisit Boolean
  visitorCode String
  country     String?
  device      String
  byTraveller Boolean  @default(false)
  occurredAt  DateTime @default(now())

  @@index([shareLinkId, occurredAt])
  @@index([tripId, occurredAt])
  @@index([occurredAt])
}

model ShareVisitBackfill {
  id      String  @id @default(cuid())
  day     String
  page    String
  country String?
  device  String
  opens   Int

  @@index([day])
}

model ShareVisitBackfillDay {
  day      String @id
  visitors Int
}
```

`day` is `YYYY-MM-DD` (UTC). No relations on any of the three, with a one-line schema comment saying a record outlives its link and Trip, as `UsageRecord` does.

- [ ] **Step 1: Write the failing tests**

```ts
// validate.test.ts
const ok = { token: "eu-christmas-ab12cd", page: "share", visitorCode: "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d", startsVisit: true };
it("accepts a well-formed record", () => expect(parseShareVisit(ok)).toEqual(ok));
it.each([
  ["an unknown page", { ...ok, page: "plan" }],
  ["a visitor code with a space", { ...ok, visitorCode: "mum and dad 1234567" }],
  ["a visitor code under 16 characters", { ...ok, visitorCode: "abc" }],
  ["a visitor code over 40 characters", { ...ok, visitorCode: "a".repeat(41) }],
  ["an empty token", { ...ok, token: "" }],
  ["a token over 200 characters", { ...ok, token: "a".repeat(201) }],
  ["a non-boolean startsVisit", { ...ok, startsVisit: "yes" }],
  ["a non-object", "share"],
])("refuses %s", (_, raw) => expect(parseShareVisit(raw)).toBeNull());
it("drops any extra field", () => expect(parseShareVisit({ ...ok, note: "hi" })).toEqual(ok));
it("reads a country", () => expect(countryFromHeader("AU")).toBe("AU"));
it.each([null, "", "au", "AUS", "A1"])("reads %s as no country", (v) => expect(countryFromHeader(v)).toBeNull());

// device.test.ts
it.each([
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", "phone"],
  ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", "phone"],
  ["Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", "tablet"],
  ["Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", "tablet"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15", "computer"],
  [null, "computer"],
])("%s is a %s", (ua, device) => expect(deviceFromUserAgent(ua)).toBe(device));
```

- [ ] **Step 2: Run them and see them fail** (`npx vitest run lib/share-visits`), expected: modules not found.
- [ ] **Step 3: Implement the three modules.** Visitor code rule: `/^[A-Za-z0-9_-]{16,40}$/`. Country rule: `/^[A-Z]{2}$/`. Device: `iPad` or `Tablet`, or `Android` without `Mobi`, is a tablet; otherwise `Mobi` or `iPhone` is a phone; otherwise a computer. `parseShareVisit` returns a new object with only the four fields.
- [ ] **Step 4: Add the models and the migration.** Create the SQL with `prisma migrate dev --create-only --name share_visits` under the local URLs, rename the folder to `20261217120000_share_visits`, check it only creates three tables and their indexes, then apply with `prisma migrate deploy` (local URLs) and `npx prisma generate`.
- [ ] **Step 5: Run the task-done checks**, expected: tests pass, `tsc` clean, `eslint` clean.
- [ ] **Step 6: Commit** `feat(share-visits): the Share visit table and its validation`. Include the spec, this plan and the uncommitted `CONTEXT.md` change in this first commit.

### Task 2: Storing a visit and the endpoint

**Files:**
- Create: `lib/share-visits/store.ts`, `app/api/share-visit/route.ts`
- Test: `app/api/share-visit/route.test.ts`, `test/integration/share-visit-store.test.ts`
- Possibly modify: the request gate (proxy or middleware) if it does not already let a signed-out request reach this path. Check how `/api/client-error` is reached signed out and do the same.

**Interfaces:**
- Consumes: Task 1's `parseShareVisit`, `countryFromHeader`, `deviceFromUserAgent`, `SHARE_VISIT_MAX_BODY_BYTES`, types.
- Consumes (existing): `readUsageRecording()` from `lib/usage/switch`, `clientIp`, `createRateLimiter` from `lib/rate-limit`, `auth()` from `lib/auth/auth`, `reportError` from `lib/error-sink`.
- Produces: `recordShareVisit(wire: ShareVisitWire, seen: { country: string | null; device: ShareDevice; userId: string | null }): Promise<boolean>` (true when a row was written), in `store.ts` (`server-only`).
- Produces: `POST /api/share-visit`.

Behaviour of the route, in order: rate limit 30 per minute per `clientIp` (429); body over `SHARE_VISIT_MAX_BODY_BYTES` (413); body that is not JSON or fails `parseShareVisit` (204); recording switched off (204); otherwise `recordShareVisit` with the country from the `x-vercel-ip-country` header, the device from `user-agent`, and the session's user id or null, then 204. Every response is `Cache-Control: no-store` with no body. A thrown error answers 503 and is reported after the response with the fixed message `"Share visit was not stored"` and `route: "/api/share-visit"`, the way `app/api/usage/route.ts` does it. `maxDuration = 10`.

`recordShareVisit` finds the Share link by token (id and tripId only); no link means return false. `byTraveller` is true only when `userId` is a member of that link's Trip (use the membership model `requireTripAccess` checks).

- [ ] **Step 1: Write the failing tests.**

Integration (`share-visit-store.test.ts`), against the local DB, creating its own Trip, two users and a Share link and deleting them afterwards:

```ts
it("writes one row for a known token, with nothing but the allowed facts", async () => {
  expect(await recordShareVisit(wire(link.token), { country: "AU", device: "phone", userId: null })).toBe(true);
  const rows = await db.shareVisit.findMany({ where: { shareLinkId: link.id } });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ tripId: trip.id, page: "share", startsVisit: true, country: "AU", device: "phone", byTraveller: false });
  expect(Object.keys(rows[0]).sort()).toEqual(["byTraveller","country","device","id","occurredAt","page","shareLinkId","startsVisit","tripId","visitorCode"]);
});
it("writes nothing for a token that matches no link", async () => {
  expect(await recordShareVisit(wire("no-such-token"), seen)).toBe(false);
});
it("marks a Traveller of the link's Trip", ...); // byTraveller true for the member
it("does not mark a signed-in Traveller of another Trip", ...); // byTraveller false for the outsider
```

Route (`route.test.ts`), mocking `store`, `switch` and `auth` as `app/api/usage/route.test.ts` mocks its neighbours:

```ts
it("answers 204 and records with the country, device and user", ...);   // recordShareVisit called with { country: "AU", device: "phone", userId: "u1" }
it("answers 204 and records nothing for a malformed body", ...);
it("answers 204 and records nothing when recording is off", ...);
it("answers 204 for an unknown token, the same as success", ...);        // store resolves false
it("answers 413 over the body limit", ...);
it("answers 429 after 30 requests in a minute from one address", ...);
it("answers 503 and reports a fixed message when storing throws", ...);  // message is exactly "Share visit was not stored"
it("records a signed-out visitor with a null user", ...);
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement `store.ts` and the route.**
- [ ] **Step 4: Confirm a signed-out request reaches the route** (read the request gate; add the path to its public list if there is one, with a test beside the existing ones for that list).
- [ ] **Step 5: Task-done checks**, plus `npx vitest run test/integration/share-visit-store.test.ts` with the integration config the neighbouring tests use.
- [ ] **Step 6: Commit** `feat(share-visits): a public endpoint records a Share visit`.

### Task 3: The browser records a visit; the footer says so

**Files:**
- Create: `lib/share-visits/client.ts`, `components/share-visits/share-visit-recorder.tsx`
- Modify: `app/share/[token]/page.tsx` (near line 943), `app/share/[token]/journey/page.tsx` (near line 67), `app/share/[token]/share-cta.tsx` (`ShareFooter`)
- Test: `lib/share-visits/client.test.ts`, `components/share-visits/share-visit-recorder.test.tsx`, and the existing footer and snapshot tests under `app/share/[token]/` (update what the new line changes; `share-style-bans.test.ts` must still pass)

**Interfaces:**
- Consumes: `touchVisit(refKey, now?)` and `VisitRecord` from `lib/share/last-visit.ts`, `afterNextPaint` from `lib/usage/timing`, `SharePage`.
- Produces (`client.ts`): `visitorCodeFor(refKey: string): string | null`, `claimShareVisit(refKey: string, page: SharePage, visitKey: string): { startsVisit: boolean } | null`, `recordShareVisit(args: { token: string; refKey: string; page: SharePage }, now?: Date): void`.
- Produces: `<ShareVisitRecorder token={string} refKey={string} page={SharePage} />` (client component, renders nothing), `SHARE_VISITS_FOOTER_COPY = "Teepee counts visits to this page."` exported from `share-cta.tsx`.

How a visit is told apart: `touchVisit(refKey)` returns the visit record; the visit's key is `record.baseline ?? "first"` (it is constant for the whole visit and changes when a new one starts). `claimShareVisit` keeps `{ key, pages }` in `localStorage` under `tp-share-visit-sent:${refKey}`: a different key resets it and the claim starts the visit; a page already in `pages` claims nothing (null); otherwise the page is added and `startsVisit` is false. `visitorCodeFor` keeps `crypto.randomUUID()` under `tp-share-visitor:${refKey}`. Any storage failure returns null and nothing is sent.

`recordShareVisit` does touch, claim, code, then one `fetch("/api/share-visit", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body })` whose rejection is swallowed. The recorder calls it after the next paint on mount, and again each time the document becomes visible.

Footer: under the existing line, a second line reading `Teepee counts visits to this page.` then a `Privacy` link to `/privacy`, in the footer's existing type style. Mount the recorder on both pages inside the existing `ShareVisitProvider`, with `page="share"` and `page="journey"`.

- [ ] **Step 1: Write the failing tests.**

```ts
// client.test.ts (jsdom, fake localStorage and fetch)
it("the first claim of a visit starts it, the other page does not", () => {
  expect(claimShareVisit("r1", "share", "first")).toEqual({ startsVisit: true });
  expect(claimShareVisit("r1", "journey", "first")).toEqual({ startsVisit: false });
});
it("a page claims once per visit", () => {
  claimShareVisit("r1", "share", "first");
  expect(claimShareVisit("r1", "share", "first")).toBeNull();
});
it("a new visit key starts again, from either page", () => {
  claimShareVisit("r1", "share", "first");
  expect(claimShareVisit("r1", "journey", "2026-12-15T08:00:00.000Z")).toEqual({ startsVisit: true });
});
it("keeps one visitor code per link and a different one for another link", ...);
it("sends one request on the first open and none on a reload ten minutes later", ...);      // Review Focus 2
it("sends again when the page is returned to 31 minutes later, as a new visit", ...);        // Review Focus 2; body.startsVisit === true
it("sends nothing and throws nothing when storage throws", ...);                             // Review Focus 1: localStorage.getItem and setItem throw
it("swallows a failed request", ...);
it("the body holds exactly token, page, visitorCode and startsVisit", ...);
// recorder test: records after paint on mount, and again on visibilitychange to visible; not while hidden.
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement `client.ts`, the recorder, the two mounts and the footer line.**
- [ ] **Step 4: Update the Share page tests and snapshots the footer changes; run them.**
- [ ] **Step 5: Task-done checks.**
- [ ] **Step 6: Commit** `feat(share-visits): the Share pages record a visit and say so in the footer`.

### Task 4: The Travellers' line on each Share link

**Files:**
- Create: `lib/share-visits/line.ts`, `lib/share-visits/summary.ts`
- Modify: `server/actions/share.ts` (`ShareLinkView`, `toView` and every action that returns a view), `components/trip/settings/share-links-panel.tsx` (`LinkRow`)
- Test: `lib/share-visits/line.test.ts`, `test/integration/share-visit-summary.test.ts`, the existing tests for `server/actions/share.ts` and the panel

**Interfaces:**
- Produces (`line.ts`, no server imports): `type ShareLinkVisits = { opens: number; visitors: number; lastOpenedAt: string | null }`, `NO_SHARE_VISITS: ShareLinkVisits` (zeros and null), `shareVisitsLine(v: ShareLinkVisits, now: Date): string`.
- Produces (`summary.ts`, `server-only`): `readShareLinkVisits(linkIds: string[]): Promise<Record<string, ShareLinkVisits>>`: every id present in the result; `opens` counts `startsVisit` rows, `visitors` counts distinct `visitorCode`, `lastOpenedAt` is the newest `occurredAt`; rows with `byTraveller` true are left out of all three.
- Changes: `ShareLinkView` gains `visits: ShareLinkVisits`. `listShareLinks` and the update and rotate actions fill it from `readShareLinkVisits`; create returns `NO_SHARE_VISITS`.

Copy, exact:

| Case | Line |
|---|---|
| `opens === 0` | `Not opened yet` |
| 1 open | `Opened once by 1 visitor · last opened today` |
| 3 opens, 1 visitor | `Opened 3 times by 1 visitor · last opened yesterday` |
| 41 opens, 6 visitors | `Opened 41 times by 6 visitors · last opened Tuesday` |
| older than 6 days | `Opened 41 times by 6 visitors · last opened 3 Dec` |

"Last opened" compares calendar days in the zone of `now`: 0 days is `today`, 1 is `yesterday`, 2 to 6 is the weekday name, more is day and short month (`lib/share/last-visit.ts` `newSinceLabel` does the same arithmetic; reuse its approach, not its words).

The row shows the line as muted meta text under the link's label, with `data-slot="share-visits-line"`. The panel renders on the server in the server's zone, so the last-opened part must be worked out in the browser: render the count part at once and the `· last opened …` part only after mount.

- [ ] **Step 1: Write the failing tests.**

```ts
// line.test.ts — one test per table row above, with now = new Date(2026, 11, 15, 12) and lastOpenedAt set accordingly, plus:
it("reads yesterday for an open at 23:50 the night before", () => {       // Review Focus 5
  const v = { opens: 2, visitors: 1, lastOpenedAt: new Date(2026, 11, 14, 23, 50).toISOString() };
  expect(shareVisitsLine(v, new Date(2026, 11, 15, 0, 0))).toBe("Opened twice by 1 visitor · last opened yesterday");
});
```

Use `Opened twice` for exactly 2 opens (so: once, twice, then `N times`).

```ts
// share-visit-summary.test.ts (local DB)
it("counts opens, distinct visitors and the newest open, leaving out a Traveller's own", ...);
// rows: A starts, A journey (not a start), B starts, A starts next day, a Traveller starts →
// { opens: 3, visitors: 2, lastOpenedAt: <A's second start> }
it("gives zeros and null for a link with no rows", ...);
// panel test: the row shows "Not opened yet" for NO_SHARE_VISITS; shows the count part on first render
// and the last-opened part after mount; no hydration warning is logged.                 // Review Focus 5
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement `line.ts`, `summary.ts`, the view change and the row.**
- [ ] **Step 4: Fix the existing share action and panel tests that build a `ShareLinkView`.**
- [ ] **Step 5: Task-done checks**, plus the integration file.
- [ ] **Step 6: Commit** `feat(share-visits): each Share link says how often it has been opened`.

### Task 5: The Admin section

**Files:**
- Create: `lib/share-visits/report.ts`, `server/actions/share-visits.ts`, `app/(app)/admin/share-visits.tsx`
- Modify: `app/(app)/admin/page.tsx` (mount it after the Usage section)
- Test: `test/integration/share-visit-report.test.ts`, `server/actions/share-visits.test.ts`, `app/(app)/admin/share-visits.test.tsx`

**Interfaces:**
- Consumes: the three Prisma models; the Admin guard and the `ActionResult` conventions `server/actions/usage.ts` uses; the look of `app/(app)/admin/usage.tsx`.
- Produces (`report.ts`, `server-only`):

```ts
type Tally<K> = { key: K; opens: number };
type ShareVisitsLinkReport = {
  shareLinkId: string; tripId: string;
  tripName: string | null; label: string | null;   // label null: the link was removed
  opens: number; visitors: number; returningVisitors: number;
  albumOpens: number; travellerOpens: number;
  byDay: { day: string; opens: number }[];          // YYYY-MM-DD in timeZone, oldest first, days with opens only
  byCountry: Tally<string | null>[]; byDevice: Tally<ShareDevice>[];  // most opens first
};
type ShareVisitsBefore = {
  from: string; to: string; opens: number; albumOpens: number; visitorDays: number;
  byCountry: Tally<string | null>[]; byDevice: Tally<ShareDevice>[];
};
type ShareVisitsReport = { links: ShareVisitsLinkReport[]; before: ShareVisitsBefore | null };
readShareVisitsReport(timeZone: string): Promise<ShareVisitsReport>
```

Rules: every figure except `travellerOpens` leaves out `byTraveller` rows. `opens`, `byDay`, `byCountry`, `byDevice` count `startsVisit` rows. `albumOpens` counts `page === "journey"` rows. `returningVisitors` is visitor codes whose `startsVisit` rows fall on more than one day in `timeZone`. `travellerOpens` counts `byTraveller` `startsVisit` rows. `links` holds every link that has rows, grouped by Trip name then by opens, most first. `before` is null when the backfill tables are empty; its `opens` is the sum of `page === "share"` backfill rows, `albumOpens` the sum of `"journey"` rows, tallies over both.

- Produces (`server/actions/share-visits.ts`): `listShareVisits(timeZone: string): Promise<ShareVisitsReport>`, Admin only, refusing anyone else exactly as `listUsageOverview` does.
- Produces: `<ShareVisits />`, an Admin section titled `Share visits`. Each link is a row: Trip name, label or `A removed link`, then `41 opens · 6 visitors · 2 came back · 12 album opens · 3 by Travellers`, then the per-day, country and device tallies in the style Usage uses for its figures. The backfill is one row headed `Before recording began`, with its date range and the words `all links together, from Vercel`. An empty report reads `No Share link has been opened yet.`

- [ ] **Step 1: Write the failing tests.**

```ts
// share-visit-report.test.ts (local DB; its own Trip, links and rows, removed afterwards)
it("reports a link's opens, visitors, returning visitors, album opens and Travellers' opens", ...);
// A: starts day 1 (AU, phone), journey day 1, starts day 2 (AU, phone); B: starts day 1 (GB, computer); Traveller: starts day 1
// → opens 3, visitors 2, returningVisitors 1, albumOpens 1, travellerOpens 1,
//   byDay [{day1, 2}, {day2, 1}], byCountry [{AU, 2}, {GB, 1}], byDevice [{phone, 2}, {computer, 1}]
it("puts an open at 23:30 UTC on the next day for Australia/Brisbane", ...);
it("lists a removed link with a null label and keeps its counts", ...);   // delete the ShareLink row, rows remain
it("sums the backfill into before, with share and journey apart", ...);
it("gives before: null with no backfill rows", ...);
// action test: a non-Admin is refused; an Admin gets the report.
// component test: "A removed link", "Before recording began", and the empty line.
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement the report, the action, the section, and mount it.**
- [ ] **Step 4: Task-done checks**, plus the integration file.
- [ ] **Step 5: Commit** `feat(share-visits): Admin sees Share visits beside Usage`.

### Task 6: Clean-up, privacy and docs

**Files:**
- Create: `lib/share-visits/purge.ts`, `docs/adr/0086-share-visits-carry-a-per-link-browser-code.md`
- Modify: `app/api/cron/purge-trips/route.ts`, `app/privacy/page.tsx`, `CONTEXT.md`, `docs/DEPLOY.md`, `lib/release-notes.ts`
- Test: `test/integration/share-visit-purge.test.ts`, the cron route's test, `app/privacy/page.test.tsx`, `lib/release-notes.test.ts`

**Interfaces:**
- Produces: `purgeOldShareVisits(now?: Date): Promise<number>`: deletes `ShareVisit` rows with `occurredAt` older than `RETENTION_DAYS`, and both backfill tables' rows whose `day` is before that cutoff's UTC date; returns the number of `ShareVisit` rows deleted.

The cron route calls it beside `purgeOldUsage`, with the same catch-and-report shape, so one failing does not stop the other.

Privacy page (R9), in the list that has the `Usage.` item, a new item titled `Share visits.` saying, in the page's own first-person voice: opening a share link is counted; the count holds which link, which of its two pages, when, the country, whether it was a phone, a tablet or a computer, and a random code your browser makes up and keeps for that one link; it never holds your IP address, your name or anything that says who you are, and the code is different on every link; the people on the trip see how many times their link was opened and by how many visitors; an Admin sees the counts by day, country and device; it is kept for 180 days. Then find every sentence on the page that says nothing is recorded about someone who is not signed in and narrow it to Usage (the tests near lines 204 to 283 of `page.test.tsx` pin the current wording; update them).

CONTEXT.md: the **Share visit** entry is already there. In **Usage** add `(a signed-out visitor to a **Share link** is counted separately, as a **Share visit**)` after "nothing at all about a signed-out visitor". In **Share link** add one sentence: `Each open of a link is counted as a **Share visit**.`

ADR 0086, in the format of ADR 0085: context (the Vercel numbers and what they cannot say; ADR 0078's promise), decision (R1 to R4 and R7 in a few bullets; ADR 0078 stands for Usage and is amended for Share links only), alternatives (opens with no code; Vercel custom events; a first-open notice; adding Share visitors to Usage), consequences (a second recording path with its own closed lists; the privacy page and the Share footer say so; counts start at deploy).

`docs/DEPLOY.md`: a new section after §4q, `## 4r. 2026-12-15 Share visits (feat/share-visits) — deploy order`: two migrations (`20261217120000_share_visits` creates three tables; `20261217130000_share_visit_backfill` inserts Vercel's totals); both add and drop nothing existing; production must deploy before this code reaches beta or a preview, because Trip settings reads the new table and would fail there with P2021 until it exists; rolling the code back is safe and leaves the tables unused; before merging, re-date the Release note as §4q describes.

Release note, at the top of `RELEASE_NOTES`, dated now: `Each Share link now says how many times it has been opened, and by how many visitors.`

- [ ] **Step 1: Write the failing tests** (purge: an old row and an old backfill day go, a fresh row and a fresh day stay, and a backfill day exactly at the cutoff date stays; cron: both purges are called and one throwing does not stop the other; privacy: the page contains "Share visits", "a random code your browser makes up" and "180 days", and no longer contains an unqualified claim about signed-out visitors).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement the purge and the cron call; write the privacy item, the glossary pointers, the ADR, the DEPLOY section and the Release note.**
- [ ] **Step 4: Task-done checks**, plus the integration file.
- [ ] **Step 5: Commit** `feat(share-visits): clean-up, privacy copy, ADR 0086 and the deploy order`.

### Task 7: The backfill migration (done by the controller, not a subagent)

**Files:**
- Create: `prisma/migrations/20261217130000_share_visit_backfill/migration.sql`

- [ ] **Step 1:** Query Vercel for production page views of `/share/[token]` and `/share/[token]/journey`, per UTC day, grouped by route, country and device type, and distinct visitors per UTC day across both routes, for whole days up to yesterday.
- [ ] **Step 2:** Generate `INSERT` statements for `ShareVisitBackfill` (`mobile` → `phone`, `desktop` → `computer`, `tablet` → `tablet`; an unknown country → NULL) and `ShareVisitBackfillDay`. The file holds INSERTs only.
- [ ] **Step 3:** Check the sums against Vercel's totals, apply to the local DB with `prisma migrate deploy` under the local URLs, and confirm the Admin section's "Before recording began" row shows those sums.
- [ ] **Step 4: Commit** `feat(share-visits): backfill Vercel's Share page totals`.

### Finish

- [ ] Branch verification, once: `npm test` (filter out `.claude/worktrees` if any exist), `npm run build:local`, `npm run test:integration`.
- [ ] Screenshots for Cam before merging, dev server with the Maps, Anthropic and Nominatim keys blanked and those hosts blocked: a Share link row with a count and one with `Not opened yet` (phone and 1440), the Admin Share visits section (1440), the Share page footer (phone).
- [ ] Whole-branch review.
