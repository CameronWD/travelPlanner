# Share page follows the clock, plus six leftovers: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Share page reads where the Travellers are from the clock alone (Home again, in transit, Gap days, Day 1), and six unrelated leftovers are fixed.

**Architecture:** One new pure function, `shareWhere`, turns the Right now moment plus the clock's Stop into "current Stop / journey under way / finished". Stop statuses, the map picture, the live map and the default-open Stop all read that one value, so `app/share/[token]/page.tsx` stops deriving it four different ways. The other six items are independent, one task each.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching routes), React, Motion (`framer-motion` 12), Vitest (node + happy-dom projects), Playwright from `node_modules` for browser passes.

**Spec:** `docs/specs/2026-12-03-share-clock-and-leftovers.md`

## Global Constraints

- Branch `fix/share-clock-and-leftovers-2026-12-03`. Commit after every task. No `Resolves-Feedback:` trailer.
- You are a dispatched subagent. Never run any `npm run feedback:*` script; never read `.env.production.local`; never touch a production database.
- Inner loop: `TZ=UTC npx vitest run <test file>`. Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never run `npm test` or `npm run build` inside a task.
- Zero comments by default; comment only a non-obvious why. No docstrings. No defensive checks for impossible cases. No features beyond the task.
- The Home timezone and Home address never reach the Share page's output; existing `expectNoZoneOrHome` assertions must keep passing.
- No strikethrough under `app/share` (`share-style-bans.test.ts`).
- `foldVariants(t)`'s jump `shown` must keep `height: "auto"`.
- Browser work: `goto(..., { waitUntil: "load" })`, never `networkidle`; wait ~4s for hydration. Scratch Postgres is `localhost:5433` (user/pass `trip`), database `trip_travelling`; `next dev -p 3100` needs `DATABASE_URL` and `DIRECT_URL` pointed at it and `AUTH_RESEND_KEY`, `AUTH_RESEND_FROM`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` blanked. Share token `c5d5f383-3406-4831-a535-01a277c97cff`. Never take a full-page or route screenshot; element shots only, and discard any shot whose text contains "Frankfurt".
- Scratch scripts go in the session scratchpad the dispatcher names, never in the repo.

## Review Focus

1. **Trip-zone "today" and the Stop's own midnight disagree.** With the calendar fallback gone, a During day whose first Stop's local day has not started reads "Leaving today" or "On the move", never a crash or a blank card. Pinned in Task 2.
2. **A leg under way whose Stops are outside the map picture's frame** (`shareMapFrame` dropped one). `staticMapProgress` must not return a negative `travelled`. Pinned in Task 1.
3. **A journey home on a one-way Trip, or a Trip with the Transport dial off** (`transports` is `[]`). In transit by the calendar with no legs: both cards say "On the way to X", the map has no "here". Pinned in Task 2.
4. **A Journal photo with no small copy** (uploaded before the backfill) asked for with `?size=sm` gets the full photo with its own mime, not a 404 or a WebP header on a JPEG. Pinned in Task 6.
5. **A `?size=sm` request for an attachment that is not a Journal photo** (a ticket PDF) is served exactly as without the param. Pinned in Task 6.

---

### Task 1: `shareWhere` and the functions that read it

**Files:**
- Create: `lib/share/where.ts`, `lib/share/where.test.ts`
- Modify: `lib/share/view.ts` (`stopStatuses`, `staticMapProgress`), `lib/share/view.test.ts`
- Modify: `lib/share/right-now.ts`, `lib/share/right-now.test.ts`
- Modify: `app/share/[token]/page.tsx` (call sites only, behaviour kept; Task 2 changes behaviour)

**Interfaces:**
- Produces:

```ts
// lib/share/where.ts
import type { Moment } from "./right-now";
export interface ShareWhere {
  currentStopId: string | null;
  moving: { fromId: string | null; toId: string | null } | null;
  finished: boolean;
}
export function shareWhere(i: {
  moment: Moment;
  clockStopId: string | null;
  stopIds: readonly string[];
  journey: { fromHome: boolean; toHome: boolean; toStopId: string | null } | null;
}): ShareWhere;

// lib/share/view.ts
export function stopStatuses(stops: { id: string; arriveDate: string }[], where: ShareWhere, todayISO: string): Map<string, StopStatus>;
export function staticMapProgress(i: { stage: ShareStage; stopIds: string[]; where: ShareWhere }): StaticMapProgress | undefined;

