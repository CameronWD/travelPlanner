# Trip wrapped: Story handover

Trip wrapped is the recap two Travellers get when a Trip ends: 14 full-screen cards they tap through together, then send to family.
This folder is the handover for building it.

- `trip-wrapped-reference.html`: markup and CSS for all 14 cards at phone size (402 × 874), the desktop stage at 1440 × 900, and the dark opening. Open it in a browser. The CSS between `Copy from here` and `end of copyable CSS` is the part to lift.
- This README: the rules the markup can't show. Which data feeds each card, when a card drops out, and how gestures and motion work.

The design lives on the Trip wrapped canvas, page "A3 · Story, round 3". All names, scores, money and distances in both files are **sample data**.

## Vocabulary (use as written)

Trip, Stop, Traveller, Journal, Snack, Verdict (score out of 10 + optional comment, or Skipped), Share link. Avoid "user", "rating", "review", "notification".

## The cards, in order

| # | key | Card | Background |
|---|-----|------|-----------|
| 1 | `opening` | Opening: grid of Journal photos, Trip name, dates, one-line summary | coral |
| 2 | `route` | The route: first photo at each Stop, nights, legs. **The only card that scrolls** | cream |
| 3 | `numbers` | The numbers: total distance vs the Earth, time per mode, longest and shortest leg | cream |
| 4 | `journal` | Every photo: all Journal photos in one grid | ink (dark) |
| 5 | `same-day` | Same day, two views: one day's photos and captions from both | that Stop's colour |
| 6 | `snack-joint` | Snacks: joint favourite | that Snack's Stop colour |
| 7 | `snack-top-a` | Snacks: Traveller A's top 5 | coral |
| 8 | `snack-top-b` | Snacks: Traveller B's top 5 | ink (dark) |
| 9 | `snack-bottom` | Snacks: the bottom five | cream |
| 10 | `split` | The split: the Snack you disagreed on most | that Snack's Stop colour |
| 11 | `ate-best` | Where you ate best: Stop with the best average, scattered Snack polaroids | that Stop's colour |
| 12 | `busiest` | Busiest day: that day's things and photos | that Stop's colour |
| 13 | `money` | The money | sun |
| 14 | `closing` | Closing: last photo from each Traveller, Send to family, Save poster, Watch again | ink (dark) |

Stop colours go in Stop order and wrap: sky, sun, leaf, lilac, pink, teal. A Stop keeps its colour on every card.

## Data and selection rules

Teepee records no "favourite" photos, so every photo choice follows a fixed rule.

- **Opening photos:** 12 Journal photos sampled evenly across the Trip (every nth).
- **Route photos:** the first Journal photo taken at each Stop, from either Traveller. No photo: a tile in the Stop's colour.
- **Numbers:** the total sums every leg, including flights to and from home. Time per mode is **estimated** unless legs store real times: flight 800 km/h, train 110 km/h, ferry 6 km/h, drive 70 km/h. Estimates show with "≈" and a footnote. Earth = 40,075 km.
- **Same day:** the day where both Travellers have a photo and the longest combined caption length.
- **Joint favourite:** the highest combined Verdict score. Skipped counts as no score, so the Snack needs both Verdicts. Also show how many times both Verdicts were identical.
- **Top 5 (each Traveller):** that Traveller's highest scores; ties go to the higher score from the other Traveller. Under each: "<Other> gave it N". Footer: that Traveller's average. On B's card, also how many of B's top 5 are in A's.
- **Bottom five:** the lowest combined scores. Show the harsher Verdict's comment, or the Stop if there's no comment.
- **Split:** the largest gap between the two Verdicts on one Snack, both comments, and the next-largest gap.
- **Ate best:** the Stop with the highest average Verdict, with a minimum of 3 Snacks. Up to 6 of its Snack photos, plus the other Stops' averages as tags.
- **Busiest day:** the day with the most scheduled things, with times and categories, and that day's Journal photos.
- **Money:** total, per night, by category, and per night at each Stop.
- **Closing:** the last Journal photo from each Traveller.

