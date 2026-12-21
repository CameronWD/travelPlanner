# The third round of cuts: the Digest goes

Agreed with Cam on 2026-12-21. No Feedback note is behind this. It began as
clearing what was waiting on Cam after the second round
(`docs/specs/2026-12-19-second-round-of-cuts.md`), and grew when the question
"may the evening Digest go out with the waiting line alone?" was answered
with "get rid of the Digest".

## What changes

1. **The Digest goes whole.** The evening Digest, the early-morning one on a
   travel day, the one-off test Digest, the switch for it in a Trip's
   Settings and in Account, the line in Account that says when the
   dispatcher last ran, the scheduled job that triggered it and the route it
   called. TEEPEE sends a Traveller nothing: what the Digest carried is seen
   by opening the app.
2. **Push stays, for Admins only.** Error reports, access requests and
   Feedback notes at Needs review still reach an Admin's Devices. Only an
   Admin can enable a Device; a Traveller who is not an Admin sees no Device
   or push settings anywhere and is never asked for the permission. Devices
   already enabled by Travellers who are not Admins stay in the database,
   unused.
3. **A Device no longer reports its timezone.** Only the Digest's schedule
   read it. A Device still reports that it was seen, because that is how an
   Admin learns a Device has gone quiet.
4. **Waiting on you is in-app only.** The dot, the counts and "N days to
   catch up" are unchanged. Nothing reaches out about it.
5. **A Reminder is an in-app dated note.** It shows in Next steps on Home on
   the day before its date and on the date, and on Checklists and on the
   thing it is about, exactly as now. It is no longer read out anywhere.
6. **An Alarm has no cover.** The calendar app fires it or it does not;
   TEEPEE no longer sends a morning push as a backstop.
7. **The schema forgets, the database keeps.** The Prisma schema loses the
   Digest's tables and the Device's timezone column; no migration drops
   them. A drop branch is cut and held, under the same rule as the earlier
   ones: only after `main` has been live a few quiet days, beta and every
   preview run the new code, and Cam gives a fresh yes.

8. **Surprises still reveal themselves.** The sweep that reveals a Surprise
   the day after it is over ran inside the Digest's scheduled job. It moves
   to the daily purge job, so it runs once a day instead of eleven times.
   Nothing about what a Surprise is changes.
9. **An Admin sees a Traveller's "last seen" from sign-ins only**, once that
   Traveller's Device stops reporting. Accepted.

## The small things that ride along

10. **Weather scene.** Stars and far snow reach the right edge at every Day
   view width: the scatter is sized for an 863px card instead of 719px. The
   night scene's animation cap rises from 20 to 24. Phones look as they do
   now.
11. **Plan, on a phone.** The + button adds a Stop directly. The one-row "Add
   to the plan" sheet goes. The button is labelled "Add a stop".
12. **Time limits.** `maxDuration` falls from 300 to 60 on the Claude
    connection's route and from 60 to 30 on the Plan page. Both were sized
    for Reviews and Booking import.
13. **Drive Flag on the Day view.** "This is fine" and "Set arrival" are
    screenshotted and shown to Cam. Nothing changes unless he objects to
    where they sit.

## After it is live

14. `ANTHROPIC_API_KEY` is removed from Vercel (Production, Preview and
    Development) and from `.env.local`. `AI_MODEL`, `REVIEW_MODEL_STANDARD`
    and `REVIEW_MODEL_DEEP` were never set in Vercel. DEPLOY.md is corrected
    to say so. Revoking the key itself in the Anthropic console is Cam's.

## Words

- **Digest** leaves the glossary. So does the Digest's "travel day".
- **Device** is rewritten: a browser an Admin has let TEEPEE push to.
- **Reminder**, **Alarm**, **Waiting on you**, **Due date** and anything else
  that says "the Digest" are rewritten around what is left: the app itself.
- "TEEPEE sends a Traveller nothing" is the sentence to keep true.

## Records

- A new ADR, 0088, supersedes the Digest half of ADR 0047 and narrows ADR
  0048's Devices to Admins. It records why: the nightly push had become a
  nag once Waiting on you joined it, the feature fails ADR 0085's test until
  there is a Swift app to send it from, and one outward voice for two people
  is cheap to rebuild there.
- Help loses its Digest section and any sentence that promises a push.
- A Release note, dated at merge, says the Digest is gone and where to look
  instead.

## Not in this round

- **A way for an Admin to test push.** The test Digest was the only button
  that proved a push reaches a Device. Nothing replaces it in this round.
- **Account deletion.** There is none, and deleting a Trip is a soft delete.
  It waits for the API round and is a prerequisite for the Swift app: Apple
  requires in-app account deletion wherever an account can be created.
- **Reminders and Checklists** stay. Whether they survive is a later round.
- **Sideways scroll.** Cam has not seen it since 18 December. Closed.
- **Trip wrapped** and **Apple Watch steps** stay open in the Feedback inbox.

## Done when

- No code, copy, test or doc outside `docs/archive`, `docs/specs`,
  `docs/superpowers` and old ADRs says a Digest exists.
- A Traveller who is not an Admin finds nothing about push or Devices in
  Account or a Trip's Settings. An Admin can still enable a Device and still
  receives an Admin push.
- No scheduled job calls a Digest route, and the route is gone.
- `npm test`, `npm run build:local` and `npm run test:integration` pass.
- Cam has seen screenshots of Account as an Admin and as a Traveller, a
  Trip's Settings, the phone Plan header, a wide night Weather card and the
  drive Flag on the Day view.