// lib/share/right-now.ts: rightNowMoment's input gains
//   nextStopId: string | null;   the first scheduled Stop with arriveDate > todayISO
//   roundTrip: boolean;
```

Rules for `shareWhere` (`null` in `moving` means Home):
- `moment.kind === "home"` → `{ currentStopId: null, moving: null, finished: true }`.
- `leg` or `layover` → `currentStopId: null`, `finished: false`, and `moving`: `journey.toHome` → `{ fromId: last stopId, toId: null }`; `journey.fromHome` → `{ fromId: null, toId: first stopId }`; otherwise `toId = journey?.toStopId ?? (layover ? moment.toStopId : null)` and `fromId` = the id just before `toId` in `stopIds` (`null` when `toId` is first or unknown). A `layover` with `toHome` and no journey is the `toHome` case.
- anything else → `{ currentStopId: clockStopId, moving: null, finished: false }`.

Rules for `stopStatuses`: `finished` → all `"past"`. `moving` → Stops before `toId` are `"past"`, `toId` and after `"future"` (`toId === null` → all `"past"`; `fromId === null` with a `toId` → all from `toId` on `"future"`). `currentStopId` set → it is `"current"`, earlier positions `"past"`, later `"future"`. None of those → by date as today (`arriveDate > todayISO` is `"future"`, else `"past"`).

Rules for `staticMapProgress`: `before` → `undefined`. `after` or `where.finished` → `{ travelled: last, hereId: null, moving: null }`. `where.moving` → `{ travelled, hereId: null, moving: where.moving }` with `travelled` = `Math.max(0, stopIds.indexOf(fromId))` when `fromId` is set, else `0`. Otherwise the existing last branch with `where.currentStopId`.

Rule for `rightNowMoment`: the final "somewhere between" rule drops `i.journeys.length === 0` and returns `{ kind: "layover", toHome: i.nextStopId === null && i.roundTrip, toStopId: i.nextStopId, nextLegId: null }`.

- [ ] **Step 1: Write the failing tests**

`lib/share/where.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { shareWhere } from "./where";

const ids = ["a", "b", "c"];
const between = (toStopId: string) => ({ fromHome: false, toHome: false, toStopId });

describe("shareWhere", () => {
  it("is finished once they are home again, whatever the clock says", () => {
    expect(shareWhere({ moment: { kind: "home" }, clockStopId: "c", stopIds: ids, journey: null })).toEqual({ currentStopId: null, moving: null, finished: true });
  });
  it("a leg under way moves between the Stop before its journey's destination and that destination", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("b") })).toEqual({ currentStopId: null, moving: { fromId: "a", toId: "b" }, finished: false });
  });
  it("a layover moves the same pair, and never names a current Stop", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "c", nextLegId: "y" }, clockStopId: "b", stopIds: ids, journey: between("c") })).toEqual({ currentStopId: null, moving: { fromId: "b", toId: "c" }, finished: false });
  });
  it("a layover with no journey uses the moment's destination", () => {
    expect(shareWhere({ moment: { kind: "layover", toHome: false, toStopId: "b", nextLegId: null }, clockStopId: null, stopIds: ids, journey: null }).moving).toEqual({ fromId: "a", toId: "b" });
  });
  it("the journey out of Home moves from Home to the first Stop", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: true, toHome: false, toStopId: "a" } }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it("the journey home moves from the last Stop to Home", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: { fromHome: false, toHome: true, toStopId: null } }).moving).toEqual({ fromId: "c", toId: null });
  });
  it("an unclaimed leg into the first Stop has no Stop behind it", () => {
    expect(shareWhere({ moment: { kind: "leg", legId: "x" }, clockStopId: null, stopIds: ids, journey: between("a") }).moving).toEqual({ fromId: null, toId: "a" });
  });
  it.each([{ kind: "stop" } as const, { kind: "none" } as const, { kind: "leaving", nextLegId: null } as const])("in a Stop or leaving ($kind): the clock's Stop, nothing moving", (moment) => {
    expect(shareWhere({ moment, clockStopId: "b", stopIds: ids, journey: null })).toEqual({ currentStopId: "b", moving: null, finished: false });
  });
});
```

In `lib/share/view.test.ts`, replace the `stopStatuses` and `staticMapProgress` describes' calls with the new signatures and add:

```ts
const stops3 = [{ id: "a", arriveDate: "2026-12-01" }, { id: "b", arriveDate: "2026-12-05" }, { id: "c", arriveDate: "2026-12-09" }];
const still = (currentStopId: string | null) => ({ currentStopId, moving: null, finished: false });
const moving = (fromId: string | null, toId: string | null) => ({ currentStopId: null, moving: { fromId, toId }, finished: false });

it("finished: every Stop is past", () => {
  expect([...stopStatuses(stops3, { currentStopId: null, moving: null, finished: true }, "2026-12-09").values()]).toEqual(["past", "past", "past"]);
});
it("on a Changeover day before leaving, the arriving Stop is still ahead", () => {
  expect([...stopStatuses(stops3, still("a"), "2026-12-05").values()]).toEqual(["current", "future", "future"]);
});
it("moving a → b on b's arrive date: a is past, b and c are ahead", () => {
  expect([...stopStatuses(stops3, moving("a", "b"), "2026-12-05").values()]).toEqual(["past", "future", "future"]);
});
it("moving home: every Stop is past", () => {
  expect([...stopStatuses(stops3, moving("c", null), "2026-12-12").values()]).toEqual(["past", "past", "past"]);
});
it("no clock answer and nothing moving: by date", () => {
  expect([...stopStatuses(stops3, still(null), "2026-12-06").values()]).toEqual(["past", "past", "future"]);
});