## When cards drop out

Cards disappear rather than show empty. The progress bar counts only the cards that are shown.

| Situation | Change |
|---|---|
| Fewer than 8 Journal photos | drop 4 (Every photo) |
| No photo from both Travellers on any day | drop 5 |
| No Snacks | drop 6–11 |
| Fewer than 8 Snacks | drop 9 (bottom five), so it doesn't repeat the top 5 |
| Largest Verdict gap under 2 | drop 10 (split) |
| No Stop with 3+ Snacks | drop 11 |
| No day with 3+ things | drop 12 |
| One Traveller | drop 5, 8, 10. Card 7 becomes "Your top 5" with no "other gave it" line. Opening line drops "and one argument…" |
| Share link | drop 13 (money). Closing buttons become "See all N Journal photos" and "Made with Teepee"; header shows a "Read only" tag instead of close |
| Nothing spent | drop 13 |

## Gestures and motion

- **Tap right two-thirds:** next card. **Tap left third:** previous. The progress bar, the close button and any button on a card are not tap zones.
- **Hold:** pause (there is no auto-advance, so this only hides the chrome).
- **Swipe down:** close, back to the Trip. On the route card this only counts when its list is scrolled to the top.
- **Swipe sideways:** same as tap, following the finger.
- **Desktop:** ← → move, Esc closes. Clicking a neighbour card or an arrow moves one card.
- **No auto-advance.** Two people reading together talk over each card, and a timer rushes them.
- **Between cards:** slide 260 ms ease-out. **Inside a card:** children fade up 8 px, 60 ms apart. **Reduce Motion:** 120 ms crossfade, nothing moves.

## Layout

- On a phone, a card is the whole screen: width 100%, height 100dvh.
- Every card is a flex column. Fixed pieces don't shrink (`.tw-body > * { flex-shrink: 0 }`); only the photo fan, the scatter and the route list give way. So cards work from about 720 px tall up.
- On desktop there are no new layouts. The current card is 402 px wide and `min(874px, viewport − 120px)` tall, with its neighbours at 84% scale and 45% opacity.
- **Route list:** only the list scrolls (`overflow-y: auto`, `overscroll-behavior: contain`). "N more Stops ↓" shows while more is below and hides at the end.
- **Salzburg scatter:** positions are set for a 354 px-wide area. Scale x and y by the real width. With fewer photos, use the first N positions.

## Theme

Dark keeps coral and Stop-coloured cards as they are, with ink text. Cream cards switch to ink with cream text and outlines (`tw--dark`). The reference shows the dark opening only; every other card follows that rule.

## Building it twice (site and Swift)

Nothing here needs a browser-only effect.

| Piece | Site | SwiftUI |
|---|---|---|
| Card pager | tap zones + transform slide | `TabView` with `.page` style, or a custom pager with `.transition(.move(edge:))` |
| Route list | `overflow-y: auto` | `ScrollView` |
| Polaroid | bordered `<figure>`, `rotate()` | `VStack` in a bordered `RoundedRectangle`, `.rotationEffect` |
| Hard shadow | `box-shadow: 6px 6px 0` | a second shape offset 6,6 behind |
| Photo grid | CSS grid, 6 columns | `LazyVGrid` with 6 flexible columns |
| Scatter | absolute positions | `ZStack` with `.offset` |
| Fade-up | CSS keyframes | `.opacity` + `.offset(y:)` with staggered `withAnimation` delays |

## Not designed yet

- The 1080 × 1920 still for this 14-card version (round 1 had one).
- The design for thin, one-Traveller and Share link versions of the new cards. The rules above say what drops; there are no screens for them.
- The day view that opens when you tap a photo on card 4.

## Open questions

1. Do legs store departure and arrival times? If yes, card 3 shows real hours and drops the "≈".
2. Where is "home" for the total distance? The sample assumes the Gold Coast, so the distance includes the flights there and back.
3. Should Travellers be able to pin a favourite photo per Stop, overriding the "first photo" rule?
