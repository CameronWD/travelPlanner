# Design foundations, batch B: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every type size, radius, shadow, weight, gutter, duration, z-index and scrim in `app/` and `components/` onto a small token set defined in `app/globals.css`. Guard that set with lint and a drift baseline, and make the written design system describe it.

**Architecture:** The work goes in four stages.
1. Tokens first: `@theme` in `app/globals.css` is the source, and `design/tokens.json` is kept in sync by a test.
2. Then the primitives in `components/ui`.
3. Then the call sites, area by area, using one tested codemod (`scripts/design-codemod.ts`) that applies the spec's mapping tables mechanically. A human pass follows for what the codemod can't see: `cn()` conditionals, template literals, inline styles.
4. Guards last, once the tree is clean: an ESLint `no-restricted-syntax` rule and a drift-count baseline test.

**Tech Stack:** Tailwind 4 (`@theme inline`, `@utility`), Next 16 (non-standard; read `node_modules/next/dist/docs/` before Next-specific code), React 19, ESLint flat config, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-design-foundations-batch-b.md`

## Global Constraints

### Type scale
The names are fixed by this plan, and the values are the spec's:

| token | size |
|---|---|
| `text-caption` | 11 |
| `text-meta` | 13 |
| `text-body` | 15 |
| `text-title` | 17 |
| `text-section` | 22 |
| `text-page` | 28 |
| `text-display` | 40 |

- Each token carries its line-height and letter-spacing (`--text-<name>--line-height`, `--text-<name>--letter-spacing`).
- `.text-label` stays as the uppercase label style, built on `text-caption`.
- The page body default is 15px.

### Mappings
| kind | mapping |
|---|---|
| type | 10–11 → caption · 12–13 → meta · 14–16 → body · 17–19 → title · 20–24 → section · 26–30 → page · 32–44 → display |
| Tailwind named sizes | `text-xs` 12 → meta · `text-sm` 14 → body · `text-base` 16 → body · `text-lg` 18 → title · `text-xl` 20 → section · `text-2xl` 24 → section · `text-3xl` 30 → page · `text-4xl` 36 → display |
| radius | 3–4px and bare `rounded` → `rounded-full` · 8–12 → `rounded-sm` (10) · 14–16 → `rounded-md` (14) · 18–22 → `rounded-lg` (20) · 24 / 28 / `rounded-2xl` / `rounded-3xl` → `rounded-xl` (24) · `rounded-full` and `rounded-none` stay |
| shadow | `shadow-hard-1`…`shadow-hard-4` · `shadow-hard-5` → `shadow-hard-4` · `shadow-soft` and `shadow-soft-lg` → `shadow-hard-2` · `shadow-cta` and every `shadow-[…]` → `shadow-pop` plus a hue utility |

### Other scales
- **Weight:** `font-medium` → `font-semibold`. Allowed: `font-semibold`, `font-bold`, `font-extrabold`, and `font-normal` only as a reset.
- **Spacing:** `--spacing-gutter: 18px`, so `p-gutter`, `px-gutter` and so on. Any other arbitrary spacing goes to the nearest Tailwind step.
- **Motion:** fast 120ms, base 180ms, slow 320ms, exit 200ms, stagger 40ms.
  - Utilities are `duration-fast`, `duration-base`, `duration-slow` and `duration-exit`.
  - `lib/motion.ts` exports the same values in seconds: `0.12`, `0.18`, `0.32`, `0.2`, and `STAGGER = 0.04`.
  - Ambient loops (weather, marquee, pulse, nav progress) are exempt.
- **Small tokens:**
  - `--color-scrim`, used by Dialog and Sheet as `bg-scrim`. In dark mode it must darken the page, never lighten it.
  - z utilities: `z-map-overlay`, `z-sticky`, `z-overlay`, `z-progress`, replacing `z-[500]`, `z-[60]` and `z-[1]`.
  - The Day map route line takes a hue from `lib/map/palette.ts`, not `#2563eb`.

