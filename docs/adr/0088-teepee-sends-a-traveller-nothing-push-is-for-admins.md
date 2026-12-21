# 0088. TEEPEE sends a Traveller nothing: push is for Admins

## Status
Accepted (2026-12-21). Continues ADR 0085. Decided with Cam (`docs/specs/2026-12-21-third-round-of-cuts.md`). Supersedes ADR 0050 and ADR 0054 whole, and the Digest decisions of ADR 0047 (its Alarm decisions stand). Narrows ADR 0048 and ADR 0053: a Device is an Admin's.

## Context

ADR 0085 set the test for keeping a feature: is it worth building twice and keeping in step, once on the site and once in the Swift app. This is the third round judged by it.

The Digest was the once-a-day push to a Traveller: payments due, Checklist items, tomorrow's Reminders and tomorrow's plan, with a second early-morning push on a travel day as cover for an Alarm. It needed a per-Trip switch, a Device that reported its timezone, a dispatcher run at eleven fixed hours, a ledger of what had been sent and a line in Account saying when the dispatcher last ran.

Once Waiting on you joined it, the nightly push had become a nag. It also fails ADR 0085's test until there is a Swift app to send it from: a web push cannot be reused there, and one outward voice for two people is cheap to rebuild once that app exists.

## Decision

1. **The Digest goes whole.** The evening Digest, the early-morning one, the test Digest, the switch in a Trip's Settings and in Account, the dispatcher-health line in Account, the scheduled job and the route it called are removed. TEEPEE sends a Traveller nothing.
2. **Push stays, for Admins only.** Error reports, access requests and Feedback notes at Needs review still reach an Admin's Devices. Only an Admin can enable a Device, and the server refuses anyone else. A Traveller who is not an Admin sees no Device or push settings and is never asked for the permission. Devices that Travellers who are not Admins enabled earlier stay in the database, unused.
3. **Alarms and Reminders stay, in the app.** An Alarm is still fired by the Traveller's calendar app, and TEEPEE no longer sends a morning push as a backstop. A Reminder is a dated note that shows in Next steps on the day before its date and on the date, and on Checklists and on the thing it is about. Waiting on you and a Due date are shown, never sent.
4. **A Device stops reporting its timezone.** Only the Digest's schedule read it. A Device still reports that it was seen, because that is how an Admin learns a Device has gone quiet.
5. **The Surprise reveal moves to the daily purge job.** The sweep that reveals a Surprise the day after it is over ran inside the Digest's job. It now runs in the purge-trips job, once a day instead of eleven times. A Surprise that ended yesterday is revealed by the next run, and a reveal that fails does not stop the Trip purge. ADR 0072's promise holds: a Surprise still reveals itself once it is over, and nothing about what a Surprise is changes.
6. **The schema forgets, the database keeps.** `schema.prisma` no longer declares `DigestPreference`, `DigestDispatch`, `CronHeartbeat` or `PushSubscription.timezone`. The tables and the column stay, with every row. A held branch holds the migration that drops them. It merges only after `main` has been live a few quiet days, beta and every preview run the new code, and Cam gives a fresh yes.

## Consequences

- A Reminder and a Due date have no outward voice. Someone who does not open TEEPEE is not told.
- An Alarm has no cover. If the calendar app does not fire it, nothing else does.
- Once a Traveller's Device stops reporting, an Admin sees that Traveller's "last seen" from sign-ins only.
- There is no button to test push. The test Digest was the only one that proved a push reaches a Device, and nothing replaces it in this round.
- `CRON_SECRET`, `APP_URL` and the VAPID keys are all still needed: the purge job uses the first two and Admin push uses the third.
- The old Digest decisions stay readable in ADR 0047, 0050 and 0054, whose Status lines now point here.

## Alternatives

- **Keep the Digest with the waiting line alone.** Rejected. It was the question that led to this round, and the answer was to get rid of the Digest.
- **Keep push for every Traveller but switch the Digest off.** Rejected. A Device with nothing to receive is a permission prompt and a settings panel for no one, and it would still have to be built into the Swift app.
- **Switch the Digest off and keep the code.** Rejected, for the reasons given in ADR 0085.
