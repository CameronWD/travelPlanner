# The Journey Out and Home Reaches the Door — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A journey out or home is only complete at the Home base (Flag + ready-made last leg), Walk is a Transport mode with a Travel time, the Home base can carry a private Home address that routing measures to, and a too-short drive or walk offers one-tap "Set arrival".

**Architecture:** A pure module `lib/home-journey.ts` walks Connections from the outbound/return leg to find where a journey stops short and builds the ready-made leg from a travel-time callback. A loader `lib/home-journey-loader.ts` feeds it real Travel times (stored, else looked up within quota, else estimated) and is shared by the Flags loader and the Plan page. Car-only Travel time code in `lib/travel-times/hops.ts` is generalised to "routed legs" (CAR → DRIVE, WALK → WALK). The Home address lives in its own Trip columns; `homePointOf` prefers it, and share code keeps reading only `homeLat`/`homeLng`.

**Tech Stack:** Next.js (repo's version — read `node_modules/next/dist/docs/` before touching routes/actions), React, Prisma/Postgres, Vitest, MCP server (`lib/mcp`).

**Spec:** `docs/specs/2026-12-02-journey-to-the-door.md`. Glossary: CONTEXT.md **Transport**, **Connection**, **Flag**, **Home base**, **Travel time**.

## Global Constraints

- Commit every task's work commit with the trailer line `Resolves-Feedback: cmx4fehl9000108jv7o8gqfmi`. No attribution lines. Never commit `AGENTS.md`. Path-scoped `git add` only (other lanes share the checkout).
- Never read `.env.production.local` or `.env.vercel-prod`. Never run `feedback:*` scripts. Never touch the production database.
- Local DB: `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip` (override `.env`'s host.docker.internal for CLI use).
- Verification tiers (CLAUDE.md):
  - Inner loop: `TZ=UTC npx vitest run <test files>`
  - Task done: `TZ=UTC npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`
  - Branch end only (orchestrator): `npm test` + `npm run build` + `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip npm run test:integration`
- Zero comments unless the WHY is non-obvious. No JSDoc. No features beyond the spec.
- Copy (exact): Flag messages `How are you getting home from ${short}?` / `How are you getting to ${short}?`; Flag actions `Add the leg home` / `Add the leg to ${short}`; bookend gap row `${short} → home · about ${duration} ${noun}` (way home) and `home → ${short} · about ${duration} ${noun}` (way out), noun `drive`/`walk`, suffix ` (estimated)` when estimated, then an `Add` button; one-tap arrival uses the existing `setArrivalLabel` ("Set arrival to 15:16").
- Ready-leg timing (exact): way home leaves 45 min after a FLIGHT lands, 0 min after TRAIN/BUS/FERRY (and any other mode); way out arrives 120 min before a FLIGHT whose two ends' country codes differ, 60 min before a FLIGHT whose ends share a country (or either code is missing), 15 min before TRAIN/BUS/FERRY, 0 otherwise.
- The Home address never reaches a share page, a share page's data, a Digest or a notification.
- Never open the Frankfurt Stop or any Day from 10–18 Dec on the real Trip (`cmtw8sgpw0001osqh3i54rx1o`).

## Review Focus

1. **Address leak through share code** — a reviewer adding `homeAddress*` to a shared select, or share code calling `homePointOf`. Pinned by Task 3's share-select test.
2. **A journey whose last leg has no arrival time** (or the first leg no departure) — the ready leg must still be offered with `depAt`/`arrAt` null, not crash or vanish. Pinned in Task 4.
3. **Place text that differs between legs of one real chain** ("Brisbane Airport (BNE)" vs "Brisbane Airport") — no Connection, so the journey stops short at the earlier point; a matching place ID must still chain. Pinned in Task 4.
4. **Walk legs leaking into driving totals** — the long-driving-day Flag and Compare's driving minutes must count CAR only. Pinned in Task 2.
5. **Clearing the Home address** — routing falls back to the Home base point; `update_trip { homeAddress: null }` clears all three columns. Pinned in Task 3.

---

## Lanes

- Lane A: Task 1 → Task 2 → Task 3 → Task 5 → Task 6 → Task 7 (they share `hops.ts`, `flags.ts`, loaders, the Plan page).
- Lane B: Task 4 (new pure file only) runs in parallel with Task 1/2.
- Task 8 is the orchestrator's, after the branch gates.

---

### Task 1: Walk is a Transport mode (labels everywhere)

**Files:**
- Modify: `lib/enum-values.ts` (`TRANSPORT_MODES` gains `"WALK"` after `"FERRY"`), `lib/transport.ts` (meta + options list: label `Walk`, icon lucide `Footprints`), `lib/transport-details.ts` (WALK: no detail fields), `lib/trip-deadline.ts` (HOME_LEAD `Walking`, HOME_NOUN `walk home`, AWAY_NOUN `walk out`), `lib/mcp/vocab.ts` (`"a walk"`), `components/trip/transport-form-dialog.tsx` (`SECOND_SERVICE.WALK = "Second walk"`), `lib/flags.ts` (`MODE_NOUN.WALK = "walk"`), `app/(app)/trips/[tripId]/print/page.tsx`, `app/(app)/trips/[tripId]/summary/page.tsx`, `app/share/[token]/share-rows.tsx` (label `Walk`, icon `Footprints`), `lib/activity.ts` (`Walk`), `lib/travel-stats.ts` (WALK not counted: leave `COUNTED_TRANSPORT_MODES` alone; add an empty pair only if the type demands it).
- Also: any other file `npx tsc --noEmit` flags for a missing `WALK` key, and booking import's mode parsing if it maps free text to modes (map "walk"/"walking" → `WALK`).
- Test: `lib/transport.test.ts` (or the nearest existing test for `TRANSPORT_MODE_META`), `app/share/[token]/share-rows.test.tsx` if present.

**Interfaces:**
- Produces: `"WALK"` as a valid `TransportMode` everywhere (zod `transportModeSchema`, MCP schemas that use it).

- [ ] **Step 1: Write failing tests** — `TRANSPORT_MODE_META.WALK` equals `{ value: "WALK", label: "Walk", icon: Footprints }`; the form's mode options include Walk; `transportModeSchema.parse("WALK")` succeeds; the share row for a WALK leg reads "Walk".
- [ ] **Step 2: Run** `TZ=UTC npx vitest run <those files>` — expect FAIL.
- [ ] **Step 3: Implement** — add `WALK` and fill every `Record<TransportMode, …>` / string-keyed mode map listed above; let `npx tsc --noEmit` find the rest. MCP tool descriptions that enumerate modes in prose must list Walk.
- [ ] **Step 4: Task-done verification** (tier 2). Expected: all pass, tsc clean.
- [ ] **Step 5: Commit** `feat(transport): Walk is a Transport mode` + trailer.

---

### Task 2: A Walk leg gets a walking Travel time

**Files:**
- Modify: `lib/travel-times/hops.ts`, `lib/travel-times/refresh.ts`, `lib/travel-times/read.ts`, `lib/travel-times/drive-fit.ts`, `server/actions/drive-time.ts`, `components/trip/transport-form-dialog.tsx` (pass the mode to the lookup; line wording), `app/(app)/trips/[tripId]/plan/page.tsx`, `lib/plan/leg-label.ts`, `components/plan/leg-pill.tsx`, `lib/flags.ts` (`flagDrivesShorterThanTimes` covers WALK; long-driving-day rule stays CAR), `lib/compare.ts` (driving minutes CAR only), `lib/mcp/reads/plan-shapes.ts`.
- Tests: `lib/travel-times/hops.test.ts`, `lib/travel-times/drive-fit.test.ts`, `lib/flags.test.ts`, `lib/compare.test.ts`, `server/actions/drive-time.test.ts` (if present).

**Interfaces:**
- Consumes: `"WALK"` mode (Task 1).
- Produces (in `lib/travel-times/hops.ts`):
  - `export type LegRouteMode = "DRIVE" | "WALK";`
  - `export function legRouteMode(mode: string): LegRouteMode | null` — CAR → DRIVE, WALK → WALK, else null.
  - `transportEnds` returns ends for CAR **and** WALK (no longer CAR-only).
  - `export function routedLegs(planTransports, stopsById, home): { transportId: string; from: Pt; to: Pt; routeMode: LegRouteMode }[]` replacing `carLegs` (rename all callers; keep CAR-only filtering at callers that mean driving: compare's driving minutes, long-driving-day).
  - `export function legKey(routeMode: LegRouteMode, from: Pt, to: Pt): string` = `routeKey(routeMode, from, to)` (`driveKey` stays as `legKey("DRIVE", …)`).
  - `export function resolveLegTravel(routeMode, from, to, lookup, estimateOpts): ResolvedHop` — DRIVE is today's `resolveDriveLeg`; WALK uses the stored WALK row else `km / ESTIMATE_WALK_KMH * 60`, mode `"walk"`. Keep `resolveDriveLeg` as a thin alias or replace callers.
  - `planTravelKeys` / `legPathKeys` add `legKey(leg.routeMode, …)` for every routed leg (WALK legs are fetched by the refresh like any WALK key).
- Produces (in `lib/travel-times/refresh.ts`): `export async function legTravelNow(routeMode: LegRouteMode, from: Pt, to: Pt, estimateOpts, now?: Date): Promise<ResolvedHop>` — today's `driveTimeNow` generalised (fetch with `"WALK"` for walks). Keep `driveTimeNow(from,to,opts,now)` = `legTravelNow("DRIVE", …)`.
- Produces (in `server/actions/drive-time.ts`): `driveTimeForEnds(tripId, forkId, from, to, mode?: "CAR" | "WALK")` — defaults to CAR; WALK routes on foot.
- Produces (in `lib/travel-times/drive-fit.ts`): `DriveTime` gains `mode: "drive" | "walk"`; `planDriveLine` / `formDriveLine` say `walking` / `on foot` for walk (`"1.2 km · about 15 min walking"`, `"About 15 min · 1.2 km on foot"`); `driveTimeOf(hop, windingFactor)` takes `mode` from `hop.mode`. Road-km winding applies to drive estimates only.

- [ ] **Step 1: Failing tests**
  - `routedLegs` returns a WALK leg with `routeMode: "WALK"` and skips a TRAIN leg.
  - `resolveLegTravel("WALK", a, b, emptyLookup, opts)` for points 1.5 km apart returns `{ mode: "walk", estimated: true, minutes: 20 }` (1.5 / 4.5 × 60).
  - `planDriveLine` for a walk fit reads `"1.5 km · about 20 min walking (estimated)"`.
  - `flagDrivesShorterThanTimes` flags a WALK leg whose times allow 10 min against a stored 20-min WALK row; message starts `Walk from`.
  - The long-driving-day Flag and `compare.ts` driving minutes ignore a 3-hour WALK leg (Review Focus 4).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement** per Interfaces. The form calls `driveTimeForEnds(..., mode)` for CAR and WALK and shows the line + "Set arrival" button for both. The Plan card shows the walk line for WALK legs. `lib/mcp/reads/plan-shapes.ts` reports walk Travel times the way it reports drive ones (field name unchanged; add `mode`).
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(travel-times): a Walk leg gets a walking Travel time` + trailer.

---

### Task 3: Home address

**Files:**
- Create: `prisma/migrations/20261202120000_trip_home_address/migration.sql`; `docs/adr/0030-home-base-as-trip-origin-not-a-stop.md` amendment section.
- Modify: `prisma/schema.prisma` (Trip: `homeAddress String?`, `homeAddressLat Float?`, `homeAddressLng Float?`, beside the Home base fields), `lib/travel-times/hops.ts` (`homePointOf` only), every caller's Trip `select` that feeds `homePointOf` (the TS input type forces it: plan page, summary page, flags-loader, day-view-loader, desktop-home-loader, travelling-home-loader, `lib/mcp/reads/day.ts`, `lib/travel-times/read.ts`, `server/actions/drive-time.ts`, `server/actions/forks.ts`, `lib/compare.ts`), `server/actions/trips.ts` (update action accepts `homeAddress`), `components/trip/settings/trip-details-form.tsx` (Home address field under the Home base), `lib/mcp/tools/trips-stops-write.ts` (`update_trip`), the MCP trip summary loader (`loadTripSummaryForMcp`), the Plan bookend details if they show Home info.
- Tests: `lib/travel-times/hops.test.ts`, `lib/share/lookup.test.ts` (create if absent), `server/actions/trips.test.ts` (or nearest), `lib/mcp/tools/trips-stops-write.test.ts`, `components/trip/settings/trip-details-form.test.tsx`.

**Interfaces:**
- Produces: `homePointOf(trip: { homeLat?, homeLng?, homeAddressLat?: number | null; homeAddressLng?: number | null }): Pt | null` — the address point when both address coords are set, else the Home base point, else null.
- Produces: `updateTrip(tripId, patch)` accepts `homeName?: string` (renames only — point, country, timezone untouched) and `homeAddress?: string | null` (string → `geocodePlaceDetailed` from `lib/geocode`, store text + lat/lng; a failed geocode returns the action's usual field error `homeAddress`; null/"" clears all three columns).
- Produces: MCP `update_trip` input gains `homeName: z.string().trim().min(1).optional()` and `homeAddress: z.string().trim().nullable().optional()` with a description saying it is the Travellers' street address, private to Travellers, used for distances, never shown on share links; the returned trip summary includes `homeName` and `homeAddress`.

- [ ] **Step 1: Failing tests**
  - `homePointOf({ homeLat: 1, homeLng: 2, homeAddressLat: 3, homeAddressLng: 4 })` → `{ lat: 3, lng: 4 }`; with address coords null → `{ lat: 1, lng: 2 }` (Review Focus 5).
  - `SHARE_TRIP_SELECT` (export it if needed) has no key starting `homeAddress`, and no file under `app/share/` or `lib/share/` imports `homePointOf` (a test that reads the source text is acceptable) (Review Focus 1).
  - `update_trip` with `homeAddress: "1 Test St, Southport QLD"` (geocoder mocked) stores text + coords and returns `homeAddress`; with `homeAddress: null` clears all three; `homeName: "Home"` leaves `homeLat`/`homeTimezone` unchanged.
  - Settings form submits `homeAddress`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Migration** — write the SQL (`ALTER TABLE "Trip" ADD COLUMN "homeAddress" TEXT, ADD COLUMN "homeAddressLat" DOUBLE PRECISION, ADD COLUMN "homeAddressLng" DOUBLE PRECISION;` — confirm the table name against existing migrations), then `DATABASE_URL=…5432/trip npx prisma migrate deploy` and `npx prisma generate`. Check with `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <a scratch db>` or equivalent that schema and migrations agree.
- [ ] **Step 4: Implement** per Interfaces. Settings field reuses the address input the Accommodation form uses. Changing the address needs no explicit invalidation: Travel time keys are point-based, so new keys are looked up on the next refresh/on the spot.
- [ ] **Step 5: ADR 0030 amendment** — "Amendment — 2026-12-02: the Home address": separate private columns; only routing reads them; share code reads `homeLat`/`homeLng` only; why not overwrite the Home base point (it is shown, it sets the timezone guess, and share pages read it).
- [ ] **Step 6: Task-done verification.**
- [ ] **Step 7: Commit** `feat(home-base): a private Home address that distances measure to` + trailer.

---

### Task 4: Where a journey out or home stops short (pure)

**Files:**
- Create: `lib/home-journey.ts`, `lib/home-journey.test.ts`.

**Interfaces:**
- Consumes: `findOutboundLeg`, `findReturnLeg` (`lib/home-base.ts`), `isConnection` (`lib/connections.ts`).
- Produces:

```ts
export type JourneyLeg = ConnectionLeg & {
  depCountryCode?: string | null; arrCountryCode?: string | null;
  depLat?: number | null; depLng?: number | null; arrLat?: number | null; arrLng?: number | null;
  depTimezone?: string | null; arrTimezone?: string | null;
};
export type JourneyPoint = { name: string; placeId: string | null; lat: number | null; lng: number | null; countryCode: string | null; timezone: string | null };
export type Shortfall = { direction: "out" | "home"; point: JourneyPoint; edgeLeg: JourneyLeg };
export function journeyShortfalls(legs: readonly JourneyLeg[], firstStopId: string | null, lastStopId: string | null, roundTrip: boolean): { out: Shortfall | null; home: Shortfall | null };
export function pointShortName(name: string): string; // "Brisbane Airport (BNE)" → "BNE"; trailing "(XYZ)" of 3 capitals wins, else the trimmed name
export type LegTravel = { routeMode: "DRIVE" | "WALK"; minutes: number; estimated: boolean };
export type ReadyLeg = {
  direction: "out" | "home"; mode: "CAR" | "WALK"; point: JourneyPoint;
  depAt: string | null; arrAt: string | null; // ISO instants
  minutes: number; estimated: boolean;
};
export function readyLeg(s: Shortfall, travel: LegTravel): ReadyLeg;
export function readyLegBufferMinutes(s: Shortfall): number; // the Global Constraints table
```

Rules:
- Out: start at `findOutboundLeg`. If none → `out: null` (the existing "no transport" Flag covers it). Walk backwards: the predecessor is the leg `p` with `isConnection(p, current)`; if several, the latest `arrAt`, ties by id. Stop when no predecessor. Head `depIsHome` → `null`. Head's departure has no place text (and no stop) → `null`. Else `Shortfall { direction: "out", point: head's dep end, edgeLeg: head }`.
- Home: only when `roundTrip`. Start at `findReturnLeg`; walk forward with `isConnection(current, n)`, earliest `depAt`, ties by id. Tail `arrIsHome` → `null`; tail arrival without place text → `null`; else shortfall at tail's arr end.
- Cycle guard: never revisit a leg.
- `readyLeg`: mode `WALK` iff `travel.routeMode === "WALK"`. Home: `depAt = edgeLeg.arrAt + buffer`, `arrAt = depAt + minutes`. Out: `arrAt = edgeLeg.depAt − buffer`, `depAt = arrAt − minutes`. A missing edge time → both null. Minutes rounded.

- [ ] **Step 1: Failing tests** (exact values):
  - Out chain: drive Home→"Gold Coast Airport (OOL)" + VA 83 "Gold Coast Airport (OOL)"→Stop1 → `out: null`.
  - Flight "Gold Coast Airport (OOL)"→Stop1 departing `2026-12-04T07:50:00Z`, international (au→id) → shortfall point name `Gold Coast Airport (OOL)`; `readyLeg(s, { routeMode: "DRIVE", minutes: 31, estimated: false })` → `arrAt 2026-12-04T05:50:00.000Z`, `depAt 2026-12-04T05:19:00.000Z`, mode CAR.
  - Domestic flight (au→au) → buffer 60; TRAIN → 15; CAR → 0.
  - Home chain: Rome→Doha (place), Doha→"Brisbane Airport (BNE)" landing `2026-12-29T05:10:00Z`, no BNE→Home → home shortfall at BNE; ready leg `depAt 05:55Z`, `arrAt` +minutes.
  - Same chain plus BNE→Home CAR → `home: null`.
  - `roundTrip: false` → `home: null`.
  - Text mismatch "Brisbane Airport (BNE)" vs "Brisbane Airport" on the BNE→Home drive → shortfall at BNE (chain doesn't connect); same text mismatch but equal place IDs → `home: null` (Review Focus 3).
  - Edge leg with null `arrAt` → ready leg with `depAt`/`arrAt` null (Review Focus 2).
  - `pointShortName("Brisbane Airport (BNE)") === "BNE"`, `pointShortName("Roma Termini") === "Roma Termini"`.
  - `routeMode: "WALK"` → mode WALK.
- [ ] **Step 2: Run** `TZ=UTC npx vitest run lib/home-journey.test.ts` — FAIL.
- [ ] **Step 3: Implement** `lib/home-journey.ts`.
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(home-journey): find where a journey out or home stops short` + trailer.

---

### Task 5: The missing-home Flag names the gap and carries the ready leg (app + Claude)

**Files:**
- Create: `lib/home-journey-loader.ts`, `lib/home-journey-loader.test.ts`.
- Modify: `lib/flags.ts` (`Flag` gains `readyLeg?: ReadyLeg`; `flagMissingHomeConnection` takes legs with place/time fields and an optional `ready: { out: ReadyLeg | null; home: ReadyLeg | null }`), `lib/flags-loader.ts` (compute ready legs and pass them), `lib/next-steps.ts` (`flagHref`: a Flag with `readyLeg` → `/plan?add=transport&ready=${direction}`), `lib/review/view.ts` (action label `Add the leg home` / `Add the leg to ${short}`), the `get_flags` output shaping in `lib/mcp/tools/reads.ts` / `lib/mcp/reads/*` (include `readyLeg`; tool description: pass it to `add_transport` as the from/to/mode/times).
- Tests: `lib/flags.test.ts`, `lib/flags-loader.test.ts`, `lib/next-steps.test.ts`, `lib/review/view.test.ts`, the get_flags test.

**Interfaces:**
- Consumes: Task 4 (`journeyShortfalls`, `readyLeg`, `pointShortName`, types), Task 2 (`legTravelNow`, `resolveLegTravel`), Task 3 (`homePointOf`).
- Produces: `export async function loadReadyLegs(input: { trip: { homeLat, homeLng, homeAddressLat, homeAddressLng, roundTrip, drivingWindingFactor, drivingAvgSpeedKph }; firstStopId: string | null; lastStopId: string | null; legs: JourneyLeg[]; now?: Date }): Promise<{ out: ReadyLeg | null; home: ReadyLeg | null }>`.
  - Home point null or a shortfall point without coords → that direction's ready leg is null (the Flag still fires with the new message, no ready leg).
  - Route mode: WALK when `resolveHop(point, home, "DRIVE", null, emptyLookup, opts).mode === "walk"` (the Local travel mode rule), else DRIVE. Way out routes home→point, way home point→home.
  - Minutes: `legTravelNow(routeMode, from, to, opts, now)` (stored, else looked up within the daily allowance, else estimated).
- Flag wording: with a shortfall, `missing-home-outbound` message `How are you getting to ${short}?` and `missing-home-return` `How are you getting home from ${short}?`, keeping their ids; `connection` stays as today. Without any leg, today's wording.

- [ ] **Step 1: Failing tests**
  - `flagMissingHomeConnection` with the OOL-only outbound (Task 4 fixture) → one `missing-home-outbound` with message `How are you getting to OOL?` and the given `readyLeg`.
  - With the full drive+flight chain → no outbound Flag.
  - `flagHref` for a Flag with `readyLeg.direction === "home"` → `…/plan?add=transport&ready=home`.
  - Review action label `Add the leg to OOL`.
  - `loadReadyLegs` with mocked `legTravelNow` returning 31 min DRIVE → `out.arrAt`/`depAt` per Task 4; home point null → both null.
  - get_flags output includes `readyLeg` with ISO `depAt`/`arrAt`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** The flags loader already applies Surprise visibility: build `legs` from the transports it already loaded, so hidden legs never feed a shortfall.
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(flags): a journey out or home that stops short is Flagged with its last leg ready` + trailer.

---

### Task 6: Add the ready leg from the Summary Flag and the Plan's Home bookend

**Files:**
- Modify: `app/(app)/trips/[tripId]/plan/page.tsx` (call `loadReadyLegs`, pass `readyLegs` down), `components/trip/itinerary-manager.tsx` (accept `readyLegs`; `?add=transport&ready=out|home` opens the add form pre-filled; pass gap rows to the bookends), `components/plan/home-base-bookend.tsx` (optional `gap?: { label: string; onAdd: () => void }` rendered as a second dashed row under/above the Home row with an `Add` button), the mobile plan list that renders the bookend, `components/trip/transport-form-dialog.tsx` (`defaultReady?: ReadyLeg`: Home end = `HOME_ENDPOINT`, the other end = the point as a place with name/placeId/lat/lng/countryCode/timezone, mode, `depAt`/`arrAt` shown in their ends' zones), `components/trip/flag-list.tsx` only if its link text is not already the review label.
- Tests: `components/plan/home-base-bookend.test.tsx`, `components/trip/itinerary-manager.test.tsx` (or the nearest), `components/trip/transport-form-dialog.test.tsx`.

**Interfaces:**
- Consumes: `ReadyLeg`, `pointShortName` (Task 4), `loadReadyLegs` (Task 5).
- Produces: `export function readyGapLabel(r: ReadyLeg): string` in `lib/home-journey.ts` (exact copy from Global Constraints; duration via `formatDuration`).

- [ ] **Step 1: Failing tests**
  - `readyGapLabel` home CAR 31 min not estimated → `BNE → home · about 31m drive` (use whatever `formatDuration(31)` returns; assert against it); out WALK estimated → `home → OOL · about 12m walk (estimated)`.
  - Bookend with `gap` renders the label and an `Add` button calling `onAdd`; without `gap`, unchanged.
  - `?add=transport&ready=home` with a home ready leg opens the form with mode CAR, arrival end Home, departure place `Brisbane Airport (BNE)`, and the ready leg's local times; with no matching ready leg it opens the plain add form with `from=last stop`… exactly as today's `from`/`to` behaviour (no crash).
  - Saving that form creates a Transport whose dep end is the BNE place and `arrIsHome` true (the existing create path).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Gap row sits on the side of the Home row facing the itinerary (below the origin bookend, above the return bookend).
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(plan): add the missing leg out or home, ready-made, from the Flag or the Home bookend` + trailer.

---

### Task 7: Set arrival from the Travel time in one tap

**Files:**
- Modify: `lib/flags.ts` (`Flag` gains `rearrive?: { transportId: string; arrAt: string; label: string }`, set by `flagDrivesShorterThanTimes` from `fit.arriveAt` with `label = setArrivalLabel(fit.arriveAt, arrTz, depDate)`), `server/actions/transport.ts` (`setTransportArrival`), `components/trip/flag-list.tsx` (button beside Marked fine), `lib/plan/leg-label.ts` + `components/plan/leg-pill.tsx` (the yellow line becomes a button offering the same), the review/finding view if drive-short Flags render there with actions, get_flags shaping (`suggestedArrAt` = `rearrive.arrAt`; description: pass it as `arrAt` to `update_transport`).
- Tests: `lib/flags.test.ts`, `server/actions/transport.test.ts` (or integration test beside it), `components/trip/flag-list.test.tsx`, `components/plan/leg-pill.test.tsx`, the get_flags test.

**Interfaces:**
- Produces: `export async function setTransportArrival(tripId: string, transportId: string, arrAtISO: string): Promise<{ ok: true } | { error: string }>` — guards like `updateTransport` (plan access, Transport belongs to the plan, Surprise visibility), writes `arrAt` only through the same save path the form uses (so Activity, trip window and Flags behave as on a form save); never moves `depAt`, never re-dates a Stop.

- [ ] **Step 1: Failing tests**
  - Drive-short Flag for a 14:45→15:05 drive with a stored 31-min DRIVE row carries `rearrive.arrAt` = dep + 31 min and `label` `Set arrival to 15:16` (in the arrival zone).
  - Same for a WALK leg.
  - `setTransportArrival` updates only `arrAt`; `depAt` and both Stops' dates unchanged; a Transport from another trip → error.
  - Flag list shows `Set arrival to 15:16`; clicking calls the action then refreshes.
  - Leg pill with `tooShort` renders a button with the same label; without `tooShort`, plain text as today.
  - get_flags includes `suggestedArrAt`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Task-done verification.**
- [ ] **Step 5: Commit** `feat(flags): set a too-short drive or walk's arrival from its Travel time in one tap` + trailer.

---

### Task 8 (orchestrator): branch gates, real-trip check, ship

- [ ] `npm test`, `npm run build`, `DATABASE_URL=postgresql://trip:trip@localhost:5432/trip npm run test:integration` — all pass.
- [ ] Final whole-branch review (most capable model), fix wave if needed.
- [ ] J5 read-only check on the real Trip via the Claude connection: `get_transport` for the OOL drive, VA 83, Doha → BNE and BNE → Home (from `get_trip_plan`'s transports, never opening Frankfurt or a Day 10–18 Dec); run `journeyShortfalls` on those legs locally (a scratch script in the scratchpad) and report any shortfall to Cam before deploying.
- [ ] Merge to `main`, push, confirm the Vercel deploy is Ready, push `main:beta`.
- [ ] Set the real Trip's Home address via `update_trip` once Cam confirms it; add missing ends from the Flags if any; resolve Feedback `cmx4fehl9000108jv7o8gqfmi` (site main) and pull/commit the inbox.