### Art exemption
- One list, `scripts/design-exempt.ts`, used by the codemod, the lint rule and the drift baseline. It covers:
  - `app/landing/sample-cards.tsx`
  - `components/trips/polaroid.tsx`
  - `components/trips/cover-stamp.tsx`
  - `components/weather/**`
- Hero numbers of 48px and up are exempt wherever they appear, as named local constants.
- The Trips card geometry (300×280 / 600×280) becomes shared constants that `trips-skeleton.tsx` reads.

### Out of scope
- Lookalike consolidation and the overlay family.
- The Share CSS modules' raw px.
- A full dark review.
- Any layout change beyond the value mapping.
- No new dependencies.

### Working rules
- **Name collision:** the spec's "one `shadow-accent`" is named `shadow-pop`. `--color-accent` already exists, and Tailwind 4 resolves `shadow-<x>` against both `--shadow-*` and `--color-*`. No type token name may collide with a `--color-*`, and none does today.
- **iOS input zoom:** one unlayered rule in `globals.css`, `@media (pointer: coarse) { input, textarea, select { font-size: max(16px, 1em); } }`. It sits outside every `@layer`, so it beats Tailwind utilities. Inputs then use the scale like everything else (`text-body`), with no per-component exception and no lint override.
- **Comments and docs:** no comments unless the WHY is non-obvious. No JSDoc.
- **Subagents:** never run `npm run feedback:*`, never read `.env.production.local`, never run `next start`, `npm test` or `npm run build`.
- **Staging:** stage by explicit path, and never stage `AGENTS.md`, `CLAUDE.md`, `.vitest.gates.config.ts` or `designhandover/`.
- **Verification per task:** run `npx vitest run -c .vitest.gates.config.ts <test files>`, then `npx tsc --noEmit`, then `npx eslint <changed files>`.
  - `npx vitest related` hangs in this checkout. Run the explicit test files of every changed component instead (`<name>.test.tsx` beside it), plus any test that greps class strings.
- **Tests that assert class names:** update one only when it asserts an old value that this spec maps. Say so in the report.

## Review Focus

1. **Dark mode scrim and shadows.** Sheet and Dialog in dark mode must not lighten the page. `shadow-hard-*` in dark uses `--border`, so check that `shadow-pop` has a dark value. Pinned in Task 1.
2. **Conditional classes the codemod can't parse.** Strings built inside `cn()` ternaries, template literals with `${}`, and class maps in `.ts` files. The lint rule in Task 8 is the net: it must flag these, so its test covers a ternary branch and a template literal.
3. **Mobile input font size.** Inputs must stay at 16px or more on touch devices, or iOS zooms on focus. That includes raw `<input>`/`<select>` at call sites, `place-combobox`, `money-input` and `date-field`. The global coarse-pointer rule covers all of them. Pinned in Task 1, where `mobile-font-size.test.tsx` is rewritten to assert the rule exists in globals.css, unlayered, and that it targets input, textarea and select.
4. **Touch targets.** `icon-sm` is 32px visible but must have a 44px hit area. `components/ui/touch-target.ts` and `focus-ring.test.tsx` exist. Pinned in Task 2.
5. **Body size change shifting layouts.** 14 → 15px could wrap one-line rows, tab labels and pills. That needs eyes, not tests. The review gate (Task 10) shows every page before and after.

---

### Task 1: Tokens, the exemption list and tokens.json

**Files:**
- Modify: `app/globals.css`
  - `:root` and `.dark` blocks, around lines 180-205 and 300-308.
  - The `@theme inline` block at line 368.
  - The body rule around 818.
  - `.text-label` around 839.
- Modify: `lib/motion.ts`, `lib/motion.test.ts` (create if absent)
- Create: `scripts/design-exempt.ts`, `design/tokens.json`, `design/tokens.test.ts`
- Delete: `design_handoff/playground/tokens.json`. First grep for importers and repoint them.

