# Third Round of Cuts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete the Digest from TEEPEE, keep web push for Admins only, and land four small fixes (Weather scatter, phone Plan +, two time limits, Surprise reveal rehomed), with no other change to what a Trip shows.

**Architecture:** A removal worked from the outside in so `tsc` stays green after every task: first the one thing that rides the Digest's cron and must survive (the Surprise reveal) is rehomed, then screens and actions go, then the engine, then the Device's timezone and the Prisma schema, then the Admin-only gate is enforced on the server. No migration is written on this branch: the database keeps every table and column. A held branch carries the drop.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 7 on Postgres, Vitest, a hand-written service worker (`public/sw.js`), GitHub Actions cron.

**Spec:** `docs/specs/2026-12-21-third-round-of-cuts.md`. Precedent: `docs/superpowers/plans/2026-12-19-second-round-of-cuts.md`, ADR 0085, ADR 0087.

## Global Constraints

- **Branch.** `chore/cut-digest` (from `main`). Never commit to `main`, never push, never merge, never deploy.
- **Production is off limits.** Never run `npm run db:seed*`, `feedback:*`, `usage:report`, or any script that imports `scripts/load-env.ts`: it forces `.env.production.local` over the shell's environment. Every `prisma` CLI command is prefixed with `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip DIRECT_URL=postgresql://trip:trip@localhost:5432/trip`. Never run `prisma migrate dev` or `prisma db push`.
- **You are not a session.** Do not run the session-start steps in `CLAUDE.md`. Do not stash, checkout another branch, reset or amend. Commit only the paths your task changed.
- **Read `node_modules/next/dist/docs/` before touching a route, layout or page convention.** This Next.js differs from older versions.
- **The file lists are an inventory, not a guarantee.** They came from a search on 2026-12-21. If the code disagrees with the plan, the code is right: do what the spec needs and say so in your report.
- **`tsc` stays green after every task.** Where something a later task owns still needs a value, leave that code alone for that task. Do not make a parameter optional as a stepping stone.
- **Delete, do not hide.** No feature flag, no dead parameter, no `_unused` name, no "removed" comment.
- **Tests.** Before deleting a test file or case, read its name. Delete it only if it is about the removed thing. A case about something that stays is kept. Say in the report which cases you kept and where.
- **Behaviour of everything else is unchanged.** If a deletion would change what any remaining screen, action or MCP tool does, stop and report it.
- **No migration on this branch.** `schema.prisma` loses models and fields; the database keeps them. After a schema edit run `npx prisma generate` and `npx prisma validate` (with the local URLs).
- **Similar names that stay.** React's error `digest` on every `error.tsx`, `crypto` `.digest()`, `prisma/digest-and-alarms-migration.test.ts` (it tests a migration that stays), Reminders, Alarms and the Calendar feed, Waiting on you in the app, `lib/cron-auth.ts` and `CRON_SECRET`, the VAPID keys, `lastSeenAt` and `label` on a Device, `deviceTimeZone()` in `lib/tz.ts`, `revealSurprisesPlannedBy`.
- **Words.** In user-visible copy the thing an Admin's Device receives is "push" ("a push", "push"). Never "digest", "notification", "alert" or "reminder" for it. "Reminder" means a Traveller's dated note only.
- **Code style:** no new comments, no docstrings, no defensive checks, no clean-up outside the task.
- **Per-task verification:** `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and builds run once, in Task 9.
- **Commits:** one per task, message `chore(cuts): …` unless the task says otherwise. No `Resolves-Feedback` trailer.

## Review Focus

1. **A Surprise that was due while nothing swept.** After the cut the reveal runs once a day at 03:17 UTC. A Surprise that ended yesterday must be revealed by the next run, and a reveal that throws must not stop the Trip purge (Task 1 pins both).
2. **A Traveller who is not an Admin and whose browser still holds a push subscription** opens the app after the cut. Nothing may throw, nothing may be created for them, and they must not see a Device or a prompt (Task 6 pins: the server refuses, and the layout does not mount the sync).
3. **An old service worker** still installed on a phone posts a rotated subscription with a `timezone` field. The route must accept the body and ignore the field, and for a non-Admin answer without a 500 (Tasks 5 and 6 pin it).
4. **An Admin with a Device enabled before the cut** must keep receiving Admin pushes with no action: the row, the keys and the send path are untouched (Task 4 pins the renamed payload builder gives the same payload; Task 6 pins `notifyAdmins` still selects their rows).
5. **A Trip's Settings and Account at every width** after a card is removed: no empty grid row or orphaned heading where the Digest card sat (Task 2 pins the slot order; Task 8 screenshots it).

---

### Task 1: The Surprise reveal moves to the purge job

**Files:**
- Modify: `app/api/cron/purge-trips/route.ts`
- Test: `app/api/cron/purge-trips/route.test.ts` (create if absent, following `app/api/cron/digest/route.test.ts`'s mocking of `@/lib/cron-auth`)
- Modify (comments naming the caller): `lib/surprise-sweep.ts:3,51,73`, `.github/workflows/purge-trips-cron.yml:7`

**Interfaces:**
- Consumes: `revealDueSurprises({ now: Date }): Promise<{ revealed: number; failed: number }>` from `@/lib/surprise-sweep` (unchanged).
- Produces: `GET /api/cron/purge-trips` responds `{ purged, usagePurged, shareVisitsPurged, surprisesRevealed, surprisesFailed }`.

- [ ] **Step 1: Write the failing tests** in the purge route's test file:
  - "reveals due Surprises on every authorised run": `revealDueSurprises` called once with `{ now: expect.any(Date) }`; response JSON has `surprisesRevealed: 2, surprisesFailed: 0` when the mock resolves `{ revealed: 2, failed: 0 }`.
  - "a reveal that throws does not stop the purge": mock rejects; `purgeExpiredDeletedTrips` still called; status 200; `reportError` called with `{ route: "/api/cron/purge-trips", source: "server" }`; `surprisesRevealed: 0`.
  - "a purge that throws still ran the reveal first": `purgeExpiredDeletedTrips` rejects; `revealDueSurprises` was called; status 500.
  - "an unauthorised call reveals nothing": 401 and `revealDueSurprises` not called.
- [ ] **Step 2: Run** `npx vitest run app/api/cron/purge-trips/route.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Call `revealDueSurprises({ now: new Date() })` after the auth check and before the purge `try`, in its own `try/catch` that reports and carries on, exactly as `app/api/cron/digest/route.ts:86-96` does today. Do not touch the Digest route in this task.
- [ ] **Step 4: Run** the test file. Expected: PASS. Then the per-task verification.
- [ ] **Step 5: Commit** `fix(surprise): the reveal sweep rides the daily purge job`.