it("finished during the trip reads as after", () => {
  expect(staticMapProgress({ stage: "during", stopIds: ["a", "b", "c"], where: { currentStopId: null, moving: null, finished: true } })).toEqual({ travelled: 2, hereId: null, moving: null });
});
it("moving b → c: one leg travelled, no here, the pair moving", () => {
  expect(staticMapProgress({ stage: "during", stopIds: ["a", "b", "c"], where: moving("b", "c") })).toEqual({ travelled: 1, hereId: null, moving: { fromId: "b", toId: "c" } });
});
it("moving out of Home: nothing travelled", () => {
  expect(staticMapProgress({ stage: "during", stopIds: ["a", "b"], where: moving(null, "a") })).toEqual({ travelled: 0, hereId: null, moving: { fromId: null, toId: "a" } });
});
it("moving from a Stop the frame dropped: travelled never goes negative", () => {
  expect(staticMapProgress({ stage: "during", stopIds: ["b", "c"], where: moving("a", "b") })!.travelled).toBe(0);
});
```

In `lib/share/right-now.test.ts`, add `nextStopId: null, roundTrip: false` to the shared input builder and add:

```ts
it("a day inside the trip with no current Stop is on the way to the next Stop, journeys or not", () => {
  const leg = { id: "l", depAt: new Date("2026-12-01T09:00:00Z"), arrAt: new Date("2026-12-01T11:00:00Z"), depDateISO: "2026-12-01" };
  expect(rightNowMoment({ now: new Date("2026-12-05T12:00:00Z"), todayISO: "2026-12-05", startDate: "2026-12-01", endDate: "2026-12-10", hasCurrentStop: false, nextStopId: "s2", roundTrip: true, journeys: [{ fromHome: true, toHome: false, toStopId: "s1", legs: [leg] }] }))
    .toEqual({ kind: "layover", toHome: false, toStopId: "s2", nextLegId: null });
});
it("with no Stop left and a round trip, it is on the way home", () => {
  expect(rightNowMoment({ now: new Date("2026-12-09T12:00:00Z"), todayISO: "2026-12-09", startDate: "2026-12-01", endDate: "2026-12-10", hasCurrentStop: false, nextStopId: null, roundTrip: true, journeys: [] }))
    .toEqual({ kind: "layover", toHome: true, toStopId: null, nextLegId: null });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `TZ=UTC npx vitest run lib/share/where.test.ts lib/share/view.test.ts lib/share/right-now.test.ts`
Expected: FAIL (`./where` not found; signature mismatches).

- [ ] **Step 3: Implement** `shareWhere`, and the three changed functions, to the rules above.

- [ ] **Step 4: Keep the page compiling with its behaviour unchanged.** In `app/share/[token]/page.tsx`: pass `nextStopId: scheduled.find((s) => s.arriveDate > todayISO)?.id ?? null` and `roundTrip: trip.roundTrip ?? false` to `rightNowMoment`; build a stand-in `const where: ShareWhere = { currentStopId, moving: leg ? { fromId: leg.fromStopId, toId: leg.toStopId } : null, finished: false }` after `leg`, and pass it to `stopStatuses` and `staticMapProgress`. Update the `staticMapProgress` call in `page.test.tsx` (~line 1725) to the new shape. Task 2 replaces the stand-in.

- [ ] **Step 5: Verify**

Run: `TZ=UTC npx vitest related --run lib/share/where.ts lib/share/view.ts lib/share/right-now.ts "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint lib/share "app/share/[token]/page.tsx"`
Expected: PASS. If a `page.test.tsx` case fails only because a Gap day with journeys now reads "On the way to X" instead of "On the move", update that assertion (spec A4) and say so in the report.

- [ ] **Step 6: Commit** `feat(share): one answer to where the Travellers are, read by statuses and the map picture`

---

### Task 2: The Share page asks the clock every day and believes it

**Files:**
- Modify: `app/share/[token]/page.tsx:377-401, 428, 555-567, 632-633, 733, 749-763`
- Test: `app/share/[token]/page.test.tsx`

**Interfaces:**
- Consumes: `shareWhere`, `ShareWhere`, `stopStatuses(stops, where, todayISO)`, `staticMapProgress({ stage, stopIds, where })` from Task 1.
- Produces: in `page.tsx`, `const where: ShareWhere` (after `moment`) and `const currentStopId = where.currentStopId`; Tasks 3 and 4 read both.

Changes, in page order:
1. `clockStopId = stage === "during" ? (whereYouAre(...)?.stopId ?? null) : null`. No `todayPlan?.stop` gate, no calendar fallback.
2. `rightNowMoment` gets `hasCurrentStop: clockStopId !== null`. It must be computed before anything that reads the current Stop, so `moment` moves above `statuses`, `currentStop`, `zone` and `next`. `zoneOfEnd`'s final fallback `zone` is needed by `moment`'s `depDateISO`; break the cycle by giving `moment` a `zoneOfEnd` whose last fallback is the first scheduled Stop's zone (`scheduled[0]?.timezone ?? timeZone`), not `zone`.
3. `where = shareWhere({ moment, clockStopId, stopIds: scheduled.map((s) => s.id), journey: journeyOf(moment.kind === "leg" ? moment.legId : moment.kind === "layover" ? moment.nextLegId : null) ?? null })`; `currentStopId = where.currentStopId`.
4. `statuses = stopStatuses(scheduled, where, todayISO)`.
5. `legDestinationZone` reads the Stop `where.moving?.toId`; `next = nextStopAfter(scheduled, currentStopId ?? where.moving?.toId ?? null)`.
6. `initialOpenId` during: `where.finished ? null : (currentStopId ?? where.moving?.toId ?? next?.id ?? null)`.
7. Map: `focusId = where.moving ? (where.moving.toId ?? where.moving.fromId) : currentStopId`; `staticMapProgress({ stage, stopIds: main.map((s) => s.id), where })`; `RouteMap` gets `progress={stage !== "during" || where.finished ? { stage: where.finished ? "after" : stage } : { stage, currentStopId }}`.
8. `tripCardView` keeps receiving `currentStopId`.

- [ ] **Step 1: Write the failing page tests.** Use the file's existing helpers (`edgeAt`, `renderGapDay`, the `picture` helper in "Map picture progress", `rightNowSpy`, `heroCard`, `line`). One `it` each:

  - **Home again (A1):** with the existing "once the last leg home has landed" fixture, the map picture's `src` equals `staticMapUrl` built with `progress: { travelled: 1, hereId: null, moving: null }`; no element has `data-stop-open`; the route list does not contain "1 of 2 done".
  - **Layover (A2):** with the Bangkok-layover fixture (`TO_BANGKOK`, `TO_MUNICH`), the picture's `src` contains no `size:mid` marker for either end Stop of the journey and no Stop renders status "current" (assert through the props the route list or day-by-day spy receives: every `status` is `"past"` or `"future"`).
  - **Connection, second leg in the air (A2):** same fixture with `now` inside `TO_MUNICH`: `progress.moving` in the expected `staticMapUrl` is `{ fromId: <Bali stop id>, toId: <Munich stop id> }` and `travelled` is that journey's origin index, not 0.
  - **Changeover day mid-flight (A2):** two Stops sharing a date, a timed leg between them, `now` inside it: the arriving Stop's status is `"future"`.
  - **Gap day before the Transport departs (A3):** `renderGapDay` with one flight from s1 departing later on the Gap day: heading "In Munich"; trip card `data-state` is `"stop"`; s1's status is `"current"`.
  - **Gap day, no timed Transport (A4):** `renderGapDay([{ ...flight, depAt: null, arrAt: null, sortOrder: 0 }])`: heading "On the way to London" and the trip card line "On the way to London".
  - **Transport dial off on a Gap day (Review Focus 3):** `includeTransport: false` in the share fixture: same two assertions as A4.
  - **Day 1, unmarked outbound (A5):** start date today, one flight into s1 with `depIsHome` unset, `toStopId: "s1"`, departing later today: heading "Leaving today", the card contains "departs", and s1's status is not `"current"`.
  - **Zone edge (Review Focus 1):** start date is today in the Trip's zone, first Stop in a zone where it is still yesterday, no Transports: the page renders, the heading is "Leaving today" or "On the move", and there is no `[data-stop-open]` for a Stop marked current.

- [ ] **Step 2: Run to see them fail.** `TZ=UTC npx vitest run "app/share/[token]/page.test.tsx"`. Expected: the new cases FAIL.

- [ ] **Step 3: Make the eight changes above.**

- [ ] **Step 4: Update the tests that pinned the old gating.** The cases added with commit `ef788e6a` and any that asserted the calendar Stop as current while in transit now assert the spec's table. List every changed assertion in your report with the old and new expectation.

- [ ] **Step 5: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`. Expected: PASS.

- [ ] **Step 6: Commit** `fix(share): where the Trip is follows the clock on every day, with no calendar fallback`

---

### Task 3: The live map shows a journey under way

**Files:**
- Modify: `components/trip/route-map.tsx:60-73, 188-250`, `components/trip/route-map.test.tsx`
- Modify: `app/share/[token]/page.tsx` (the `RouteMap` `progress` prop)

**Interfaces:**
- Consumes: `where` from Task 2.
- Produces: `RouteProgress`'s during variant becomes `{ stage: "during"; currentStopId: string | null; moving?: { fromId: string | null; toId: string | null } | null }`.

- [ ] **Step 1: Failing tests** in `route-map.test.tsx`:

```ts
it("counts the legs before a journey under way as travelled", () => {
  const ids = ["a", "b", "c", "d"];
  expect(travelledLegCount(ids, { stage: "during", currentStopId: null, moving: { fromId: "b", toId: "c" } })).toBe(1);
  expect(travelledLegCount(ids, { stage: "during", currentStopId: null, moving: { fromId: null, toId: "a" } })).toBe(0);
  expect(travelledLegCount(ids, { stage: "during", currentStopId: null, moving: { fromId: "d", toId: null } })).toBe(3);
});
```

Plus one render test in the file's existing style: with `progress={{ stage: "during", currentStopId: null, moving: { fromId: "a", toId: "b" } }}` no pin carries the "They're here" tag, and the leg into `b` is drawn with `weight` 5 and not dashed (assert on the props the file's `Leg` / `MapPolyline` mocks receive).

- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run components/trip/route-map.test.tsx`
- [ ] **Step 3: Implement.** `travelledLegCount` uses `moving.fromId`'s index when `moving` is set (0 when `fromId` is null). The leg whose `from` is `moving.fromId` and `to` is `moving.toId` renders `weight={5}`, `dashed={false}`, `opacity={0.9}`. In `page.tsx` pass `moving: where.moving` in the during branch.
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run components/trip/route-map.tsx "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint components/trip/route-map.tsx "app/share/[token]/page.tsx"`
- [ ] **Step 5: Commit** `feat(share): the live map draws the journey under way and marks no Stop as here`

---

### Task 4: Gap day wording and weather

**Files:**
- Modify: `app/share/[token]/page.tsx:495-530` (the `stop` branch and `weatherInput`), `lib/share/trip-card-view.ts:124-150`
- Test: `app/share/[token]/page.test.tsx`, `lib/share/trip-card-view.test.ts`

**Interfaces:**
- Consumes: `currentStop`, `grouped.between`, `todayPlan` in `page.tsx`.
- Produces: `tripCardView`'s input gains `leavingLine?: string` (default `"Leaving today"`), used as `here.line` in the `stop` state when leaving.

Leaving line, when `todayISO >= currentStop.departDate`:
- a Transport from the current Stop departs today (existing `out`) → unchanged text;
- else the first timed leg of `grouped.between[scheduled.indexOf(currentStop)]` (for the last Stop, `grouped.back`) departs on a later date `D` in the Stop's zone → `` `Leaving ${formatWeekday(D)}` ``;
- else `"Leaving today"`.

The same headline ("Leaving today" or "Leaving Sunday", without the mode and time tail) is passed to `tripCardView` as `leavingLine`.

`weatherInput` additionally requires `todayPlan?.stop` (the calendar gives today a Stop).

- [ ] **Step 1: Failing tests.**
  - `trip-card-view.test.ts`: the existing leaving-Stop case with `leavingLine: "Leaving Sunday"` yields `here.line === "Leaving Sunday"`; without it, `"Leaving today"`.
  - `page.test.tsx`, Gap day with the flight departing today: card contains "Leaving today" and "departs"; the weather slot prop is null/absent (`rightNowSpy` `weather` is falsy).
  - `page.test.tsx`, two-day Gap, flight departs on the second day, `now` on the first: card contains `Leaving ${weekday of the departure date}` and not "Leaving today"; the trip card line matches.
  - `page.test.tsx`, ordinary day in a Stop: `weather` is still passed (regression guard).
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run lib/share/trip-card-view.test.ts "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/page.tsx" lib/share/trip-card-view.ts && npx tsc --noEmit && npx eslint "app/share/[token]/page.tsx" lib/share/trip-card-view.ts`
- [ ] **Step 5: Commit** `fix(share): a Gap day names the day they leave and shows no Weather card`

---

### Task 5: The Next row reads the journey to the next Stop

**Files:**
- Modify: `app/share/[token]/share-leg.ts`, `app/share/[token]/share-leg.test.ts`, `app/share/[token]/page.tsx:555`
- Test: `app/share/[token]/page.test.tsx`

**Interfaces:**
- Produces: `export function journeyDeparture<T extends { depAt: string | Date | null }>(journey: readonly T[] | undefined): T | undefined` in `share-leg.ts`: the first leg with a `depAt`, else the first leg, else `undefined`.

- [ ] **Step 1: Failing tests.**

```ts
describe("journeyDeparture", () => {
  const leg = (id: string, depAt: string | null) => ({ id, depAt });
  it("takes the first timed leg", () => expect(journeyDeparture([leg("a", null), leg("b", "2026-12-05T14:30:00Z")])?.id).toBe("b"));
  it("falls back to the first leg when none is timed", () => expect(journeyDeparture([leg("a", null)])?.id).toBe("a"));
  it("is undefined for no journey", () => { expect(journeyDeparture(undefined)).toBeUndefined(); expect(journeyDeparture([])).toBeUndefined(); });
});
```

Page test: Munich (s1) then s2; a day-trip train from s1 with `toStopId: null`, `arrPlace: "Salzburg"`, `sortOrder: 0`, departing two days ago 08:10, and a train s1 → s2 with `sortOrder: 1` departing on s1's depart date 14:30; `now` inside the stay. `[data-slot='share-next']` contains "14:30" and not "08:10".

- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/share-leg.test.ts" "app/share/[token]/page.test.tsx"`
- [ ] **Step 3: Implement.** `outgoing = currentStop ? journeyDeparture(grouped.between[scheduled.indexOf(currentStop)]) : undefined`.
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/share-leg.ts" "app/share/[token]/page.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]"`
- [ ] **Step 5: Commit** `fix(share): the Next row shows the Transport to the next Stop, not the first one out`

---

### Task 6: In-app Journal thumbnails use the small copy

**Files:**
- Modify: `app/api/attachments/[id]/route.ts`, its test `app/api/attachments/[id]/route.test.ts`
- Create: `lib/attachment-url.ts`, `lib/attachment-url.test.ts`
- Modify: `components/trip/journal-entry-view.tsx:62`, `components/trip/todays-journal.tsx:58`, `components/trip/journal-editor.tsx:120` and their tests
- Modify: `lib/offline.ts`, `lib/offline.test.ts`, `public/sw.js`, `public/sw.test.ts`

**Interfaces:**
- Produces:

```ts
// lib/attachment-url.ts
export function smallPhotoUrl(url: string): string;            // appends size=sm, with ? or & as the url needs
// lib/offline.ts (mirrored as a plain function of the same name in public/sw.js)
export function fullSizeFileUrl(url: string): string | null;   // an attachment-route URL with size=sm → the same URL without that param; anything else → null
```

Route rule (same as `app/share/[token]/journal-photo/[attachmentId]/route.ts:97-99`): select `smallKey`; when `size=sm`, `targetType === "JOURNAL"` and `smallKey` is set, serve `{ ...attachment, storageKey: smallKey, mime: "image/webp" }`; otherwise serve the attachment as today. The `bytes` option is passed either way.

Service worker rule: in `cacheFirst`'s `catch`, before the navigate fallback, `const full = fullSizeFileUrl(request.url); if (full) { const hit = await caches.match(fileCacheKey(full)); if (hit) return hit; }`.

- [ ] **Step 1: Failing tests.**
  - `attachment-url.test.ts`: `smallPhotoUrl("/api/attachments/p1")` is `"/api/attachments/p1?size=sm"`; `smallPhotoUrl("/api/attachments/p1?v=2")` is `"/api/attachments/p1?v=2&size=sm"`.
  - Route test, following the file's existing mocks: a JOURNAL image with `smallKey: "k-sm"` and `?size=sm` → `serveAttachment` called with `storageKey: "k-sm"`, `mime: "image/webp"`; the same with `smallKey: null` → called with the original `storageKey` and `mime` (Review Focus 4); a non-JOURNAL attachment with `?size=sm` and a `smallKey` → original key and mime (Review Focus 5); a Surprise-guarded or non-member request with `?size=sm` is refused exactly as without it.
  - Each of the three component tests: the `img`'s `src` is `"/api/attachments/p1?size=sm"` (use the fixture's id) and the link's `href` is still `"/api/attachments/p1"`.
  - `offline.test.ts`: `fullSizeFileUrl("https://x.test/api/attachments/p1?size=sm")` → `"https://x.test/api/attachments/p1"`; with `?size=sm&offline=1` → the URL keeping `offline=1`; `"https://x.test/api/attachments/p1"` → `null`; `"https://x.test/api/trips/t/cover?size=sm"` → `null`.
  - `sw.test.ts`, in the style of "an uncached file opened offline": the full copy is in the files cache at the plain URL, `fetch` rejects, a request for `…/api/attachments/p1?size=sm` is answered with the cached full copy; and the mirror describe asserts `sw.js` contains a `fullSizeFileUrl` that agrees with `lib/offline.ts` on the four inputs above.
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run lib/attachment-url.test.ts "app/api/attachments/[id]/route.test.ts" lib/offline.test.ts public/sw.test.ts components/trip/journal-entry-view.test.tsx components/trip/todays-journal.test.tsx components/trip/journal-editor.test.tsx`
- [ ] **Step 3: Implement.** If `app/api/attachments/[id]/route.test.ts` does not exist, find the route's tests with `grep -rl "api/attachments" --include='*.test.ts' app lib` and add the cases there.
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run "app/api/attachments/[id]/route.ts" lib/attachment-url.ts lib/offline.ts components/trip/journal-entry-view.tsx components/trip/todays-journal.tsx components/trip/journal-editor.tsx && TZ=UTC npx vitest run public/sw.test.ts && npx tsc --noEmit && npx eslint "app/api/attachments" lib/attachment-url.ts lib/offline.ts components/trip/journal-entry-view.tsx components/trip/todays-journal.tsx components/trip/journal-editor.tsx`
- [ ] **Step 5: Commit** `feat(journal): in-app Journal thumbnails load the small copy, with the saved full photo as the offline fallback`