**Interfaces:**
- **Produces:** every utility named in Global Constraints, defined in CSS.
  - `--shadow-pop` is `4px 4px 0 hsl(var(--shadow-pop-hue))`, with `--shadow-pop-hue` defaulting to `var(--coral)`.
  - Hue utilities set the hue: `@utility shadow-pop-coral`, `-sun`, `-teal`, and one for each other hue a `shadow-[…]` or `shadow-cta` currently uses (grep them).
  - `.dark` gives `shadow-pop` a dark-safe value consistent with how `--shadow-1..5` use `--border`.
- **Produces:** `export const DESIGN_EXEMPT: readonly string[]` (globs) and `export function isDesignExempt(file: string): boolean` in `scripts/design-exempt.ts`.
- **Produces:** `lib/motion.ts` exports `DUR = { fast: 0.12, base: 0.18, slow: 0.32, exit: 0.2 }` and `STAGGER = 0.04`. Keep the existing export names and change only their values. If the existing names differ, keep them and note that in the report.
- **Keep for now:** the old tokens `--radius-2xl`, `shadow-hard-5`, `shadow-soft`, `shadow-soft-lg` and `shadow-cta` stay until Task 8, so the tree builds between tasks. Task 8 removes them.

- [ ] **Step 1: Write `design/tokens.test.ts`.** It parses `app/globals.css` with a regex over `--name: value;` and checks `design/tokens.json`:
  - every type, radius, shadow, motion, spacing, z, scrim and hue-ramp token in the JSON equals the CSS value
  - every token named in Global Constraints is present in both files
  - the type token values are 11 / 13 / 15 / 17 / 22 / 28 / 40
  - the radius values are sm 10, md 14, lg 20, xl 24
- [ ] **Step 2: Write `lib/motion.test.ts`.** Each `lib/motion.ts` duration times 1000 equals the matching `--dur-*` ms in globals.css, and `STAGGER` is `0.04`.
- [ ] **Step 3: Run the tests and confirm they fail.** `npx vitest run -c .vitest.gates.config.ts design/tokens.test.ts lib/motion.test.ts` should FAIL.
- [ ] **Step 4: Add the tokens.**
  - Add everything above to `globals.css`.
  - Set the body to `text-body`.
  - Make `.text-label` apply the caption size.
  - Write `design/tokens.json` in the same shape as the old playground file, extended.
  - Update `lib/motion.ts`.
- [ ] **Step 5: Add the input-zoom rule and test it.** Add the global coarse-pointer rule, and rewrite `components/ui/mobile-font-size.test.tsx` to read `app/globals.css` and assert the rule is present outside any `@layer`. Then add a compiled-CSS check to `design/tokens.test.ts`. Use Tailwind's compiler (`@tailwindcss/node` or `tailwindcss` `compile`, whichever the repo has) on `@import "tailwindcss"; @import "./app/globals.css"` with candidates `shadow-pop`, `text-caption` … `text-display` and `bg-scrim`. Assert that `.shadow-pop` emits `box-shadow` and no `--tw-shadow-color`, and that each `text-<token>` emits `font-size`. If compiling in a test is impractical, say so in the report and assert by parsing `@theme` for collisions instead.
- [ ] **Step 6: Confirm the tests pass.**
- [ ] **Step 7: Commit** with the message `feat(design): one token scale in globals.css, mirrored in design/tokens.json`.

### Task 2: Primitives onto the tokens

**Files:**
- Modify in `components/ui/`: `button.tsx`, `chip.tsx`, `input.tsx`, `textarea.tsx`, `card.tsx`, `dialog.tsx`, `sheet.tsx`, `stat-card.tsx`. Also modify `badge.tsx`, `segmented.tsx` and `tab-bar.tsx` if they carry raw values.
- Test: each file's sibling `.test.tsx`, `focus-ring.test.tsx`, `mobile-font-size.test.tsx`

**Interfaces:**
- **Consumes:** Task 1's utilities.
- **Button sizes:** `size: "sm" | "md" | "lg" | "icon" | "icon-sm"`.
  - `icon` is `size-11` (44px).
  - `icon-sm` is `size-8` (32px), with a 44px hit area from an absolutely positioned `before:` pseudo-element (`before:absolute before:-inset-1.5`), or from `touch-target.ts` if it already provides one.
  - Text sizes map per the type table: sm/md 13 → `text-meta`, lg 15 → `text-body`.
  - The primary hover shadow becomes `shadow-pop`.
