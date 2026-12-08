# Health audit, 8 December 2026

A read-only audit of the code and the design, ahead of a native phone app in 2027. Nothing in
the app changed. Spec: `docs/superpowers/specs/2026-12-08-health-audit.md`.

## Summary

1. **One real bug, found by looking.** Chapter bands are off by one Stop on Plan, Jump to and
   Summary (H-01). It comes from a rule, not from the demo data, so any contiguous trip that
   recomputes its Chapters shows it.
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
| Capture | [`capture-notes.md`](2026-12-08-health-audit/capture-notes.md) | the commands, 229 + 8 captures at 402 (phone) and 1440 (desktop), light theme, local DB with paid APIs blocked; the coverage gaps |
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

Five of the top ten files draw something (sample cards, polaroid, stamp, the Trips card
skeleton). Their fix is shared constants, not tokens.

**Correction to part 1:** D-12's table says "nine categories". There are **eight**
(`lib/categories.ts:19-30`) on a nine-hue ramp (`lib/hues.ts:8`; coral belongs to no category).

## Part 2 in one screen: design review

The ten cross-page patterns are the useful unit. The single findings sit under them.

| pattern | findings |
|---|---|
| Chapter grouping off by one Stop | P2-12 (broken) |
| Map failure leaves holes; two fallback designs | P2-09 (broken), P2-20, P2-55, P2-59; D-11 |
| The Phase doesn't reach the primary action | P2-02, P2-08, P2-16, P2-22, P2-35, P2-44 (reopens G2 for Travelling) |
| Phone and desktop say different things | P2-01 (broken: Alpine says "No dates yet" and "20 weeks to go"), P2-06, P2-08, P2-29, P2-34 |
| Covers lead the phone Home | P2-05; S-06 |
| Half-empty cards and columns on desktop | P2-03, P2-07, P2-13, P2-56, P2-63; P2-62 may be an H4 regression |
| Things shown twice | P2-41, P2-45, P2-50, P2-52, P2-60 |
| Navigation loses your place | P2-11 (S4), P2-49 |
| Names cut off while counts keep their width | P2-24, P2-30, P2-32, P2-46; H2 |
| Avatars can't tell Travellers apart | P2-43 |

**Why the Chapter bug happens:**

- `chapterForStop` (`lib/chapters.ts:47`) places dated Stops by date, through `chapterForDate`. That check is inclusive at both ends (`lib/dates.ts:260`) and takes the first match.
- `chapterSpan` (`lib/chapter-span.ts`) ends each Chapter on its last Stop's departure day, which is the next Chapter's first arrival day. The self-heal (`recomputeChapterSpans`, `server/actions/stop-flow.ts`) runs it, so adjacent Chapters always share a boundary day.
- Every Stop that arrives on that day is therefore placed in the earlier Chapter.
- Only the suggester trims the seam (`lib/chapter-suggest.ts:240-253`), and no test covers `chapterSpan` or the seam.

## Part 3 in one screen: native readiness

| area | verdict |
|---|---|
| API surface | **Not ready.** 53 action modules, 190 operations; MCP reaches 69 (36%). Reads are RSC, and 17 pages import `db` directly. |
| Logic location | **Mostly ready.** 352 of 509 `lib` files are free of React, Next and Prisma (an import heuristic, so it includes about 11–24 server-only files). 156 of them also run in the browser and would be rewritten or served precomputed. |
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

Ranked by severity × reach. **Carries** means the fix still matters after the native port
(logic, API, tokens, content). **Web-only** means it matters only to this web app. Within the
same severity, carries ranks first.