---

### Task 7: The compact Weather card has no hidden heading

**Files:**
- Modify: `components/weather/WeatherCard.tsx:59, 77, 92`, `components/weather/WeatherCard.test.tsx:18-24`

- [ ] **Step 1: Failing test.** Replace the "WeatherCard heading" case:

```ts
it("only the regular card carries the sr-only h2; compact and mini are a labelled region with no heading", () => {
  card(wx({ code: 3 }), "regular");
  expect(screen.getByRole("heading", { level: 2, name: "Weather" })).toBeInTheDocument();
  cleanup();
  for (const size of ["compact", "mini"] as const) {
    card(wx({ code: 3 }), size);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("region", { name: "Weather" })).toBeInTheDocument();
    cleanup();
  }
});
```

- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run components/weather/WeatherCard.test.tsx`
- [ ] **Step 3: Implement.** The three `{!mini ? <h2 …> : null}` become `{size === "regular" ? <h2 className="sr-only">Weather</h2> : null}`.
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest related --run components/weather/WeatherCard.tsx && npx tsc --noEmit && npx eslint components/weather`. Fix any other test that asserted a "Weather" heading on a compact card.
- [ ] **Step 5: Commit** `fix(weather): the compact Weather card is a labelled region with no heading of its own`

---

### Task 8: The off-frame chip clears the Google logo

