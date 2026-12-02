# Share clock follow-ups: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four small corrections to the Share page's clock logic so a departure is never read as a side trip, the trip card agrees during a side trip, the page has one "today", and Day 1's leaving line names the Stop.

**Architecture:** All four are local to `app/share/[token]/page.tsx`, which already holds `sideTrip`, `baseStopId`, `where`, `cardDayISO` and the `leaving` branch. No new modules.

**Tech Stack:** Next.js, React, Vitest.

**Spec:** `docs/specs/2026-12-03-share-clock-followups.md`

## Global Constraints

- Branch `fix/share-followups-2026-12-03`. Commit after every task. No `Resolves-Feedback:` trailer.
- You are a dispatched subagent. Never run any `npm run feedback:*` script; never read `.env.production.local`; never touch a production database.
- Inner loop: `TZ=UTC npx vitest run <test file>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never `npm test` or `npm run build`.
- Zero comments by default; a comment only for a non-obvious why. No docstrings. No defensive checks for impossible cases. Nothing beyond the task.
- The Home timezone and Home address never reach the Share page's output.

## Review Focus

1. **A day trip on the morning of the depart date.** It now reads as a departure (no base Stop). The page must still render coherently: nothing current, statuses by date, the heading "Travelling to …". Pinned in Task 1.
2. **A side trip whose base Stop is the last Stop of a round trip.** The trip card's Stop state must still offer Home as what comes next. Pinned in Task 1.
3. **A Stop with a single day.** The today link only shows for a Stop with two or more days; moving it to the Stop's date must not make it appear. Pinned in Task 2.

---

### Task 1: A departure is not a side trip, and the trip card agrees during one

**Files:**
- Modify: `app/share/[token]/page.tsx` (the `baseStopId` derivation near `const sideTrip`, and the `tripCardView({ … moment … })` call)
- Test: `app/share/[token]/page.test.tsx`

Rules:
- `baseStopId`: after the existing `whereYouAre(…without the leg…)` lookup finds a base Stop, keep it only when the leg's departure date read in the base Stop's zone is earlier than the base Stop's `departDate`. Otherwise `baseStopId` is null.
- `tripCardView` receives `moment: { kind: "stop" }` in place of the real moment when the real moment is a `leg` and `where.currentStopId` is set. Nothing else reads the substituted moment.

- [ ] **Step 1: Failing page tests** (use the file's existing side-trip and one-way fixtures; search for `Salzburg` and for the one-way last-leg case added with commit `22cdd57f`):
  - Side trip under way mid-stay (the existing Salzburg case): the trip card's `data-state` is `"stop"`, its line names the night of the stay, and it does not contain "On the way to".
  - One-way Trip, last leg out of the last Stop to a place not marked Home, `now` while it is under way on the last Stop's depart date: no Stop has status `"current"`, every status is `"past"`, no element has `data-stop-open`, the map picture's progress has `hereId: null` and `travelled` equal to the last index (compare the full `staticMapUrl`), and the heading reads "Travelling to" that place.
  - A leg out of a mid-trip Stop to a place that is not a Stop, departing on that Stop's depart date, `now` while it is under way: the page renders, no Stop is `"current"`, the heading reads "Travelling to" that place (Review Focus 1).
  - Side trip under way from the last Stop of a round trip, two days before its depart date: trip card `data-state` is `"stop"` and its next slot is Home (Review Focus 2).
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement the two rules.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`. List any existing assertion you changed, with old and new expectation.
- [ ] **Step 5: Commit** `fix(share): a leg that leaves on the Stop's depart date is a departure, and the trip card stays on the Stop during a side trip`

---

### Task 2: One today on the page, and Day 1's leaving line names the Stop

**Files:**
- Modify: `app/share/[token]/page.tsx` (`isToday` in the `dayStops` mapping, `todayBlock` / `todayLink`, and the `moment.kind === "leaving"` branch's `toName`)
- Test: `app/share/[token]/page.test.tsx`

Rules:
- `isToday` for a Day by day row, `todayBlock` and the `todayLink` href all compare against `cardDayISO` (already defined: the current Stop's own date when the moment is `stop`, the Trip's `todayISO` otherwise). `cardDayISO` must be defined before the `dayStops` mapping; move nothing else.
- In the `leaving` branch, `toName` is `null` when the leg arrives Home (as now), else the scheduled Stop's name when `t.toStopId` is a scheduled Stop, else `t.arrPlace`.

- [ ] **Step 1: Failing page tests:**
  - The Munich/Bangkok evening case added with commit `ddc3889e` (heading "In Munich", flight 22:00, Trip zone already on Bangkok's date): the Day by day row marked today is Munich's 6 Dec row, not 7 Dec, and when Munich has two or more days the today link's `href` is `#share-day-2026-12-06` (use that fixture's real dates).
  - The Day 1 unmarked-outbound case: change its pinned line from the raw arrival place to the Stop's name: "Flight to Munich · departs 16:00" (use the fixture's real time), and assert the card does not contain "(MUC)".
  - A `leaving` leg whose `toStopId` is null and is not Home keeps printing its `arrPlace`.
  - A current Stop with a single day, in the same zone-edge setup: no today link is rendered (Review Focus 3).
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement the two rules.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`. List any existing assertion you changed.
- [ ] **Step 5: Commit** `fix(share): the today link and Day by day's marker follow the Stop's own day, and Day 1's leaving line names the Stop`
