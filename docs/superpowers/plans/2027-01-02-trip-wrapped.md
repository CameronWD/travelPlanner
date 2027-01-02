# Trip wrapped Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 13-card look back at a Past Trip, for its Travellers at `/trips/<trip>/wrapped` and for family at `/share/<link>/wrapped`.

**Architecture:** Two loaders (Traveller, Share link) each read the Trip into one plain `WrappedInput`, already cut down to what that audience may see. A pure engine (`lib/wrapped/`) turns a `WrappedInput` into an ordered `WrappedCard[]`, with every word already chosen. Dumb card components render a `WrappedCard`; one client player pages through them. Nothing is stored.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before writing a route), React server components, Prisma, Tailwind v4 plus one scoped stylesheet, Vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2027-01-02-trip-wrapped.md` (read it before your task; section numbers below refer to it). Design: `design_handoff/trip-wrapped/trip-wrapped-reference.html` and `README.md` beside it.

## Global Constraints

- No schema change, no migration, no new dependency.
- Words: Trip, Stop, Traveller, Journal, Snack, Verdict, Share link. Never "user", "rating", "review", "notification" in anything a person reads. `test/helpers/copy-scan.ts` enforces this.
- Every line a person reads comes from `lib/wrapped/copy.ts`. Components and builders hold no literal copy.
- Verdict scores are whole numbers, shown whole. Averages show exactly one decimal.
- `lib/wrapped/*.ts` other than the two loaders is pure: no `db`, no `server-only`, no `Date.now()`.
- Wrapped colours are the reference's fixed hex palette, scoped under `.tw`. Do not map them to the app's `--hue-*` tokens (spec §8).
- Zero comments unless the why is non-obvious. No JSDoc.
- Verification tiers (CLAUDE.md): inner loop `npx vitest run <file>`; task done `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test` or a build inside a task.
- Tasks in the same wave run at the same time in one working tree. Touch only the files your task lists. `tsc` errors in files you did not write belong to a neighbour: report them, do not fix them. Do not commit; the orchestrator commits each task.
- Never run `feedback:pull`, `feedback:resolve` or `feedback:accept`, and never read `.env.production.local`.

## Waves

| Wave | Tasks | Runs |
|---|---|---|
| 1 | 1 | alone |
| 2 | 2, 3, 4, 5, 6, 7, 8, 9, 10 | together |
| 3 | 11 | alone |
| 4 | 12, 13 | together |
| 5 | 14 | alone (orchestrator) |

## Review Focus

1. **A viewer who has given no Verdict on a Snack** must not learn the other score from any card. Pinned in Task 7 (loader drops it) and Task 1 (`countedSnacks`).
2. **A Journal entry or Item hidden from shares** must not reach any card on a Share link, including as a "first photo" or "last photo". Pinned in Task 8.
3. **Long text**: a 60-character Snack or Trip name and a 1500-character caption must not push a card past its height. Pinned in Task 9 and Task 10 (truncate and clamp classes) and checked by eye in Task 14 at 390 × 720.
4. **Bad leg data**: an arrival before its departure, a missing time, a missing point. Expected: estimate or skip, never a negative or `NaN` on a card. Pinned in Task 4.
5. **A nearly empty Past Trip** (no dated Stops, no photos, no Snacks): opening, route and closing still render, and the player works with two or three cards. Pinned in Task 11.

---

### Task 1: Contract (types, copy, people)

**Files:**
- Create: `lib/wrapped/types.ts`, `lib/wrapped/copy.ts`, `lib/wrapped/people.ts`
- Test: `lib/wrapped/copy.test.ts`, `lib/wrapped/people.test.ts`

**Interfaces — Produces:**

`lib/wrapped/types.ts`, exactly:

```ts
import type { LatLng } from "@/lib/geo";

export const STOP_TONES = ["sky", "sun", "leaf", "lilac", "pink", "teal"] as const;
export type StopTone = (typeof STOP_TONES)[number];
export type WrappedTone = "cream" | "coral" | "ink" | StopTone;

export interface WrappedPerson { id: string; name: string; initial: string }
export interface WrappedPhoto { url: string; smallUrl: string }
export interface WrappedStop { id: string; name: string; arriveDate: string; departDate: string; tone: StopTone }
export interface WrappedLeg {
  mode: string;
  fromStopId: string | null;
  toStopId: string | null;
  from: LatLng | null;
  to: LatLng | null;
  depAt: Date | null;
  arrAt: Date | null;
}
export interface WrappedEntry { date: string; authorId: string; caption: string; photo: WrappedPhoto }
export interface WrappedVerdict { authorId: string; score: number | null; comment: string }
export interface WrappedSnack {
  id: string; date: string; name: string; stopId: string | null; createdAt: string;
  photo: WrappedPhoto | null; verdicts: WrappedVerdict[];
}
export interface WrappedItem { date: string; title: string; startTime: string | null; category: string }

export interface WrappedInput {
  audience: "traveller" | "share";
  trip: { name: string; startDate: string; endDate: string; homeName: string | null };
  people: WrappedPerson[];
  stops: WrappedStop[];
  legs: WrappedLeg[] | null;
  journal: WrappedEntry[];
  snacks: WrappedSnack[];
  items: WrappedItem[] | null;
}

export interface PersonScore { person: WrappedPerson; score: number | null }
export interface CountedSnack extends WrappedSnack { scores: PersonScore[]; combined: number | null; spread: number | null }
export interface Polaroid { photo: WrappedPhoto | null; tone: StopTone | null; caption: string | null; alt: string }
export type RouteRow =
  | { kind: "stop"; name: string; nights: number; tone: StopTone; photo: WrappedPhoto | null }
  | { kind: "leg"; label: string };
export interface NumberTile { big: string; label: string; small: string; tone: StopTone | "white" }
export interface TopRow { name: string; stopName: string | null; thumb: Polaroid; score: number; otherLine: string | null }
export interface BottomRow { name: string; sub: string; thumb: Polaroid; scores: PersonScore[] }

export type WrappedCard =
  | { key: "opening"; tone: "coral"; title: string; byline: string; line: string; photos: Polaroid[]; fallbackTones: StopTone[] }
  | { key: "route"; tone: "cream"; rows: RouteRow[]; modeLine: string | null }
  | { key: "numbers"; tone: "cream"; total: string; earthLine: string; earthPct: number; homeName: string | null; tiles: NumberTile[]; footnote: string | null }
  | { key: "journal"; tone: "ink"; photos: Polaroid[]; legend: { name: string; tone: StopTone }[]; foot: string }
  | { key: "same-day"; tone: StopTone | "coral"; heading: string; views: { person: WrappedPerson; photo: WrappedPhoto; caption: string }[]; foot: string }
  | { key: "snack-joint"; tone: StopTone | "coral"; name: string; polaroid: Polaroid; scores: PersonScore[]; foot: string }
  | { key: "snack-top"; tone: "coral" | "ink"; person: WrappedPerson; personIndex: number; kicker: string; headline: string; rows: TopRow[]; foot: string }
  | { key: "snack-bottom"; tone: "cream"; rows: BottomRow[]; foot: string | null }
  | { key: "split"; tone: StopTone | "coral"; name: string; polaroid: Polaroid; sides: { person: WrappedPerson; score: number; comment: string }[]; foot: string }
  | { key: "ate-best"; tone: StopTone; stopName: string; line: string; polaroids: Polaroid[]; tags: string[] }
  | { key: "busiest"; tone: StopTone | "coral"; heading: string; polaroids: Polaroid[]; rows: { time: string | null; title: string; category: string }[]; more: string | null }
  | { key: "closing"; tone: "ink"; line: string | null; polaroids: Polaroid[]; photoCount: number };
export type WrappedCardKey = WrappedCard["key"];
```

`lib/wrapped/people.ts`:

```ts
export function participants(input: WrappedInput): WrappedPerson[]
export function countedSnacks(input: WrappedInput, people: readonly WrappedPerson[]): CountedSnack[]
export function stopForDate(date: string, stops: readonly WrappedStop[]): WrappedStop | null
export function oneDecimal(n: number): string          // 7.8 -> "7.8", 7 -> "7.0"
export function byRecency(a: { createdAt: string }, b: { createdAt: string }): number  // newer first
```

- `participants`: `input.people` in order, keeping those with a Journal entry or a Verdict whose score is not null.
- `countedSnacks`: Snacks on which every participant has a Verdict; `scores` in `people` order (Skipped is `null`); `combined` and `spread` via `combinedOf` from `lib/snacks.ts`.
- `stopForDate`: the Stop with `arriveDate <= date < departDate`; else the Stop with `departDate === date`; else `null`.

`lib/wrapped/copy.ts` exports one const object `COPY` of fixed strings and small functions, holding every line in spec §9 verbatim. Names the other tasks call (all return `string` unless noted):

```ts
COPY.pill, COPY.tapToStart, COPY.closeLabel, COPY.readOnly
COPY.names(names: string[])                               // "Sam" | "Sam & Alex" | "Sam, Alex & Jo"
COPY.count(n: number, unit: "night"|"Stop"|"Snack"|"photo"|"day"|"train"|"flight"|"bus"|"car"|"ferry"|"walk")  // "24 nights", "2 buses", "1 ferry"
COPY.times(n: number)                                     // "once" | "twice" | "3 times"
COPY.thousands(n: number)                                 // 35300 -> "35,300"
COPY.openingLine(nights: number, stops: number, argument: string | null)
COPY.route.kicker, COPY.route.headline, COPY.route.more(n: number)
COPY.numbers.kicker, COPY.numbers.km(n), COPY.numbers.earth(ratio: number), COPY.numbers.onceRound, COPY.numbers.footnote
COPY.numbers.modeLabel(mode: string): string | null       // "in the air"; null for OTHER or unknown
COPY.numbers.modeUnit(mode: string): "train"|"flight"|"bus"|"car"|"ferry"|"walk" | null
COPY.numbers.longest, COPY.numbers.shortest, COPY.numbers.fromTo(a: string, b: string)   // "Paris → Strasbourg"
COPY.journal.kicker, COPY.journal.headline, COPY.journal.foot(photos: number, days: number)
COPY.sameDay.kicker, COPY.sameDay.heading(longDate: string, stop: string | null), COPY.sameDay.foot
COPY.joint.kicker, COPY.joint.foot(same: number, total: number, thisOne: boolean)
COPY.top.kicker(name: string | null, rows: number)        // null name = "Your top 5"
COPY.top.headline(name: string | null, mood: "high" | "low" | "plain", rows: number)
COPY.top.otherLine(others: { name: string; score: number | null }[])   // [] -> null; returns string | null
COPY.top.average(name: string | null, avg: number)
COPY.top.overlap(n: number, rows: number, firstName: string)
COPY.top.apart(diff: number)
COPY.bottom.kicker, COPY.bottom.headline, COPY.bottom.quote(name: string, comment: string), COPY.bottom.foot(stop: string, n: number)
COPY.split.kicker, COPY.split.foot(gap: number, next: { gap: number; name: string } | null)
COPY.ateBest.kicker, COPY.ateBest.line(snacks: number, avg: number, people: number), COPY.ateBest.tag(stop: string, avg: number)
COPY.busiest.kicker, COPY.busiest.heading(longDate: string, stop: string | null, things: number), COPY.busiest.more(n: number)
COPY.closing.title, COPY.closing.line(people: number)     // 0 photos is the caller's job: pass null to the card
COPY.closing.send, COPY.closing.again, COPY.closing.seeAll(n: number), COPY.closing.madeWith
COPY.wayIn.title, COPY.wayIn.line(nights: number, stops: number), COPY.wayIn.button
COPY.sheet.title, COPY.sheet.none, COPY.sheet.setUp
```

- [ ] **Step 1: Write the failing tests**

`copy.test.ts` asserts, with these exact values:
- `COPY.names(["Sam"])` is `"Sam"`; two is `"Sam & Alex"`; three is `"Sam, Alex & Jo"`.
- `COPY.count(1,"night")` `"1 night"`; `(24,"night")` `"24 nights"`; `(2,"bus")` `"2 buses"`; `(2,"ferry")` `"2 ferries"`; `(1,"Stop")` `"1 Stop"`.
- `COPY.times(1)` `"once"`, `(2)` `"twice"`, `(3)` `"3 times"`. `COPY.thousands(35300)` `"35,300"`, `(940)` `"940"`.
- `COPY.openingLine(24,7,"Glühwein")` is `"24 nights, 7 Stops and one argument about Glühwein."`; with `null` is `"24 nights and 7 Stops."`.
- `COPY.numbers.earth(0.88)` is `"88% of the way round the Earth. Mostly sitting down."`; `(1.42)` is `"1.4 times round the Earth. Mostly sitting down."`.
- `COPY.numbers.modeLabel("FLIGHT")` `"in the air"`; `("OTHER")` `null`.
- `COPY.joint.foot(3,37,true)` is `"You gave the same score 3 times in 37 Snacks. This was the best of them."`; `(3,37,false)` drops the second sentence; `(0,37,false)` is `"37 Snacks, and you never once gave the same score."`.
- `COPY.top.kicker("Sam",5)` `"Sam’s top 5"`; `(null,3)` `"Your top 3"`.
- `COPY.top.headline("Sam","high",5)` `"Sam liked nearly everything."`; `("Alex","low",5)` `"Alex, harder to please."`; `("Sam","plain",5)` `"Sam’s five best."`; `("Sam","plain",3)` `"Sam’s favourites."`; `(null,"plain",5)` `"Your five best."`.
- `COPY.top.otherLine([{name:"Alex",score:4}])` `"Alex gave it 4"`; score `null` gives `"Alex skipped it"`; two others 8 and 4 give `"Others gave it 8 and 4"`; two others both `null` give `"Others skipped it"`; `[]` gives `null`.
- `COPY.top.overlap(3,5,"Sam")` is `"3 of these made Sam’s top 5. The other 2 are why you argue."`; `(4,5,"Sam")` ends `"The other one is why you argue."`; `(5,5,"Sam")` is `"All 5 made Sam’s top 5."`; `(0,5,"Sam")` is `"None of these made Sam’s top 5."`.
- `COPY.top.average("Sam",7.8)` `"Sam’s average: 7.8."`; `(null,7)` `"Your average: 7.0."`. `COPY.top.apart(0.2)` `"Your averages are 0.2 apart."`.
- `COPY.bottom.quote("Alex","a cinnamon tube of regret")` is `"Alex: “a cinnamon tube of regret”"`; `COPY.bottom.foot("Prague",2)` is `"Prague owns 2 of these. Sorry, Prague."`.
- `COPY.split.foot(5,{gap:2,name:"Pretzel"})` is `"5 points apart. The next biggest split was 2, over Pretzel."`; with `null` is `"5 points apart."`.
- `COPY.ateBest.line(6,8.7,2)` `"6 Snacks. Average 8.7 from both of you."`; people 1 `"6 Snacks. Average 8.7."`; people 3 ends `"from all of you."`.
- `COPY.busiest.heading("Friday 11 December","Munich",9)` `"Friday 11 December, Munich. 9 things."`; stop `null` `"Friday 11 December. 9 things."`.
- `COPY.closing.line(2)` `"The last photo each of you took."`; `(1)` `"The last photo you took."`; `COPY.closing.seeAll(41)` `"See all 41 Journal photos"`.
- `COPY.wayIn.line(24,7)` `"24 nights and 7 Stops, looked back on."`.

`people.test.ts` asserts:
- `participants` drops a person with no entry and only a Skipped Verdict; keeps join order.
- `countedSnacks` drops a Snack one participant has no Verdict on; keeps one where a participant Skipped, with that score `null`, `combined` from the other score, `spread` `null`.
- `stopForDate`: a date inside a stay gives that Stop; a Changeover day (`A.departDate === B.arriveDate`) gives B; the last Stop's depart date gives that Stop; a date no Stop covers gives `null`.
- `oneDecimal(7)` is `"7.0"`.

- [ ] **Step 2: Run** `npx vitest run lib/wrapped/copy.test.ts lib/wrapped/people.test.ts` — expected: FAIL, modules not found.
- [ ] **Step 3: Write the three files.**
- [ ] **Step 4: Run the same command** — expected: PASS. Then the task-done tier.
- [ ] **Step 5: Commit** `feat(wrapped): types, copy and who takes part`

---

### Task 2: Snack cards (engine)

**Files:** Create `lib/wrapped/snack-cards.ts`. Test `lib/wrapped/snack-cards.test.ts`.

**Interfaces — Consumes:** Task 1's types, `COPY`, `byRecency`, `oneDecimal`.
**Produces** (each takes snacks already through `countedSnacks`):

```ts
type SnackCard<K extends WrappedCardKey> = Extract<WrappedCard, { key: K }>;
export function jointCard(snacks: readonly CountedSnack[], stops: readonly WrappedStop[]): SnackCard<"snack-joint"> | null
export function topCards(snacks: readonly CountedSnack[], people: readonly WrappedPerson[], stops: readonly WrappedStop[]): SnackCard<"snack-top">[]
export function bottomCard(snacks: readonly CountedSnack[], stops: readonly WrappedStop[]): SnackCard<"snack-bottom"> | null
export function splitCard(snacks: readonly CountedSnack[], people: readonly WrappedPerson[], stops: readonly WrappedStop[]): SnackCard<"split"> | null
export function ateBestCard(snacks: readonly CountedSnack[], people: readonly WrappedPerson[], stops: readonly WrappedStop[]): SnackCard<"ate-best"> | null
export function snackPolaroid(snack: CountedSnack, stops: readonly WrappedStop[], caption: string | null): Polaroid
```

Rules: spec §3, §4 (rows 6–11), §5 and §9. A Snack's tone is its Stop's tone, or `"coral"` with no Stop. Joint and split polaroid caption: `"{Stop} · {formatDayLabel(date)}"` (Stop omitted when none). Top-card tones: index 0 coral, then ink, coral, ink. With one person pass `null` as the name to the `COPY.top.*` functions. Mood is `"high"`/`"low"` only with exactly two people and averages 0.5 or more apart. Overlap and `apart` lines go on every card after the first.

- [ ] **Step 1: Write the failing test.** Build a fixture of two people (Sam, Alex) and these counted Snacks (name, Stop, Sam, Alex): Kaiserschmarrn Salzburg 10/10; Pain au chocolat Paris 9/9; Sachertorte Vienna 9/8; Glühwein Strasbourg 9/4; Flammekueche Strasbourg 8/8; Käsespätzle Munich 8/9; Svíčková Prague 7/9; Pretzel Munich 8/6; Trdelník Prague 4/3 (Alex comment "a cinnamon tube of regret"); Klobása Prague 5/4. `createdAt` rises in that order, except Flammekueche's is the latest of all and Svíčková's is later than Pretzel's. Assert:
  - `jointCard`: name `"Kaiserschmarrn"`, tone of Salzburg, scores `[10,10]`, foot `"You gave the same score 3 times in 10 Snacks. This was the best of them."`.
  - `topCards`: two cards, tones `["coral","ink"]`; Sam's row names are `["Kaiserschmarrn","Pain au chocolat","Sachertorte","Glühwein","Käsespätzle"]` (the three 9s ordered by Alex's 9, 8, 4; then the 8s ordered by Alex's 9 before 8 and 6); Sam's 4th `otherLine` `"Alex gave it 4"`; Sam average 7.7, Alex 7.0, so Sam's headline `"Sam liked nearly everything."` and Alex's `"Alex, harder to please."`; Alex's foot contains `"of these made Sam’s top 5."`.
  - `bottomCard`: first row `"Trdelník"` with sub `"Alex: “a cinnamon tube of regret”"`; a row with no comment has the Stop's name as sub; foot `"Prague owns 2 of these. Sorry, Prague."` With only 7 Snacks: `null`.
  - `splitCard`: name `"Glühwein"`, sides scores `[9,4]`, foot `"5 points apart. The next biggest split was 2, over Svíčková."` (tie between Pretzel and Svíčková at 2 goes to the more recent: make Svíčková's `createdAt` later). With every gap under 2: `null`. With one person: `null`.
  - `ateBestCard`: with 3 Prague Snacks averaging 5.3 and only Stops below 3 otherwise, Stop is Prague and line `"3 Snacks. Average 5.3 from both of you."`; with no Stop reaching 3: `null`.
  - One person: `topCards` gives one card, kicker `"Your top 5"`, every `otherLine` `null`; `jointCard` is `null`.
  - Three people: three top cards; `otherLine` starts `"Others"`; `splitCard` sides are the highest and lowest scorer.
- [ ] **Step 2: Run** `npx vitest run lib/wrapped/snack-cards.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS. Task-done tier.
- [ ] **Step 5: Commit** `feat(wrapped): the Snack cards`

---

### Task 3: Photo cards (engine)

**Files:** Create `lib/wrapped/photo-cards.ts`. Test `lib/wrapped/photo-cards.test.ts`.

**Produces:**

```ts
export function openingCard(input: WrappedInput, people: readonly WrappedPerson[], argument: string | null): Extract<WrappedCard, { key: "opening" }>
export function journalCard(input: WrappedInput, people: readonly WrappedPerson[]): Extract<WrappedCard, { key: "journal" }> | null
export function sameDayCard(input: WrappedInput, people: readonly WrappedPerson[]): Extract<WrappedCard, { key: "same-day" }> | null
export function closingCard(input: WrappedInput, people: readonly WrappedPerson[]): Extract<WrappedCard, { key: "closing" }>
export function entriesInOrder(input: WrappedInput, people: readonly WrappedPerson[]): WrappedEntry[]   // by date, then people order
```

Rules: spec §2, §5, §9. Byline dates: find the existing formatter in `lib/dates.ts` whose output is closest to "Tue 1 – Fri 25 December" and use it. Nights are `nightsBetween(startDate, endDate)`; Stops are `input.stops.length`. Polaroid `alt` is `"{name}, {formatDayMonth(date)}"`. Closing captions: `"{name} · {formatDayLabel(date)}"`; `line` is `null` with no photos; `photoCount` is the number of entries.

- [ ] **Step 1: Failing test** asserting:
  - `entriesInOrder` puts A before B on the same date.
  - `openingCard` with 30 entries gives 12 photos, first is entry 0 and last is entry 29 or the evenly sampled last index (`Math.floor(i * 30 / 12)` for `i` 0..11); with 5 entries gives 5; with 0 gives `photos: []` and `fallbackTones` equal to the Stops' tones in order; `line` uses the `argument`.
  - `journalCard` is `null` at 7 entries and a card at 8; a photo on a Gap day has `tone: null`; `legend` lists each Stop once in order; `foot` is `"8 photos over 5 days."` for 8 entries on 5 dates.
  - `sameDayCard` picks the date with the longest combined captions among dates where two people posted; ties to the later date; tone is that date's Stop tone, `"coral"` on a Gap day; `null` with one person; with three people posting shows the two longest captions.
  - `closingCard` has one polaroid per person who posted, at most three, each that person's latest-dated entry; `line` `"The last photo you took."` with one.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): the photo cards`.

---

### Task 4: Route, numbers and busiest day (engine)

**Files:** Create `lib/wrapped/journey-cards.ts`. Test `lib/wrapped/journey-cards.test.ts`.

**Produces:**

```ts
export function routeCard(input: WrappedInput, people: readonly WrappedPerson[]): Extract<WrappedCard, { key: "route" }>
export function numbersCard(input: WrappedInput): Extract<WrappedCard, { key: "numbers" }> | null
export function busiestCard(input: WrappedInput, people: readonly WrappedPerson[]): Extract<WrappedCard, { key: "busiest" }> | null
export const SPEED_KMH: Record<string, number>   // FLIGHT 800, TRAIN 110, BUS 60, CAR 70, FERRY 6, WALK 5
export const EARTH_KM = 40075;
```

Rules: spec §4 (rows 2, 3, 12), §5, §9. Distance is `haversineKm` from `lib/geo.ts`, rounded to whole km per leg. Leg label between Stops: `"{Mode} · {km} km"` with the mode capitalised ("Train"). `modeLine` counts every leg by mode, largest count first, joined with `" · "`, `null` when `input.legs` is `null` or empty. Tile tones in order: sky, sun, leaf, lilac for mode tiles; lilac then pink for longest and shortest when those are free, otherwise the next unused of the six. Category text for a busiest row is `categoryLabel` from `lib/categories.ts`.

- [ ] **Step 1: Failing test** asserting:
  - `routeCard`: rows alternate stop, leg, stop when exactly one leg joins two consecutive Stops; no leg row when none or two join them; a Stop's photo is its earliest entry, A's on a same-day tie, `null` with none; `modeLine` `"2 trains · 1 flight"`; `legs: null` gives no leg rows and `modeLine: null`.
  - `numbersCard`: `null` with one measurable leg and with `legs: null`; two flights of 16,300 km each with real times of 20 h 30 min each give a tile `{ big: "41 h", label: "in the air", small: "2 flights, 32,600 km" }` and no footnote; a train leg with no times gives a `big` starting `"≈"` and the footnote; a 4 km ferry with no times gives `"≈40 min"`; a leg whose `arrAt` is before its `depAt` is estimated, not negative; a leg with `from: null` is left out of everything; OTHER adds distance but no tile; five modes give four mode tiles; longest and shortest are between two Stops only and name them with `COPY.numbers.fromTo`; one Stop-to-Stop leg gives longest and no shortest; `earthPct` is capped at 100 and `earthLine` switches to "times round" at a ratio of 1 or more; no card field contains `"NaN"`.
  - `busiestCard`: `null` when no date has 3 Items and when `items` is `null`; picks the date with most, earlier on a tie; rows timed first by `startTime`, untimed after; 11 Items give 8 rows and `more` `"+ 3 more"`; 9 give 9 rows and `more: null`; polaroids are that date's entries captioned with the name alone.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): route, numbers and busiest day`.

---

### Task 5: Stylesheet, card shell and player context

**Files:**
- Create: `components/wrapped/wrapped.css`, `components/wrapped/card-shell.tsx`, `components/wrapped/player-context.tsx`, `components/wrapped/parts.tsx`
- Test: `components/wrapped/card-shell.test.tsx`

**Produces:**

```tsx
// player-context.tsx ("use client")
export interface WrappedPlayer { index: number; total: number; readOnly: boolean; goTo(i: number): void; close(): void }
export const WrappedPlayerContext: React.Context<WrappedPlayer | null>
export function useWrappedPlayer(): WrappedPlayer     // throws outside a provider

// card-shell.tsx
export function CardShell(props: { tone: WrappedTone; label: string; tripName: string; people: WrappedPerson[]; children: React.ReactNode }): JSX.Element

// parts.tsx — the reference's repeated pieces
export function Avatar(props: { person: WrappedPerson; index: number; size?: "sm" | "md" | "lg" }): JSX.Element
export function PolaroidFigure(props: { polaroid: Polaroid; width: number; tilt?: number; ratio?: string; style?: React.CSSProperties }): JSX.Element
export function PhotoTile(props: { polaroid: Polaroid; className?: string }): JSX.Element   // img, or a tinted span when photo is null
```

- `wrapped.css`: the reference's CSS between "Copy from here" and "end of copyable CSS", verbatim, minus the `.tw-stage*` block. Add: `.tw--cream` as the default-tone class; `.dark .tw--cream` taking the `.tw--dark` variables, not applied inside `[data-theme="light"]`; `.tw-name` (single line, ellipsis) and `.tw-clamp3` (three-line clamp); a third avatar style `.tw-av--c` (white). Load fonts the way the app already loads Bricolage Grotesque and Plus Jakarta Sans (`app/layout.tsx`); do not add a Google Fonts link. If `scripts/design-drift.ts` or a `globals*.test.ts` rejects the raw hex values, add the file to the existing exemption list the way other exempt files are listed, and say so in your report.
- `CardShell` renders `<article class="tw tw--{tone}" aria-label="{label}, card {index+1} of {total}">` with the progress bar (`total` segments, `index + 1` done), the avatars and Trip name, then the close button (`aria-label` `COPY.closeLabel`, calls `close()`), or a `.tw-tag` reading `COPY.readOnly` when `readOnly`. Tone `"ink"` maps to class `tw--dark`. `index`, `total`, `readOnly`, `close` come from `useWrappedPlayer()`.

- [ ] **Step 1: Failing test:** inside a provider with `index: 2, total: 5`, the shell has 5 progress segments with 3 marked `is-done`, and `aria-label` `"The route, card 3 of 5"`; clicking the close button calls `close`; with `readOnly: true` there is no close button and the text `Read only` is present; tone `"ink"` gives class `tw--dark`; `PhotoTile` with `photo: null` renders no `img`.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): stylesheet and card shell`.

---

### Task 6: Player

**Files:** Create `components/wrapped/wrapped-player.tsx`. Test `components/wrapped/wrapped-player.test.tsx`.

**Consumes:** `WrappedPlayerContext` from Task 5 (if Task 5's file is not there yet, write against the interface above; do not create it).
**Produces:**

```tsx
// "use client"
export function WrappedPlayer(props: { slides: React.ReactNode[]; closeHref: string; readOnly?: boolean; scrollLockKey?: string }): JSX.Element
```

Behaviour: spec §8, all of it. Render only the previous, current and next slide, in a track moved with `transform`. The current slide's root gets class `is-entering` for its first 500 ms. A tap is a pointer up within 10 px of its pointer down, and not on or inside `button, a, [data-no-tap]`. A horizontal drag past 25% of the width, or a fast flick, changes card; otherwise it springs back. A downward drag past 120 px closes, unless the drag began inside `[data-wrapped-scroll]` whose `scrollTop` is above 0. Closing navigates with `router.replace(closeHref)`. The backdrop is `#000`; at 600 px and wider the card box is 402 px by `min(874px, 100dvh - 48px)`; under 600 px it is the full viewport and the slide gets `data-bleed` so the stylesheet can drop the outer border, radius and shadow. `prefers-reduced-motion: reduce`: no transform transition, a 120 ms opacity crossfade. Add whatever CSS the player needs to `components/wrapped/wrapped-player.css` (your file), not `wrapped.css`.

- [ ] **Step 1: Failing test** (Testing Library, mock `next/navigation`): with three slides, a pointer tap at 80% of the width shows slide 2 and at 10% goes back; a tap on a `<button>` inside a slide does not move; a tap on the right of the last slide does not move; ArrowRight and ArrowLeft move; Escape calls `router.replace` with `closeHref`; a click on the backdrop closes; a consumer of `useWrappedPlayer()` inside a slide reads the right `index` and `total`, and `goTo(0)` returns to the first slide; a 200 px downward drag closes, but not when it starts in a `[data-wrapped-scroll]` element with `scrollTop` 40.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): the player`.

---

### Task 7: Traveller loader

**Files:**
- Create: `lib/wrapped/loader.ts`. Test: `lib/wrapped/loader.test.ts`
- Modify: `lib/travel-stats-loader.ts` (extract, no behaviour change)

**Produces:**

```ts
// lib/travel-stats-loader.ts
export function legEndPoints(
  t: { fromStopId: string | null; toStopId: string | null; depIsHome: boolean; arrIsHome: boolean },
  stopsById: ReadonlyMap<string, { lat: number | null; lng: number | null }>,
  home: LatLng | null,
): { from: LatLng | null; to: LatLng | null }

// lib/wrapped/loader.ts ("server-only"; the caller has already run requireTripAccess)
export async function loadWrappedInput(tripId: string, viewerId: string): Promise<WrappedInput | null>   // null when the Trip has no startDate
export function toWrappedPerson(u: TravellerLike): WrappedPerson   // name: travellerFirstName(u), initial: its first letter upper-cased
```

- `legEndPoints` is the `from`/`to` block now inline in `loadYourTravels`; `loadYourTravels` calls it. `lib/travel-stats-loader.test.ts` must pass unchanged.
- People: `tripMember` rows ordered by `createdAt` asc. Stops: dated Stops, `orderPlanStops`, minus `hiddenStopIds` from `loadSurpriseVisibility(tripId, viewerId)`; `tone` is `stopHue(sortOrder)`. Legs: every Transport of the Trip. Journal: entries whose photo `mime` starts with `image/`; photo URLs as `loadSnacks` builds them (`url`, `smallPhotoUrl(url)`). Snacks: as `loadSnacks` reads them, unmasked, keeping only Snacks the viewer has a Verdict on; `stopId` is `null` when its Stop is hidden. Items: `date` not null, `skipped: false`, plus the viewer's Surprise `where.item` filter from `loadSurpriseVisibility`. `endDate` falls back to `startDate`.

- [ ] **Step 1: Failing test**, in the style and with the db mock of `lib/snack-loader.test.ts`: a Snack the viewer has no Verdict on is absent; a Snack on a hidden Surprise Stop has `stopId: null` and that Stop is not in `stops`; a non-image Journal photo is absent; people are in join order; a skipped Item is absent; a Home-departing leg gets `from` equal to the Trip's Home point; a Trip with no `startDate` gives `null`.
- [ ] **Steps 2–5:** run (FAIL), implement, run `npx vitest run lib/wrapped/loader.test.ts lib/travel-stats-loader.test.ts` (PASS) + task-done tier, commit `feat(wrapped): read a Trip for its Travellers`.

---

### Task 8: Share link loader

**Files:** Create `lib/wrapped/share-loader.ts`. Test `lib/wrapped/share-loader.test.ts`.

**Produces:**

```ts
// the caller has resolved the link with findShareLink and checked includeJournal
export async function loadShareWrappedInput(link: {
  token: string; includeTransport: boolean; includeDailyPlans: boolean; showTravellers: boolean;
  trip: { id: string; name: string; startDate: string | null; endDate: string | null; homeName: string | null; homeLat: number | null; homeLng: number | null };
}): Promise<WrappedInput | null>
```

- `audience: "share"`. People: members in join order, named through `shareTraveller` (`lib/share/share-traveller.ts`) so a link shows the same names its other pages do. Stops: `loadShareStops` then `scheduledShareStops`, minus `loadSurpriseVisibility(tripId, null).hiddenStopIds`.
- Journal: `hiddenFromShares: false` and image photos only (the filter in `lib/share/journal.ts`); photo URLs `/share/{token}/journal-photo/{photoId}` and the same with `?size=sm`.
- Snacks: through `loadShareSnacks(tripId, token, { showPhoto })`, mapped from its `SnackView`s (those already obey the Share link Verdict rule and carry link-scoped photo URLs).
- Legs: `null` unless `includeTransport`; ends through `legEndPoints` (if Task 7 has not landed it yet, import it anyway and report).
- Items: `null` unless `includeDailyPlans`; else `date` not null, `skipped: false`, `hiddenFromShares: false`, plus the null-viewer Surprise filter, exactly as `app/share/[token]/page.tsx` filters Items (around its line 269).
- Do not import anything that reads a session. `lib/share/no-auth-boundary.test.ts` shows the rule; if it lists files, add this one.

- [ ] **Step 1: Failing test** (db mock as in `lib/share/snacks.test.ts`): an entry with `hiddenFromShares: true` is absent; an Item with `hiddenFromShares: true` is absent; `includeTransport: false` gives `legs: null`; `includeDailyPlans: false` gives `items: null`; every photo URL starts with `/share/{token}/journal-photo/`; a Snack one member has no Verdict on is absent.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): read a Trip for a Share link`.

---

### Task 9: Card components, journey and photos

**Files:**
- Create: `components/wrapped/cards/opening-card.tsx`, `route-card.tsx`, `numbers-card.tsx`, `journal-card.tsx`, `same-day-card.tsx`, `closing-card.tsx` (all under `components/wrapped/cards/`), and `components/wrapped/send-sheet.tsx`
- Test: `components/wrapped/cards/journey-photo-cards.test.tsx`

**Consumes:** Task 1 types and `COPY`; Task 5's `CardShell`, `Avatar`, `PolaroidFigure`, `PhotoTile`, `useWrappedPlayer` (write against the signatures in Task 5 if the files are not there yet; do not create them).
**Produces:** each card as `export function XCard(props: { card: Extract<WrappedCard, { key: K }>; tripName: string; people: WrappedPerson[] })`, and:

```tsx
export type ClosingActions =
  | { kind: "traveller"; links: { label: string; url: string }[]; settingsHref: string }
  | { kind: "share"; journalHref: string; homeHref: string };
export function ClosingCard(props: { card: ...; tripName: string; people: WrappedPerson[]; actions: ClosingActions })
export function SendSheet(props: { open: boolean; onClose(): void; links: { label: string; url: string }[]; settingsHref: string })
```

Markup: copy each card's body from its section of the reference HTML, swapping sample text for card fields and `.ph` spans for `PhotoTile`/`PolaroidFigure`. Specifics:
- Route: the list is `<ul class="tw-route__list" data-wrapped-scroll>`; the "N more Stops ↓" tag shows while the list can scroll further (count of Stop rows below the fold) and hides at the end.
- Every photo: the grid's column count starts at 6 and grows until `rows × tile + gaps` fits the measured free height (`ResizeObserver`); tiles are not buttons.
- Same-day captions use `.tw-clamp3`. The Trip name in the opening and any Stop name use `.tw-name` where the reference shows one line.
- Closing, traveller: "Send to family" with one link calls `navigator.share({ url, title: tripName })`, falling back to `navigator.clipboard.writeText(url)` and the app's existing toast; with more or none it opens `SendSheet` (use the existing sheet or dialog primitive in `components/ui`). "Watch again" calls `goTo(0)`. Closing, share: two links, `COPY.closing.seeAll(card.photoCount)` to `journalHref` and `COPY.closing.madeWith` to `homeHref`. Every button and link carries no special attribute: the player already ignores taps on `button, a`.

- [ ] **Step 1: Failing test** rendering each card in a player-context provider from a small fixture: opening shows title, byline, line and 12 tiles, and Stop-tone tiles when `photos` is empty; route shows each Stop name and nights and each leg label, and the list has `data-wrapped-scroll`; numbers shows `total`, each tile's three texts, and the footnote only when given; same-day caption element has class `tw-clamp3`; a 60-character Trip name's element has class `tw-name`; closing (traveller, one link) calls `navigator.share` with that URL on click; closing (traveller, no links) opens a sheet showing `No Share link shows the Journal yet.` and a link to `settingsHref`; closing (share) renders `See all 41 Journal photos` with `href` `journalHref` and no "Send to family"; "Watch again" calls `goTo(0)`.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): journey and photo cards`.

---

### Task 10: Card components, Snacks and busiest day

**Files:**
- Create under `components/wrapped/cards/`: `snack-joint-card.tsx`, `snack-top-card.tsx`, `snack-bottom-card.tsx`, `split-card.tsx`, `ate-best-card.tsx`, `busiest-card.tsx`
- Test: `components/wrapped/cards/snack-cards.test.tsx`

**Consumes / Produces:** as Task 9 (same prop shape, no `actions`).

Markup from the reference. Specifics: a `null` score in a score box or `.tw-score` shows `–`. With three or more `scores`, the joint card's boxes use a smaller number size so they fit one row. Scatter positions are the reference's six, scaled by measured width ÷ 354, using the first N. Snack names use `.tw-name`; split quotes use `.tw-clamp3`. Top card: avatar `index` is `card.personIndex`.

- [ ] **Step 1: Failing test:** joint shows the name, one box per score and the foot; a `null` score renders `–`; top shows kicker, headline, five rows with rank 1–5 and each `otherLine`, and no other-line element when it is `null`; bottom shows each `sub` and hides the foot when `null`; split shows both scores and comments; ate-best shows at most 6 polaroids and each tag; busiest shows each row's time, title and category, a row with `time: null` shows no time, and `more` when given; a 60-character Snack name's element has class `tw-name`.
- [ ] **Steps 2–5:** run (FAIL), implement, run (PASS) + task-done tier, commit `feat(wrapped): Snack and busiest day cards`.

---

### Task 11: Assemble, the Traveller page and the way in

**Files:**
- Create: `lib/wrapped/build.ts`, `components/wrapped/card-view.tsx`, `components/wrapped/wrapped-way-in.tsx`, `app/(focus)/trips/[tripId]/wrapped/page.tsx`
- Modify: `components/trip/home/phase-past.tsx` (render the way in first, phone and desktop), `lib/release-notes.ts`
- Test: `lib/wrapped/build.test.ts`, `components/wrapped/wrapped-way-in.test.tsx`, `app/(focus)/trips/[tripId]/wrapped/page.test.tsx`

**Produces:**

```ts
// lib/wrapped/build.ts
export function buildWrapped(input: WrappedInput): { cards: WrappedCard[]; people: WrappedPerson[] }
export function cardLabel(card: WrappedCard): string    // the aria label stem: the card's kicker, or the Trip-level name for opening ("Opening") and closing ("Closing")
```
```tsx
// components/wrapped/card-view.tsx
export function CardView(props: { card: WrappedCard; tripName: string; people: WrappedPerson[]; closing: ClosingActions }): JSX.Element
// components/wrapped/wrapped-way-in.tsx
export function WrappedWayIn(props: { href: string; nights: number; stops: number }): JSX.Element
```

- `buildWrapped`: `participants`, then `countedSnacks`, then the cards in spec §4 order, dropping `null`s. The opening's `argument` is the split card's `name`, or `null`.
- Page: follow `app/(app)/trips/[tripId]/journal/page.tsx` for params, `requireTripAccess` and slug handling. Work out the Trip's today as the Home page does (`tripTodayISO`) and `computeTripPhase`; when it is not `"past"`, or `loadWrappedInput` gives `null`, `redirect(tripPath(slug))`. Load the Trip's Share links with `includeJournal: true`; each link is `{ label, url: shareUrl(trip.name, token) + "/wrapped" }`. `settingsHref` is the Trip settings page at the Share links panel (give that card an `id="share-links"` if it has none). Render `<WrappedPlayer slides={cards.map(card => <CardView … />)} closeHref={tripPath(slug)} />` and import `wrapped.css`. `robots` noindex; title `Trip wrapped · {Trip name}`.
- Way in: a coral card with `COPY.wayIn.title`, `COPY.wayIn.line`, and a link styled as the primary button reading `COPY.wayIn.button`. Built from the existing `Card` and `Button` in `components/ui`, not from `wrapped.css`. `PhasePast` shows it above everything else in both layouts.
- Release note: add at the top of `RELEASE_NOTES`, `publishedAt` the current UTC time minus one minute (it must not be in the future; `lib/release-notes.test.ts` checks), text from spec §10.

- [ ] **Step 1: Failing tests:**
  - `build.test.ts`: the full two-person fixture gives keys `["opening","route","numbers","journal","same-day","snack-joint","snack-top","snack-top","snack-bottom","split","ate-best","busiest","closing"]`; with no Snacks the six Snack keys are absent; one person gives no `same-day`, one `snack-top`, no `split`; a person with no entries and no scored Verdicts is not in `people`; an input with no Stops, no entries, no Snacks, `legs: []`, `items: []` gives exactly `["opening","route","closing"]` and does not throw; the opening `line` ends `"and one argument about Glühwein."` only when `split` is present.
  - `page.test.tsx` (mock the loader, guards and `next/navigation` as neighbouring page tests do): a Travelling Trip redirects to the Trip's Home; a Past Trip renders the player with one slide per card; one journal-sharing link gives the closing card that link's URL ending `/wrapped`.
  - `wrapped-way-in.test.tsx`: shows `Trip wrapped`, `24 nights and 7 Stops, looked back on.`, and a link `Watch it` to `href`.
- [ ] **Step 2: Run** the three test files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** them plus `components/trip/home/phase-past.test.tsx`, `lib/release-notes.test.ts`, `app/route-conventions.test.ts`, `app/page-widths.test.ts` — PASS. Task-done tier.
- [ ] **Step 5: Commit** `feat(wrapped): Trip wrapped for Travellers` with trailer `Resolves-Feedback: cmxq03fk3000308l5041kmfal`.

---

### Task 12: The Share link page

**Files:**
- Create: `app/share/[token]/wrapped/page.tsx`. Test: `app/share/[token]/wrapped/page.test.tsx`
- Modify: `lib/share-visits/lists.ts` (`SHARE_PAGES` gains `"wrapped"`), `app/share/[token]/page.tsx` (the way in)

- Page: model it on `app/share/[token]/journey/page.tsx`. `findShareLink`; `notFound()` when there is no link, `includeJournal` is off, the Trip has no dates, or `shareStage(...)` is not `"after"`. `loadShareWrappedInput`, `buildWrapped`, then inside `<div data-theme="light" className="light">`: `ShareVisitRecorder` with `page="wrapped"` and `<WrappedPlayer readOnly closeHref={the link's front page} slides={…} />`. Closing actions: `{ kind: "share", journalHref: "/share/{token}/journey", homeHref: "/?ref=share&t=" + shareRefParam(token) }`. `dynamic = "force-dynamic"`, noindex, same metadata shape as the journey page.
- Front page: when the stage is `"after"` and `includeJournal` is on, render `WrappedWayIn` (href `/share/{token}/wrapped`) directly under the hero section. Do not add a new `ShareSection` key.
- Adding `"wrapped"` to `SHARE_PAGES`: follow every use of `SHARE_PAGES` and `SharePage` (`lib/share-visits/report.ts`, the Admin Share visits view, the recording action's validation). A `wrapped` open counts as an open of the link and needs no column of its own.

- [ ] **Step 1: Failing test** (mocks as `app/share/[token]/journey` tests use): not found when `includeJournal` is false; not found while the Trip is under way; for a Past Trip renders the player with `readOnly`, and the recorder with `page="wrapped"`; the closing card links to `/share/{token}/journey`.
- [ ] **Steps 2–5:** run (FAIL), implement, run it plus `lib/share-visits/*.test.ts`, `lib/share/no-auth-boundary.test.ts` and the front page's existing tests (PASS) + task-done tier, commit `feat(wrapped): Trip wrapped on a Share link`.

---

### Task 13: Local seed for checking it

**Files:** Create `scripts/seed-wrapped-demo.ts`. Modify `package.json` (script `db:seed:wrapped`).

- Refuses to run unless `DATABASE_URL` points at localhost (reuse the guard in `test/helpers/local-db.ts`). Takes the email of an existing local Traveller as its one argument; creates three more local Travellers ("Alex", "Jo", "Kit") if missing.
- Makes four Past Trips (ended 3 days ago), deleting earlier copies by name first:
  - `Wrapped: full` — the spec's sample: 7 Stops (London 3, Paris 4, Strasbourg 2, Munich 3, Salzburg 3, Vienna 5, Prague 4 nights), Home base Gold Coast with a point, flights out and back, trains between Stops with times on some and not others, a ferry in Prague; 2 Travellers; 41 Journal entries with captions of mixed length including one of 1400 characters; 37 Snacks with both Verdicts, among them the ten from Task 2's fixture, one Skipped, one with a 60-character name; 9 Items on the Munich day, 2 of them untimed; one Share link "Mum & Dad" with the Journal on.
  - `Wrapped: thin` — 2 Stops, 2 Travellers, 4 Journal entries, no Snacks, no Share link.
  - `Wrapped: solo` — 3 Stops, the one Traveller, 10 entries, 9 Snacks.
  - `Wrapped: three` — 3 Stops, 3 Travellers all posting and scoring, 12 Snacks.
- Photos: local files only, as `lib/demo/cover-image.ts` and `prisma/seed-demo.ts` do it; use at least four different images of different shapes. No network.
- Prints each Trip's `/trips/<slug>/wrapped` address and the Share link's `/share/<…>/wrapped` address.

- [ ] **Step 1:** Write the script.
- [ ] **Step 2:** Run `npm run db:seed:wrapped -- <a local Traveller's email>` against the Docker database (find a local Traveller with a read of the local `User` table). Expected: four addresses and one Share link address printed, exit 0. Run it a second time: same output, no duplicate Trips.
- [ ] **Step 3:** `npx tsc --noEmit` + `npx eslint scripts/seed-wrapped-demo.ts`.
- [ ] **Step 4: Commit** `chore(wrapped): a local seed of four Past Trips`.

---

### Task 14: Branch gates and screenshots (orchestrator)

- [ ] `npm test` (check the exit code, not the tail), `npm run build:local`, `npm run test:integration`.
- [ ] Dev server with `GOOGLE_MAPS`/Anthropic keys blank and their hosts blocked (memory: no paid APIs in local testing). Screenshot every card of `Wrapped: full` at 390 × 844 light, the opening and a cream card in dark, three cards at 390 × 720, one card at 1440 × 900, the Share link version's opening and closing, and the first and a Snack card of thin, solo and three.
- [ ] Fix what the screenshots show, then show them to Cam. No merge, push or `feedback:resolve`.
