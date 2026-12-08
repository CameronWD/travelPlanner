# Health audit, 8 December 2026

A read-only audit of the code and the design, ahead of a native phone app in 2027. Nothing in
the app changed. Spec: `docs/superpowers/specs/2026-12-08-health-audit.md`.

## Summary

1. **Two correctness bugs, found by looking.**
   - Chapter bands are off by one Stop on Plan, Jump to and Summary (H-01). It comes from a
     rule, not from the demo data, so any contiguous trip that recomputes its Chapters shows it.
   - A trip with a start date and no end date contradicts itself: the phone Home says both
     "No dates yet" and "20 weeks to go" (H-11).
2. **The design system has no written truth.**
   - `DESIGN-BRIEF.md` §A describes the app as it was before Playground.
   - `COMPONENTS.md` contradicts the code in seven places.
   - The one correct token file (`design_handoff/playground/tokens.json`) is linked from neither (H-03).
3. **Three foundations are missing from the tokens.**
   - Type scale: 640 hand-typed font sizes, and the primitives are off-scale too (H-04).
   - Motion: two duration tables that disagree (H-05).
   - Spacing: the 18px gutter never became a token (H-06).

   In total, 1,624 raw values get past the tokens.
4. **The Phase rarely reaches the primary action.**
   - Home and Plan offer "Add a stop" mid-trip and after the trip.
   - Checklists opens on overdue Pre-trip tasks on Day 3.
   - Make it fit shows on a finished trip.

   Phone and desktop also say different things about the same trip (H-10, H-12).
5. **For a native app, the gap is the API, not the components.**
   - 190 operations are Server Actions, which a native client cannot call.
   - The Claude connection reaches 69 of them (36%), with auth built for Claude.
   - Offline works by caching HTML, so a native app inherits none of it (H-02, H-07).

## How this was run

| part | file | what it covers |
|---|---|---|
| Capture | [`capture-notes.md`](2026-12-08-health-audit/capture-notes.md) | the commands, 211 + 8 captured (229 + 8 planned) at 402 (phone) and 1440 (desktop), light theme, local DB with paid APIs blocked; the coverage gaps |
| 1 | [`part1-drift.md`](2026-12-08-health-audit/part1-drift.md) | token drift, primitives, overlays, docs drift: D-01 … D-13 |
| 2 | [`part2-design.md`](2026-12-08-health-audit/part2-design.md) | page by page in every Phase, the empty trip, overlays, cross-page patterns: P2-01 … P2-68 (66 findings: 3 broken, 33 rough, 30 nit) |
| 3 | [`part3-native.md`](2026-12-08-health-audit/part3-native.md) | API surface, logic location, web-only dependencies, spec readiness, ranked port risks: N-01 … N-06 |

**Reproduce the numbers:**

- Token drift: `npm run audit:drift`.
- Screenshots: `npm run audit:layout` with `LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440`. Exact env is in the capture notes.

**Coverage gaps:**

- No Day-at-check-in capture.
- Admin was not reviewable, because the dev user is not an Admin.
- 5 overlay triggers were not found.
- 11 of 15 overlay sheets were read only through the automatic checks.
- The dark theme was out of scope.

## Part 1 in one screen: design-system drift

| | |
|---|---|
| Raw values bypassing tokens | **1,624**, in 294 of 648 files. Another 55 are documented exceptions. |
| Font sizes | 640 (`text-[13px]` alone: 210), plus 244 leading and tracking values |
| Sizes, spacing, radii | 315 / 211 / 149. 71 of the radii equal an existing token, typed by hand. |
| Hand-copied `.text-label` | 39 |
| Hand-built cards / buttons / empty states | D-09 (about 20 sites, including the whole Share page), D-10 (12), D-11 (3) |
| Primitives nobody mounts | `AnimatedNumber`, `ThemeToggle`. `SectionHeader` has one user. |

Five of the top ten files draw something: the landing sample cards, the polaroid, the two
Trips cards (`trip-card`, `trip-card-hero`) and the Trips skeleton that copies their geometry.
Their fix is shared constants, not tokens.

## Part 2 in one screen: design review

The ten cross-page patterns are the useful unit. The single findings sit under them.