### Task 2: The Digest's screens and actions go

**Files:**
- Delete: `server/actions/digest.ts`, `server/actions/cron-health.ts`, `components/trip/settings/digest-panel.tsx`, `components/account/trip-digests-panel.tsx`, `components/account/dispatcher-health.tsx`, and each one's test file.
- Modify: `app/(app)/account/page.tsx` (imports 8, 9, 14, 15; the `Promise.all` at 37-49; `<DispatcherHealth>` 122-130; the "Which trips send you a digest" card 143-151; doc comment 25-32) and `page.test.tsx`.
- Modify: `app/(app)/trips/[tripId]/settings/page.tsx` (imports 10, 23; `digestSettings` 119-124; the Digest card 256-265; doc comment 43, 50; `SETTINGS_GRID_CLASS` at 56) and `page.test.tsx`.
- Modify: `app/(app)/trips/[tripId]/more/page.tsx:32` and `more/page.test.tsx:117`.
- Modify: `lib/revalidate.ts:44` and `lib/revalidate.test.ts:71` (the `"digest"` pseudo-table and its page read, together).
- Modify: `lib/server-action-exports.test.ts` (remove ALLOWLIST keys `"digest.ts"` and `"cron-health.ts"`).
- Modify: `lib/help-guide.ts:132,180,388`, `lib/help-guide.test.ts:98`, `components/trip/help-guide.tsx:1262-1274,1643-1646`, `components/trips/install-nudge.tsx:96`.

**Interfaces:**
- Consumes: nothing.
- Produces: no module exports `getDigestSettings`, `setDigestEnabled`, `sendTestDigest`, `listDigestSettingsForUser` or `getDispatcherHealth`. `lib/digest*.ts`, `lib/cron-health.ts` and the cron route still exist (Task 3).