- **Dialog and Sheet:** both use `bg-scrim`.
- **Card:** default `rounded-lg shadow-hard-2`. Its radius and shadow variants use only the mapped steps.

- [ ] **Step 1: Write the failing tests.**
  - **Button:** `size="icon-sm"` renders `size-8` and a hit-area class, and its measured or declared hit area is at least 44. `size="icon"` renders `size-11`.
  - **Dialog/Sheet:** the overlay has class `bg-scrim`. Sheet no longer uses `bg-foreground/40`.
  - **No raw values:** every touched primitive's rendered `className` contains no `text-[`, `rounded-[`, `shadow-[`, `text-xs|sm|base|lg|xl`, `rounded-2xl` or `font-medium`.
- [ ] **Step 2: Run the tests and confirm they FAIL.**
- [ ] **Step 3: Migrate the primitives.** Input, Textarea and SelectTrigger use `text-body` like everything else, because the Task 1 global rule handles iOS zoom.
- [ ] **Step 4: Confirm the primitive tests pass**, including `focus-ring.test.tsx` and `mobile-font-size.test.tsx`.
- [ ] **Step 5: Commit** with the message `refactor(ui): primitives on the aligned scales; icon-sm with a 44px hit area`.

### Task 3: The codemod

**Files:**
- Create: `scripts/design-codemod.ts`, `scripts/design-codemod.test.ts`
- Modify: `package.json`. Add the script `"design:codemod": "tsx scripts/design-codemod.ts"`.

**Interfaces:**
- **Produces:**
  - `export function migrateClasses(source: string): { output: string; unresolved: { line: number; raw: string }[] }`. It rewrites every class token inside string literals and template literal static parts. Tokens are space-separated, and the variant prefixes `sm:`, `md:`, `hover:`, `dark:`, `group-hover:` and so on are preserved. The rewrites follow the Global Constraints tables, for:
    - type, arbitrary and named
    - radius
    - shadow
    - weight
    - `duration-[Nms]` / `duration-N` to the nearest motion step
    - `z-[500|60|1]`
    - arbitrary spacing of exactly 18px to `gutter`, and other arbitrary spacing to the nearest Tailwind step
  - A `shadow-[…]` gets rewritten to `shadow-pop shadow-pop-<hue>` only when the hue is one of the Task 1 hue utilities. Otherwise it goes into `unresolved`.
  - Anything it can't map (`calc`, `var()`, a value at or above 48px outside the exemption) also goes into `unresolved`.
  - **Scope:** bare-word rewrites (`rounded`, `text-sm`, `shadow-soft`, `font-medium` and so on) apply only in class contexts. Those are a `className=` value, arguments to `cn(`/`clsx(`/`cva(`, and object literals or arrays passed to them. Bracketed arbitrary tokens (`text-[13px]`, `rounded-[…]`, `shadow-[…]`, `z-[…]`) are unambiguous, so they are rewritten in any string.
  - CLI: `tsx scripts/design-codemod.ts <glob...>` rewrites the files in place, skips `isDesignExempt` files, and prints the unresolved items per file.
- **Mapping rule for type:** map by px. 32–44 goes to display. 45–47 also goes to display. 48 and up is unresolved, so a human decides whether it is a hero number.

