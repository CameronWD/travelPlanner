# Cover, fan, pile and strip: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four phone visual fixes: the portrait cover moves into the countdown card, the Share photo fan gets a loading state and a smaller chin, the Journal pile gets wider, and the Days strip marks today with a coral fill instead of an underline.

**Architecture:** Four independent tasks, each local to one surface. Only Task 2 adds a file (a small client component for the fan, because load and error events need the client). No data or schema changes.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before using any Next API you are unsure of), React, Tailwind, CSS modules, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-03-cover-fan-pile-strip.md`

## Global Constraints

- Branch `fix/cover-fan-pile-strip-2026-12-03`. Commit after every task. No `Resolves-Feedback:` trailer. No attribution lines in commit messages.
- You are a dispatched subagent. Never run any `npm run feedback:*` script; never read `.env.production.local`; never touch a production database.
- Inner loop: `TZ=UTC npx vitest run <test file>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test` or `npm run build`.
- Zero comments by default; a comment only for a non-obvious why. No docstrings. No defensive checks for impossible cases. Nothing beyond the task. Where an existing comment or docstring describes behaviour you change, correct it.
- Colours come from existing tokens (`bg-coral`, `bg-card`, `bg-muted`, `border-border`, `shadow-hard-N`). No new colours.
- Existing tests that assert the old look are updated to the new look, not deleted. A snapshot is regenerated only for the file whose markup the task changes.

## Review Focus

1. **A photo that loaded or failed before React hydrated.** The fan must not sit in its loading state forever, nor keep a broken frame. Pinned in Task 2.
2. **Every fan photo fails.** The fan renders nothing and the card is otherwise intact. Pinned in Task 2.
3. **Today is also the selected day.** The chip is coral and carries the selected outline. Pinned in Task 1.
4. **A landscape cover in Planning on a phone.** No polaroid in the countdown; the band is untouched. Pinned in Task 4.
5. **A long count beside the polaroid ("147 days to go").** The unit may wrap under the number; nothing may overflow the card or be clipped. jsdom cannot measure this: the text column carries `min-w-0` (pinned in Task 4) and the controller checks it in a screenshot.

---

### Task 1: Days strip marks today with the fill and the selected day with the outline

**Files:**
- Modify: `components/trip/day/day-strip.tsx` (the chip's class list near `isLit(d.iso) ? "island bg-coral" : "bg-card"`, the `[data-strip-highlight]` layer, the `data-today-underline` span, the centre frame near the end of the file)
- Test: `components/trip/day/day-strip.test.tsx` and its snapshot

Rules:
- The chip's fill depends only on `d.isToday`: `island bg-coral` for today, `bg-card` otherwise. Today's chip carries `data-today="true"`.
- The chip no longer changes colour when it becomes lit, so it carries `transition-none` always (drop the lit-only `transition-colors` classes).
- The `[data-strip-highlight]` layer no longer paints coral: drop `bg-coral` and `island` from it and raise its shadow to `shadow-hard-2`. Its opacity fade on becoming lit is unchanged. With the chip's own border it is the heavier outline.
- The wide-screen centre frame's shadow becomes `shadow-hard-2`.
- The `data-today-underline` span is removed.
- `data-lit` and `aria-current` are unchanged.

- [ ] **Step 1: Failing tests** in `day-strip.test.tsx` (the fixture has today = Fri 11 Dec, shown = Sat 12 Dec):
  - Replace "underlines the real today" with "fills the real today coral and has no underline": the Fri 11 chip has `data-today="true"` and classes `island` and `bg-coral`; `document.querySelector("[data-today-underline]")` is null.
  - "the selected day that is not today is white": the Sat 12 chip has `bg-card`, not `bg-coral`, and its highlight layer has `opacity-100`, `shadow-hard-2`, and not `bg-coral`.
  - "today selected is coral with the outline": with `isCurrent` moved to Fri 11, that chip has `bg-coral` and its highlight layer has `opacity-100`.
  - "nothing is coral when no day is today": with every `isToday` false, no chip and no highlight layer has `bg-coral`.
  - Rewrite the existing lit-chip tests (search `bg-coral`, `transition-colors`) to the rules above: lit is read from `data-lit` and the highlight layer's opacity, never from the chip's fill.
- [ ] **Step 2:** `TZ=UTC npx vitest run components/trip/day/day-strip.test.tsx`: the new tests fail.
- [ ] **Step 3:** Implement the rules.
- [ ] **Step 4:** Run again with `-u` for this file only; read the snapshot diff and confirm it shows only the changes in Rules. All pass.
- [ ] **Step 5:** Task-done checks, then commit: `feat(days): today is the coral chip and the selected day is the outlined one`

---

### Task 2: The Share photo fan loads softly, drops failed photos, and has half the chin

**Files:**
- Create: `app/share/[token]/photo-fan.tsx` (`"use client"`)
- Create: `app/share/[token]/photo-fan.test.tsx`
- Modify: `app/share/[token]/trip-card.tsx` (replace the inline `<a className={styles.fan}>` block)
- Modify: `app/share/[token]/trip-card.module.css` (`.polaroid`, `.photo`, new `.img` and a pulse keyframe)
- Test: `app/share/[token]/trip-card.test.tsx`; run `app/share/[token]/share-style-bans.test.ts` too

**Interfaces:**
- Produces: `export function PhotoFan({ photos, href }: { photos: { key: string; src: string; alt: string }[]; href: string }): JSX.Element | null`. It imports `styles` from `./trip-card.module.css`.

Rules:
- `PhotoFan` shows the first five photos that have not failed, so a failure lets the next photo in. `--count` is that number (max 5). When none remain it returns null.
- The link keeps `aria-label="Latest Journal photos. Open the Journal"`, `className={styles.fan}`, and the first shown photo eager, the rest `loading="lazy" decoding="async"`.
- Each polaroid holds a frame `<div className={styles.photo} data-state="loading" | "loaded">` with the `<img className={styles.img}>` inside. The frame carries what `.photo` has today (square, border, radius, muted ground). `.img` fills it, `object-fit: cover`, opacity 0 until loaded, then a 200ms fade to 1.
- `[data-state="loading"]` pulses its ground gently (opacity or lightness of the muted ground, about 1.2s, infinite). Under `prefers-reduced-motion: reduce` there is no animation and no fade.
- `onLoad` marks loaded; `onError` marks failed. A ref callback handles an image settled before hydration: `complete && naturalWidth > 0` is loaded, `complete && naturalWidth === 0` is failed.
- `.polaroid` `aspect-ratio` changes from `92 / 110` to `92 / 98`.

- [ ] **Step 1: Failing tests** in `photo-fan.test.tsx` (six photos `p1`…`p6`):
  - Renders five polaroids, each frame `data-state="loading"`, `--count` is `5`, first img has no `loading` attribute, the others `loading="lazy"`.
  - `fireEvent.load` on the first img: its frame is `data-state="loaded"`.
  - `fireEvent.error` on the second img: `p2` is gone, `p6` is now shown, five polaroids remain.
  - With two photos, both erroring: the component renders nothing (no link).
  - An img whose `complete` is true and `naturalWidth` is 0 at mount (define both on `HTMLImageElement.prototype` for the test, restore after) is dropped without any event; with `naturalWidth` 100 it is `loaded` without any event.
  - In `trip-card.test.tsx`: the existing fan tests still pass through `PhotoFan`; "renders no fan at all when there are no photos" still passes.
- [ ] **Step 2:** `TZ=UTC npx vitest run "app/share/[token]/photo-fan.test.tsx"`: fails, module missing.
- [ ] **Step 3:** Implement `PhotoFan`, the CSS, and swap it into `trip-card.tsx` (which still renders the fan only when `photos.length > 0`).
- [ ] **Step 4:** Run `photo-fan.test.tsx`, `trip-card.test.tsx` and `share-style-bans.test.ts`: all pass.
- [ ] **Step 5:** Task-done checks, then commit: `feat(share): the photo fan loads softly, drops a failed photo, and has a slimmer chin`

---

### Task 3: The "How it's going" pile is wider and fanned

**Files:**
- Modify: `app/share/[token]/journal-polaroids.tsx` (the `data-slot="share-journal-pile"` link and its three wrappers)
- Test: `app/share/[token]/journal-polaroids.test.tsx`

Rules (exact classes):
- Pile link width: `w-[min(calc(100%-56px),300px)]` in place of `w-[min(100%,240px)]`.
- Second card wrapper: `absolute inset-0 z-20 -translate-x-5 translate-y-1 -rotate-6`.
- Third card wrapper: `absolute inset-0 z-10 translate-x-5 translate-y-2 rotate-6`.
- Nothing else about the pile changes.

- [ ] **Step 1: Failing test** "the pile is up to 300px wide and its back cards fan out": the `[data-slot="share-journal-pile"]` class list contains `w-[min(calc(100%-56px),300px)]`; its second child contains `-translate-x-5` and `-rotate-6`; its third contains `translate-x-5` and `rotate-6`. Update any existing assertion on the old classes.
- [ ] **Step 2:** `TZ=UTC npx vitest run "app/share/[token]/journal-polaroids.test.tsx"`: fails.
- [ ] **Step 3:** Change the classes.
- [ ] **Step 4:** Run again: passes.
- [ ] **Step 5:** Task-done checks, then commit: `feat(share): the Journal pile is wider and its back cards show`

---

### Task 4: A portrait cover sits in the countdown on a phone, and the frame crops to fill

**Files:**
- Modify: `components/trip/home/countdown-hero.tsx`, `components/trip/home/phase-planning.tsx`, `app/(app)/trips/[tripId]/page.tsx`, `app/(app)/trips/[tripId]/layout.tsx` (the `PortraitCoverFrame` condition, and its select if the focal point is not already loaded), `components/trip/home/portrait-cover-frame.tsx`
- Test: `components/trip/home/countdown-hero.test.tsx`, `components/trip/home/portrait-cover-frame.test.tsx`, `components/trip/home/phase-planning.test.tsx`, `app/(app)/trips/[tripId]/layout.test.tsx`, `app/(app)/trips/[tripId]/page.test.tsx`

**Interfaces:**
- `export interface PhoneCoverPhoto { url: string; name: string; focalX: number | null; focalY: number | null }`, exported from `countdown-hero.tsx`.
- `CountdownHero` gains `phoneCover?: PhoneCoverPhoto | null`.
- `PhasePlanning` gains `phoneCoverPhoto?: PhoneCoverPhoto | null` and passes it to `CountdownHero` as `phoneCover`.
- `PortraitCoverFrame` becomes `({ url, name, focalX, focalY }: { url: string; name: string; focalX: number | null; focalY: number | null })`.

Rules:
- `page.tsx` passes `phoneCoverPhoto` to `PhasePlanning` only when `phonePortrait` is true (it is already computed there), built from `coverUrl`, `trip.name`, `trip.coverFocalX`, `trip.coverFocalY`. `PhasePlanning` serves Planning and Final prep; nothing else gets it.
- `layout.tsx` shows `PortraitCoverFrame` only when `tripPhase` is `"sketching"` or `"past"` (today: any phase but `"travelling"`), and passes the cover's focal point.
- `PortraitCoverFrame` renders `CoverPhotoImage` with the focal point and the default `fit` (cover). Size and `sizes="96px"` unchanged. Still not interactive.
- `CountdownHero` with `phoneCover`: below the badge/date row, the count and the pills sit in a column `flex min-w-0 flex-1 flex-col` and the polaroid sits to its right, vertically centred. Without `phoneCover` the rendered markup is what it is today (existing tests must pass unchanged).
- The polaroid: `data-testid="countdown-cover"`, classes `sm:hidden w-24 shrink-0 self-center rotate-[4deg] rounded-[8px] border-2 border-border bg-card p-1.5 pb-4 shadow-hard-2`; inside, a window `relative aspect-[3/4] overflow-hidden rounded-[3px] border-2 border-border bg-muted` holding `CoverPhotoImage` with `alt={`${name} cover photo`}`, the focal point, `sizes="96px"`. No link, no button.
- The existing `lg:mt-auto` behaviour of the count row must survive when the column wrapper is present.

- [ ] **Step 1: Failing tests:**
  - `countdown-hero.test.tsx` (mock `CoverPhotoImage` as `portrait-cover-frame.test.tsx` does, also echoing `focalX`/`focalY` as data attributes): with `phoneCover`, `getByTestId("countdown-cover")` has classes `sm:hidden`, `w-24`, `rotate-[4deg]`; its img has the url, alt `"<name> cover photo"`, `data-fit="cover"`, the focal point; it contains and is inside no `a` or `button`; the count's column has `min-w-0`. Without `phoneCover`, `queryByTestId("countdown-cover")` is null.
  - `portrait-cover-frame.test.tsx`: `data-fit` is `"cover"` and the focal point is passed through (update the existing "showing the whole photo" test).
  - `layout.test.tsx` "portrait cover frame by Phase on Home": shown for `sketching` and `past`; not for `planning`, `final-prep`, `travelling`.
  - `phase-planning.test.tsx`: `phoneCoverPhoto` reaches `CountdownHero` as `phoneCover`.
  - `page.test.tsx`: a portrait cover in Planning passes `phoneCoverPhoto` with the cover url; a landscape cover passes none (and the band is still rendered, as today).
- [ ] **Step 2:** Run those five files: the new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the five files: all pass.
- [ ] **Step 5:** Task-done checks, then commit: `feat(home): a portrait cover sits in the countdown on a phone, and its frame crops to fill`

---

### After Task 4 (controller, not a subagent)

1. Check whether the fan photos Cam saw were slow or failing (read `app/share/[token]/journal-photo/[id]/route.ts`); report to Cam.
2. Phone screenshots (390px wide) of all four surfaces, sent to Cam. Iterate with him before going further.
3. Once per branch: `npm test` + `npm run build` + `npm run test:integration` (when the local DB is up).