**Files:**
- Modify: `components/trip/route-map-preview.tsx:38-42`, `components/trip/route-map-preview.test.tsx:111-122`
- Modify: `components/trips/cover-route-snapshot.tsx:30-33` and its test
- Possibly modify: `app/api/trips/[tripId]/route-snapshot/route.ts` (requested picture size)
- Modify: `docs/specs/2026-12-01-share-family-keeping-up.md:157-159` (F-C: "stays bottom left" → "sits top left, clear of the Google logo; see spec 2026-12-03 F")

- [ ] **Step 1: Failing tests.** In `route-map-preview.test.tsx` rename the case to "sits the chip top left and the button top right, both clear of the Google logo at the bottom" and assert the chip `toHaveClass("top-3", "left-3")` and `not.toHaveClass("bottom-3")`. In the cover snapshot's test, assert the chip has `top-[5px]` and `left-[5px]` and not `bottom-[5px]`.
- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run components/trip/route-map-preview.test.tsx components/trips/cover-route-snapshot.test.tsx`
- [ ] **Step 3: Move both chips** (`bottom-3` → `top-3`; `bottom-[5px]` → `top-[5px]`).
- [ ] **Step 4: Browser check of the crop.** Start `next dev -p 3100` per Global Constraints. With Playwright (Chromium), open `/share/<token>` at 320×700 and 1280×900. For the `img` inside the map frame, compute from `naturalWidth/naturalHeight`, `getBoundingClientRect()` and `getComputedStyle(img).objectFit` how many picture pixels are cropped from each edge. The Google logo occupies roughly the bottom-left 70×26 CSS px of the 640×320 picture and the attribution the bottom-right 200×16. Record the cropped pixels per edge at both widths. Take an element screenshot of the map frame only if its text and alt contain no "Frankfurt".
- [ ] **Step 5: If the bottom edge or either bottom corner is cropped at 1280,** change the Share picture's class from `object-contain lg:object-cover` to `object-contain`, add a test asserting the `img` has no `lg:object-cover` class, and re-measure to confirm zero crop.
- [ ] **Step 6: The cover snapshot.** Read `app/api/trips/[tripId]/route-snapshot/route.ts` and the tiles that render `CoverRouteSnapshot` (`grep -rn "CoverRouteSnapshot" components app`) for the requested picture size and each tile's aspect ratio. If a tile's aspect ratio differs from the requested picture's so that `object-cover` crops the bottom, change the requested size for that `size` (`"hero"` / `"small"`) to the tile's aspect ratio (Static Maps caps at 640 per side before `scale`); do not switch the cover to `object-contain`. If the route cannot know the tile's ratio, leave it and report exactly which tile crops and by how much. The cover needs a signed-in session to view: use `ALLOW_DEV_LOGIN=true APP_URL=http://localhost:3100` and POST `{ email }` (the trip owner's, read from the scratch DB) to `/api/auth/dev-login` with a matching `origin` header.
- [ ] **Step 7: Verify.** `TZ=UTC npx vitest related --run components/trip/route-map-preview.tsx components/trips/cover-route-snapshot.tsx && npx tsc --noEmit && npx eslint components/trip/route-map-preview.tsx components/trips/cover-route-snapshot.tsx`. Report the measured crops before and after.
- [ ] **Step 8: Commit** `fix(map): the off-frame chip sits top left, clear of the Google logo`

