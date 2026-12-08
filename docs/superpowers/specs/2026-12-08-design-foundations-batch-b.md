# Design foundations, batch B — spec

Agreed with Cam on 2026-12-08. Source: health audit (`docs/audits/2026-12-08-health-audit.md`) H-03, H-04, H-05, H-06, H-23 and part 1 (`part1-drift.md`, D-01…D-13). Runs on its own branch after batch A merges.

## Goal

Align the app onto a small set of scales, make the tokens the only way to express them, and make the written design system true — so the web app is consistent and the 2027 native port has one correct spec.

## Scales (every value in `app/` and `components/` maps onto these)

| | steps |
|---|---|
| **Type** (named tokens carrying line-height + tracking) | 11 label · 13 meta · **15 body** · 17 card title · 22 section · 28 page title · 40 display |
| Type mapping | 10–11→11 · 12–13→13 · 14–16→15 · 17–19→17 · 20–24→22 · 26–30→28 · 32–44→40. Tailwind `text-xs/sm/base/lg/xl/2xl/3xl/4xl` map by their px the same way. The page body default goes 14→15. `.text-label` becomes the 11 step; its 39 hand copies use it. |
| **Radius** | 3–4px (incl. bare `rounded`) → full · 8–12 → 10 · 14–16 → 14 · 18–22 → 20 · 24 / 28 / `rounded-2xl` / `rounded-3xl` → 24 · full |
| **Shadow** | `hard-1`…`hard-4` (`hard-5` → 4; `soft`/`soft-lg` → 2) · one `shadow-accent` with a colour variable at one offset, replacing `shadow-cta` and the 22 hand-made `shadow-[…]` |
| **Weight** | semibold · bold · extrabold (`font-medium` → semibold; the 3 `font-normal` resets stay) |
| **Spacing** | `--spacing-gutter` = 18px (→ `p-gutter` etc.); other off-scale arbitrary spacing → nearest Tailwind step |
| **Motion** | the CSS table is the only one: fast 120ms, base 180ms, slow 320ms, exit 200ms, stagger 40ms. `lib/motion.ts` exports the same values in seconds; every hand-typed duration snaps to a step. Ambient loops (weather, marquee, pulse, nav progress) are exempt as documented. |
| **Small tokens (H-23)** | one `--scrim` used by Dialog and Sheet (correct in dark — Sheet must not lighten the page); `--z-*` steps for map overlay, sticky, overlay, progress (replacing `z-[500]`, `z-[60]`, `z-[1]`); the Day map route line from `#2563eb` to a `lib/map/palette.ts` hue |

**Art exemption:** illustration code — `app/landing/sample-cards.tsx`, `components/trips/polaroid.tsx`, `components/trips/cover-stamp.tsx`, weather art in `components/weather/`, and hero numbers ≥ 48px — keeps its sizes as named local constants. The Trips card geometry (300×280 / 600×280) becomes shared constants that `trips-skeleton.tsx` reads.

## Icon buttons

Button gains two icon sizes, both with a 44px touch target: `icon` (44px visible, default) and `icon-sm` (32px visible, hit area extended to 44px invisibly). The 47 `size="icon"` call sites use one of the two; the 28px and 40px outliers fold in. ADR 0029's "all icon buttons size-8" line is amended.

## Order of work

1. Tokens in `app/globals.css` (`@theme`) and the guard tests.
2. Primitives onto the tokens first: Button, Chip, Input, Card, Dialog, Sheet, StatCard.
3. Call sites migrated by area (shell, Home, Plan, Day, Money, Trips, Share, the rest).

## Guards

- A lint rule (ESLint, no new dependency) bans raw `text-[Npx]`, `rounded-[…]`, `shadow-[…]`, arbitrary z-index, and Tailwind `text-xs|sm|base|lg|xl|2xl|3xl|4xl` outside the art exemption.
- The drift script (`npm run audit:drift`) gets a baseline test: counts may only go down.

## Source of truth

`app/globals.css` is the source. `design_handoff/playground/tokens.json` moves to a real home (e.g. `design/tokens.json`), is completed (all scales above, the hue ramp, scrim, z), and a vitest test fails if any token disagrees with the CSS.

## Docs

- `DESIGN-BRIEF.md` §A rewritten from the tokens, pointing at the tokens file; Part C marked pre-Playground.
- `COMPONENTS.md`: the seven contradictions (part 1 D-13) fixed; state tables (rest, pressed, disabled, loading, focus) for Button, Chip, Input, Card.
- ADR 0029 icon-button line amended.
- One new ADR: the aligned scales, and "CSS is the source, JSON kept in sync".

## Review gate

Before merge, Cam reviews a published before/after page: every page captured with the layout-audit harness on `main` and on the branch at 402 and 1440, light, side by side, unchanged pages collapsed; plus a dark spot-check of Home, Plan, Day, Money, Trips. Wrong-looking pages go back through the fix loop.

## Out of scope

Lookalike consolidation and the overlay family (batch C, H-17/H-18); the Share CSS modules' raw px; a full dark review; any layout or design change beyond the value mapping.