| id | what | severity | reach | tag | source | batch |
|---|---|---|---|---|---|---|
| H-01 | Chapter bands off by one Stop: shared seam day plus inclusive `chapterForDate`. Fix the rule, and add a test for `chapterSpan` and the seam. | broken | Plan, Jump to, Summary on every chaptered trip | carries | P2-12 | A |
| H-02 | No app API. Write the ADR for the API shape over the existing action functions, reusing the `requireUser` seam; generate coverage from the allowlist test. | high | all 190 operations | carries | N-01, N-02, risk 1 | E |
| H-03 | Rewrite `DESIGN-BRIEF.md` §A from `globals.css`, fix the seven `COMPONENTS.md` contradictions, and point both at `tokens.json`. | high | every outside reader, the native spec | carries | D-12, D-13, N-06 | B |
| H-04 | Add a type scale (`--text-*`, for example 11/13/15/22/26/40) and move Button, Chip and Input onto it first. Replace the 39 `.text-label` copies. | high | 640 sites, 206 files | carries | D-02 | B |
| H-05 | One motion table: the CSS `--dur-*` values become the only set, and `lib/motion.ts` exports them in seconds. | med | 26 literal durations, 5 importers | carries | D-01 | B |
| H-06 | Spacing and radius tokens: `--spacing-gutter` (18px), swap the 71 radii that equal a token, choose steps for 12/22/18px, and retire `rounded-3xl` (a second name for 24px). | med | 94 + 149 sites | carries | D-03, D-04 | B |
| H-07 | One serialisable Trip read model (architecture card A). The warmer and Print consume it, and later the native store does. | high | offline, Print, native | carries | N-04, risk 2 | E |
| H-08 | Add a `channel` column to `PushSubscription` and route `lib/push.ts` through a sender per channel. One migration now. | med | push, Digest, Reminders | carries | N-05, risk 4 | E |
| H-09 | A token sign-in path (bearer plugin or a first-party OAuth client) and a `source` on `runAsTraveller`, so Activity stops saying "via Claude". | med | auth, Activity | carries | risk 3 | E |
| H-10 | Make the primary action follow the Phase on Home, Plan, Checklists and Settings. | high | 6 pages × 5 Phases | carries | pattern 2 | D |
| H-11 | Rough-dated trips (start date, no end date) contradict themselves about dates and Stops. | broken | Planning trips with rough Stops | carries | P2-01 | A |
| H-12 | Phone and desktop wording and markers disagree ("Firm up" vs "Pick your dates", "Add a place" vs "Add a stop", legend dots vs tiles). | med | Home, Plan, Wishlist | carries | pattern 5 | D |
| H-13 | Map failure: one fallback component that takes its content's height, replacing the big tile and the dashed panel. | broken (P2-09) | Home, Summary, Globe, Trips | web-only | pattern 1, D-11 | D |
| H-14 | Duplicated information: Journal dates, Travellers in Settings, the Print trip name, empty Activity, More beside the rail. | med | 5 pages | carries | pattern 6 | D |
| H-15 | Name truncation: let names take the width and counts shrink (hotel, To pay, transport, share URL). | med | 4 pages | carries | pattern 8, H2 | D |
| H-16 | Avatars: give each Traveller its own colour. | med | header, Activity, Notifications | carries | P2-43 | D |
| H-17 | Collapse hand-built cards and buttons onto `Card`/`Button` variants (add a Button `xl` size, a round icon button, and Share's card as `shadow={4}`), and keep one stat primitive (`StatCard`). | med | about 35 sites | web-only (feeds the spec) | D-05, D-09, D-10 | C |
| H-18 | Overlay family: one switch width (768), the nine raw DropdownMenus onto `ResponsiveMenu`, a body slot on `ConfirmDialog` for the nine hand-built confirms, and `stop-sheet` onto `Sheet`. | med | about 20 overlays | web-only | Part 1 §3, O-01–O-03 | C |
| H-19 | Desktop half-empty cards and columns (money cards with nothing to say, the right column under Day map, full-width cards holding one button). Check P2-62 against H4. | med | desktop Home, Day, Money, Trips | web-only | pattern 4 | D |
| H-20 | Navigation: the rail drops Reviews when the trip name wraps, and `/more`, What's new and Help light no tab. | med | shell | web-only | pattern 7, S4 | D |
| H-21 | Upload endpoint behind the token seam, and file routes that accept a bearer token. | med | 7 upload actions | carries | risk 7 | E |
| H-22 | Expose the per-Trip change stamp as a cheap read. | low | freshness | carries | risk 8 | E |
| H-23 | Small token fixes: one `--scrim` (Dialog and Sheet disagree, and Sheet lightens in dark), `--z-*` steps, the Day map route line off the retired blue. | low | 3 files | web-only | D-06, D-07, D-08 | B |

**Batches**, each a candidate spec:

- **A · Correctness:** H-01, H-11. Do first, because they show wrong facts.
- **B · Foundations:** H-03, H-04, H-05, H-06, H-23. This is also the native design spec.
- **C · Primitives:** H-17, H-18. Best done after B, so the variants use the new tokens.
- **D · Phase-aware design:** H-10, H-12, H-13, H-14, H-15, H-16, H-19, H-20.
- **E · Native groundwork:** H-02, H-07, H-08, H-09, H-21, H-22. Start with the H-02 ADR. H-08 is the cheapest win now.
