# Four follow-ups: check-in order, readable Share addresses, the whole current Stop, travel mornings

Agreed with Cam 2026-12-02. Glossary changes are in CONTEXT.md (**Accommodation**, **Share link**).

## 1. Check-in and check-out read in order on the Day view

**Problem.** A timed check-in ("from 10am") sits at 10am, above the flight that lands at 10pm, so the day reads out of order.

**Rule.**
- A timed check-in sits at the **later** of its own time and the arrival of that day's Transport into its Stop.
- A timed check-out sits at the **earlier** of its own time and the departure of that day's Transport out of its Stop.
- The row still shows its own time ("Check in from 10am"). Only its position changes.
- Untimed check-in and check-out keep the existing fixed order: check-out first on its day, check-in after that day's Transport.
- When there is no Transport that day, a timed check-in or check-out sits at its own time, as it does now.
- With several legs into the Stop, the check-in compares against the last arrival. With several legs out, the check-out compares against the first departure.

**Where.** Day view ordering (`lib/day-view-model.ts`, `byHopOrder` and the Accommodation rows). Apply the same rule everywhere the day's plan is listed through the same ordering: the Today view's plan and the Share page's day rows, if they share it.

## 2. Readable Share link addresses

**Shape.** `/share/<trip-name-slug>-<code>`, for example `/share/christmas-in-europe-7hq2mx9kwp4d`.
- The **code** is 12 random characters from a lowercase, unambiguous alphabet (about 60 bits). It is the secret, and it is what gets stored in `ShareLink.token` for new links.
- The **slug** comes from the Trip's name. It is decoration only and is never part of the lookup.
- Lookup: if the path segment is a full UUID, look it up as-is (an old link). Otherwise, look up the text after the last hyphen. The UUID check must run first, because a UUID's last group is also 12 characters.
- A matching code with a stale or missing slug redirects to the current address. A rename never breaks a link already sent.
- Rotating a link issues a new code, so the old address matches nothing.
- Existing UUID links are left alone: no migration and no second live address. They get the readable form only when rotated.
- Anywhere that builds a share URL (the settings copy button, the OG image, the `fromShare` handoff, `shareRefParam` hashing) uses the stored token and code. The hash attribution is unchanged.
- The slug is never the link's **label** ("Mum & Dad" stays private to the owner).

## 3. The whole current Stop from Right now

**Link, not swipe.**
- Tapping today's plan on the Share page's **Right now** card scrolls to **today's day** inside the Day by day section, opening its Stop block if it is folded.
- Under the plan, a line such as "All 4 days in Paris ↓" does the same jump.
- Day by day needs a per-day anchor. `jumpTo` currently lands only on the Stop.
- On a Changeover day, the jump lands on today's day in whichever Stop block holds it.
- Only shown when the link shares daily plans (the plan box exists only then).

## 4. Travel mornings follow the clock

**Problem.** The Share page takes its current Stop from the calendar (`todayPlan.stop`), so on a Changeover day it shows the destination from midnight.

**Rule.** The Share page's current Stop comes from `whereYouAre` (`lib/now-next.ts`), the same rule as the Today view. Right now, the trip card and the Stop that Day by day opens on all follow it.
- Before the leg departs: "In Lisbon", with the subline **"Leaving today · train to Porto 2:10pm"**. If Transport is not shared, the subline is "Leaving today". Never "Night 4 of 3".
- Today's plan is still the whole Changeover day.
- During the leg: "Travelling to Porto" (unchanged). After landing: "In Porto".
- A link with Transport off passes no legs, and `whereYouAre` hands over at midday. Transport times are never read behind an off dial (ADR 0051 floor).