| # | pattern | findings |
|---|---|---|
| 10 | Chapter grouping off by one Stop | P2-12 (broken) |
| 1 | Map failure leaves holes; two fallback designs | P2-09 (broken), P2-20, P2-55, P2-59; D-11 |
| 2 | The Phase doesn't reach the primary action | P2-02, P2-08, P2-16, P2-19, P2-22, P2-35, P2-44 (reopens G2 for Travelling) |
| 5 | Phone and desktop say different things | P2-01 (broken: Alpine says "No dates yet" and "20 weeks to go"), P2-06, P2-29, P2-34 |
| 3 | Covers lead the phone Home | P2-05; S-06 |
| 4 | Half-empty cards and columns on desktop | P2-03, P2-07, P2-13, P2-56, P2-63; P2-62 may be an H4 regression |
| 6 | Things shown twice | P2-41, P2-45, P2-50, P2-52, P2-60 |
| 7 | Navigation loses your place | P2-11 (S4), P2-49 |
| 8 | Names cut off while counts keep their width | P2-24, P2-30, P2-32, P2-46; H2 |
| 9 | Avatars can't tell Travellers apart | P2-43 |

The # is the pattern's number in Part 2, which the fix list cites as "pattern N".

**Why the Chapter bug happens:**

- `chapterForStop` (`lib/chapters.ts:47`) places dated Stops by date, through `chapterForDate`. That check is inclusive at both ends (`lib/dates.ts:260`) and takes the first match.
- `chapterSpan` (`lib/chapter-span.ts:10-23`) ends each Chapter on its last Stop's departure day, which is the next Chapter's first arrival day.
- Two writers trim that seam: the suggester (`lib/chapter-suggest.ts:249-254`) and `firmUpTrip` (`server/actions/stops.ts:1116-1142`). The trim does not last. The self-heal, `recomputeChapterSpans` (`server/actions/stop-flow.ts:83-110`), runs `chapterSpan` with no trim after every later Stop write, and when Chapters are turned on, and so re-widens the band:
  - `createStop`, `updateStop`, `applyStopDates`, `makeStopRough` and `restoreStops` (`server/actions/stops.ts:253,521,839,1210,1589`);
  - `scheduleLoneStopTx` and `reflowSpanTx` (`server/actions/stop-flow.ts:156,256`);
  - `setChaptersEnabled`, when Chapters are turned on (`server/actions/trips.ts:796,799`).

  `firmUpSegment` also writes an untrimmed `chapterSpan` directly (`server/actions/stops.ts:999-1000`). The trim is undone, not missing.
- Every Stop that arrives on a shared day is therefore placed in the earlier Chapter.
- A likely second effect, read from the code and not reproduced: `chaptersOverlap` is inclusive too (`lib/chapters.ts:56-63`). `createChapter` and `updateChapter` refuse an overlap through it (`server/actions/chapters.ts:39-54`, called at `:76` and `:124`). `updateChapter` checks the stored dates even when only the name changes, so editing a Chapter whose band was recomputed onto a shared day may be refused as "Chapters cannot overlap". The comment at `server/actions/stops.ts:1117-1120` names this risk.
- Tests: `chapterSpan` has unit tests (`server/actions/stops.test.ts:3845-3888`), and both trims are tested (`server/actions/firm-up-trip.test.ts:111`, `lib/chapter-suggest.test.ts:184`). Nothing tests that a recompute keeps two adjacent Chapters disjoint (the `recomputeChapterSpans` tests at `stops.test.ts:3721-3781` use one Chapter each, and the two-Chapter fixture at `:920-923` has no shared day), or which Chapter shows a Stop that arrives on a shared day.

## Part 3 in one screen: native readiness

| area | verdict |
|---|---|
| API surface | **Not ready.** 53 action modules, 190 operations; MCP reaches 69 (36%). Reads are RSC, and 14 of 33 pages import `db` directly (17 files with the layouts). |
| Logic location | **Mostly ready.** 352 of 509 `lib` files are free of React, Next and Prisma (an import heuristic, so it includes about 15–23 server-only files). 156 of them also run in the browser and would be rewritten or served precomputed. |
| Web-only dependencies | **Partly ready.** Most have a native control. Offline (cached HTML) and push (Web Push in the schema) need redesigns. |
| Spec readiness | **Not ready.** The docs describe the wrong system, `tokens.json` is not linked, and there is no type scale, no single motion table and no state tables. |

The asset worth keeping is the identity seam: `requireUser()` asks for the acting Traveller
before the cookie (`lib/guards.ts:43-54`), so a token-authenticated app can run every action
and guard unchanged. What doesn't carry over is the wrapper around it:

