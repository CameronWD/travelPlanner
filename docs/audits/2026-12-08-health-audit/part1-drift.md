# Part 1: design-system drift

What the code standardises on, and where it disagrees. Read from source on
`audit/health-2026-12` on 8 December 2026. No app code changed. The scan is
`npm run audit:drift` (`scripts/design-drift.ts`). The commands to rerun every number
are in §5.

Findings carry IDs (D-xx). A finding that an earlier audit already holds cites that
audit's ID and is not described again.

## 1. Token drift

### Totals

The scan reads 648 non-test `.tsx`, `.ts` and `.css` files under `app/` and `components/`, and finds hits in 294 of them. It
skips tests, `.d.ts` files, CSS custom-property definitions (the tokens themselves),
comments and SVG path data. Anything that names a token through `var(--…)`, along with
`currentColor` and `transparent`, does not count as drift.

| kind | hits | documented exceptions | drift |
|---|---:|---:|---:|
| font size (`text-[Npx]`) | 640 | 0 | 640 |
| leading / tracking (`leading-[…]`, `tracking-[…]`) | 244 | 0 | 244 |
| `arbitrary-size` (w, h, size, min/max, border width) | 315 | 0 | 315 |
| `arbitrary-spacing` (p, m, gap, inset, translate) | 211 | 0 | 211 |
| `arbitrary-radius` | 149 | 0 | 149 |
| `duration-ms` | 90 | 33 in `app/globals.css` | 57 |
| `hex` | 14 | 13 | 1 |
| `inline-style-px` | 9 | 9 | 0 |
| `arbitrary-z` | 6 | 0 | 6 |
| `arbitrary-color` | 1 | 0 | 1 |
| `rgb` | 0 | 0 | 0 |
| `arbitrary-shadow` | 0 | 0 | 0 (see caveat) |
| **all** | **1,679** | **55** | **1,624** |

The script reports font size and leading/tracking together as `arbitrary-text` (884).
They are split here because they need different fixes.

**Documented exceptions.** These are not findings.