- [ ] **Step 1: Write the table-driven tests.** One `it.each` row per mapping boundary:
  - `text-[10px]`→`text-caption`, `text-[12px]`→`text-meta`, `text-[14px]`→`text-body`, `text-[16px]`→`text-body`, `text-[17px]`→`text-title`, `text-[19px]`→`text-title`, `text-[20px]`→`text-section`, `text-[24px]`→`text-section`, `text-[26px]`→`text-page`, `text-[30px]`→`text-page`, `text-[32px]`→`text-display`, `text-[44px]`→`text-display`, `text-[48px]`→unresolved.
  - Tailwind named sizes: `text-xs`→`text-meta`, `text-sm`→`text-body`, `text-lg`→`text-title`, `text-2xl`→`text-section`, `text-4xl`→`text-display`.
  - Radius: `rounded`→`rounded-full`, `rounded-[12px]`→`rounded-sm`, `rounded-[16px]`→`rounded-md`, `rounded-[22px]`→`rounded-lg`, `rounded-2xl`→`rounded-xl`, `rounded-3xl`→`rounded-xl`, `rounded-t-[28px]`→`rounded-t-xl`.
  - Shadow and weight: `shadow-hard-5`→`shadow-hard-4`, `shadow-soft-lg`→`shadow-hard-2`, `font-medium`→`font-semibold`, `duration-150`→`duration-fast`, `duration-300`→`duration-slow`, `z-[500]`→`z-map-overlay`, `p-[18px]`→`p-gutter`, `gap-[13px]`→`gap-3`.
  - Variants and strings: `md:text-[22px]`→`md:text-section`, `hover:shadow-[5px_5px_0_hsl(var(--coral))]`→`hover:shadow-pop hover:shadow-pop-coral`, and a template literal `` `a ${x} text-[13px]` `` → `` `a ${x} text-meta` ``.
  - These must NOT change: a non-class string such as `"text-[13px] is the old size"` inside a comment; `variant="rounded"`; `{ shape: "rounded" }` outside `cn`/`cva`; `rounded-full`; `text-caption`; and an import path.
  - **Drift script:** extend `scanSource` in `scripts/design-drift.ts` so `shadow-[…]` is counted as `arbitrary-shadow`. Today it reports 0, against 22 known hits. Add a test in `scripts/design-drift.test.ts` on `hover:shadow-[5px_5px_0_hsl(var(--coral))]`.
- [ ] **Step 2: Run the tests and confirm they fail.** `npx vitest run -c .vitest.gates.config.ts scripts/design-codemod.test.ts` should FAIL.
- [ ] **Step 3: Implement it** with a regex tokenizer over string and template literal bodies. TypeScript's own scanner (`typescript` is already a dependency) is preferred if the regex mis-hits comments.
- [ ] **Step 4: Confirm the tests pass.** Then dry-run it over the repo with a `--dry` flag that prints counts only, and paste the totals into the report.
- [ ] **Step 5: Commit** with the message `feat(scripts): design codemod for the aligned scales; drift counts shadows`.

### Tasks 4–7: Call sites, by area

Each of these tasks has the same shape. Only the globs differ.

| task | area | globs |
|---|---|---|
| 4 | shell, Home, account, help, what's new | `app/(app)/layout.tsx`, `app/(app)/trips/[tripId]/layout.tsx`, `app/(app)/trips/[tripId]/(home)/**`, `components/shell/**`, `components/nav/**`, `components/trip/home/**`, `app/(app)/account/**`, `app/(app)/help/**`, `app/(app)/whats-new/**` (check the real paths with `ls`; anything that doesn't exist is dropped) |
| 5 | Plan, Day, Calendar | `app/(app)/trips/[tripId]/{plan,day,calendar}/**`, `components/plan/**`, `components/day/**`, `components/trip/**` not already done in Task 4 |
| 6 | Money, Trips list, new trip, landing (non-art), globe | `app/(app)/trips/[tripId]/budget/**`, `components/money/**`, `app/(app)/trips/page.tsx`, `components/trips/**`, `components/new-trip/**`, `app/landing/**`, `app/(app)/globe/**` |
| 7 | Share and everything left | `app/share/**` (TSX only; the CSS modules are out of scope), then every remaining `app/**/*.tsx` and `components/**/*.tsx` that `npm run audit:drift` still lists |