- [ ] **Step 1: Change the tests first.**
  - `settings/page.test.tsx`: delete the "SettingsPage Digest card" describe; the slot and card-order assertions list the cards that remain, in their existing order, with no "Digest". Add: `expect(screen.queryByText(/digest/i)).toBeNull()`.
  - `account/page.test.tsx`: delete the dispatcher and digest-switch cases and the `cronHeartbeat` mock; the right-column assertion expects Devices alone. Add: `expect(screen.queryByText(/digest/i)).toBeNull()` for an Admin render.
  - `more/page.test.tsx:117`: the Settings description is exactly `Travellers, sharing and details`.
  - `lib/help-guide.test.ts:98`: the home-screen blurb no longer contains "Digest".
- [ ] **Step 2: Run** those four test files. Expected: FAIL.
- [ ] **Step 3: Delete the five source files and their tests; edit the pages.**
  - Settings grid: the Digest card's row closes up. If the right-hand slot spanned rows 2-4 for "Offline + Digest + More", it now spans the rows that remain and `grid-rows-[repeat(4,auto)]` becomes the matching count. No empty row.
  - Account: the Devices card stays where it is for now (Task 6 gates it).
- [ ] **Step 4: Copy.** Exact strings:
  - `more/page.tsx:32`: `Travellers, sharing and details`
  - `install-nudge.tsx:96`: `It opens like an app and keeps your trips with you offline.`
  - `lib/help-guide.ts:132` account blurb: drop the clause about which trips send a digest. `:180` home-screen blurb: drop the clause about the iPhone needing it for the Digest. `:388`: remove the `"Which trips send you a digest"` entry from `GUIDE_UI_STRINGS`.
  - `components/trip/help-guide.tsx`: remove the sentences at 1262-1274 about Devices receiving digests and "Which trips send you a digest", and at 1643-1646 "the only way the Digest can reach you". Help says nothing about Devices or push: a Traveller has neither. Do not add a replacement sentence.
- [ ] **Step 5: Run** `grep -rn -i "digest" app/\(app\)/account app/\(app\)/trips/\[tripId\]/settings app/\(app\)/trips/\[tripId\]/more components/trip/help-guide.tsx components/trips/install-nudge.tsx lib/help-guide.ts lib/revalidate.ts`. Expected: no hits. Then the per-task verification, plus `npx vitest run scripts/design-drift.baseline.test.ts` (it is not picked up by `vitest related`; if a count fell because a class was removed, lower the baseline to the new count and say so).
- [ ] **Step 6: Commit** `chore(cuts): the Digest's switch, test send and dispatcher line are gone`.

### Task 3: The Digest's engine goes

**Files:**
- Delete: `app/api/cron/digest/route.ts`, `lib/digest.ts`, `lib/digest-dispatch.ts`, `lib/digest-schedule.ts`, `lib/cron-health.ts`, each one's test file, and `.github/workflows/digest-cron.yml`.
- Modify: `eslint.config.mjs:130` (remove `"lib/digest-dispatch.ts"` from `SURPRISE_VISIBILITY_READERS`).
- Modify: `lib/waiting-on-me.ts` (remove the `includeToday` option, lines 13, 17, 24) and `lib/waiting-on-me.test.ts` (remove the cases that pass it: 16, 24, 34 — keep every case that does not).
- Modify: `lib/mcp/tools/lists-write.ts:135,163`, `lib/mcp/tools/reads.ts:282`, `lib/mcp/server.ts:36`.
- Modify (comments): `.github/workflows/db-backup.yml:9-11,22`, `.env.example:87`, `lib/surprise-visibility.ts:3,300`, `lib/validations/reminder.ts:25`, `components/trip/reminders-card.tsx:311`, `test/helpers/copy-scan.ts:29`, `scripts/preview-trip.ts:791`, `lib/admin-notify.ts:149`.

**Interfaces:**
- Consumes: Task 1 (the reveal no longer depends on the deleted route), Task 2 (no importer of these files is left).
- Produces: `loadWaitingOnMe(tripId: string, userId: string)` takes no options argument. `lib/push.ts` is untouched (Task 4).

