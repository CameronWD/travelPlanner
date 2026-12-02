# Compact Weather Card Everywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the compact (140px) Weather card wherever the small (92px) one is shown today, and remove the tap-to-open.

**Architecture:** `DayWeather` loses its `mini` prop and always renders `WeatherCard` at the `size` it is given. Its three callers stop asking for `mini` and use the compact skeleton. `ShareWeather` passes `size="compact"`. `WeatherOpener` is deleted. `WeatherCard`'s own `mini` size is left in place, unused.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching framework APIs; none should be needed here), React Server Components, Vitest + Testing Library, Tailwind.

**Spec:** `docs/specs/2026-12-02-compact-weather-everywhere.md`

## Global Constraints

- Do NOT remove or change the `mini` size in `components/weather/WeatherCard.tsx`, `components/weather/WeatherCardSkeleton.tsx`, `components/weather/scenes.tsx`, or their tests.
- Do NOT remove `weather-detail-opened` from `lib/usage/lists.ts` or `lib/usage/labels.ts`.
- Desktop rendering must not change.
- No new comments, docstrings or features. No new tests beyond the ones named here.
- Verification per task: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never run `npm test` or `npm run build` per task.
- Never run any `feedback:*` script. Do not push.

## Review Focus

Nothing here is reachable by a unit test that the tasks do not already pin; the risks are visual and belong to the screenshot pass in Task 3.

- Share Right now card at 320px wide: the compact card and its daylight label must not overflow the card's padding.
- Night theme inside the Right now card: the coral hard shadow must not be clipped by the card.
- Loading to loaded on the Today view and Day view: the skeleton and the card are both 140px, so nothing below moves.
- A failed weather load on the Today view / Day view still shows the compact "No forecast right now" card; on Share it still shows nothing.
- A leftover caller passing `mini` to `DayWeather`: `npx tsc --noEmit` must be clean, and `grep -rn "WeatherOpener\|mini={\| mini " app components` must show no `DayWeather` caller.

---

### Task 1: Today view and Day view show the compact card; the opener is gone

**Files:**
- Modify: `components/trip/day/day-weather.tsx`
- Modify: `components/trip/day/day-weather.test.tsx`
- Modify: `components/trip/day/day-slot.tsx` (the `weather` function, ~lines 53-61)
- Modify: `components/trip/home/phase-travelling.tsx` (~lines 150-153)
- Modify: `components/trip/home/phase-travelling.test.tsx` (~line 1450)
- Delete: `components/weather/weather-opener.tsx`, `components/weather/weather-opener.test.tsx`

**Interfaces:**
- Produces: `DayWeather({ input, dateISO, today, placeName, size }: { input: { lat: number; lng: number; timezone: string }; dateISO: string; today: string; placeName: string; size: "regular" | "compact" })`. There is no `mini` prop.

- [ ] **Step 1: Change the tests first**

In `day-weather.test.tsx`: delete the test "mini: a Weather details button opens the compact card in place and folds it back"; rename "not mini: no button" to "the card is not a button and has none over it" (body unchanged). Remove the `userEvent` import and the `@/lib/usage/client` mock if nothing else uses them.

In `phase-travelling.test.tsx` (~line 1450) replace the assertion with:

```ts
expect(dayWeatherMock.mock.calls[0][0]).toMatchObject({ input: { lat: 48.1, lng: 11.6 }, placeName: "Munich", size: "compact" });
expect(dayWeatherMock.mock.calls[0][0]).not.toHaveProperty("mini");
```

- [ ] **Step 2: Run and see the phase-travelling test fail**

Run: `TZ=UTC npx vitest run components/trip/home/phase-travelling.test.tsx components/trip/day/day-weather.test.tsx`
Expected: the "weather rides under the date" test FAILS on `not.toHaveProperty("mini")`.

- [ ] **Step 3: Implement**

- `day-weather.tsx`: remove the `mini` prop and the `WeatherOpener` import; return the single `<WeatherCard size={size} … />` directly (no `card` helper).
- `day-slot.tsx` `weather()`: drop the `mini` const; fallback is `<WeatherCardSkeleton size={size} />`; do not pass `mini`.
- `phase-travelling.tsx`: fallback is `<WeatherCardSkeleton size="compact" />`; remove the `mini` attribute from `<DayWeather … size="compact" />`.
- `git rm components/weather/weather-opener.tsx components/weather/weather-opener.test.tsx`.

- [ ] **Step 4: Verify**

Run: `TZ=UTC npx vitest related --run components/trip/day/day-weather.tsx components/trip/day/day-slot.tsx components/trip/home/phase-travelling.tsx` — expected PASS. If another test in that set asserted the mini skeleton or `mini` prop, update it to compact.
Run: `npx tsc --noEmit` — expected clean.
Run: `npx eslint components/trip/day components/trip/home/phase-travelling.tsx components/trip/home/phase-travelling.test.tsx` — expected clean.
Run: `grep -rn "weather-opener\|WeatherOpener" app components lib` — expected no output.

- [ ] **Step 5: Commit**

```bash
git add -A components/trip/day components/trip/home components/weather
git commit -m "feat(weather): the phone shows the compact Weather card while Travelling, with nothing to open"
```

### Task 2: The Share link's Right now card shows the compact card

**Files:**
- Modify: `app/share/[token]/share-weather.tsx`
- Modify: `app/share/[token]/share-weather.test.tsx`
- Modify: `app/share/[token]/page.tsx` (~line 714, the `Suspense` fallback around `ShareWeather`)

- [ ] **Step 1: Change the test first**

In `share-weather.test.tsx` rename "renders a mini Weather card for the Stop" to "renders the compact Weather card for the Stop" and change its last assertion to:

```ts
expect(getByTestId("wx").dataset).toMatchObject({ size: "compact", place: "Munich" });
```

Leave the "does not open" and "renders nothing when the weather load fails" tests as they are.

- [ ] **Step 2: Run and see it fail**

Run: `TZ=UTC npx vitest run "app/share/[token]/share-weather.test.tsx"`
Expected: FAIL, `size: "mini"` received.

- [ ] **Step 3: Implement**

- `share-weather.tsx`: `size="compact"`.
- `page.tsx`: the fallback becomes `<WeatherCardSkeleton size="compact" />`.

- [ ] **Step 4: Verify**

Run: `TZ=UTC npx vitest related --run "app/share/[token]/share-weather.tsx" "app/share/[token]/page.tsx"` — expected PASS. If a page test pins the mini skeleton, update it to compact.
Run: `npx tsc --noEmit` — expected clean.
Run: `npx eslint "app/share/[token]/share-weather.tsx" "app/share/[token]/share-weather.test.tsx" "app/share/[token]/page.tsx"` — expected clean.

- [ ] **Step 5: Commit**

```bash
git add "app/share/[token]"
git commit -m "feat(share): the Right now card shows the compact Weather card"
```

### Task 3 (main session, not a subagent): branch gates and screenshots

- [ ] `npm test`, `npm run build`, `npm run test:integration` against the scratch DB (see the session's memory for the env).
- [ ] Run `next dev` against `trip_travelling` with the fake clock; at 390px and 320px wide take **element** screenshots of: the Today view's day line with its Weather card, the Day view's Weather card, and the Share page's Right now card. Refuse any shot whose text contains "Frankfurt".
- [ ] Show Cam the screenshots. Do not merge until he has seen them.