---

### Task 9: A jump opens its Stop in two renders

**Files:**
- Modify: `app/share/[token]/day-by-day-client.tsx:50-127`
- Test: `app/share/[token]/day-by-day-client.test.tsx`

**Interfaces:**
- Produces: inside `DayByDayProvider`, one `requestJump(stopId: string, targetId: string): void` used by `jumpTo`, the click handler's `land`, and the mount-hash effect.

- [ ] **Step 1: Measure first.** Start `next dev -p 3100` per Global Constraints. Write a Playwright script (Chromium) in the scratchpad that, for each entry point (a click on an `a[href^="#share-day-"]` whose day is in a folded Stop, creating one with `page.evaluate` if the page has none; loading the page with a `#share-day-<date>` hash for a folded Stop; a desktop Stop index link at 1280px; the phone Stop picker at 390px), first clicks one Show/Hide toggle (to reset the mode), then triggers the jump to a Stop that is currently folded, and samples the target's `getBoundingClientRect().top` on every animation frame for 1500ms. Report per entry point: the maximum distance from the aim (24) after the first 100ms, and the final distance. Overshoot means a maximum above 40 with a final below 8.
- [ ] **Step 2: Decide.** If the day-link and hash entries overshoot, continue. If the Stop index or picker also overshoot, continue with the fix, and re-measure them in Step 6; if they still overshoot after the fix, stop there and report DONE_WITH_CONCERNS with the numbers. Do not invent a second fix.
- [ ] **Step 3: Failing test** in `day-by-day-client.test.tsx`, with a probe child that records `{ via, openIds: [...openIds] }` from `useDayByDay()` on every render:

