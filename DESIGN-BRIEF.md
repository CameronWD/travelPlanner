# TEEPEE — Design System & Product Brief

A self-contained handoff for redesigning TEEPEE in Claude Design. It covers what the
product is, the visual system it runs on, its domain model, and the anatomy of every
screen and component — enough to redesign **look *and* layout** with confidence.

> **Read first — two things that shape everything:**
>
> 1. **TEEPEE is heavily design-token driven.** Colour, type, radius, shadow, and
>    spacing live as CSS custom properties consumed by ~20 primitives. So a *reskin*
>    is mostly "new token values," and it cascades to ~140 components for free.
> 2. **But you are not limited to a reskin.** You may redesign **layout, card anatomy,
>    navigation, and component structure**. Those are real rebuilds (not token swaps),
>    so this brief documents the *anatomy* of each surface — the content, data, states
>    and interactions each must keep — so a new layout still holds the real product.
>
> **Deliver in two tiers** (see [§A2](#a2--what-to-deliver-the-two-tiers)):
> **Tier 1 — Foundation** (tokens, type, scales) and **Tier 2 — Structure** (layouts and
> component redesigns, handed back as mockups). Flag which parts are which.

---

## Contents

- **Part A — Foundations:** [A1 Product](#a1--the-product-in-a-paragraph) · [A2 Deliverables](#a2--what-to-deliver-the-two-tiers) · [A3 Tokens](#a3--design-tokens-current-values) · [A4 Type](#a4--typography) · [A5 Layout & shell](#a5--layout-spacing-elevation--the-shell) · [A6 Primitives](#a6--ui-primitive-library) · [A7 Category colours](#a7--category-colour-system) · [A8 Constraints](#a8--hard-constraints)
- **Part B — [Domain model](#part-b--domain-model)**
- **Part C — Screen & component anatomy:** [C1 Shell/nav](#c1--app-shell--navigation) · [C2 Globe & maps](#c2--globe--maps) · [C3 Trips list](#c3--trips-list--new-trip) · [C4 Trip Home / phases](#c4--trip-home-phase-adaptive) · [C5 Itinerary/Plan](#c5--itinerary--plan-editor) · [C6 Day & Calendar](#c6--day--calendar) · [C7 Budget & costs](#c7--budget--costs) · [C8 Wishlist](#c8--wishlist) · [C9 Journal/Files/Checklists](#c9--journal-files-checklists) · [C10 Summary/Compare/Activity/Settings/Share](#c10--summary-compare-activity-settings-share-print) · [C11 Cross-cutting](#c11--cross-cutting-patterns)

---

# Part A — Foundations

## A1 · The product in a paragraph

TEEPEE is a **collaborative trip-planning PWA** — a warm, playful place for (usually) two
people to plan travel together. Two top-level surfaces: a **Globe** (a shared, cross-trip
world map of places you want to go) and **Trips** (each with an itinerary, budget, calendar,
journal, checklists, files, and more). It's **mobile-first** and **installable** (offline,
home-screen icon, safe-area insets), works in **light and dark**, and is co-edited in real
time by trip members. Today's look is the Playground system: ink primary actions with a coral accent, 2px
outlines, hard offset shadows with no blur, a 20px card radius, Bricolage Grotesque for
display and Plus Jakarta Sans for the body.

## A2 · What to deliver (the two tiers)

**Architecture, top to bottom** (`app/globals.css` is the source; `design/tokens.json` mirrors it, see [§A3](#a3--design-tokens-current-values)):
```
CSS custom properties        --primary: 60 4% 11%;   (HSL *channels*, no hsl() wrapper)
   ↓  @theme inline (Tailwind v4)   --color-primary: hsl(var(--primary));
Tailwind utilities           bg-primary, text-primary, bg-primary/90   (opacity via "/NN")
   ↓  class-variance-authority + cn()
Component variants           <Button variant="primary">
```

**Tier 1 — Foundation (ports back as edits to `globals.css`):**
- [ ] A value for **every token** in [§A3](#a3--design-tokens-current-values), in **light and dark**.
- [ ] Font choices + the heading/display type scale ([§A4](#a4--typography)).
- [ ] Radius, shadow, motion, spacing and z scales ([§A5](#a5--layout-spacing-elevation--the-shell)).
- [ ] A nine-hue **category palette**, light + dark ([§A7](#a7--category-colour-system)).
- [ ] A **dark map tile style** if the maps need one (see [§C2](#c2--globe--maps), pre-Playground).

**Tier 2 — Structure (ports back as component rebuilds):**
- [ ] Redesigned **layouts / card anatomy / navigation** for whichever surfaces you're
      reworking, handed back as **mockups or component designs**, each noting what data it
      shows (use Part C as the checklist of what must survive).
- [ ] Restyle notes for the **primitives** in [§A6](#a6--ui-primitive-library) (fills, borders, states).

**Format rules that keep the port mechanical:**
- Colours as **HSL channel triplets** (`40 100% 98%`), not `hsl(...)`, not hex (give hex too if easier). Raw channels are required so opacity utilities (`bg-primary/10`) work.
- **Every token needs light *and* dark.** Dark is first-class and heavily used.
- Clearly **label Tier-1 vs Tier-2** so we know what's a value change vs a rebuild.

## A3 · Design tokens (current values)

**`app/globals.css` is the source.** `design/tokens.json` mirrors it for tools and the
2027 native port, and `design/tokens.test.ts` fails if the two disagree on the hue, scrim,
type, radius, shadow, duration, easing, spacing and z groups. The colour, border, font and
breakpoint groups are in the JSON but not checked. Change the CSS first, then the JSON
(ADR 0084). The tables below are read from the JSON; if one disagrees with it, the JSON wins.

In the CSS, colours are HSL channels (`H S% L%`, no `hsl()` wrapper) so opacity utilities
(`bg-primary/10`) work. The JSON holds the same colours as hex, rounded from those channels.
"L / D" = light / dark.

### Surfaces & text
| Token | Role | Light | Dark |
|---|---|---|---|
| `--background` | app background | `#FFFBF3` | `#211F1B` |
| `--foreground` | default text | `#1D1D1B` | `#EDE6D8` |
| `--card` | raised surface | `#FFFFFF` | `#2C2924` |
| `--card-foreground` | text on card | `#1D1D1B` | `#EDE6D8` |
| `--popover` | menus, dialogs | `#FFFFFF` | `#2C2924` |
| `--popover-foreground` | text on popover | `#1D1D1B` | `#EDE6D8` |
| `--muted` | subtle fill | `#EFE9DF` | `#37342E` |
| `--muted-foreground` | secondary text | `#6B6660` | `#A59D8F` |
| `--border` | borders and hard-shadow ink (light) | `#1D1D1B` | `#5A554C` |
| `--border-soft` | dashed and quiet borders | `#C9C4BA` | `#4A463F` |
| `--input` | input border | `#1D1D1B` | `#827B6E` |
| `--ring` | focus ring | `#1D1D1B` | `#EDE6D8` |
| `--canvas` | page canvas behind the app column | `#EFE9DF` | `#181613` |
| `--shadow-ink` | hard-shadow ink | `#1D1D1B` | `#0D0C0A` |

### Brand & status (each has a matching `-foreground`)

| Token | Role | Light | Dark |
|---|---|---|---|
| `--primary` | ink; primary actions | `#1D1D1B` | `#EDE6D8` |
| `--primary-foreground` | text on primary | `#FFFBF3` | `#211F1B` |
| `--secondary` | secondary fill | `#FFFFFF` | `#2C2924` |
| `--secondary-foreground` | text on secondary | `#1D1D1B` | `#EDE6D8` |
| `--accent` | coral accent | `#FF6B4A` | `#E8866C` |
| `--accent-foreground` | text on accent | `#1D1D1B` | `#1C1A17` |
| `--success` | confirmed, under budget | `#5BC0BE` | `#6FB8B4` |
| `--success-foreground` | text on success | `#1D1D1B` | `#1C1A17` |
| `--warning` | caution, offline, soon | `#FFD166` | `#E6C57A` |
| `--warning-foreground` | text on warning | `#1D1D1B` | `#1C1A17` |
| `--destructive` | errors, delete | `#B8391D` | `#E8866C` |
| `--destructive-foreground` | text on destructive | `#FFFFFF` | `#1C1A17` |
| `--over` | budget over-spend | `#B8391D` | `#E8866C` |
| `--over-foreground` | text on over | `#FFFFFF` | `#1C1A17` |
| `--coral` | brand fill | `#FF6B4A` | `#E8866C` |
| `--sun` | brand fill | `#FFD166` | `#E6C57A` |
| `--teal` | brand fill | `#5BC0BE` | `#6FB8B4` |
| `--lilac` | brand fill | `#C7A2FF` | `#B5A0E2` |
| `--coral-text` | coral as text | `#B8391D` | `#E8866C` |
| `--sun-text` | sun as text | `#80600F` | `#E6C57A` |
| `--teal-text` | teal as text | `#1C706E` | `#6FB8B4` |
| `--lilac-text` | lilac as text | `#6D43B8` | `#B5A0E2` |
| `--on-accent` | text on a brand fill | `#1D1D1B` | `#1C1A17` |
| `--on-accent-muted` | quieter text on a brand fill | `#302D29` | `#3A362F` |

### Category hue ramp

Nine hues, each with a fill, a text colour that passes contrast on paper, and an ink for lines and glyphs. Category colours, map pins (`lib/map/palette.ts`) and `hue-*` Card tones read this ramp.

| Hue | Fill L / D | Text L / D | Ink L / D |
|---|---|---|---|
| sky | `#8AD6F5` / `#8BBFD5` | `#1B7898` / `#8BBFD5` | `#176782` / `#8BBFD5` |
| sun | `#FFD166` / `#E6C57A` | `#80600F` / `#E6C57A` | `#80600F` / `#E6C57A` |
| leaf | `#A4D869` / `#A2C57C` | `#537B0F` / `#A2C57C` | `#4A6D0D` / `#A2C57C` |
| lilac | `#C8A3FF` / `#B6A1E2` | `#6D42B8` / `#B6A1E2` | `#623BA5` / `#B6A1E2` |
| pink | `#FF9EC5` / `#E59EB8` | `#AF5078` / `#E59EB8` | `#9D4369` / `#E59EB8` |
| teal | `#5ABFBD` / `#6FB8B5` | `#1C6E6D` / `#6FB8B5` | `#2E8A88` / `#6FB8B5` |
| coral | `#FF6D4D` / `#E8886D` | `#B93A1D` / `#E8886D` | `#B93A1D` / `#E8886D` |
| indigo | `#8095FF` / `#8293DE` | `#5666D2` / `#8293DE` | `#3E51CC` / `#8293DE` |
| stone | `#D6CFC2` / `#BCB7AE` | `#7B6C51` / `#BCB7AE` | `#6F6249` / `#BCB7AE` |

### Scrim

One `--scrim`, used by Dialog and Sheet and set for dark so a Sheet never lightens the page.

| Scrim | Light | Dark |
|---|---|---|
| `--scrim` | `#1D1C1B59` | `#0E0D0B99` |


## A4 · Typography

- **Display / headings:** Bricolage Grotesque (`--font-display`), weight 800, tracking −0.03em, `text-wrap: balance`.
- **Body / UI:** Plus Jakarta Sans (`--font-sans`), page default weight 600 at the `body` step.

### Type scale

Seven named steps. Each token carries its line-height and, where it is not zero, its tracking, so one class sets all three. Use these; the Tailwind defaults (`text-xs` to `text-4xl`) and `text-[Npx]` are banned by lint.

| Class | Size | Line height | Tracking | Use |
|---|---|---|---|---|
| `text-caption` | 11px | 1.2 | | chips, badges, `.text-label` |
| `text-meta` | 13px | 1.4 | | secondary text, Button `sm` and `md` |
| `text-body` | 15px | 1.4 | | default text, inputs |
| `text-title` | 17px | 1.2 | −0.02em | card titles |
| `text-section` | 22px | 1.1 | −0.03em | section headings |
| `text-page` | 28px | 1.05 | −0.03em | page titles |
| `text-display` | 40px | 1 | −0.02em | big numbers and hero lines |

Old sizes map onto the steps: 10–11 to caption, 12–13 to meta, 14–16 to body, 17–19 to title, 20–24 to section, 26–30 to page, 32–44 to display.

`.text-label` is the caption step plus weight 700, `0.08em` tracking and uppercase. It is the one eyebrow style. Hand copies of it were folded into the class and took its weight (700; five copies were 800).

`h1` to `h4` in the base layer take the type tokens (`h1` is `text-display`, `h2` `text-page`, `h3` `text-section`, `h4` `text-title`), so their size, line-height and tracking come from the scale; the base rule only adds the display font and weight 800.

### Weight

| Class | Weight | Where |
|---|---|---|
| `font-semibold` | 600 | body default, inputs |
| `font-bold` | 700 | `.text-label`, file inputs |
| `font-extrabold` | 800 | buttons, chips, headings |

`font-medium`, `font-light`, `font-thin` and `font-black` are banned by lint. `font-normal` stays only as a reset.

### Hero and micro text

Text of 48px or more (hero numbers) and text under 10px (the 7px day names in mini calendars) are not forced onto the scale. Bumping a 7px label to 11px would break the mini grids, and a 56px number has no step. They live as named local constants (for example `HERO_NUMBER` in `components/ui/stat-card.tsx`), each with a per-line `eslint-disable-next-line no-restricted-syntax -- <reason>` so the exception is greppable and has to be justified. The art files in the exemption below are exempt as a whole.

## A5 · Layout, spacing, elevation & the shell

- **Content column:** `max-w-page-wide` (100rem); prose at `max-w-reading` (38em); dialogs at `max-w-dialog` (30rem) or `max-w-dialog-lg` (44rem). See COMPONENTS.md "Page widths".
- **Top bar** (`app/(app)/layout.tsx`): sticky, translucent, bottom border, with the wordmark, a command-palette trigger, a Globe link, the theme toggle and the avatar menu.
- **Trip shell** adds a trip header, a horizontal TripNav (desktop) and a fixed bottom tab bar (mobile; content pads for it and the safe area). Detail in [§C1](#c1--app-shell--navigation), which is pre-Playground.

### Radius

| Class | Value | Use |
|---|---|---|
| `rounded-sm` | 10px | tiles |
| `rounded-md` | 14px | inputs, tabs, icon buttons |
| `rounded-lg` | 20px | cards (`--radius` is `1.25rem`) |
| `rounded-xl` | 24px | hero cards |
| `rounded-full` | 999px | pills, dots, buttons |

Borders are 2px (`--border-w`). `rounded-2xl` and `rounded-3xl` are banned; use `rounded-xl`. A 3–4px radius on a pill or dot becomes `rounded-full`; on a rectangle bigger than a chip it becomes `rounded-sm`. A 5–7px radius becomes `rounded-sm`.

### Shadow

Hard offset shadows, no blur. In dark the ink swaps from `--shadow-ink` to `--border`.

| Class | Offset | Use |
|---|---|---|
| `shadow-pressed` | 1px 1px | pressed state |
| `shadow-hard-1` | 3px 3px | chips, small buttons |
| `shadow-hard-2` | 4px 4px | Card default, field focus |
| `shadow-hard-3` | 5px 5px | raised or hovered cards |
| `shadow-hard-4` | 6px 6px | Share page cards, top lift |
| `shadow-pop` | 4px 4px, coloured | accent shadow; the primary Button's |

`shadow-pop` takes its colour from a hue class: `shadow-pop-coral` (the default), `-sun`, `-teal`, `-ink` (the border colour in dark) or `-current` (currentColor). One offset, many colours. In dark the coral stays coral; only the ink swaps. It is `shadow-pop` and not `shadow-accent` because `--color-accent` exists and Tailwind 4 resolves `shadow-<x>` against colours too.

Soft shadows are gone: `shadow-sm`/`shadow` map to hard-1, `shadow-md` to hard-2, `shadow-lg` to hard-3, `shadow-xl`/`shadow-2xl` to hard-4. `shadow-[…]` is banned. The two Dialog scroll-edge cues (`edge-shadow-b`, `edge-shadow-t`) are edge rules, not elevation, and keep their own utilities.

**The lift rule.** A thing that lifts on hover or focus rests one hard step below its lift step: a Card rests at `hard-2` and lifts to `hard-3`; a Button `secondary` rests at `hard-1` and lifts to `hard-2`. When the lift would pass `hard-4`, the rest drops a step so the delta survives (rest `hard-3`, lift `hard-4`). Where a rest and a hover mapped to the same step, the hover goes up one. Pressed is always `shadow-pressed` with a 2px shift.

### Motion

CSS (`--dur-*`) is the only table; `lib/motion.ts` exports the same values in seconds.

| Token | CSS | `lib/motion.ts` | Use |
|---|---|---|---|
| `duration-fast` | 120ms | `DURATION.fast` 0.12 | taps, pops, press physics |
| `duration-base` | 180ms | `DURATION.base` 0.18 | standard enter, route transition |
| `duration-slow` | 320ms | `DURATION.slow` 0.32 | sheets, reveals |
| `duration-exit` | 200ms | `DURATION.exit` 0.2 | exit animations only |
| `--dur-stagger` | 40ms | `STAGGER_STEP` 0.04 | per-item mount delay |

Easings: `--ease-pop` `cubic-bezier(0.2, 0.8, 0.2, 1)`, `--ease-bounce` `cubic-bezier(0.34, 1.56, 0.64, 1)`, `--ease-exit` `cubic-bezier(0.4, 0, 1, 1)`. `lib/motion.ts` also has `EASE_EMPHASIZED` and `EASE_OUT` for Motion; they are not CSS tokens.

**Tweens snap.** A hand-typed tween of 0.5s or less snaps to the nearest step (0.24 to base, 0.4 to slow). A longer one (0.6s and up) is ambient or art and stays a named constant (`DURATION.countUp` is 0.7). Hand-identified exits use `exit`; `duration-200` becomes `base`, since exit is reserved for exits. Animation delays and reduced-motion fades stay off the scale: the table is durations. Weather loops, the marquee, pulse and navigation progress are exempt, as is the `tp-build-*` logo-draw sequence (chained art with its own staggered delays). Under `prefers-reduced-motion` the four durations drop to 1ms.

### Spacing

Tailwind's 4px scale, plus one token: `--spacing-gutter` = 18px (`p-gutter`, `gap-gutter`). Other off-scale arbitrary spacing was moved to the nearest Tailwind step. **Safe-area spacing stays arbitrary.** `env(safe-area-inset-*)` and `calc()` values (including `calc(var(--tp-tab-bar-h) + …)`) have no scale equivalent, and lint and the drift baseline allow them.

### Z

| Class | Value | Use |
|---|---|---|
| `z-sticky` | 1 | sticky headers within a surface |
| `z-overlay` | 50 | menus, dialogs, sheets |
| `z-progress` | 60 | navigation progress bar |
| `z-map-overlay` | 500 | controls above the map |

`z-sticky` only replaces `z-[1]`. Tailwind's named `z-10` to `z-50` stay allowed, because mapping sticky headers onto `z-sticky` would reorder stacking. `z-[N]` is banned.

### Touch and input zoom

Touch targets are 44px (`tap-target` and `pointer-coarse:` expanders; COMPONENTS.md "Tap targets"). **Inputs are 16px on coarse pointers.** iOS Safari zooms into a focused field under 16px, so one base-layer rule (`app/globals.css:911`) sets `--text-caption`, `--text-meta` and `--text-body` to 16px on `input`, `textarea` and `select`, plus `font-size: max(16px, 1em)` for unclassed controls. Fields at `text-title` and up are left alone. There is no per-input `text-base`.

### Art exemption

Illustration code keeps its own sizes as named local constants: `app/landing/sample-cards.tsx`, `components/trips/polaroid.tsx`, `components/trips/cover-stamp.tsx` and `components/weather/**` (the list in `scripts/design-exempt.json`), plus hero numbers of 48px or more. The Trips card geometry (300×280 and 600×280) is shared as constants that `trips-skeleton.tsx` reads. The Share CSS modules' raw px are out of scope.

### Guards

- **Lint** (`eslint.config.mjs`, group `design`) bans `text-[Npx]`, `rounded-[…]` (except `rounded-[inherit]`), `shadow-[…]`, `z-[N]`, `font-medium|light|thin|black`, `text-xs` to `text-4xl` and `rounded-2xl|3xl` outside the exempt list. The Tailwind default `text-*` and `rounded-*` scales are not removed from the theme, because removing them would unstyle misses silently.
- **Drift baseline** (`scripts/design-drift.baseline.json`, `npm run audit:drift`): the counts of what is left may only fall. Arbitrary `tracking-[…]` and `leading-[…]` are frozen there, not yet mapped.

## A6 · UI primitive library

Radix UI + class-variance-authority + lucide-react icons + Motion. Each primitive's states are in COMPONENTS.md "State tables".

**Actions & indicators**
- **Button** — variants `primary` · `secondary` · `accent` · `outline` · `ghost` · `dashed` · `destructive`; sizes `sm` (h-9) · `md` (h-11, default) · `lg` (h-13) · `icon` (44×44) · `icon-sm` (32×32 with a 44px hit area). Pill by default (`shape`: `default`, `pill`, `square`); the icon sizes are `rounded-md`. 2px border, hard shadow that collapses on press, built-in loading spinner.
- **Chip** — clickable pill (filters, votes, add). **Badge** — static label.

**Surfaces & overlays**
- **Card** (`Card`, `CardHeader`, `CardTitle`, `CardContent`; `rounded-lg border-2 border-border`, default `shadow-hard-2`; `tone`, `radius`, `shadow`, `dashed` and `interactive` variants), **Dialog** (Radix; bottom sheet on mobile, centred on desktop), **Sheet**, **Popover**, **DropdownMenu**, **ResponsiveMenu**, **Toast/UndoToast**, **Skeleton**, **EmptyState**, **ErrorPanel**.

**Inputs & forms**
- **Input**, **Textarea**, **Select**, **Label**, **Field**, **DateField**, **MoneyInput**, **Segmented**, **Tabs**, **Avatar**, **Stepper**, **Switch**, **Checkbox**.

**Composed**
- **FormDialog**, **ConfirmDialog** (+ `useConfirm`), **RowActions**, **SectionHeader**, **PageHeader**, **StatCard**, **Dock**, **AnimatedList/AnimatedItem**, **AnimatedNumber**, **ThemeToggle**.

## A7 · Category colour system

Trip items are colour-coded by **category**. Each category names one hue from the nine-hue ramp in [§A3](#category-hue-ramp) (`lib/categories.ts`, `lib/hues.ts`). The chip and the dot are the hue fill with a 2px border and `text-on-accent`; hue text is `text-hue-<hue>-text`. Map pins read the same ramp through `hueHex` in `lib/map/palette.ts`, which mirrors the CSS values.

| Category | Label | Hue |
|---|---|---|
| `SIGHTSEEING` | Sightseeing | sky |
| `FOOD` | Food & Drink | sun |
| `ACTIVITY` | Activity | leaf |
| `NIGHTLIFE` | Nightlife | lilac |
| `SHOPPING` | Shopping | pink |
| `GETTING_AROUND` | Getting around | indigo |
| `PLACE` | Place | teal |
| `OTHER` | Other | stone |

## A8 · Hard constraints

1. **Light AND dark, both fully designed.** Every token needs both.
2. **Mobile-first PWA.** Phone-first; safe-area insets; the mobile bottom tab bar is a fixture on trip pages; must work installed/offline (read-only when offline).
3. **Google maps are their own layer.** Tiles, markers, popups and routes are not token-driven except through `lib/map/palette.ts`, which mirrors the hue ramp as hex. Maps: Globe, Route (summary), Day, Wishlist. See [§C2](#c2--globe--maps), which is pre-Playground.
4. **Accessibility.** Visible focus ring via `--ring` (keep high-contrast vs `--background`); WCAG AA text contrast (the `warning` badge already skirts it); honour `prefers-reduced-motion` (animations are gated).
5. **Money & status colours are semantic:** under-budget uses `success`, over-budget uses `--over`, caution uses `warning`. In the code `--over` and `--destructive` hold the same colour (`#B8391D` light, `#E8866C` dark), so the two read alike today. Whether they should differ is an open design question; the tokens stay separate so that a change is one line. Amounts are right-aligned `tabular-nums`.

---

# Part B — Domain model

What the nouns are and how they nest — so any redesigned layout still presents the right data.
(Terminology is strict; mirror it in labels.)

- **Trip** — one named travel project; may be **date-less** early on. Has a **Home currency**, an optional **Home base** (origin/return point, shown as bookend cards), an optional **Hard end date** (a ceiling) vs the computed **soft/projected end**, and a **cover image** (photo → route snapshot, a Google static map of the main cluster of Stops → passport stamp fallback).
- **Phase** (derived, never stored): **Sketching** (date-less ideas) → **Planning** → **Final prep** (imminent) → **Travelling** → **Past**. Drives what the **Home** screen leads with.
- **Plan** — the itinerary *arrangement*. A Trip has one **real plan** (what all dated views/summary/sharing follow) + zero-or-more **Forks** (what-if variant plans, compared then one **Promoted**). Trip-wide things (Wishlist, Checklists, Journal, Notes, rates, home base, cover, members) are shared across all plans.
- **Stop** — a place you're based for a stretch; **rough** (place + rough nights, no dates) or **scheduled** (arrive/depart dates); can be **Pinned** (fixed). **Firm up** flows dates forward from an anchor. Ordered sequence; drag-reorder re-flows dates.
- **Chapter** — a named, coloured date-range grouping a run of Stops (e.g. "Italy"); optional, non-overlapping; itinerary/budget/summary roll up per chapter.
- **Transport** — a movement between two Stops (or Home base): mode, places, times, reference, cost. **Accommodation** — a stay attached to a Stop: dates, address, confirmation, cost.
- **Item** — a thing to do/see on the **Timeline**. Three forms: **Wishlist idea** (trip-wide, unscheduled), **thing-to-do** (attached to a Stop, no day yet), **scheduled** (has date/time). Carries a **Category**, optional cost/location/link/booking. Scheduling a wishlist idea places a *copy* on the plan.
- **Wishlist** (trip-scoped) vs **Globe/Marker** (account-level, cross-trip world map). A trip seeds its Wishlist from Globe Markers (a copy); the board suggests Markers near the trip's Stops. **Vote** = a traveller's interest mark (must/keen/meh) on a Wishlist idea.
- **Money:** **Cost** (estimated always + optional actual, in its own currency, converted via **Exchange rate**), **Other cost** (standalone), **Budget** (read-only roll-up by category/stop/chapter/day), **Spend so far** (cash-flow lens: paid vs estimated).
- **Summary** raises **Flags** (auto-detected fixable problems: missing accommodation/transport, over hard-end-date, packed/spread days, etc.). **Next steps** = Flags + forward nudges, shown on Home.
- **Supporting:** **Make it fit** (trim/drop to meet hard end date), **Day map** (one day's route), **Today view** (the Travelling Home), **Checklist** (pre-trip + packing templates), **Attachment** (files on entities), **Note** (comments), **Activity** (change log → notifications bell), **Calendar feed** (read-only ICS), **Duplicate** (clone structure into a new trip), **Traveller/Invite** (membership by email-match), public **share link**.

---

# Part C — Screen & component anatomy (pre-Playground — historical)

> **Historical.** Part C was written before the Playground redesign. Its screen inventory, data and interactions still describe what each surface must carry, but its visual details (Leaflet, soft shadows, `shadow-soft`, serif display, `rounded-2xl` cards, `size-8` icon buttons) do not. Use [Part A](#part-a--foundations) for how things look.

Compact per-surface reference: **what it shows · data it must present · states · interactions · responsive · primitives used.** Use this as the checklist of what any redesign must still carry.

## C1 · App shell & navigation

**Top bar** (`app/(app)/layout.tsx`) — sticky, translucent, `max-w-5xl`. Left: 🛖 TEEPEE wordmark. Right: ⌘K command-palette trigger, Globe link, avatar dropdown (name/email, help, sign out).

**Trip header + shell** (`trips/[tripId]/layout.tsx`) — Trip name (h1, display), date range (or "No dates yet"), currency **Badge** (mono), member **Avatar** stack (`-space-x-2`, "+N" overflow), **ForkSwitcher** (hidden when travelling/past), **NotificationBell**. Content area pads bottom for the mobile tab bar + safe-area.

**TripNav** (desktop, `hidden md:flex`) — horizontal, scrollable tab row with an active **underline** (primary). Primary tabs: Home · Plan · Calendar · Budget · Summary. **NavMoreMenu** dropdown holds Wishlist · Journal · Checklists · Files · Activity · Settings.

**MobileTabBar** (`md:hidden`) — fixed bottom, `bg-background/95` + blur, safe-area inset. Four icon tabs (Home/Plan/Calendar/Budget) + a **More** button opening a bottom **Sheet** with the rest. Active tab = primary colour.

**ForkSwitcher** — outline button (GitBranch + active plan label + chevron) → dropdown listing the real plan + forks, each with rename/duplicate/discard icons; "New variant" (disabled at ~4-fork cap) and "Compare plans". Uses rename/discard/create **Dialogs**. Sets `?plan=<forkId>`.

**VariantBanner** — amber banner shown when editing a fork: "Editing variant "X" — not live…" + "Switch to real plan" / "Compare".

**NotificationBell** — bell + count badge (caps at "9+"). Dropdown: "Notifications" + "Mark all read", a scrollable recent-activity list (actor · headline · relative time), and "See all activity".

**Command palette** (⌘K) — a `bare` Dialog: search input + grouped results (**Go to** pages, **Do** actions like New trip / Add item / Add Stop, **Find** fuzzy search over stops/items/transport). Keyboard-driven; Find disabled offline.

## C2 · Globe & maps

**Globe** (`/globe`) — cross-trip world map of **Markers**. Shows: title + hint, a Leaflet map (`h-56`→`sm:h-[440px]`), **MarkerFilters** (search + category + country), and a **MarkerList** grouped by country (row = category dot + title + `city · category · timing` + attachment popover + edit/delete). Top actions: "Add Marker", "Share" (globe invite). *Data:* markers (title, category, note, link, timing, lat/lng, city, country), members, attachments-by-marker. *States:* empty ("No markers yet"), editing/deleting/sharing dialogs. *Interactions:* tap map to drop a pin (reverse-geocode), click marker → fly + popup (edit/delete), live filter, share by email.

**GlobeMap** — OSM tiles; markers are category-coloured **divIcon circles** (24px, white border, shadow; selected 34px). Popup = title + 📎 count + Edit/Delete. Fits bounds (else whole-world). Click background → drop-pin; select → fly (0.6s).

**MarkerForm** (in FormDialog) — place search (+ candidate list), resolved "City, Country", title (req), category **Select**, "when", link, note, and **Attachments** (edit-mode only). Delete (edit only).

**Other map surfaces:** **Route map** (Summary — numbered stop pins, chapter-coloured dashed polylines, home bookends, fallback list if <2 coords), **Day map** (numbered items + accommodation "H" + transport "T", dashed route, external "Open in Maps"/directions links), **Wishlist map** (category-coloured item pins, selection syncs to board).

**Shared map notes for redesign:** all maps are dynamic-imported (never SSR'd) via a `createMapLoader` factory; markers/popups are hand-built HTML (not Leaflet defaults). **No dark tile style exists** — pick a provider (e.g. Carto Positron/Dark Matter) + confirm attribution. Provide marker assets/states, popup styling, and container heights per surface. `.leaflet-container { isolation: isolate }` keeps maps below `z-50` dialogs — preserve that.

## C3 · Trips list & New trip

**Trips list** (`/trips`) — responsive card grid (1/2/3 cols), sorted by phase. **TripCard**: cover image (photo → route snapshot, a Google static map of the main cluster of Stops → passport stamp), a **phase badge** top-left ("Planning · In 26 days" / "Day 5 of 11"), an **unread count** badge top-right (primary), trip name, date range (or "No dates yet"), stop-count badge, and a hover ⋯ menu ("Duplicate"). Empty state with "New trip" CTA.

**TripCover** — decision tree: uploaded photo → **route snapshot** (a Google static map of the main cluster of located stops) → **passport stamp** (`CoverStamp`: place + date, no gradient/initial).

**New trip** (`/trips/new`) — form: name (req), optional home base (geocoded search), start/end dates, home currency. Leaving dates blank starts the trip in **Sketching**.

## C4 · Trip Home (phase-adaptive)

`trips/[tripId]/page.tsx` renders a **cover** + one of four phase dashboards:

- **Sketching** — "Let's shape this trip" empty state, or a "shape so far" card (rough stops list with country + nights + chapter chips) + "Set dates / firm up" + quick actions (Add a place, Wishlist).
- **Planning / Final-prep** — **CountdownHero** (phase + countdown + date range; final-prep turns urgent/amber), **NextStepsCard** (ranked Flags + nudges, each icon + title + chevron; "You're all set" empty), **BudgetGlance** (total + link), **RouteMap**, and phase-specific **QuickActions**.
- **Travelling** (the **Today view**) — "Today" + long date + "Day N of M" + chapter chip (with out-of-trip notices); "Where you are" card (location + map link); compact **SpendSoFarCard**; "Next departure" **TransportCountdown**; today's **Timeline**; collapsible **DayMapPanel**; **NearbyWishlist**; "Tonight's stay"; **RemindersCard**.
- **Past** — "That's a wrap" (stops, nights, total spent) + full SpendSoFar + **RouteMap** + CTAs ("Write journal", "Plan another trip").

## C5 · Itinerary / Plan editor

**Plan editor** (`/plan`, `ItineraryManager`) — the product core. Shows: a **firm-up toolbar** (amber, when rough stops exist), a **HomeBaseCard** bookend (top), a stop list grouped by **Chapter** (collapsible headers with chip + date range + drag handle + actions), and a return HomeBaseCard bookend. Between consecutive stops sit **TransportCard**s (cross-chapter legs render on the seam); under each dated stop sit **AccommodationCard**s and inline **things-to-do**. Plus an "other transports" section and **PlanOverview**. *Interactions:* add/edit/delete stops, transport, accommodation, chapters; **drag-reorder** (dnd-kit; re-flows dates with an **undo toast**); pin / make-rough / adjust-dates; firm-up (chapter or whole trip); "start chapter here". Notes/attachments via popover (desktop) or bottom-sheet (mobile).

**StopCard** — name + country + map link; rough → "~N nights" dashed pill; scheduled → date range + timezone + nights. Notes preview; things-to-do list (title + edit; "Add Thing to Do"). Actions differ rough vs scheduled (chapter / pin / clear-dates / edit / notes / attach / delete; overflow menu on mobile). Draggable handle.

**StopFormDialog** — mode **Segmented** (Rough ↔ Scheduled); name (req), country (auto-guesses timezone), then nights + chapter (rough) *or* timezone + arrive/depart (scheduled, constrained to trip window); notes; attachments (after save).

**ItemCard** — title, stop link, category pill, time range, address/link/booking, notes snippet; **wishlist mode** adds VoteControl + notes/attachments + Schedule button; **scheduled mode** adds Unschedule. Inline **CostEditor** when costs present.

**ItemFormDialog** — title (req), interactive category pills, stop picker (things-to-do), optional date (unset = unscheduled) + start/end times, address/link/booking, notes, **InlineCostFields**, attachments.

**ScheduleItemDialog** — "Pick a date for X" + optional times → places a copy on the timeline (leaves the wishlist idea intact).

**QuickAddStops** — inline row: place name + nights + Add; clears & refocuses for rapid entry.

**Chapters** — `ChaptersManager` (list + add/edit/delete + "Suggest from countries"), **ChapterChip** (coloured pill), **ChapterFormDialog** (name, 7-colour swatch picker, optional dates).

**TransportCard / FormDialog** — mode icon + label + reference, From → To (stops or 🏠 Home), dep/arr datetime in stop timezones (+ multi-day notice), drive estimate, notes, cost. Form: mode/stops/places/times/reference/notes/inline cost.

**AccommodationCard / FormDialog** — name + address + map link, date range + nights, confirmation, notes, soft date warnings, cost. Form constrains check-in/out to the stop's dates.

**HomeBaseCard** — bookend (origin/return) with Home icon + name + country badge; links to settings. **TransportCountdown** — live "Departing in Xh Ym" card. **MakeItFit** — dialog with side-by-side **Trim nights** (per-stop spinners + live "ends… / fits ✓") and **Drop stop** (per-candidate preview). **HardEndDateControl** — inline set/edit/clear.

## C6 · Day & Calendar

**Day view** (`/day/[date]`) — day header (long date + stop + timezone), **DayNav** (prev/next + "Day N of M" + back-to-calendar), **WeatherDaylightCard** (temp range + condition + sunrise/sunset/day-length, polar-aware), **DayMapPanel** (collapsible), **NearbyWishlist**, **DayFeasibility** (advisory badges), the detailed **Timeline**, quick "Add to this day", and the **JournalEditor**.

**Timeline** (`variant="day"|"agenda"`) — chronological rows: accommodation check-in/out (emerald), transport (mode icon, From→To, times, multi-day notice), timed items (time gutter + range + category pill + address/link/booking + directions), untimed items (dot). Agenda variant is denser.

**AgendaView** — 2026-11-30: one line per day (date, Stop name on its colour, count or the day's first departure), each linking to the Day view; Days is the reader. Today's line is `#agenda-today`, scrolled into view while travelling.

**Calendar** (`/calendar`, `CalendarViews`) — **Segmented** Month ↔ Agenda toggle (only a tap persists; month default desktop, agenda default mobile). Month view: prev/next nav + **MonthGrid** + a **wishlist rail** (draggable pills → drop on a day to schedule via ScheduleItemDialog). **MonthGrid** — 7-col grid; active cells show date, transport/accommodation icons, packed-day dot, stop name/country (left-border colour per stop), item-count pill; drag-over highlights; cells link to the Day view. Horizontal-scroll on mobile.

## C7 · Budget & costs

**Budget** (`/budget`) — **grand-total hero** (estimated vs spent, trend icon), **SpendSoFarCard** (estimated / paid / variance badge / remaining / % elapsed), then roll-ups **By Category** (row + % + progress bar + est/actual), **By Destination**, **By Chapter** (chapter chips + Ungrouped/Between-legs/Other reconciliation), **Day by day**. Plus an **Exchange Rates** section (**RatesPanel**) and **Other Costs** (**OtherCostEditor**). Amber banner when rates are missing. Empty states for no-dates / no-costs.

- **CostEditor** (entity-level) — animated list of costs (**CostSummary**: est + home-equiv + actual + paid ✓) with edit/delete; "Add Cost" → dialog (MoneyInput est/actual + date paid).
- **CostAmounts** — the standard est/actual pair (tabular-nums; actual green when >0, muted dash when 0).
- **OtherCostEditor** — standalone costs (insurance, visas, eSIM…): label + category + est→actual; empty state + dialog.
- **InlineCostFields** — the est + currency + actual + paid-date trio embedded in entity forms; hidden when >1 cost exists (CostEditor takes over).
- **SpendSoFarCard** — full or compact; variance badge uses `--over`/emerald with trend icons.
- **RatesPanel** — per foreign currency: pair (mono) + source badge (**Manual** violet / **Live** emerald / **Stale** amber / **No rate** muted) + rate + set/lock/unlock inline form + "Refresh all".
- **AnimatedMoney** — count-up wrapper for big totals.

## C8 · Wishlist

**Wishlist** (`/wishlist`, `WishlistBoard`) — trip-wide ideas grouped by Stop (or "Anywhere"); **Segmented** List ↔ Map toggle. List: **ItemCard** (wishlist mode) with **VoteControl**, notes, schedule/unschedule. Map: **WishlistMap** + stop-filter chips. **GlobeSuggestionsStrip** (country-matched Markers, capped 5 + "+N more"). "Add item" and "Add from Globe" (**AddFromGlobeDialog**). Empty state.

**VoteControl** — a **Segmented** must 🔥 / keen 👍 / meh 🤷 for the current user (click active to clear; spring-animated), plus partner votes as avatar + coloured chip (must=warning, keen=accent, meh=muted).

## C9 · Journal, Files, Checklists

**Journal** (`/journal`, `JournalEditor`) — date-headed sections (link to Day view); per date an entry card (title/body/author + relative time) + a photo grid; editor = textarea (autosave on blur, char count /5000, last-edited-by) + photo upload strip (hover-delete).

**Files** (`/files`) — attachments grouped by entity type (Trip/Stops/Activities/Transport/Accommodation/Journal/Markers). Row = colour-coded mime icon + filename + type badge + size + open + delete. Dashed upload control. A **compact** variant is reused inside cards/popovers.

**Checklists** (`/checklists`) — **Tabs**: Pre-trip · Packing · Shopping. Items = checkbox + text (strikethrough when done) + (pre-trip) due-date badge (normal/soon-amber/overdue-red) + assignee avatar; inline add row; drag-reorder. Packing adds a **templates bar** (apply/save template). Shopping holds Packing items marked **Need to buy** plus standalone items (CONTEXT.md **Shopping list**).

## C10 · Summary, Compare, Activity, Settings, Share, Print

**Summary** (`/summary`) — read-only: **PlanOverview** (stops/nights/date span/hard-end status), interactive **RouteMap**, **FlagList** (severity icon + description + action link), **CostSummary** totals + by category/stop/day, and per-stop breakdown (accommodation/transport/items). **MakeItFit** appears when projected end > hard end.

**Compare** (`/compare`, `CompareTable`) — real plan vs forks side-by-side (desktop: sticky-left scroll table; mobile: stacked cards). Rows: Route (with **diff** — added/dropped/reordered/re-nighted, colour-coded), Projected end + hard-end badge, Budget, Flags, Stops, Nights, Transit, Driving, Flights. Fork columns show **delta badges** (emerald + / rose −). Reorder arrows + **Promote** per fork.

**Activity** (`/activity`, `ActivityFeed`) — chronological (newest first): actor avatar + name + verb/entity headline + relative time; UPDATED rows show field old→new; NOTED rows show an excerpt. Marks all read on view.

**Settings** (`/settings`) — `max-w-2xl` **Card** sections: trip details (name/dates/hard-end/currency), cover upload, invite panel (email → pending → member list), share links (per-audience list: label + scope dials, copy/rotate/revoke), calendar feed (copy/revoke), driving estimates, **ChaptersManager**, and a **danger zone** (duplicate / delete, confirmed).

**Share** (`/share/[token]`) — public, no-auth, read-only, scoped per link (accommodation/transport/daily-plans dials); phase-aware — leads with a today card while Travelling. **No costs, notes, confirmations, or links — ever, on any link.** **Print** (`/print`) — printer-friendly itinerary **with** costs; A4 layout; print button hidden in print media.

## C11 · Cross-cutting patterns

- **Form + dialog:** `FormDialog` (remounts on `recordId` to reset) wraps a form using `useEntityForm` → server action → `ActionResult`; **Field** shows label + description, routes errors to the field (`aria-invalid`) with form-level errors as a toast. Submit disabled while pending.
- **Toasts & undo:** success/error toasts; destructive actions emit an **UndoToast** ("… deleted · Undo"). Swipe-to-dismiss on mobile.
- **Empty / loading:** `Skeleton` shapes while loading → `EmptyState` (icon + title + description + optional action) when empty → content.
- **Offline / PWA:** an amber offline banner (`useOnlineStatus`), a service worker caching visited trip pages for read-only offline use, and a push-notification opt-in (**EnableNotifications**).
- **AI features:** violet-accented (distinct from primary) `AiSuggestButton` ("✨ …"), per-stop **AiActivitySuggestions**, **Booking import** (Plan header: "Import a booking" sheet; Proposals render as the real cards in a dashed Preview frame, uncertain fields highlighted lilac), **AiPackingSuggestions** — collapsible panels, disabled with helper text when unconfigured.

---

## Deliverables recap

Design both modes, mind the map surfaces + mobile shell, and hand back **(Tier 1)** a full
token/type/scale/category sheet and **(Tier 2)** layout/component mockups for the surfaces you
restructure — each noting what data it presents (Part C is the checklist). Label every piece
Tier 1 (value change) or Tier 2 (rebuild) so the port is predictable.