**Interfaces:**
- **Consumes:** `migrateClasses` / `npm run design:codemod` (Task 3), the Task 1 utilities, the Task 2 primitive sizes, and `DESIGN_EXEMPT`.
- **Produces:** the area has zero drift hits of kinds `arbitrary-text`, `arbitrary-radius`, `arbitrary-shadow` and `arbitrary-z`. `duration-ms` is also zero, except the documented ambient loops. There are no `text-xs|sm|base|lg|xl|2xl|3xl|4xl`, `rounded-2xl|3xl`, bare `rounded`, `shadow-hard-5|soft|soft-lg|cta` or `font-medium` outside the exemption and the Input mobile rule.
- **Additionally:**
  - **Task 4** replaces the hand copies of the `.text-label` recipe (`text-[11px] font-bold uppercase tracking-…`) with `.text-label`. Find them with `grep -rn "uppercase tracking" app components`.
  - **Task 5** moves `components/plan/day-map.tsx`'s (or wherever `ROUTE_COLOR` lives) `"#2563eb"` onto a `lib/map/palette.ts` hue.
  - **Task 6** adds the Trips card geometry constants (`TRIP_CARD = { width: 300, wideWidth: 600, height: 280 }`) in `components/trips/trip-card-geometry.ts`, read by `trip-card*.tsx` and `trips-skeleton.tsx`. It also moves `travels-map-card.tsx`'s `z-[500]` onto `z-map-overlay`.
  - **Task 7** moves `navigation-progress.tsx`'s `z-[60]` onto `z-progress`.
  - **Every area task** folds the 47 `size="icon"` Button sites in its globs onto `icon` or `icon-sm`, and removes their `size-8/7/10` overrides. Rule: `size-8` or `size-7` overrides become `icon-sm`, and `size-10` or no override stays `icon`.

- [ ] **Step 1: Record the before counts.** Run `npm run audit:drift` and note the area's numbers.
- [ ] **Step 2: Run the codemod.** `npm run design:codemod -- <globs>`. Save its unresolved list into the report.
- [ ] **Step 3: Resolve every unresolved item by hand**, per Global Constraints.
  - A hero number of 48px or more becomes a named local constant, for example `const HERO_NUMBER = "text-[64px]"`, with no comment. It is exempt by size.
- [ ] **Step 4: Sweep for the forms the codemod can't see.** `grep -rnE "text-\[|rounded-\[|shadow-\[|z-\[|font-medium|text-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b|rounded-(2xl|3xl)\b|duration-\[" <globs>`. It should print nothing outside exempt files.
- [ ] **Step 5: Run the area's tests.** Find them with `ls` on the globs' `*.test.tsx`, then run `npx vitest run -c .vitest.gates.config.ts <those files>`, `npx tsc --noEmit` and `npx eslint <changed files>`. Update only the class-name assertions that this spec maps, and list them.
- [ ] **Step 6: Commit** with the message `refactor(design): <area> on the aligned scales`.

### Task 8: Guards, and removing the old tokens

**Files:**
- Modify: `eslint.config.mjs`. Add a `design/scales` block for `app/**/*.tsx` and `components/**/*.tsx`, ignoring `DESIGN_EXEMPT` and tests.
- Modify: `eslint.config.test.ts`
- Modify: `app/globals.css`. Remove `--radius-2xl`, `--shadow-hard-5`, `--shadow-cta`, `--shadow-soft` and `--shadow-soft-lg` from `@theme` and `:root`/`.dark`, once grep shows no users.
- Create: `scripts/design-drift.baseline.json`, `scripts/design-drift.baseline.test.ts`

**Interfaces:**
- **Consumes:** `DESIGN_EXEMPT` and `scanSource` / `summarise` from `scripts/design-drift.ts`.
- **Lint rule:** `no-restricted-syntax` selectors on `Literal` and `TemplateElement` whose value matches any of:
  - `text-\[\d`, `rounded-\[`, `shadow-\[`, `z-\[\d`
  - `\bfont-(medium|light|thin|black)\b`
  - `\btext-(xs|sm|base|lg|xl|[234]xl)\b`
  - `\brounded-(2xl|3xl)\b`

  The message names the token to use instead. There is no input override, because the global coarse-pointer rule handles iOS.