- [ ] **Step 1: Confirm nothing imports what is about to go.** Run `grep -rn -E "from \"@/lib/(digest|digest-dispatch|digest-schedule|cron-health)\"" app components lib server scripts test`. Expected: hits only inside the files being deleted.
- [ ] **Step 2: Delete** the files and their tests. Keep `prisma/digest-and-alarms-migration.test.ts`. `lib/cron-auth.test.ts` and `lib/error-sink.test.ts` use the string `/api/cron/digest` as a fixture URL: change it to `/api/cron/purge-trips` in both.
- [ ] **Step 3: Remove `includeToday`.** Today is never a day to catch up; the two route callers already rely on that.
- [ ] **Step 4: MCP copy** (shown to Claude, so it must be true):
  - `lists-write.ts:135`: a Reminder shows in Next steps on Home the day before its date and on the date. Remove "hear in the evening-before Digest" and "the Digest reads out the title alone".
  - `lists-write.ts:163`: remove "is not read out in the Digest".
  - `reads.ts:282`: `off Home, for both Travellers`.
  - `server.ts:36`: `A Reminder is a dated note shown on Home the day before its date and on the date.`
- [ ] **Step 5: Comments.** Reword each listed comment so it no longer names a Digest, a digest cron, or `/api/cron/reminders`. `db-backup.yml`: the backup's time is described on its own, not relative to a job that no longer exists.
- [ ] **Step 6: Run** `grep -rn -i "digest" app components lib server scripts test public .github eslint.config.mjs .env.example | grep -v -i -E "error|\.digest\(|createHash|digest-and-alarms|digest\?:|\bdigest:|release-notes|lib/push|admin-notify\.ts:(2|125)|devices|device-sync|push-subscribe|server/actions/push|api/push|public/sw|privacy"`. Expected: no hits (what the filter excludes is React's error digest, hashing, the kept migration test, one historical Release note, and files Tasks 4-6 own). Then the per-task verification, plus `npx vitest run eslint.config.test.ts lib/server-action-exports.test.ts`.
- [ ] **Step 7: Commit** `chore(cuts): the Digest's dispatcher, schedule and cron are gone`.

### Task 4: The push payload is named for what it is

**Files:**
- Modify: `lib/push.ts:43-55` and its comments (50-51, 84, 90), `lib/push.test.ts:39-60`, `lib/admin-notify.ts:2,125`, `lib/admin-notify.test.ts:6-7`.

**Interfaces:**
- Produces: `buildPushPayload(options: PushPayloadOptions): string` replacing `buildDigestPayload(options: DigestPayloadOptions)`; same fields, same output.

- [ ] **Step 1: Rename in the test** (`describe("buildPushPayload")`), and add: "gives the same payload an Admin push has always had": `JSON.parse(buildPushPayload({ title: "T", body: "B", url: "/admin" }))` equals whatever `buildDigestPayload` returns for those arguments today (read the current test for the exact shape and assert it literally).
- [ ] **Step 2: Run** `npx vitest run lib/push.test.ts`. Expected: FAIL.
- [ ] **Step 3: Rename** the function and type; update the two call sites and every comment in these four files that says "Digest".
- [ ] **Step 4: Run** `npx vitest run lib/push.test.ts lib/admin-notify.test.ts`. Expected: PASS. Then the per-task verification.
- [ ] **Step 5: Commit** `chore(cuts): the push payload builder loses the Digest's name`.

### Task 5: A Device stops reporting its timezone, and the schema forgets the Digest

**Files:**
- Modify: `prisma/schema.prisma` — remove `model DigestPreference` (1355-1372), `model DigestDispatch` (1374-1392), `model CronHeartbeat` (1393-1405), `User.digestPreferences` and `User.digestDispatches` (92-93), `Trip.digestPreferences` and `Trip.digestDispatches` (527-528), `PushSubscription.timezone` (1094); reword the Reminder comments (990-1004, 1014) and the `UsageSwitch` comment (1517) so none names a Digest or `CronHeartbeat`.
- Modify: `server/actions/push.ts` (25-42, 56, 89, 95, 147, 219, 255, 262 and comments) and `push.test.ts`.
- Modify: `server/actions/devices.ts` (24, 34, 105, 113, 117-126, 179) and `devices.test.ts`.
- Modify: `components/account/push-subscribe.ts` (3, 51-60) and `push-subscribe.test.ts`.
- Modify: `components/account/device-sync.tsx` (23, 55-60, 82, 85) and `device-sync.test.tsx`.
- Modify: `components/account/devices-panel.tsx` (222, 255-265) and `devices-panel.test.tsx` (50, 84, 367).
- Modify: `public/sw.js:991-1003` and `public/sw.test.ts:276-296`.
- Modify: `app/api/push/route.ts:13,19`.
- Modify: `app/privacy/page.tsx:125-133,222-225` and `app/privacy/page.test.tsx:118-123`.
- Modify: `lib/tz.ts:462` and `lib/devices.ts:13` (comments).
- Modify: `docs/restore-runbook.md` (remove `DigestPreference` and `DigestDispatch` from the table order and renumber; add one paragraph, in the style of the ones already there, saying a dump taken before this cut holds `DigestPreference`, `DigestDispatch`, `CronHeartbeat` and `PushSubscription.timezone`, which are not restored).

**Interfaces:**
- Consumes: Tasks 2 and 3 (no reader of these models is left).
- Produces: `subscribeToPush`, `healRotatedSubscription` and `reconcileDevice` take no `timezone`; `DeviceSummary` has no `timezone`. `reconcileDevice` still updates `lastSeenAt` when it is older than 6 hours and still self-heals (Task 6 gates who may).

- [ ] **Step 1: Change the tests first.**
  - `server/actions/push.test.ts`, `devices.test.ts`: remove the timezone cases ("writes when the timezone has moved" and the like); in every remaining case no `timezone` key is passed or asserted. Keep every `lastSeenAt` and self-heal case.
  - `device-sync.test.tsx`: delete the zone-change resend cases (120-166) and the "reports the zone" assertions; keep "re-reports after 6 hours on visibilitychange".
  - `public/sw.test.ts`: the heal body is exactly the subscription's endpoint and keys (and whatever else it sends today other than `timezone`); assert `timezone` is absent.
  - Add to the `/api/push` route's test (create beside the route if absent): "an old service worker's body with a timezone is accepted and the field ignored": POST with `timezone: "Europe/Rome"` returns the same status as without it, and `healRotatedSubscription` is called without a `timezone` key.
  - `devices-panel.test.tsx`: the row no longer shows a timezone; assert `screen.queryByText("Australia/Brisbane")` is null and `queryByText(/timezone/i)` is null.
  - `app/privacy/page.test.tsx:118-123`: replace the timezone assertion with `expect(screen.queryByText(/timezone that Device last reported/i)).toBeNull()`.
- [ ] **Step 2: Run** those test files. Expected: FAIL.
- [ ] **Step 3: Edit the schema**, then `npx prisma generate` and `npx prisma validate` with the local URLs. Let `npx tsc --noEmit` list what breaks and fix each: the timezone plumbing goes; nothing else changes.
- [ ] **Step 4: `app/api/push/route.ts`.** The zod schema keeps accepting unknown keys (do not make it strict) and no longer names `timezone`.
- [ ] **Step 5: `devices-panel.tsx`.** The row's sub-line no longer shows a timezone or "Timezone unknown"; the "This device recorded no timezone…" warning (255-265) goes. Leave the other copy for Task 6.
- [ ] **Step 6: Privacy page.** 125-133 becomes one sentence: if an Admin enables push on a Device, TEEPEE stores that browser's push address and when it was last seen. 222-225: "deliver the Digest and other push notifications" becomes "deliver push to an Admin's Devices". Keep the page's existing voice and element structure.
- [ ] **Step 7: Run** the test files. Expected: PASS. Then the per-task verification, plus `npx vitest run prisma/`.
- [ ] **Step 8: Commit** `chore(cuts): the schema forgets the Digest and a Device's timezone; the rows stay`.

### Task 6: Only an Admin can enable a Device

**Files:**
- Modify: `server/actions/push.ts` (`subscribeToPush`, `healRotatedSubscription`), `server/actions/devices.ts` (`reconcileDevice`, `listDevices`), and their tests.
- Modify: `app/api/push/route.ts` and its test.
- Modify: `app/(app)/layout.tsx:147` (mount `<DeviceSync>` only when `isAdmin`, which exists at :85) and its test if one renders it.
- Modify: `app/(app)/account/page.tsx:117-131` (the Devices card renders only when `isAdmin`, line 74; `listDevices` is not called otherwise) and `page.test.tsx`.
- Modify: `components/account/devices-panel.tsx` copy (178, 303, 310, 315, 333, 336, 355) and `devices-panel.test.tsx:138`.

**Interfaces:**
- Consumes: `isAdminEmail(email)` from `@/lib/admin`; Task 5's timezone-free signatures.
- Produces: for a signed-in user who is not an Admin, `subscribeToPush` and `healRotatedSubscription` return `{ success: false, error: "not-allowed" }` (use the failure shape those actions already return; add `"not-allowed"` to its error union) and write nothing; `reconcileDevice` returns the result it already returns for "no row and nothing to heal" and writes nothing; `listDevices` returns `[]`. `unsubscribeFromPush` and `removeDeviceById` are unchanged for everyone, so a Traveller's own browser can still let go of a subscription.

- [ ] **Step 1: Write the failing tests.**
  - `push.test.ts`: "a Traveller who is not an Admin cannot enable a Device": `subscribeToPush` returns `{ success: false, error: "not-allowed" }` and `pushSubscription.upsert`/`create` is not called. Same for `healRotatedSubscription`. "an Admin still can": existing success case with an Admin email.
  - `devices.test.ts`: "does not self-heal a Device for a Traveller who is not an Admin": no `create`, no `update`. "lists nothing for a Traveller who is not an Admin". "an Admin's Device still reports it was seen".
  - `/api/push` route test: "a rotated subscription from a Traveller who is not an Admin is answered 403 and stores nothing": status 403, JSON `{ error: "not-allowed" }`, never 500.
  - `account/page.test.tsx`: "a Traveller who is not an Admin sees no Devices card": `queryByText(/device/i)` is null and `listDevices` not called. "an Admin sees it".
  - Layout: "DeviceSync is not mounted for a Traveller who is not an Admin" (in the layout's existing test file; if the layout has none, put the admin check in a small `AdminDeviceSync` server component beside `device-sync.tsx` and test that).
  - `lib/admin-notify.test.ts`: "an Admin's existing Devices are still the recipients": with one Admin user holding two `PushSubscription` rows and one non-Admin holding one, `sendPush` is called twice, both for the Admin's rows.
  - `devices-panel.test.tsx:138`: rename to "says so when the device has blocked push"; assertion unchanged.
- [ ] **Step 2: Run** those files. Expected: FAIL.
- [ ] **Step 3: Implement the gate** with `isAdminEmail(user.email)` after `requireUser()` in the four actions. Do not use `requireAdmin`: it calls `notFound()`, which the route would turn into a 500.
- [ ] **Step 4: Copy in `devices-panel.tsx`.** Exact strings (keep whatever follows the ellipsis today, changing only the word):
  - 178: `Removed. If that device still has permission, it comes back next time it opens. Remove it there to stop it.`
  - 303: `iPhone only sends a push to an installed app…`
  - 310: `This device has blocked push…`
  - 315: `This browser can't receive a push.`
  - 333: `Push unavailable`
  - 336: `Push isn't set up yet…`
  - 355: `Couldn't enable push on this device…`
- [ ] **Step 5: Run** the test files. Expected: PASS. Then `grep -rn -i "digest" app components lib server public | grep -v -i -E "error|\.digest\(|createHash|digest\?:|\bdigest:|release-notes"`. Expected: no hits. Then the per-task verification.
- [ ] **Step 6: Commit** `feat(devices): only an Admin can enable a Device`.

### Task 7: The small things

**Files:**
- Modify: `lib/weather/scene-math.ts:30-32`, `components/weather/WeatherCard.test.tsx:79-86`.
- Delete: `components/plan/plan-add-sheet.tsx` and its test. Modify: `app/(app)/trips/[tripId]/plan/page.tsx:37,43,369` and its test. Create: `components/plan/plan-add-stop-button.tsx` and `plan-add-stop-button.test.tsx`.
- Modify: `app/api/mcp/route.ts:24`.

**Interfaces:**
- Produces: `PlanAddStopButton()` — a client component that reads `actions.addStop` from `usePlanBody()` and calls it on click.

- [ ] **Step 1: Write the failing tests.**
  - `WeatherCard.test.tsx`: the night cap becomes `toBeLessThanOrEqual(24)`. The existing "far snow and stars reach across the widest card" test then exercises the new width through `CARD_WIDTHS.widest`. Add `expect(CARD_WIDTHS).toEqual({ narrowest: 288, widest: 863 })`.
  - `plan-add-stop-button.test.tsx`: "adds a Stop on the first tap": render inside the same provider the old sheet's test used; `getByRole("button", { name: "Add a stop" })`; one click calls `actions.addStop` once; `queryByRole("dialog")` is null; `queryByText("Add to the plan")` is null.
- [ ] **Step 2: Run** both. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `CARD_WIDTHS = { narrowest: 288, widest: 863 }`; the comment above it gives the arithmetic that produces 863 from the Day view's layout between 768 and 1023px (work it out from `components/trip/day/day-slot.tsx` and the page padding; if the true widest card is not 863, use the true number in both the constant and the test and say so).
  - `PlanAddStopButton`: the same round button the sheet's trigger was (same classes, same `Plus` icon), `aria-label="Add a stop"`. `plan/page.tsx:369` passes `<PlanAddStopButton />` as `mobileAction`.
  - `maxDuration`: `60` in `app/api/mcp/route.ts`, `30` in `plan/page.tsx`. Both stay literals.
- [ ] **Step 4: Run** the tests. Expected: PASS. Then the per-task verification, plus `npx vitest run scripts/design-drift.baseline.test.ts`.
- [ ] **Step 5: Commit** `fix: stars reach the edge of a wide Weather card; Plan's + adds a Stop; shorter time limits`.

### Task 8: Words and records

**Files:**
- Modify: `CONTEXT.md` (43, 47, 122, 265, 326, 334, 337-339, 362, 370, 378, 402, 480) and `.ds-handoff/vocabulary/CONTEXT.md` (47, 254, 282).
- Create: `docs/adr/0088-teepee-sends-a-traveller-nothing-push-is-for-admins.md`.
- Modify (Status line only): `docs/adr/0047-*.md`, `0048-*.md`, `0050-*.md`, `0053-*.md`, `0054-*.md`, `0072-*.md`.
- Modify: `docs/DEPLOY.md` (line 5; §4h 526, 531; §5 1098-1177; 1021-1022), `README.md` (15, 122, 128, 154, 164), `docs/HANDOFF.md` (25, 242-331, 376), `docs/open.md` (56, 71, 72, 99), `docs/cloudflare-migration.md:103`.
- Modify: `lib/release-notes.ts` (new note at the top).

**Interfaces:** none. Docs and one data entry.

- [ ] **Step 1: `CONTEXT.md`.** It is a glossary: no implementation detail.
  - Remove the **Digest** entry whole.
  - **Device**: one browser, on one machine, that an **Admin** has granted permission to receive push. Belongs to the person. Keep "unseen since" and why a Device is never quietly dropped. Remove the timezone sentences. _Avoid_ keeps its list.
  - **Reminder**: a dated note; shows in **Next steps** on **Home** on the day before its date and on the date, and on Checklists and on the thing it is about. It is never sent anywhere. Keep "a date and never a time" and why. Remove every "read out".
  - **Alarm**: remove "Anything TEEPEE itself sends arrives in the Digest instead"; say TEEPEE sends a Traveller nothing.
  - **Waiting on you**: "It is shown, never sent." Remove the Digest sentence.
  - **Due date**: remove "carried in the Digest…"; it shows where it shows in the app today.
  - **Surprise**: remove "including the Digest". The automatic reveal the day after stays.
  - **Account**: remove "the list of which Trips send this Traveller a Digest"; Devices are an Admin's.
  - **Admin queue**, **Release note**, **Changeover day**, **Gap day**: remove the comparison to the Digest and the Digest's sense of "travel day".
  - Mirror the same edits in `.ds-handoff/vocabulary/CONTEXT.md`.
- [ ] **Step 2: ADR 0088**, in ADR 0087's format (`# 0088. …`, `## Status`, `## Context`, `## Decision`, `## Consequences`). Status: `Accepted (2026-12-21). Continues ADR 0085. Decided with Cam (docs/specs/2026-12-21-third-round-of-cuts.md). Supersedes ADR 0050 and ADR 0054 whole, and the Digest decisions of ADR 0047 (its Alarm decisions stand). Narrows ADR 0048 and ADR 0053: a Device is an Admin's.` Content, from the spec: why (the nightly push became a nag once Waiting on you joined it; it fails ADR 0085's test until a Swift app can send it; cheap to rebuild there); what stays (push for Admins, Alarms, Reminders in-app); the Surprise reveal's move to the daily purge job and that ADR 0072's promise holds; the schema forgets and a held branch drops; accepted losses (no outward voice for a Reminder or a Due date, no cover for an Alarm, an Admin's "last seen" for a Traveller comes from sign-ins only, no button to test push).
- [ ] **Step 3: Older ADRs.** Append to each Status line only: 0050 and 0054 `Superseded by ADR 0088 (2026-12-21).`; 0047 `Its Digest decisions are superseded by ADR 0088 (2026-12-21); its Alarm decisions stand.`; 0048 and 0053 `Narrowed by ADR 0088 (2026-12-21): only an Admin has Devices.`; 0072 `The reveal sweep runs in the daily purge job since ADR 0088.` Do not rewrite their bodies.
- [ ] **Step 4: DEPLOY, README, HANDOFF, open, cloudflare-migration.** Remove what describes running, scheduling or checking the Digest. DEPLOY §5 becomes the purge-trips cron alone (it also sweeps Surprises). Keep `CRON_SECRET`, `APP_URL` and VAPID set-up, described for what uses them now. DEPLOY 1021-1022 becomes: `ANTHROPIC_API_KEY` can be removed from the Vercel project; `AI_MODEL`, `REVIEW_MODEL_STANDARD` and `REVIEW_MODEL_DEEP` were never set there. Historical migration notes (§4b) stay as history.
- [ ] **Step 5: Release note** at the top of `RELEASE_NOTES`: `publishedAt: "2026-12-21T12:00:00Z"` (the orchestrator re-dates it at merge), `text: "The Digest is gone: TEEPEE no longer sends anything to your phone. Reminders, payments due and what's waiting on you are on Home."`
- [ ] **Step 6: Run** `grep -n -i "digest" CONTEXT.md README.md docs/DEPLOY.md docs/HANDOFF.md docs/open.md docs/cloudflare-migration.md .ds-handoff/vocabulary/CONTEXT.md`. Expected: hits only in DEPLOY's historical migration sections. Then `npx vitest run lib/release-notes.test.ts` and any test that reads `CONTEXT.md` (`grep -rln "CONTEXT.md" --include="*.test.ts" lib scripts test`).
- [ ] **Step 7: Commit** `docs(cuts): ADR 0088, glossary, deploy notes and a Release note without the Digest`.

### Task 9: The gate (orchestrator)

- [ ] **Step 1:** Whole-branch review of `main..chore/cut-digest` against the spec and Review Focus; one fix wave; a scoped re-review of the fixes.
- [ ] **Step 2:** `TZ=UTC npx vitest run -c .vitest.gates.config.ts`. Expected: all pass. If `scripts/design-drift.baseline.test.ts` fails because a count fell, lower the baseline.
- [ ] **Step 3:** Move `.next/dev` aside if present, then `npm run build:local`. Expected: exit 0.
- [ ] **Step 4:** `npm run test:integration`. Expected: all pass.
- [ ] **Step 5:** Screenshots on `next dev -p 3100` with local database URLs and the Maps and Nominatim keys blank: Account as an Admin and as a Traveller who is not one, a Trip's Settings (phone and wide), the phone Plan header, a night Weather card on an 800px-wide Day view, and a Day view with a drive Flag showing "This is fine" and "Set arrival". Show Cam before merging.
- [ ] **Step 6:** Cut `chore/cut-digest-drop-columns` from the finished branch: one migration `prisma/migrations/<next timestamp>_drop_digest/migration.sql` dropping `DigestDispatch`, `DigestPreference`, `CronHeartbeat` and `PushSubscription.timezone` with `IF EXISTS`. Prove it on a throwaway local database. Hold it: never merge without a fresh yes from Cam.