```tsx
it("a jump from the toggle mode commits the jump mode before it opens the Stop", () => {
  // render <DayByDayProvider initialOpenId="a" dayStops={{}}> with the probe and a button calling jumpTo("b")
  // click the button
  const seen = renders.map((r) => `${r.via}:${r.openIds.join(",")}`);
  expect(seen).toContain("jump:a");
  expect(seen.indexOf("jump:a")).toBeLessThan(seen.indexOf("jump:a,b"));
  expect(seen).not.toContain("toggle:a,b");
});
it("a second jump in a row opens at once", () => {
  // after jumpTo("b"), clear renders, jumpTo("c")
  expect(renders[0]).toEqual({ via: "jump", openIds: ["a", "b", "c"] });
});
```

Keep every existing test in the file passing; the scroll must still be requested (the existing assertions on `scrollToId` for jumps hold).

- [ ] **Step 4: Run to fail.** `TZ=UTC npx vitest run "app/share/[token]/day-by-day-client.test.tsx"`
- [ ] **Step 5: Implement `requestJump`.** When `open.via` is already `"jump"`, it does what `jumpTo` does today in one update. Otherwise it sets `via: "jump"` with the ids unchanged and stores `{ stopId, targetId }` in a pending state; a `useLayoutEffect` on that pending state adds the id, calls `setScrollTarget({ id: targetId })` and clears it. `setScrollTarget` is never called in the first of the two renders. The mount-hash effect and `land` call `requestJump`.
- [ ] **Step 6: Re-measure** with the Step 1 script in Chromium, then once in WebKit. Expected: every entry point's maximum distance after 100ms is under 40 and its final distance under 8. Also confirm with the script that a jump leaves every other open Stop's height unchanged (read `[data-stop-open]` heights before and after), and that Show/Hide still animates the height (the open card's height takes more than one frame to reach 0).
- [ ] **Step 7: Verify.** `TZ=UTC npx vitest related --run "app/share/[token]/day-by-day-client.tsx" && npx tsc --noEmit && npx eslint "app/share/[token]/day-by-day-client.tsx"`. Report the before and after numbers per entry point and browser.
- [ ] **Step 8: Commit** `fix(share): a jump sets its mode a render before it opens the Stop, so nothing is left in flow to overshoot`

---

### Task 10: No interval outlives its test

**Files:**
- Modify: `test/setup.ts`
- Create: `test/setup-intervals.test.tsx`

- [ ] **Step 1: Failing test.**

```tsx
import { expect, it, vi } from "vitest";

const tick = vi.fn();
it("starts an interval and ends without clearing it", () => {
  window.setInterval(tick, 5);
  expect(tick).not.toHaveBeenCalled();
});
it("the interval from the test before does not fire in this one", async () => {
  tick.mockClear();
  await new Promise((r) => setTimeout(r, 40));
  expect(tick).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to fail.** `TZ=UTC npx vitest run test/setup-intervals.test.tsx`. Expected: the second test FAILS.
- [ ] **Step 3: Implement in `test/setup.ts`.** Where a `window` exists, wrap `window.setInterval` to remember each id and clear them all in the file's `afterEach`. Leave `setTimeout` alone. One comment saying why: `components/ui/focus-fallback.ts` watches focus for a second after a menu closes, and that interval used to fire after the environment was torn down.
- [ ] **Step 4: Verify.** `TZ=UTC npx vitest run test/setup-intervals.test.tsx components/trip/packing-list.test.tsx components/ui/responsive-menu.test.tsx && npx tsc --noEmit && npx eslint test/setup.ts test/setup-intervals.test.tsx`. Expected: PASS, exit 0. If `responsive-menu.test.tsx` relies on that interval firing across tests, report it instead of changing that file.
- [ ] **Step 5: Commit** `test: an interval started in one test is cleared when it ends`

---

### Task 11: Browser pass for the clock, and the branch gates

Run by the dispatcher after Tasks 1–10, not by a task subagent's inner loop.

- [ ] **Step 1: Browser pass (A).** `next dev -p 3100` on `trip_travelling` with a faked server clock (`NODE_OPTIONS="--import <scratch>/fake-time.mjs"`, copies survive in older scratchpads under `/private/tmp/claude-501/-Users-cameronwilliams-code-personal-travelPlanner/*/scratchpad/`) and Playwright `clock.install`. For the real Trip, set the clock to: mid-stay in a Stop; inside a Transport between two Stops; the Home again day after the last leg lands. At each, read the Right now heading, the trip card's `data-state` and line, the count of `[data-stop-open]`, and the map picture's `src` (decoded): confirm they match the spec's table and each other. Text assertions only; no screenshots unless an element shot is Frankfurt-free.
- [ ] **Step 2: Gates.** `npm test` (expect exit 0, the two stray "document is not defined" errors gone), `npm run build`, and `DATABASE_URL=postgresql://trip:trip@localhost:5433/trip_itest?schema=public DIRECT_URL=postgresql://trip:trip@localhost:5433/trip_itest?schema=public npm run test:integration`.
- [ ] **Step 3: Whole-branch review**, then report to Cam with the measured numbers from Tasks 8 and 9.
