# Trip wrapped: spec

Agreed with Cam on 2027-01-02. Design source: `design_handoff/trip-wrapped/README.md` and
`design_handoff/trip-wrapped/trip-wrapped-reference.html` (all names and numbers in them are sample data).
Where this spec and the README disagree, this spec wins. Glossary: `CONTEXT.md` **Trip wrapped**.
Closes Feedback note `cmxq03fk3000308l5041kmfal` (site: main).

## 1. What and where

- 13 full-screen cards, site only. Travellers: `/trips/<trip>/wrapped`. Family: `/share/<link>/wrapped`.
- Opens only when the Trip's Phase is **Past**. Before that a Traveller is redirected to the Trip's Home and
  the Share link page is not found.
- Worked out from the Trip on every open. Nothing is stored. No schema change.
- Way in: a coral card at the top of a Past Trip's Home, and on a Share link's front page once the Trip is
  Past (only on links that share the Journal).
- Not in this build: the money card, Save poster, hold to pause, tapping a photo on the every-photo card,
  half scores, anything Swift.

## 2. Who

- People are ordered by when they joined the Trip (`TripMember.createdAt`); the first is A. Same for everyone.
- A Traveller takes part only if they have at least one Journal photo or one scored Verdict. Others are left out.
  For Travellers this is decided from everything the Trip recorded, whoever is looking. On a Share link it is decided only
  from what that link may show, so a person whose only entry is hidden from the link is not named.
- One person: cards 5, 8, 10 drop; card 7 reads "Your top 5" with no other-score line.
- Three or more: one top-5 card each (alternating coral, ink); joint favourite is the highest average among
  Snacks with two or more scores and shows every score; the split shows the highest and lowest scorer; same day
  is the day with the most people posting, then longest combined captions, showing the two longest; closing
  shows up to three last photos.

## 3. Which Snacks count

- A Snack counts only when every person taking part has given it a Verdict (a score or Skipped). This is the
  Share link rule, used for Travellers too, so a score is never shown to someone who has not given their own.
- For a Traveller, a Snack the viewer has given no Verdict is also left out.
- Skipped is no score. Scores are whole numbers and are shown as whole numbers. Averages show one decimal.
- Ties go to the more recent Snack.

## 4. Cards, in order, and when each drops

| # | key | tone | Drops when |
|---|---|---|---|
| 1 | `opening` | coral | never |
| 2 | `route` | cream | never |
| 3 | `numbers` | cream | fewer than 2 measurable legs; Share link with Transport off |
| 4 | `journal` | ink | fewer than 8 Journal photos |
| 5 | `same-day` | that Stop's colour | one person; no day with a photo from two people |
| 6 | `snack-joint` | the Snack's Stop colour | no counted Snack with two scores |
| 7 | `snack-top` (A) | coral | A has no scored counted Snack |
| 8 | `snack-top` (B, …) | ink | one person; that person has no scored counted Snack |
| 9 | `snack-bottom` | cream | fewer than 8 counted Snacks with a score |
| 10 | `split` | the Snack's Stop colour | one person; largest gap under 2 |
| 11 | `ate-best` | that Stop's colour | no Stop with 3 or more scored counted Snacks |
| 12 | `busiest` | that Stop's colour | no day with 3 or more things; Share link with Daily plans off |
| 13 | `closing` | ink | never |

A card with no Stop (a Gap day, a Snack with no Stop) is coral. The progress bar counts only shown cards.

## 5. Data rules

- **Stop of a date:** the Stop whose stay covers it; on a Changeover day the Stop being arrived at. A Gap day has none.
- **Stop colours:** by the Stop's `sortOrder`, cycling sky, sun, leaf, lilac, pink, teal (`lib/stop-colours.ts`).
- **Opening photos:** 12 Journal photos sampled evenly across all of them in date order (all of them if 12 or
  fewer). None: tiles in the Stop colours.
