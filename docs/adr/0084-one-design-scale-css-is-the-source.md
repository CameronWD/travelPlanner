# 0084 — One design scale; CSS is the source and the JSON is kept in sync by a test

## Status
Accepted (2026-12-08). Decided in design-foundations batch B (`docs/superpowers/specs/2026-12-08-design-foundations-batch-b.md`). Amends ADR 0029: icon-button size, card shell and the `--over` colour.

## Context
The health audit (`docs/audits/2026-12-08-health-audit/part1-drift.md`) found
the app's visual values drifting: off-scale font sizes and radii, 22 hand-made
`shadow-[…]` values, soft and hard shadows side by side, durations that
disagreed between CSS and `lib/motion.ts`, and raw `z-[500]`, `z-[60]` and
`z-[1]`. The written system had slipped too: COMPONENTS.md and DESIGN-BRIEF.md
still described HSL colours, a serif display font, `shadow-soft` and `size-8`
icon buttons that the code no longer had (D-13).

`design_handoff/playground-2/tokens.json` held some of the values and nothing
checked it against `app/globals.css`. A second copy that nothing checks is a
copy that is wrong within a month. The 2027 native port needs one correct spec
to build from.

## Decision
1. **One set of scales.** Every value in `app/` and `components/` maps onto
   these, defined in `app/globals.css`:
   - Type: `text-caption` 11, `text-meta` 13, `text-body` 15, `text-title` 17,
     `text-section` 22, `text-page` 28, `text-display` 40, each carrying its
     line-height and tracking. The page body goes from 14 to 15.
   - Radius: 10, 14, 20, 24 and full (`rounded-sm` to `rounded-xl`,
     `rounded-full`).
   - Shadow: `shadow-hard-1` to `shadow-hard-4`, `shadow-pressed`, and one
     `shadow-pop` at one offset with a hue class (`shadow-pop-coral`, `-sun`,
     `-teal`, `-ink`, `-current`). Soft shadows are removed.
   - Weight: semibold, bold, extrabold.
   - Spacing: Tailwind's scale plus `--spacing-gutter` (18px).
   - Motion: `--dur-fast` 120ms, `--dur-base` 180ms, `--dur-slow` 320ms,
     `--dur-exit` 200ms, `--dur-stagger` 40ms; `lib/motion.ts` exports the same
     values in seconds.
   - Z: `z-sticky` 1, `z-overlay` 50, `z-progress` 60, `z-map-overlay` 500.
   - One `--scrim`, used by Dialog and Sheet.
2. **CSS is the source.** `app/globals.css` is where a token is changed.
   `design/tokens.json` mirrors it (and carries the hue ramp, scrim and z), and
   `design/tokens.test.ts` fails if the JSON and the CSS disagree on the hue,
   scrim, type, radius, shadow, duration, easing, spacing and z groups. The
   colour, border, font and breakpoint groups are in the JSON but not checked.
3. **The tokens are the only way to say it.** ESLint (`eslint.config.mjs`,
   group `design`) bans raw `text-[Npx]`, `rounded-[…]`, `shadow-[…]`,
   `z-[N]`, Tailwind's `text-xs` to `text-4xl`, `rounded-2xl|3xl` and
   `font-medium|light|thin|black` outside the exempt list
   (`scripts/design-exempt.json`). A drift baseline
   (`scripts/design-drift.baseline.json`) lets the counts of what remains only
   fall.
4. **Button has two icon sizes**, `icon` (44px) and `icon-sm` (32px with a 44px
   hit area). This amends ADR 0029 §1.
5. **Exemptions, kept few and written down.**
   - Art: `app/landing/sample-cards.tsx`, `components/trips/polaroid.tsx`,
     `components/trips/cover-stamp.tsx` and `components/weather/**` keep their
     own sizes. Hero text of 48px or more and micro text under 10px become
     named local constants with a per-line `eslint-disable-next-line` and a
     reason.
   - `env()` and `calc()` safe-area spacing stays arbitrary; it has no scale
     equivalent.
   - Tweens of 0.5s or less snap to a duration step; longer ones are ambient or
     art and stay named constants. Animation delays and reduced-motion fades
     stay off the scale.
   - Arbitrary `tracking-[…]` and `leading-[…]` are frozen by the baseline,
     not mapped.
6. **Rules the mapping settled.**
   - A lifting thing rests one hard step below its lift; when the lift would
     pass `hard-4`, the rest drops a step.
   - Inputs are 16px on coarse pointers, by one base-layer rule that sets the
     three small type tokens to 16px on `input`, `textarea` and `select`, so no
     input carries its own `text-base`.
   - The accent shadow is `shadow-pop`, not `shadow-accent`: `--color-accent`
     exists and Tailwind 4 resolves `shadow-<x>` against colours too.
   - Tailwind's default `text-*` and `rounded-*` scales stay in the theme and
     lint bans them; removing them would unstyle misses silently.
   - Tailwind's named `z-10` to `z-50` stay allowed; `z-sticky` only replaces
     `z-[1]`.
7. **The docs follow.** DESIGN-BRIEF.md §A is written from the tokens and
   points at the JSON and the CSS; Part C is marked pre-Playground. COMPONENTS.md
   has its seven D-13 contradictions fixed, the catalogue gains the missing
   primitives, and Button, Chip, Input and Card have state tables.

## Considered options
- **JSON as the source, CSS generated from it.** Rejected: it adds a build step
  and a generated file to review for a token set that changes a few times a
  year. A test that compares the two catches the same drift with no new moving
  part.
- **Remove Tailwind's default scales from the theme.** Rejected: a missed
  `text-lg` would silently lose its size instead of being flagged.
- **A lint dependency for design tokens.** Rejected: ESLint's own
  `no-restricted-syntax` does the job with no new package.

## Consequences
- A new value has to be a token or a documented exception; the lint and the
  baseline say so at commit time.
- Changing a token means editing the CSS and the JSON in one commit; the test
  stops the merge if one is missed.
- The colour, border, font and breakpoint JSON groups can still drift from the
  CSS.
- The `--over` and `--destructive` colours are the same today, which weakens the
  "over, not destructive" rule from ADR 0029 §4. Whether they should differ is
  open; the tokens stay separate.
- Some elements changed look slightly with the mapping (3–4px corners, 5px
  shadows, 800 to 700 label weight, durations snapped by 20 to 80ms). These were
  accepted as the cost of one scale.