- **Hex (13).** `components/ui/logo.tsx` (3, ADR 0060 exemption). `components/ui/logo-loader.tsx` (2): the same brand coral, but ADR 0060 does not name this file. `components/ui/google-mark.tsx` (4, Google's own brand colours). `app/layout.tsx:36,52` (2, metadata that cannot read a CSS variable, explained at line 51). `app/manifest.ts:12-13` (2, the web manifest has the same limit).
- **Inline styles (9).** All are in `app/global-error.tsx` (ADR 0060 exemption: `globals.css` never loads there).
- **Durations (33)** in `app/globals.css`. All are `@utility` and keyframe durations. 14 of them are ambient loops of a second or more (`wx-*` weather, the marquee, `tp-pulse`, nav progress) that `--dur-*` was never meant to cover. The other 19 are UI motion: see D-01.
- **Outside the scan** (`lib/`): `lib/map/palette.ts` holds 36 hex values for map pins and lines, each mirroring a `globals.css` token (its header says so). `lib/og-card.tsx` holds 8, which ADR 0060 exempts and `lib/og-card.test.ts` pins.

**What the scan does not see.**

- **Shadows.** It counts 0 `arbitrary-shadow` because every arbitrary shadow names a token colour through `var(`, which the scan's `var(` rule excludes. There are 22 `shadow-[…]` classes that invent their own geometry. The primitive does it too: Button `primary` hovers to `shadow-[5px_5px_0_hsl(var(--coral))]` (`components/ui/button.tsx:19`), but the only coral shadow token is `--shadow-cta` at 4px. Others include `shadow-[4px_4px_0_hsl(var(--sun))]` (3) and `shadow-[3px_3px_0_hsl(var(--coral))]` (3).
- **CSS files** are checked only for hex, rgb and durations. The two CSS modules under `app/share/[token]/` (`trip-card.module.css`, `polaroid-photo.module.css`, 708 lines) hold 115 raw `px` values that are not counted.
- **Generated files.** There are none under `app/` or `components/`.

### Top 20 files

The second ranking drops `app/globals.css` and the documented exceptions. Its first 20
are the same files in the same order, apart from `app/globals.css`, so one table serves.
In the kind columns, font = `text-[Npx]`, l/t = leading and tracking, box = arbitrary-size,
space = arbitrary-spacing, rad = arbitrary-radius.

| # | file | hits | font | l/t | box | space | rad | other | what it is |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | `app/landing/sample-cards.tsx` | 78 | 25 | 13 | 23 | 17 | 0 | | illustration: a fan of sample cards at fixed positions |
| 2 | `components/weather/WeatherCard.tsx` | 38 | 21 | 9 | 3 | 3 | 2 | | product card, three sizes |
| — | `app/globals.css` | 33 | | | | | | 33 dur | keyframe utilities (exception) |
| 3 | `components/trips/trips-skeleton.tsx` | 33 | 3 | 2 | 15 | 4 | 9 | | mirrors the Trips card geometry |
| 4 | `components/new-trip/trip-preview.tsx` | 28 | 8 | 5 | 6 | 2 | 3 | 4 dur | New trip live preview |
| 5 | `components/trips/trip-card.tsx` | 27 | 12 | 6 | 4 | 3 | 2 | | Trips carousel card |
| 6 | `components/trips/first-trip-card.tsx` | 26 | 6 | 3 | 2 | 9 | 6 | | first-run card |
| 7 | `components/trips/trip-card-hero.tsx` | 23 | 8 | 6 | 4 | 3 | 2 | | Trips hero card |
| 8 | `app/share/[token]/day-by-day.tsx` | 22 | 15 | 2 | 2 | 1 | 2 | | Share page |
| 9 | `components/trip/home/desktop/countdown-tile.tsx` | 22 | 11 | 7 | 1 | 2 | 1 | | Home desktop tile |
| 10 | `components/trips/polaroid.tsx` | 22 | 1 | 0 | 4 | 9 | 8 | | Polaroid frame (illustration) |
| 11 | `components/ui/dialog.tsx` | 22 | 1 | 1 | 11 | 8 | 0 | 1 colour | the Dialog primitive |
| 12 | `components/money/cost-tile.tsx` | 20 | 10 | 7 | 0 | 2 | 1 | | Money tile |
| 13 | `components/trips/travels-map-card.tsx` | 20 | 8 | 0 | 2 | 2 | 4 | 4 z | Trips map card |
| 14 | `components/plan/leg-pill.tsx` | 19 | 2 | 0 | 4 | 13 | 0 | | Plan leg pill |
| 15 | `app/share/[token]/right-now-card.tsx` | 18 | 11 | 5 | 0 | 0 | 2 | | Share page |
| 16 | `components/trip/transport-form-dialog.tsx` | 18 | 10 | 0 | 1 | 0 | 5 | 2 dur | Transport form |
| 17 | `components/trips/cover-stamp.tsx` | 18 | 5 | 2 | 8 | 3 | 0 | | passport-stamp art |
| 18 | `app/share/[token]/journal-polaroids.tsx` | 17 | 4 | 4 | 5 | 4 | 0 | | Share page |
| 19 | `components/plan/mobile/stop-sheet.tsx` | 16 | 6 | 1 | 4 | 2 | 0 | 3 dur | phone Stop sheet |
| 20 | `components/trips/tally-card.tsx` | 16 | 8 | 5 | 0 | 1 | 2 | | Trips tally |

Five of the top ten draw something rather than lay something out: `sample-cards` (#1),
`trips-skeleton` (#3), `polaroid` (#10) and the two Trips cards, `trip-card` (#5) and
`trip-card-hero` (#7), whose 300×280 / 600×280 geometry the skeleton copies. A sixth,
`cover-stamp` (#17), is in the top twenty. Their fix is shared constants, not tokens. The skeleton
should read the card's sizes from one place, as `trips-skeleton.tsx:24-26` and
`trip-card.tsx:52-53` both hard-code `w-[300px] h-[280px] rounded-[24px]`.

### The top ten hotspots: what each raw value should be

The tokens are the `@theme inline` block in `app/globals.css:368-502` and the handoff's
`design_handoff/playground/tokens.json`. "None (propose)" means no token exists, and the
nearest Tailwind default would be the wrong answer.

| raw value | where (examples) | existing token it equals or should be |
|---|---|---|
| `rounded-[24px]` | `trips-skeleton.tsx:24`, `trip-card.tsx:53`, `first-trip-card.tsx:35`, `trip-card-hero.tsx:22` | `rounded-xl` (24px, `globals.css:462`) |
| `rounded-[20px]` | `WeatherCard.tsx:45` | `rounded-lg` (20px) |
| `rounded-[14px]` | `first-trip-card.tsx:50` | `rounded-md` (14px) |
| `rounded-[10px]` | `first-trip-card.tsx:10` | `rounded-sm` (10px) |
| `rounded-[22px]`, `rounded-[18px]`, `rounded-[8px]` | `trip-card.tsx:52`, `WeatherCard.tsx:45`, `trip-preview.tsx:187` | none. Between the 20/24 and 14/10 steps: pick a step |
| `p-[18px]`, `gap-[18px]`, `pr-[18px]`, `top-[18px]` | `trip-card.tsx:52`, `trips-skeleton.tsx:16,23`, `first-trip-card.tsx:35,38` | handoff `spacing.gutter` = 18px, which never reached `@theme` (D-03) |
| `py-[22px]`, `p-[20px_22px]` | `trip-card-hero.tsx:22`, `WeatherCard.tsx:45` | none (propose); the handoff has only `gutter-desktop` = 32px |
| `text-[13px]` | `trip-card.tsx:75`, `trip-card-hero.tsx:27`, `trip-preview.tsx:203` | none (propose), D-02 |
| `text-[11px]` + `tracking-[0.08em]` + uppercase | `first-trip-card.tsx:40`, `trip-preview.tsx:144`, `WeatherCard.tsx:54`, `countdown-tile.tsx:63` | `.text-label` (`globals.css:839`), D-02 |
| `text-[15px]` | `trip-card.tsx:31`, `first-trip-card.tsx:50`, `day-by-day.tsx` | none (propose); it is Button `lg` and Input's `sm:` size |
| `text-[26px] leading-[1.1] tracking-[-0.03em]` | `StatTile`, `StatCard`, `spend-so-far-card.tsx:40` | none (propose a stat-value style), D-05 |
| `text-[12px]`, `text-[16px]`, `text-[20px]` | `WeatherCard.tsx:63,102,80` | `text-xs`, `text-base`, `text-xl` (same px) |
| `tracking-[-0.03em]` | `countdown-tile.tsx:112`, `trip-card.tsx:32` | the `h1`–`h4` base tracking (`globals.css:831`): name it |
| `duration: 0.12` / `0.18` | `trip-preview.tsx:62,128,162` | `DURATION.fast` / none in JS, D-01 |
| `duration: 0.32` | `paid-bar.tsx:81` (outside the top 10, kept for D-01) | `--dur-slow` exists only in CSS, D-01 |

### Findings

**D-01 · Motion has two vocabularies that disagree.**

| step | `lib/motion.ts` (Motion, seconds) | `globals.css` and handoff `tokens.json` |
|---|---|---|
| fast | 0.12 (`motion.ts:8`) | `--dur-fast: 120ms` (`globals.css:198`) |
| base | **0.2** (`motion.ts:10`) | `--dur-base: 180ms` (`globals.css:199`) |
| slow | none | `--dur-slow: 320ms` (`globals.css:200`) |
| exit | **0.15** (`motion.ts:12`) | `--dur-exit: 200ms` (`globals.css:201`) |
| stagger | `STAGGER_STEP = 0.03` (`motion.ts:23`) | handoff `stagger: 40ms`; CSS uses `* 80ms` (`globals.css:656,662`) and `* 60ms` (`:695`) |

The hand-typed literals follow CSS, not `lib/motion`:

- `duration: 0.18` appears 17 times in 12 files, for example `components/ui/place-combobox.tsx:142,159`, `components/plan/ideas-box.tsx:19` and `components/plan/mobile/stop-sheet.tsx:79`.
- `duration: 0.32` appears 9 times in 8 files, for example `components/money/paid-bar.tsx:81-82` and `components/new-trip/new-trip-flow.tsx:47`.

Only 5 non-test files import `lib/motion`. The four day-carousel view transitions run at
150ms (`globals.css:881-887`), which is `DURATION.exit` and not any CSS token. One value
set (the CSS one, which the handoff also uses) should become the only set, with
`lib/motion.ts` exporting the seconds form of it. A native port needs exactly one.

**D-02 · There is no type scale, so the primitives themselves are off-scale.**

- `@theme` defines no `--text-*` tokens. The only type style is `.text-label` (`globals.css:839`: 11px, 700, uppercase, 0.08em).
- The de facto scale is 11 / 13 / 15px, and the primitives set it: Button `sm` and `md` are `text-[13px]` and `lg` is `text-[15px]` (`components/ui/button.tsx:28-30`), Chip is `text-[10px]` / `text-[11px]` (`components/ui/chip.tsx:23`), and Input is `sm:text-[15px]` (`components/ui/input.tsx:6`).
- Font-size literals: 640 across 206 files. The most common are `text-[13px]` (210), `[11px]` (107), `[15px]` (82), `[22px]` (30), `[10px]` (28), `[17px]` (23), `[28px]` (22) and `[26px]` (19).
- Only 51 of the 640 equal a Tailwind default size.
- 39 elements hand-copy `.text-label` as `text-[11px] … uppercase tracking-[0.08em]`. Among them: `components/trip/wishlist-board.tsx:353,369`, `components/money/cost-tile.tsx:59,73,86`, `components/trip/home/desktop/countdown-tile.tsx:63`, `components/trips/tally-card.tsx:56`, `components/weather/WeatherCard.tsx:54`, `components/plan/mobile/stop-sheet.tsx:107` and `components/shell/sidebar-nav.tsx:80`. The full list is in §5.

Proposal: add named `--text-*` steps to `@theme` (for example 11 / 13 / 15 / 22 / 26 / 40)
with their line heights and tracking. Then make Button, Chip and Input use them first, so
the call sites can follow.

**D-03 · The 18px gutter is a handoff token that never landed.**

- `design_handoff/playground/tokens.json` defines `spacing.gutter = 18px`. `@theme` has no spacing tokens.
- `p-[18px]` (31), `gap-[18px]` (31), `px-[18px]` (10), `pr-[18px]` (5) and the rest: 94 spacing hits in 50 files. The biggest users are `app/(app)/account/page.tsx` (9), `app/(app)/trips/page.tsx` (6) and `components/ui/dialog.tsx` (5).
- Button `md` itself is `px-[18px]` (`button.tsx:29`).
- A `--spacing-gutter` token makes these `p-gutter`. It also gives the native port the one number it needs.

**D-04 · Radius: half the arbitrary radii are an existing token typed by hand, and two names share 24px.**

- 71 of 149 arbitrary radii equal a token exactly: `rounded-[14px]` 34× (`rounded-md`), `[10px]` 13× (`rounded-sm`), `[24px]` 12× (`rounded-xl`), `[20px]` 11× (`rounded-lg`) and `[28px]` once (`rounded-2xl`, `app/share/[token]/right-now-card.tsx:148`).
- The rest are steps the scale does not have: `[12px]` 20× in 18 files, `[22px]` 13× in 10 files, `[18px]` 9×, `[16px]` 7× and `[3px]`/`[8px]` 17×.
- `rounded-3xl` (15 uses) is Tailwind's own `--radius-3xl: 1.5rem` = 24px. That is the same value as this theme's `rounded-xl` (`globals.css:462`). Confirmed by compiling: `.rounded-3xl { border-radius: var(--radius-3xl) }`. Two names, one radius.
- Examples: `components/trip/stay-card.tsx:26` and `app/share/[token]/share-route-list.tsx:34`.
- (Bare `rounded` is Tailwind's 0.25rem, not the theme's `--radius`. Checked; not drift.)

**D-05 · Two stat primitives with the same anatomy.**

- `components/ui/stat-card.tsx:17` (`StatCard`, used by `components/trip/home/phase-past.tsx` and `components/trip/home/budget-glance.tsx`) and `components/trip/home/stat-tile.tsx:23` (`StatTile`, used only by `app/(app)/trips/[tripId]/summary/page.tsx:408-418`) are both label → `text-[26px]` value → sub on a `Card` with `p-3.5` and the same tones.
- The 23 Nov sweep's rule 4 names `StatTile` as the standard, yet Trip home uses `StatCard`. Keep one: `StatCard` already carries `progress` and `big`.
- Hand-built copies:
  - `components/trip/spend-so-far-card.tsx:36-40`: already open in the 23 Nov sweep (Home, travelling phase).
  - `components/trip/home/desktop/countdown-tile.tsx:112-113`.
  - `components/money/cost-tile.tsx:73-89`: a `dl` of 19/26px values.

**D-06 · The overlay scrim has two colours.**

- `components/ui/dialog.tsx:77` paints `bg-[hsl(30_4%_11%/0.35)]`. Hue 30 matches no token: ink is `60 4% 11%`.
- `components/ui/sheet.tsx:61` paints `bg-foreground/40 backdrop-blur-sm`. In dark `--foreground` is cream, so that scrim lightens the page while Dialog's darkens it.
- One `--scrim` token for both.

**D-07 · The Day map's route line is the retired blue.**

- `components/trip/day-map.tsx:68` declares `ROUTE_COLOR = "#2563eb"` and uses it at lines 105, 110 and 112.
- The same file's comment at line 20 says the pins left `#2563eb` because ink on it fails contrast.
- `lib/map/palette.ts` says it is "the ONLY lib file allowed hex literals". The fix is a `hueHex(…)` there.
- This is the only undocumented hex in the scan.

**D-08 · Stacking has no scale.**

- `z-[500]` appears four times in `components/trips/travels-map-card.tsx:160,212,231,238`. That is a Leaflet-era value (Leaflet's panes sit at 400), and the map is now Google inside an `isolate` wrapper (`globals.css` `.tp-map`).
- Also: `z-[60]` (`components/navigation/navigation-progress.tsx:33`, above the z-50 dialogs) and `z-[1]` (`components/globe/marker-filters.tsx:23`).
- Four values with no names. Propose `--z-*` steps for map overlay, sticky, overlay and progress.

## 2. Primitives

### Catalogue against `components/ui/`

`components/ui/` holds 82 non-test modules. COMPONENTS.md's catalogue lists 13 of them;
DESIGN-BRIEF §A6 lists about 25.

Importer counts come from a source scan (§5) that leaves out tests. knip
(`--include files,exports,types`) flags no `components/ui` file, because tests count as
users. It found only two unused files, `.vitest.gates.config.ts` (untracked, not this
branch's) and `scripts/share-audit/fetch-photos.ts`, plus 27 unused exports and 18 unused
types, none of them under `components/ui`. The full knip output is kept with the task
report.

| primitive | non-test importers | note |
|---|---:|---|
| `animated-number` | 0 | listed in DESIGN-BRIEF §A6; nothing mounts it |
| `theme-toggle` | 0 | listed in DESIGN-BRIEF §A6; `components/ui/theme-provider.tsx:15` says "mounted nowhere" |
| `section-header` | 1 | `components/trip/packing-list.tsx:36,50`, with title only (no icon, count or action). COMPONENTS.md's reference consumer, `wishlist-board`, no longer uses it (D-13) |
| `tabs` | 1 | `app/(app)/trips/[tripId]/checklists/checklists-layout.tsx` |
| `icon` | 1 | `components/trip/vote-control.tsx` |
| `google-mark`, `logo-loader`, `motion-provider`, `toaster` | 1 each | single-mount by nature |
| `stat-card` | 2 | D-05 |
| `count-badge`, `skeleton`, `avatar`, `currency-row`, `range-calendar`, `dock` | 2 each | |
| `button` 160, `dialog` 62, `card` 56, `input` 44, `badge` 32, `field` 32, `error-panel` 30, `empty-state` 29 | | the well-used core |

`SectionHeader` was kept in ADR 0026 as a forward template "if a third usage does not
materialise". It now has one. The app's section headings are `.text-label` copies instead
(D-02, for example `components/trip/wishlist-board.tsx:353`), so the real shared heading
is a type style, not this component.

### Hand-built lookalikes

Not raised again: Help's walkthrough and key cards and the Day Journal card, which the
23 Nov sweep left alone on purpose ("Not swapped, because nothing would change").

**D-09 · Cards built by hand.**

This is not a re-raise of the "Card container shell (`CardShell`)" row in COMPONENTS.md's "Deliberately left duplicated" table (`COMPONENTS.md:381`). That row declined a shared shell because the card families varied in radius, padding and shadow, and a shell would have needed a flag for each. `Card` now has `radius` and `shadow` variants (`components/ui/card.tsx:31-32`), so most of the copies below need no new component, only variant props.

- `Card` is `rounded-lg border-2 border-border shadow-hard-2` (`components/ui/card.tsx:11,36`) and already has `radius` and `shadow` variants. These rebuild it with an off-step radius or shadow instead:
  - `components/money/refunds-waiting-card.tsx:19`: `rounded-xl … p-[18px] shadow-hard-3` = `<Card radius="xl" shadow={3}>`.
  - `components/trips/past-trip-card.tsx:10,21`: `rounded-[18px]` and `rounded-[24px] … shadow-hard-3`.
  - `components/trips/recently-deleted.tsx:70`, `components/trips/travels-map-card.tsx:218`, `components/trip/home/desktop/route-map-tile.tsx:179`: `rounded-[16px] … shadow-hard-1`.
  - `components/plan/jump-list.tsx:131` and `components/plan/plan-mini-map.tsx:56`: `rounded-[22px] … shadow-hard-4`.
  - `components/trips/install-nudge.tsx:85`: `rounded-2xl … shadow-hard-2`.
  - `components/trip/stay-card.tsx:26`: `rounded-3xl … bg-background shadow-hard-2`.
  - `components/trip/day/snacks-card.tsx:33`: a character-for-character copy of `journal-card.tsx:59` (the responsive radius and shadow the sweep left on Journal). Two copies now, so a `Card` variant would pay.
  - `components/trip/transport-card.tsx:89`: still the pre-Playground ADR 0029 shell (`rounded-xl border-[1.5px] border-dashed … shadow-soft hover:shadow-soft-lg`), and the only card with a 1.5px border.
- **The Share page has its own card.** It does not use `Card` at all:
  - `app/share/[token]/lately.tsx:15,44`, `share-route-list.tsx:34`, `after-route.tsx:85`, `right-now-card.tsx:148`, `snacks/snack-board.tsx:115`, `journey/journey-story.tsx:73`, `journey/journey-photo-grid.tsx:190` and `day-by-day-client.tsx:236`.
  - They agree with each other (`rounded-2xl`/`3xl`, `shadow-hard-4`) and with no `Card` default.
  - If Share's look is deliberate, it is one `Card` call with `shadow={4}` and a 24px radius, not ten hand copies.

**D-10 · Buttons built by hand.**

- **The outline pill.** `pressable inline-flex min-h-11 items-center rounded-full border-2 border-border bg-card px-4 text-[13px] font-bold` is Button `secondary` without its shadow. Five copies:
  - `app/share/[token]/snack-scoreboard.tsx:39`
  - `app/share/[token]/journal-polaroids.tsx:303`
  - `app/share/[token]/after-photos.tsx:77`
  - `app/share/[token]/day-by-day-client.tsx:431`
  - `components/plan/day-section.tsx:464` (`h-9`, `font-extrabold`)
- **The round icon button.** `grid size-11 place-items-center rounded-full border-2 border-border bg-card` appears at `components/plan/mobile/stop-sheet.tsx:169,185`, `components/new-trip/flow-progress-mobile.tsx:11` and `components/plan/plan-add-sheet.tsx:51`. Button `icon` is `size-11` but `rounded-md` (`button.tsx:31`), so each of these rebuilt it to get a circle. Button has `shape="pill"`; the icon size ignores it.
- **The missing Button size.** `h-14 px-6 text-[17px]` is laid over `<Button>` at three sites: `components/new-trip/step-from.tsx:48`, `step-where-past.tsx:95` and `step-actions.tsx:27`. That is an `xl` size the primitive lacks.

**D-11 · Empty and unavailable states built by hand.**

- `components/map/map-unavailable.tsx:6` (`MapUnavailable`) and `components/trip/route-map-fallback.tsx:26` (`MapFallback`) are the same dashed panel, icon row and 13px line, written twice. `MapFallback` is `MapUnavailable` with different words.
- `app/(app)/trips/[tripId]/budget/page.tsx:311` is an empty state (a dashed box with "Due dates will line up here") built by hand beside the `EmptyState` primitive (`components/ui/empty-state.tsx:25`).

Sheets and dialogs built by hand are covered in §3 (`stop-sheet`, the nine hand-built
confirms, `search-panel`).

## 3. Overlays since the structure audit (27 Nov)

| id | status on 8 Dec | evidence |
|---|---|---|
| O-01 menus have two phone forms | **Partly closed.** `ResponsiveMenu` landed on 30 Nov (`a60a7fcd`): a drag sheet below 768px and an anchored menu above. It has 14 users. Nine raw `DropdownMenu`s remain: `components/shell/back-to-trip-card.tsx:21`, `components/plan/idea-picker-menu.tsx:30`, `components/shell/trip-switcher.tsx:91`, `components/plan/day-section.tsx:404`, `components/plan/plan-header-actions.tsx:27`, `components/trip/notification-bell.tsx:92`, `components/trip/wishlist-add-menu.tsx:136`, `components/trip/fork-switcher.tsx:300`, `components/day/day-add-menu.tsx:120`. `day-add-menu` and `wishlist-add-menu` hand-switch to a sheet themselves (`day-add-menu.tsx:47`, `wishlist-add-menu.tsx:61`) rather than through `ResponsiveMenu`. | `components/ui/responsive-menu.tsx:40` |
| O-02 three breakpoints | **Open.** Dialog still switches at 640px (`lib/viewport.ts:2`). `Sheet` docked (`components/ui/sheet.tsx:15`) and `ResponsiveMenu` (`responsive-menu.tsx:40`) switch at 768px. The Plan's Stop open switches at 1024px (`components/plan/plan-body.tsx:111`, `components/plan/stop-open-body.tsx:120`). `ResponsiveMenu` added a fourth consumer of 768 and none of 640, so the gap the audit's rule closes is unchanged. | |
| O-03 five confirm styles | **Open.** `ConfirmDialog` still has no body slot (`components/ui/confirm-dialog.tsx:15-21`). The hand-built ones are unchanged: `components/trip/delete-stop-dialog.tsx:143`, `promote-fork-dialog.tsx:311`, `duplicate-trip-dialog.tsx:76`, `components/money/delete-paid-dialog.tsx:238`, `components/trip/settings/danger-zone.tsx:71`, `components/new-trip/flow-top-bar.tsx:85`, `components/trip/fork-switcher.tsx:132,207`, `components/trip/packing-templates-bar.tsx:164`. | |
| O-04 22 form Dialogs drop input on a stray tap | **Closed another way.** The discard guard moved into `DialogContent` itself (`69eb457d`, then `c0f59f57`, `e301f663`). Any Dialog that reports `useDialogDirty` asks first (`components/ui/dialog.tsx:43-68`). The 22 did not move onto FormDialog. The rule's "every edit goes through FormDialog" is now unnecessary for this reason. What is left is checking that each of the 22 reports dirty. | |
| O-05 Add Reminder form differs by width | Not checked in this part (Part 2 screenshots). | |
| O-06 Notes/Attachments built twice | **Open.** `components/trip/card-action-cluster.tsx:158,175` still render Dialogs on phones next to the popovers. | |
| O-07 docked Sheet modal vs non-modal | Not re-checked; no commit touched `whats-around-sheet.tsx` or the docked variant's modality since. | |
| `stop-sheet` on raw Radix | **Open.** `components/plan/mobile/stop-sheet.tsx:4` imports `@radix-ui/react-dialog` directly and paints its own full-screen frame (`:161`). | |

What still breaks the proposed rule (one form per job per width, switching at 768):

- the 640px Dialog gate (O-02);
- nine DropdownMenus with an anchored phone form (O-01);
- nine hand-built confirms (O-03);
- the two notes/attachments popovers (O-06);
- `stop-sheet`'s own frame.

The Dialog primitive also carries three phone sheet heights: `max-h-[90dvh]`/`min-h-[90dvh]`
(`dialog.tsx:399,403`), `max-h-[85vh]` (`:406`) and `h-[92vh]` (`:132`). The 92vh one
belongs to `size="full"`. A native port will want these named. The header and footer
padding in the same file implements the decided O7 (`dialog.tsx:372-373,549`). Tokenise it
if anything; do not change it.

## 4. Docs drift

**D-12 · DESIGN-BRIEF.md §A3–A8 describe the system before Playground.** The file was last
touched on 30 Nov, but its foundations section predates ADR 0060 (23 Sep). Every row
below is contradicted by the code.

| DESIGN-BRIEF says | code says |
|---|---|
| §A3 `--background 36 40% 97%`, `--primary` coral `12 84% 60%`, `--accent` teal | `--background 40 100% 98%`, `--primary` ink `60 4% 11%`, `--accent` coral `11 100% 65%` (`app/globals.css:89,101,105`) |
| §A3 `--border 30 20% 87%` (a pale line) | `--border 60 4% 11%`, ink, 2px (`globals.css:97`) |
| §A3 `--radius 1rem`, lg/md/sm `1 / 0.65 / 0.4rem` | `--radius 1.25rem`; lg 20, md 14, sm 10, xl 24, 2xl 28 (`globals.css:182,462-466`) |
| §A3 soft, warm, blurred shadows | hard offset shadows, no blur: `--shadow-1…5` (`globals.css:186-197`). `shadow-soft` is an alias for `--shadow-2` |
| §A3 `--over` rose `350 78% 50%` | `--over 11 73% 42%` (#B8391D), the same value as `--destructive` (`globals.css:111,113`) |
| §A4 display font Fraunces; heading sizes as clamps; body line-height 1.6 | Bricolage Grotesque (`app/layout.tsx:2,12-13`); fixed `h1` 2.25rem … `h4` 1.125rem (`globals.css:835-838`); body 14px / 1.4 (`globals.css:818-819`) |
| §A5 content column `max-w-5xl` (64rem) | `max-w-page-wide` 100rem (`globals.css:483`, ADR 0062) |
| §A5 top bar wordmark in Space Grotesk, with a 🛖 | Logo component, no emoji (`components/ui/logo.tsx`) |
| §A6 Button `rounded-md`, `lg` h-12 | `rounded-full` by default, `lg` `h-[52px]` (`components/ui/button.tsx:30,34`) |
| §A6 Card `rounded-2xl border shadow-soft` | `rounded-lg border-2 shadow-hard-2` (`components/ui/card.tsx:11,36`) |
| §A6 lists `AnimatedNumber`, `ThemeToggle` | neither is mounted (§2) |
| §A7 six categories on Tailwind's named palette, map hexes `#0ea5e9`… | eight categories (`lib/categories.ts:19-30`) on a nine-hue ramp (`lib/hues.ts:8`); map hexes from `lib/map/palette.ts` |
| §A8.3 Leaflet maps, no dark tile style | Google Maps through `GoogleMapFrame` (`components/map/google-map-frame.tsx`), themed through `dark` |
| intro "~20 primitives … ~140 components" | 82 non-test modules in `components/ui/` |

For a native port this file is the one an outside designer would read first, and §A is
wrong from its first table. Rewrite §A from `globals.css` or mark it superseded.

**D-13 · COMPONENTS.md contradicts the code in seven places.**

| COMPONENTS.md says | code says |
|---|---|
| "Icon-button size standard: all icon buttons `size-8` … `<Button size="icon" className="size-8">`" (also ADR 0029 §1) | Button `icon` is `size-11` (`components/ui/button.tsx:31`). Of 47 `size="icon"` call sites, 23 add `size-8`, 20 keep the 44px default, 2 use `size-7` and 2 use `size-10` (a scan that reads across lines, §5). The standard is half-applied, and the primitive's default disagrees with it. |
| "Card treatment (single standard): `bg-card` `rounded-xl` `shadow-soft` `px-4 py-3` `gap-2.5`" (also ADR 0029 §3) | `Card` defaults to `rounded-lg` (20px, not 24) and `shadow-hard-2`, with no padding or gap (`components/ui/card.tsx:11,36`). Call sites pick `p-3.5`, `p-4` or `p-[18px]`. |
| Money tokens: "`text-over` … Rose (light `--over: 350 78% 50%`…)" | `--over` is `11 73% 42%`, identical to `--destructive` (`app/globals.css:111,113`). The "over, not destructive" rule now has no visible difference in light. |
| `pinHex(category)`: "map-pin hex (Tailwind-500 shade)" | the hue-ramp fill from `lib/map/palette.ts` through `hueHex` (`lib/map/pins.ts:8-10`) |
| `<SectionHeader>` reference: `components/trip/wishlist-board.tsx` | not imported there; wishlist group headings are hand `.text-label` copies (`wishlist-board.tsx:353`). One consumer is left (`packing-list.tsx`). |
| ADR 0026 / COMPONENTS.md: `createMapLoader` "wraps a Leaflet component" (ADR 0026 §1) | COMPONENTS.md's catalogue row was updated to Google; ADR 0026 still says Leaflet. Historical ADR, low priority. |
| The 13-row catalogue reads as the primitive list | 82 modules exist; `StatCard`, `Chip`, `Segmented`, `ResponsiveMenu`, `EmptyState`, `PageHeader`, `ErrorPanel` and `Dock` are each used 2–30 times and are not catalogued. |

## 5. Reproduce

From the repo root on `audit/health-2026-12`:

```sh
npm run audit:drift -- --json <out dir>/drift.json
npx knip --include files,exports,types
npx vitest run scripts/design-drift.test.ts
```

The split by value (token-equal radii, the 18px count, duration buckets, font size against
leading/tracking) is a small script over that JSON:

```js
// classify.mjs (run from the directory holding drift.json)
import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync("./drift.json","utf8"));
const R={10:"rounded-sm",14:"rounded-md",20:"rounded-lg",24:"rounded-xl",28:"rounded-2xl"};
const T={12:"text-xs",14:"text-sm",16:"text-base",18:"text-lg",20:"text-xl",24:"text-2xl",30:"text-3xl",36:"text-4xl",48:"text-5xl",60:"text-6xl",72:"text-7xl"};
const spacingStep=px=>(px%4===0||[2,6,10,14].includes(px))?px/4:null;
const DUR={120:"--dur-fast",180:"--dur-base",200:"--dur-exit",320:"--dur-slow"};
const out={};const bump=(kind,cls)=>{out[kind]??={};out[kind][cls]=(out[kind][cls]||0)+1};
for (const h of d.hits){
  const px = (h.raw.match(/-\[(-?\d+(?:\.\d+)?)px\]$/)||[])[1];
  if (h.kind==="arbitrary-radius"){ bump(h.kind, px&&R[+px]?"equals token":"off-scale"); }
  else if (h.kind==="arbitrary-text" && h.raw.startsWith("text-")){ bump("text-size", px&&T[+px]?"equals scale":(px?"off-scale "+px:"other")); }
  else if (h.kind==="arbitrary-text"){ bump("leading/tracking", h.raw.split("-[")[0]); }
  else if (h.kind==="arbitrary-spacing"||h.kind==="arbitrary-size"){ bump(h.kind, !px?"calc/%/vh/other": (+px===18?"18px (gutter)": spacingStep(+px)!==null?"equals spacing step":"off-scale")); }
  else if (h.kind==="duration-ms"){ const m=h.raw.match(/(\d*\.?\d+)(m?s)?\]?$/); let ms=m?+m[1]*(m[2]==="s"||(!m[2]&&+m[1]<10)?1000:1):NaN; bump(h.kind, DUR[Math.round(ms)]?"equals --dur-* value":(h.file==="app/globals.css"?"globals.css other":"other")); }
}
console.log(JSON.stringify(out,null,1));
```

Importer counts per `components/ui` module (tests excluded), run from the repo root:

```js
// ui-imports.mjs
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const files = ["app","components","lib"].flatMap(d => readdirSync(d,{recursive:true,encoding:"utf8"}).map(f=>path.join(d,f))).filter(f=>/\.(ts|tsx)$/.test(f)&&!/\.test\./.test(f));
const texts = files.map(f=>[f,readFileSync(f,"utf8")]);
const ui = readdirSync("components/ui").filter(f=>/\.(ts|tsx)$/.test(f)&&!/\.test\./.test(f)).map(f=>f.replace(/\.tsx?$/,""));
const rows = ui.map(n=>{
  const re = new RegExp(`from\\s+["'](?:@/components/ui/|\\./|\\.\\./ui/|\\.\\./\\.\\./ui/)${n}["']`);
  const users = texts.filter(([f,t])=>f!==`components/ui/${n}.tsx`&&f!==`components/ui/${n}.ts`&&re.test(t)).map(([f])=>f);
  return [users.length,n,users.length<=2?users.join(", "):""];
}).sort((a,b)=>a[0]-b[0]);
for (const r of rows) console.log(r.join("\t"));
```

This matches `./<name>` from any directory, so a same-named local file could inflate a
count. Every row in §2 with two importers or fewer was checked by hand against its
`@/components/ui/<name>` import.

Other one-liners used above:

```sh
# .text-label copies (D-02): 39
grep -rnE "text-\[11px\][^\"]*tracking-\[0.08em\]|tracking-\[0.08em\][^\"]*text-\[11px\]" app components --include='*.tsx' | grep -v test | grep uppercase
# arbitrary shadows with token colours (§1 caveat): 22
grep -rnoE "shadow-\[[^] \"]+\]" app components --include='*.tsx' --include='*.ts' --exclude='*.test.*'
# raw px in Share CSS modules (§1 caveat): 115
grep -rnoE "\b[0-9.]+px\b" app components --include='*.module.css' | wc -l
# icon-button sizes across lines (D-13): 47 sites, 23 size-8
node -e 'const fs=require("fs"),p=require("path");const files=["app","components"].flatMap(d=>fs.readdirSync(d,{recursive:true}).map(f=>p.join(d,f))).filter(f=>f.endsWith(".tsx")&&!f.includes(".test."));let n=0,o={};for(const f of files){for(const m of fs.readFileSync(f,"utf8").matchAll(/<Button\b[^>]*?size="icon"[^>]*?>/gs)){n++;const s=(m[0].match(/\bsize-(\d+)\b/)||[])[1]||"default";o[s]=(o[s]||0)+1}}console.log(n,o)'
```

The 39 `.text-label` copies (D-02): `app/(app)/whats-new/page.tsx:78`,
`app/share/[token]/lately.tsx:16,49`, `app/share/[token]/share-rows.tsx:161`,
`app/share/[token]/right-now-card.tsx:125,150,226`, `app/share/[token]/trip-card.tsx:191`,
`components/ui/currency-row.tsx:29`, `components/new-trip/trip-preview.tsx:144`,
`components/new-trip/step-cover.tsx:127`, `components/globe/globe-invite-button.tsx:71,95`,
`components/globe/marker-list.tsx:44`, `components/shell/sidebar-nav.tsx:80`,
`components/plan/stay-panel.tsx:209`, `components/plan/chapter-divider.tsx:24`,
`components/plan/mobile/stop-sheet.tsx:107`, `components/trip/month-grid.tsx:128`,
`components/trip/stay-card.tsx:33`, `components/trip/timeline.tsx:222`,
`components/trip/wishlist-board.tsx:353,369`, `components/trip/ai-activity-suggestions.tsx:127`,
`components/trip/details-sheet.tsx:16`, `components/trip/try-list-ticks.tsx:35`,
`components/trip/home/desktop/spend-so-far-tile.tsx:21`, `components/trip/home/desktop/today-tile.tsx:29`,
`components/trip/day/day-ideas-rows.tsx:39`, `components/trip/day/day-header.tsx:152`,
`components/trip/home/desktop/trip-cost-tile.tsx:34`, `components/trip/home/desktop/countdown-tile.tsx:63`,
`components/money/rates-strip.tsx:52`, `components/money/cost-tile.tsx:59,73,86`,
`components/trips/tally-card.tsx:56`, `components/weather/WeatherCard.tsx:54`,
`components/trips/tally-empty.tsx:6`.

Some `.text-label` copies use `font-extrabold` where the class uses 700, for example
`wishlist-board.tsx:353`. Swapping them would change the weight by one step.