- **Route:** dated Stops in plan order with nights. Photo: the earliest-dated Journal photo at that Stop, A's on
  a tie; none: a tile in the Stop's colour. Between two consecutive Stops, when exactly one Transport joins
  them: "Train · 460 km". Footer: counts by mode.
- **Numbers:** distance is straight-line between each leg's ends, resolved as Travel stats resolve them (a Stop's
  point, or the Home base for a Home end); a leg with an end that cannot be placed is skipped. Hours per mode:
  arrival minus departure where a leg has both and arrival is later; otherwise distance ÷ speed (flight 800,
  train 110, bus 60, car 70, ferry 6, walk 5 km/h). A tile shows "≈" when any of its legs was estimated; the
  footnote shows when any tile has "≈". Under one hour reads "40 min", otherwise whole hours. Tiles: the modes
  used (not OTHER), largest distance first, at most four; then longest and shortest leg between two Stops
  (shortest only when there are two or more). Earth = 40,075 km; bar capped at 100%.
- **Every photo:** all Journal photos in date order, A before B within a day, each edged in its Stop's colour.
  The grid adds columns (6, 7, 8 …) until it fits the card without scrolling. Tiles never go below about 28 px: past that the grid shows an evenly spaced sample that fits, and the foot still gives the true count. A tap advances like any card.
- **Same day:** the day where two people have a photo and the combined caption length is longest; ties to the
  later day. Captions are clamped to three lines.
- **Joint favourite:** highest combined score among counted Snacks with two or more scores. Also: how many of
  those Snacks had all scores identical.
- **Top 5:** the person's highest scores; ties to the higher score from the others, then the more recent.
- **Bottom five:** needs 8 or more; the five lowest combined scores, lowest first. Under each: the harshest
  Verdict's comment as `Name: “comment”`, or the Stop's name when there is no comment.
- **Split:** largest gap between highest and lowest score on one counted Snack; both comments; the next-largest gap.
- **Ate best:** the Stop with the highest average combined score over 3 or more scored counted Snacks; up to 6
  of its Snack photos, best first; up to 3 other qualifying Stops as tags.
- **Busiest day:** scheduled Items on a date, including Unplanned, leaving out Skipped; most wins, ties to the
  earlier day; timed first in time order, untimed after. Over 9: show 8 and "+ N more". That day's Journal
  photos, captioned with the person's name only.
- **Closing:** each person's last Journal photo (up to three), captioned with name and date.
- A Journal photo that is not an image is ignored everywhere.

## 6. Share link version

- Exists only when the link's `includeJournal` is on; otherwise not found.
- Journal entries with `hiddenFromShares`, Items with `hiddenFromShares`, and anything inside a live Surprise
  are never read. Snacks come through the existing Share link Snack rule, then section 3.
