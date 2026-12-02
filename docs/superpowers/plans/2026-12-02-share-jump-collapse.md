# Share Jump Collapse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A jump on the Share page (today link, Stop index, Stop picker) leaves the Stop cards at their height and lands on its target, and the Right now plan box ends in a tidy footer row.

**Architecture:** The fold variants in `day-by-day-client.tsx` become a pure exported function whose `shown` target always carries `height: "auto"`, so flipping `via` never drops the height key. `RightNowRows` takes the today link as a `trailing` node and owns the footer row. The landing offset is a browser-only investigation with a bounded fix.

**Tech Stack:** Next.js (this repo's version — read `node_modules/next/dist/docs/` before touching routes or server components), React, `motion/react`, Tailwind, Vitest + Testing Library, Playwright (installed, used ad hoc for Task 3 only).

**Spec:** `docs/specs/2026-12-02-share-jump-collapse.md`

## Global Constraints

- Branch `fix/share-jump-collapse-2026-12-02`. Commit each task's work with a path-scoped `git add`; never commit `AGENTS.md`, `designhandover/` or `scripts/preview-trip.ts`; no attribution lines; no `Resolves-Feedback` trailer (no Feedback note).
- Subagents never run `feedback:*` scripts, never touch production, never read `.env.production.local`.
- Verification tiers: inner `TZ=UTC npx vitest run <files>`; task done `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. The full suite and `next build` are the orchestrator's, once, at branch end.
- Zero comments unless the WHY is non-obvious; no JSDoc; no extra features; no "while I'm here" cleanup.
- Toggle (Show/Hide) fold timings stay exactly as they are: height 0 ↔ auto 320ms pop, opacity delayed 60ms; exit 200ms.
- Copy is unchanged: `+${n} more`, `Show less`, `${todayLink.label} ↓`.

## Review Focus

1. **A jump after a toggle, and a toggle after a jump**: cards already on the page keep their height both ways. Pinned in Task 1.
2. **A jump to the Stop that is already open** (the common case: today's link while in that Stop): nothing changes height. Pinned in Task 1.
3. **Plan box with a link but no "+N more"**, and **"+N more" but no link**: one control, on the left, no empty footer. Pinned in Task 2.
4. **Plan box with five or fewer rows and no link**: no footer element at all. Pinned in Task 2.
5. **Long Stop name in the link at 320px wide**: the link wraps under "+N more", nothing overflows. Pinned in Task 2 (wrap classes).

---

### Task 1: The fold variants keep their height on a jump

**Files:**
- Modify: `app/share/[token]/day-by-day-client.tsx` (`useFoldVariants`, ~lines 143-162)
- Test: `app/share/[token]/day-by-day.test.tsx`

The working tree already carries the one-line fix on the `jump` branch of `shown` (`height: "auto"` with `height: { duration: 0 }`). Keep its behaviour; this task makes it testable and pins it.

**Interfaces:**
- Produces: `export function foldVariants(t: ReturnType<typeof useMotionTiming>["t"]): Variants` in `day-by-day-client.tsx`; `useFoldVariants()` becomes `foldVariants(useMotionTiming().t)`.

- [ ] **Step 1: Write the failing test** in `day-by-day.test.tsx` (import `foldVariants` from `./day-by-day-client`):

```tsx
describe("fold variants (MOTION.md S7)", () => {
  const t = <T,>(x: T) => x;
  const shown = (via: "toggle" | "jump") =>
    (foldVariants(t as never).shown as (via: string) => Record<string, unknown>)(via);

  it("a shown card holds height auto however it was last opened, so a jump never drops the height of cards already on the page", () => {
    expect(shown("toggle").height).toBe("auto");
    expect(shown("jump").height).toBe("auto");
  });

  it("a jump sets the height at once; a toggle folds over 320ms", () => {
    expect((shown("jump").transition as { height: { duration: number } }).height.duration).toBe(0);
    expect((shown("toggle").transition as { height: { duration: number } }).height.duration).toBe(0.32);
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** (`foldVariants` is not exported): `TZ=UTC npx vitest run "app/share/[token]/day-by-day.test.tsx" -t "fold variants"`
- [ ] **Step 3: Extract `foldVariants(t)`** as above; no change to any variant value other than the one already in the working tree.
- [ ] **Step 4: Prove the test bites.** Temporarily remove `height: "auto"` from the jump `shown`, run the test, see it FAIL, restore it.
- [ ] **Step 5: Task-done verification** (constraints above), all green.
- [ ] **Step 6: Commit** `fix(share): a jump no longer flattens the Stop cards already on the page`, adding only the two files above plus `docs/specs/2026-12-02-share-jump-collapse.md` and this plan.

### Task 2: The Right now plan box ends in one footer row

**Files:**
- Modify: `app/share/[token]/right-now-rows.tsx`, `app/share/[token]/right-now-card.tsx:133-138`
- Test: `app/share/[token]/right-now-card.test.tsx`

**Interfaces:**
- Produces: `RightNowRows({ rows, limit, trailing }: { rows: ShareRowModel[]; limit: number; trailing?: ReactNode })`.

Markup decided here:
- When `extra > 0` or `trailing` is given, `RightNowRows` renders, after the rows, `<div data-slot="right-now-foot" className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">` holding the "+N more" button (when `extra > 0`) then `trailing`. Otherwise no footer element.
- `RightNowCard` passes the bottom today link as `trailing` and drops `mt-2 inline-block` from it (keeps `text-[13px] font-bold underline-offset-2 hover:underline`). The link on the day title is untouched.

- [ ] **Step 1: Write the failing tests** in `right-now-card.test.tsx`, reusing the file's `base` props and its existing way of building more than five rows:

```tsx
it("sets +N more and the today link in one footer row, apart, wrapping when they do not fit", () => {
  // render with 7 rows and todayLink { href: "#share-day-2026-12-05", label: "All 4 days in Paris" }
  const foot = document.querySelector('[data-slot="right-now-foot"]')!;
  const tokens = foot.className.split(/\s+/);
  expect(tokens).toEqual(expect.arrayContaining(["flex", "flex-wrap", "justify-between", "gap-x-4", "mt-2"]));
  expect(within(foot as HTMLElement).getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
  expect(within(foot as HTMLElement).getByRole("link", { name: "All 4 days in Paris ↓" })).toBeInTheDocument();
  expect(foot.firstElementChild?.tagName).toBe("BUTTON");
});

it("the footer holds the link alone when nothing is hidden, and the button alone without a link", () => {
  // 3 rows + todayLink: footer has the link and no button
  // 7 rows + todayLink null: footer has the button and no link
});

it("has no footer with five or fewer rows and no link", () => {
  // 3 rows, todayLink null
  expect(document.querySelector('[data-slot="right-now-foot"]')).toBeNull();
});
```

Fill the two commented tests with the same query style as the first.

- [ ] **Step 2: Run, expect FAIL** (no `right-now-foot`): `TZ=UTC npx vitest run "app/share/[token]/right-now-card.test.tsx"`
- [ ] **Step 3: Implement** the markup above.
- [ ] **Step 4: Run, expect PASS**, including the file's existing tests (the link is still found under the rows; "+N more" is still a tap target and still toggles).
- [ ] **Step 5: Task-done verification**, all green.
- [ ] **Step 6: Commit** `fix(share): +N more and the today link share one footer row in the Right now plan box`.

### Task 3: A jump that opens another Stop lands on its aim

**Files:**
- Modify (only if the cause is here): `app/share/[token]/day-by-day-client.tsx`, `lib/scroll-to.ts`
- Test: `app/share/[token]/day-by-day.test.tsx` and/or `lib/scroll-to.test.ts`, if the fix is expressible in jsdom

This is a debugging task: use `superpowers:systematic-debugging`. Root cause first, no guessed fixes.

**Symptom (measured after Task 1):** Chromium, 390×844, share page of a Trip whose first Stop is open. Clicking a link to `#share-day-<a date in a folded Stop>` ends with the day row's `getBoundingClientRect().top` at 4 (aim: 24). At 1440×900 it ends at 16. WebKit lands at 24. A jump within the already-open Stop lands at 24 everywhere. The existing re-land (`whenScrollSettles` → `distanceFromAim` → instant `scrollToId` when the miss is over 8px) evidently either does not run after the last layout shift or measures before it.

**Reproduction:** a dev server is already running at `http://localhost:3457` against the local database (do not start another; do not touch its env). Share page: `http://localhost:3457/share/b885fb1a-d8e9-4c94-a9a0-dddba2c44795`; a day in a folded Stop: `2026-12-20`. Drive it with Playwright from `node_modules/playwright` (`chromium`, `webkit`): load, wait ~4s for hydration, inject `<a href="#share-day-2026-12-20">` into `document.body`, `.click()` it (the provider's document click listener handles it), then sample `scrollY`, the target's `top` and `document.documentElement.scrollHeight` every 50ms for 2.5s, and log every `window.scrollTo` call and `scrollend` event. Keep scripts in the scratchpad directory, not the repo.

- [ ] **Step 1: Reproduce** and record the timeline: when each `scrollTo` fires, when `scrollend` fires, and when the target's document position (`top + scrollY`) last changes.
- [ ] **Step 2: Name the root cause** — what moves the target after the last scroll measured it (candidates to confirm or rule out with evidence, not assume: the leaving folded card's 120ms `popLayout` exit, the entering card, `ShareReveal`'s rise-in on a section above, browser scroll anchoring).
- [ ] **Step 3: Fix at the cause**, the smallest change that makes the final `top` land within 8px of 24 in Chromium at both viewports and keeps WebKit and the same-Stop jump at 24. Add a jsdom test if the fix is logic jsdom can see; if it is layout-only, say so in the report and include the before/after browser numbers instead.
- [ ] **Step 4: Stop conditions.** If the cause is not found, or the fix would need changes outside the two files above or a third attempt, change nothing, and report the timeline and what was ruled out.
- [ ] **Step 5: Task-done verification**, then commit `fix(share): a jump that opens another Stop lands on its aim` (only if code changed).

### Branch end (orchestrator)

- [ ] Browser check on `http://localhost:3457`: today link, Stop index and Stop picker at 390×844 and 1440×900 in Chromium and WebKit — card heights unchanged by a jump; target top within 8px of 24.
- [ ] `npm test` + `npm run build` + `npm run test:integration`.