- **Drift baseline:** `design-drift.baseline.json` holds the per-kind counts from `npm run audit:drift` after Task 7, with exempt files excluded. The test fails if any kind's current count is above its baseline. It passes when the counts drop, and the message tells you to lower the baseline.

- [ ] **Step 1: Write the lint tests** in `eslint.config.test.ts`, following its existing `lintText` helper.
  - Flags `className="text-[13px]"`.
  - Flags `cn(open ? "rounded-2xl" : "")`, which is Review Focus 2.
  - Flags ``className={`p-2 ${x} shadow-[1px_1px_0_red]`}``.
  - Flags `font-medium` and `text-sm`.
  - Does not flag `text-caption`, `rounded-full`, or any string in `app/landing/sample-cards.tsx`.
- [ ] **Step 2: Write the baseline test**, then run both. Both FAIL.
- [ ] **Step 3: Implement the rule and the baseline. Remove the old tokens.**
- [ ] **Step 4: Run the lint over the app.** `npx eslint app components` should exit 0. Then rerun the tests from Steps 1 and 2 and `design/tokens.test.ts`; all PASS.
- [ ] **Step 5: Commit** with the message `feat(lint): guard the aligned scales; drift counts may only fall`.

### Task 9: Docs

**Files:**
- Modify: `DESIGN-BRIEF.md` (§A rewrite; mark Part C "pre-Playground — historical"), `COMPONENTS.md`
- Modify: `docs/adr/0029-*.md`. Add an amendment under its icon-button line.
- Create: `docs/adr/0084-one-design-scale-css-is-the-source.md`, following the house ADR format (read two recent ADRs first).

- [ ] **Step 1: Rewrite DESIGN-BRIEF §A from `design/tokens.json`.**
  - It needs tables for type, radius, shadow, weight, spacing, motion, z and scrim, plus the art exemption.
  - It points at `design/tokens.json` and `app/globals.css` as the source.
- [ ] **Step 2: Fix the seven D-13 contradictions in COMPONENTS.md** (see `docs/audits/2026-12-08-health-audit/part1-drift.md` §D-13).
  - **Icon-button standard:** `icon` 44 / `icon-sm` 32 with a 44 hit area.
  - **Card treatment:** match `card.tsx`.
  - **`--over` versus destructive:** describe the code as it is and flag it as an open question. Do not change the colour.
  - **`pinHex`:** it uses the palette ramp.
  - **`SectionHeader` reference:** `packing-list.tsx`.
  - **ADR 0026 Leaflet note:** point out that it is historical.
  - **Catalogue:** add `StatCard`, `Chip`, `Segmented`, `ResponsiveMenu`, `EmptyState`, `PageHeader`, `ErrorPanel` and `Dock`.
- [ ] **Step 3: Add state tables to COMPONENTS.md** for Button, Chip, Input and Card. Each table has the rows rest, pressed, disabled, loading and focus. Each cell names the exact classes or tokens, read from the component source.
- [ ] **Step 4: Amend ADR 0029 and write ADR 0084.** ADR 0084 records the aligned scales, and that CSS is the source with the JSON kept in sync by a test.
- [ ] **Step 5: Check, then commit.** `npx vitest run -c .vitest.gates.config.ts design/tokens.test.ts` still passes. Commit with the message `docs(design): the written system matches the tokens; ADR 0084`.

### Task 10: Review gate (controller-run, not a subagent)

The controller does this step, because it needs a dev server, a publish and Cam.

1. **Capture:** the "before" set was captured before Task 1 into the scratchpad's `batchB-before`, from this branch while its code still matched main. Capture "after" on this branch with the same settings.
   - Settings: `LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440`, light, demo seed.
   - Add a dark spot-check of Home, Plan, Day, Money and Trips.
   - Blank the paid keys and point `DATABASE_URL` at `localhost`.
2. **Publish:** a private before/after artifact page, side by side, grouped by area. The body-size change touches every page, so "collapse unchanged" collapses nothing.
3. **Review:** Cam reviews it. Pages that look wrong go back through a fix round before merge.