- Redirects are allowed only to Claude's hosts.
- Output is text-only.
- Every write is labelled "via Claude".

**RN note:** under React Native most of the 156 browser-side modules can be imported as they
are. The API, offline and push gaps are the same.

## Ranked fix list

**Severity scale:** broken > high > med > low. **Broken** is carried over from Part 2: the
page shows a wrong fact or hides one. **High**, **med** and **low** are this report's
judgement of impact.

**Carries** means the fix still matters after the native port (logic, API, tokens,
content). **Web-only** means it matters only to this web app.

Rows are sorted by severity first, then carries before web-only, then reach (broader first,
by judgement; a tie keeps H-id order). The `rank` column gives that order. The H-ids are
labels and do not change when the order does.

| id | what | severity | reach | tag | source | batch | rank |
|---|---|---|---|---|---|---|---|
| H-01 | Chapter bands off by one Stop: `chapterSpan` gives adjacent Chapters a shared day, and the inclusive `chapterForDate` puts that day's Stop in the earlier one. Trim (or make exclusive) in every Chapter-span writer: `recomputeChapterSpans`/`chapterSpan`, and `firmUpSegment`'s direct write. Test a recompute on two adjacent Chapters. | broken | Plan, Jump to, Summary on contiguous trips whose Chapters were recomputed | carries | P2-12 | A | 1 |
| H-11 | Rough-dated trips (start date, no end date) contradict themselves about dates and Stops. The demo case is Alpine: `startDate: "2027-05-01"`, `endDate: null`, every Stop rough (`lib/demo/alpine-trip.ts:39,326-327`). | broken | Planning trips with rough Stops | carries | P2-01 | A | 2 |
| H-13 | Map failure: one fallback component that takes its content's height, replacing the big tile and the dashed panel. | broken (P2-09) | Home, Summary, Globe, Trips | web-only | pattern 1, D-11 | D | 3 |
| H-02 | No app API. Write the ADR for the API shape over the existing action functions, reusing the `requireUser` seam; generate coverage from the allowlist test. | high | all 190 operations | carries | N-01, N-02, risk 1 | E | 4 |
| H-03 | Rewrite `DESIGN-BRIEF.md` §A from `globals.css`, fix the seven `COMPONENTS.md` contradictions, and point both at `tokens.json`. Add the hue ramp to `tokens.json`, and write one state table (rest, pressed, disabled, loading, focus) for Button, Chip, Input and Card. | high | every outside reader, the native spec | carries | D-12, D-13, N-06, Part 3 §4, risk 6 | B | 5 |
| H-04 | Add a type scale (`--text-*`, for example 11/13/15/22/26/40) and move Button, Chip and Input onto it first. Replace the 39 `.text-label` copies. | high | 640 sites, 206 files | carries | D-02 | B | 6 |
| H-10 | Make the primary action follow the Phase on Home, Plan, Summary, Checklists and Settings (including Summary's "No dates yet" with no Set dates button, and Make it fit on a finished trip). | high | 5 pages, all 5 Phases evidenced (Sketching, Planning, Final prep, Travelling, Past) | carries | pattern 2, P2-19 | D | 7 |
| H-07 | One serialisable Trip read model (architecture card A). The warmer and Print consume it, and later the native store does. | high | offline, Print, native | carries | N-04, risk 2 | E | 8 |
| H-06 | Spacing and radius tokens: `--spacing-gutter` (18px), swap the 71 radii that equal a token, choose steps for 12/22/18px, and retire `rounded-3xl` (a second name for 24px). | med | 94 + 149 sites | carries | D-03, D-04 | B | 9 |
| H-25 | Decide which derived fields the API returns. List what the screens compute for themselves (Phase, Flags, Make it fit, nights, local dates), choose per field whether the API returns it, and pin each with a fixture both sides test against. | med | 156 browser-side `lib` modules; every screen that shows a derived field | carries | N-03, risk 5 | E | 10 |
| H-14 | Duplicated information: Journal dates, Travellers in Settings, the Print trip name, empty Activity, More beside the rail. | med | 5 pages | carries | pattern 6 | D | 11 |
| H-12 | Phone and desktop wording and markers disagree ("Firm up" vs "Pick your dates", "Add a place" vs "Add a stop", legend dots vs tiles). | med | Home, Plan, Wishlist | carries | pattern 5 | D | 12 |
| H-05 | One motion table: the CSS `--dur-*` values become the only set, and `lib/motion.ts` exports them in seconds. | med | 26 literal durations, 5 importers | carries | D-01 | B | 13 |
| H-09 | A token sign-in path (bearer plugin or a first-party OAuth client) and a `source` on `runAsTraveller`, so Activity stops saying "via Claude". Check whether offering Google sign-in on iOS brings in Sign in with Apple (App Store guideline 4.8). | med | auth, Activity | carries | risk 3 | E | 14 |
| H-08 | Add a `channel` column to `PushSubscription` and route `lib/push.ts` through a sender per channel. One migration now. | med | push, Digest, Reminders | carries | N-05, risk 4 | E | 15 |
| H-15 | Name truncation: let names take the width and counts shrink (hotel, To pay, transport, share URL). | med | 4 pages | carries | pattern 8, H2 | D | 16 |
| H-16 | Avatars: give each Traveller its own colour. | med | header, Activity, Notifications | carries | P2-43 | D | 17 |
| H-21 | Upload endpoint behind the token seam, and file routes that accept a bearer token. | med | 7 upload action files | carries | risk 7 | E | 18 |
| H-24 | Covers lead the phone Home: a gradient or stamp cover takes the first screen, and on Final prep pushes the hero below the fold. Decide the first-screen order and the cover's height. The header name (S6) and the cover colours (H7) are decided and not reopened. | med | phone Home, 3 Phases (Sketching, Final prep, Past) | carries | pattern 3, P2-05, S-06 | D | 19 |
| H-17 | Collapse hand-built cards and buttons onto `Card`/`Button` variants (add a Button `xl` size, a round icon button, and Share's card as `shadow={4}`), and keep one stat primitive (`StatCard`). | med | about 35 sites | web-only (feeds the spec) | D-05, D-09, D-10 | C | 20 |
| H-18 | Overlay family: one switch width (768), the nine raw DropdownMenus onto `ResponsiveMenu`, a body slot on `ConfirmDialog` for the nine hand-built confirms, and `stop-sheet` onto `Sheet`. | med | about 20 overlays | web-only | Part 1 §3, O-01–O-03 | C | 21 |
| H-19 | Desktop half-empty cards and columns (money cards with nothing to say, the right column under Day map, full-width cards holding one button). Check P2-62 against H4. | med | desktop Home, Day, Money, Trips | web-only | pattern 4 | D | 22 |
| H-20 | Navigation: the rail drops Reviews when the trip name wraps, and `/more`, What's new and Help light no tab. | med | shell | web-only | pattern 7, S4 | D | 23 |
| H-22 | Expose the per-Trip change stamp as a cheap read. | low | freshness | carries | risk 8 | E | 24 |
| H-23 | Small token fixes: one `--scrim` (Dialog and Sheet disagree, and Sheet lightens in dark), `--z-*` steps, the Day map route line off the retired blue. | low | 6 files (dialog, sheet, travels-map-card, navigation-progress, marker-filters, day-map) | web-only | D-06, D-07, D-08 | B | 25 |

**Not in the list:**

- Page-level rough findings from Part 2 that no H item covers: P2-14, P2-23, P2-27, P2-31,
  P2-33, P2-36, P2-42, P2-51, P2-53, P2-61 and P2-64. (P2-19 is folded into H-10.) Three of
  them show a wrong or missing fact and deserve a look before the rest:
  - P2-53: the Print Route list leaves out the outbound and return legs.
  - P2-61: an empty trip says "3 things to tidy up".
  - P2-27: a day that is over shows "Typical for Nov" weather as if it were a forecast.
- Part 3 risks 9 and 10 are left out on purpose. Risk 9 (Fork and Transport logic inline in
  actions) is worth doing only when Fork is next touched. Risk 10 (Google Maps with a Map
  ID) needs one check, that the iOS and Android SDKs apply the Map ID's cloud style, and no
  build until the port starts.

**Batches**, each a candidate spec:

- **A · Correctness:** H-01, H-11. Do first, because they show wrong facts.
- **B · Foundations:** H-03, H-04, H-05, H-06, H-23. This is also the native design spec.
- **C · Primitives:** H-17, H-18. Best done after B, so the variants use the new tokens.
- **D · Phase-aware design:** H-10, H-12, H-13, H-14, H-15, H-16, H-19, H-20, H-24.
- **E · Native groundwork:** H-02, H-07, H-08, H-09, H-21, H-22, H-25. Start with the H-02 ADR. H-08 is the cheapest win now.