- `includeTransport` off: route card shows no legs and no mode counts; numbers card drops.
- `includeDailyPlans` off: busiest day drops.
- Always light, like every Share link page. Header shows a "Read only" tag in place of close.
- Closing buttons: "See all N Journal photos" (the link's Journal page) and "Made with Teepee" (the landing page).
- Under those buttons, the Share footer's disclosure, "Teepee counts visits to this page." with a "Privacy" link
  to the privacy page: this page has no footer.
- Each open is recorded as a Share visit with page `wrapped`.

## 7. Send to family (Travellers' closing card)

- Opens a sheet listing the Trip's Share links with `includeJournal` on, by label. Each hands
  `<that link's address>/wrapped` to `navigator.share`, or copies it where that is missing.
- Exactly one such link: skip the sheet.
- None: "No Share link shows the Journal yet." and a "Set up a Share link" link to Trip settings.
- Never creates or changes a Share link.
- "Watch again" returns to card 1.

## 8. Player

- Phone (under 600 px wide): the card is the whole screen, 100% × 100dvh, with no outer border, radius or shadow.
- 600 px and wider: a black screen with one card centred, 402 px wide and `min(874px, 100dvh − 48px)` tall,
  framed as in the reference. No neighbour cards, no top bar.
- Tap right two-thirds: next. Tap left third: previous. Buttons, links and the close button are not tap zones.
  The last card's right side does nothing.
- Swipe sideways follows the finger and settles. Swipe down closes; on the route card only when its list is
  scrolled to the top. Only the route list scrolls.
- Keys: ← → move, Esc closes. A click on the black closes.
- Between cards: slide 260 ms ease-out. Inside a card: children fade up 8 px, 60 ms apart. Reduce Motion:
  120 ms crossfade, nothing moves.
- Close, and the browser's back button, return to the Trip's Home. Cards are not history entries. Reload
  starts at card 1.
- Dark (Travellers only, follows the app theme): cream cards become ink with cream text; coral, ink and
  Stop-coloured cards are unchanged. Wrapped colours are the reference's fixed palette, not the app's dark hues.

## 9. Copy

All lines live in `lib/wrapped/copy.ts`. `{}` marks a value. Curly quotes and apostrophes as written.

| Where | Line |
|---|---|
| Opening pill | `TRIP WRAPPED` |
| Opening byline | `{Sam & Alex} · {Tue 1 – Fri 25 December}` (names: "Sam", "Sam & Alex", "Sam, Alex & Jo") |
| Opening line | `{24 nights}, {7 Stops} and one argument about {Glühwein}.` with the split card; else `{24 nights} and {7 Stops}.` |
| Opening hint | `Tap to start` |
| Route | kicker `The route`; headline `The first photo at every Stop.`; footer `{11 trains} · {2 flights} · {1 ferry}`; tag `{6} more Stops ↓` |
| Numbers | kicker `The numbers`; `{35,300} km`; `{88}% of the way round the Earth. Mostly sitting down.` or `{1.4} times round the Earth. Mostly sitting down.`; right label `Once round the Earth` |
| Numbers tiles | FLIGHT `in the air` / `{2 flights}, {32,600} km`; TRAIN `on trains`; BUS `on buses`; CAR `in a car`; FERRY `on a ferry`; WALK `on foot`; `longest leg` / `shortest leg` with `{Paris} → {Strasbourg}` |
| Numbers footnote | `Times marked ≈ are estimates from distance and type of travel.` |
| Every photo | kicker `The Journal`; headline `Every photo, start to finish.`, or `The Journal, start to finish.` when the grid shows a sample; foot `{41 photos} over {24 days}.` |
| Same day | kicker `Same day, two views`; heading `{Thursday 17 December}, {Vienna}` (no Stop: the date alone); foot `The day you both wrote the most.`; three or more: `The day most of you posted.` |
| Joint favourite | kicker `Your joint favourite`; foot `You gave the same score {3 times} in {37 Snacks}. This was the best of them.` when this Snack is one of them; else `You gave the same score {3 times} in {37 Snacks}.`; none identical: `{37 Snacks}, and you never once gave the same score.` |
| Top 5 | kicker `{Sam}’s top {5}` (the number of rows); headline `{Sam} liked nearly everything.` (higher average, gap ≥ 0.5, two people) / `{Alex}, harder to please.` (lower) / `{Sam}’s five best.` (otherwise, 5 rows) / `{Sam}’s favourites.` (otherwise, fewer rows) |
| Top 5 rows | `{Alex} gave it {4}` / `{Alex} skipped it`; three or more: `Others gave it {8 and 4}` / `Others skipped it` |
| Top 5 foot | `{Sam}’s average: {7.8}.`; on every card after A's add `{3} of these made {Sam}’s top 5. The other {2} are why you argue.` / `The other one is why you argue.` / `All {5} made {Sam}’s top 5.` / `None of these made {Sam}’s top 5.`; two people with averages under 0.5 apart add `Your averages are {0.2} apart.` |
| Top 5, one person | kicker `Your top {5}`; headline `Your five best.` / `Your favourites.`; foot `Your average: {7.8}.` |
| Bottom five | kicker `The bottom five`; headline `Lessons were learned.`; foot `{Prague} owns {2} of these. Sorry, {Prague}.` only when one Stop has two or more (the Stop with the most) |
| Split | kicker `The one you argued about`; foot `{5} points apart. The next biggest split was {2}, over {Pretzel}.` or `{5} points apart.` |
| Ate best | kicker `Where you ate best`; line `{6 Snacks}. Average {8.7} from both of you.` (one person: `Average {8.7}.`; three or more: `from all of you.`); tags `{Munich} {8.1}` |
| Busiest day | kicker `Busiest day`; heading `{Friday 11 December}, {Munich}. {9} things.`; `+ {3} more` |
| Closing | `That’s the Trip.`; `The last photo each of you took.` / `The last photo you took.`; `Send to family`; `Watch again`; Share link: `See all {41} Journal photos`, `Made with Teepee`, `Teepee counts visits to this page.` `Privacy`, tag `Read only` |
| Way in | `Trip wrapped`; `{24 nights} and {7 Stops}, looked back on.`; button `Watch it` |
| Send sheet | title `Send to family`; `No Share link shows the Journal yet.`; `Set up a Share link` |
| Close button label | `Close Trip wrapped` |

Plurals: `1 night`, `1 Stop`, `1 train`, `1 flight`, `1 bus`/`2 buses`, `1 car`, `1 ferry`/`2 ferries`,
`1 walk`, `1 Snack`, `1 photo`, `1 day`, `once`/`twice`/`3 times`. Numbers of a thousand or more take a comma.

## 10. Release note

"Trip wrapped: once a Trip is over, its Home has a look back you tap through together, made from your Journal and Snacks."

## 11. Checking it

A local-only seed makes four Past Trips (full two-person, thin, one-person, three-person) on the Docker
database. Dev-server screenshots are taken with the Maps and Anthropic keys blank. Cam sees screenshots
before the branch is called finished.

## 12. Wrapping it (agreed with Cam 2027-01-02, after the first build)

Trip wrapped does not open just because the Trip is over. A Traveller wraps it first.

- **Stored:** one nullable timestamp on the Trip, `wrappedAt`. This is the one schema change (it replaces "no schema
  change" in §1). Nothing else is stored; the cards are still worked out on every open.
- **Not wrapped yet:** `/trips/<trip>/wrapped` redirects to the Trip's Home. On a Share link the page is not found
  and the front page shows no way in.
- **The Home card on a Past Trip that is not wrapped** is a prompt, not a way in:
  - Title `Trip wrapped`.
  - When anyone has something waiting: the line `Still to finish before you wrap it:` and one line per Traveller with
    something waiting, from the existing **Waiting on you** counts (each Snack they have given no Verdict; each day
    of the Trip on which they have no Journal entry): `{You}: {3 Journal days} and {5 Snacks}` (just one part when
    the other is zero; the viewer is `You`, others by first name; Travellers with nothing waiting are not listed).
  - Buttons: `Finish yours` (only when the viewer has something waiting; goes where the Home's existing Waiting on
    you link goes) and `Wrap it as it is`.
  - When nobody has anything waiting: the line `Everything’s in. {24 nights} and {7 Stops}, ready to look back on.`
    and one button, `Wrap it`.
  - Under the buttons, always: `Once it’s wrapped, family with a Share link can watch it too.`
- **Wrapping:** any Traveller of the Trip may do it, only when the Trip is Past. It sets `wrappedAt` once; pressing
  again changes nothing. It is for every Traveller. There is no un-wrap. No confirmation step: anything added later
  still shows, because nothing is frozen.
- **After wrapping:** the Home card is the `Watch it` way in (§1), and pressing a wrap button takes the Traveller
  straight into Trip wrapped.
- **Release note** (replaces §10): "Trip wrapped: once a Trip is over, wrap it from its Home to get a look back you
  tap through together, made from your Journal and Snacks."
