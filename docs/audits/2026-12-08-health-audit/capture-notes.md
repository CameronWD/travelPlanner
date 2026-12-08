# Health audit capture notes (2026-12-08)

Capture dir (outside the repo, not in git): `/private/tmp/claude-501/s/136674893323/scratchpad/health-audit/`
Auth state: `/private/tmp/claude-501/s/136674893323/scratchpad/auth.json` (created by the harness's dev login on this run).

## Commands run

`DATABASE_URL` in `.env` has host `host.docker.internal`, which is allowed but does not resolve on this machine. Every Prisma and dev-server command ran with `DATABASE_URL` and `DIRECT_URL` set to the same URL with host `localhost` (container `travelplanner-db-1`, healthy).

```
npx prisma migrate deploy        # no pending migrations (89)
npm run db:seed:demo             # 6 demo trips + shared Globe
PORT=3000 GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT= npm run dev
LAYOUT_AUDIT_OUT=<capture dir> LAYOUT_AUDIT_AUTH_STATE=<auth.json> LAYOUT_AUDIT_SETS=deep,phase,empty,overlay LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440 npm run audit:layout
```

One run, no re-runs needed: 229 captures, 211 captured, 18 skipped, 0 errored; 688 screenshot files; 667s. Harness exit OK.

Paid hosts: keys were blank, and the harness blocked them in every context. The dev server log has no googleapis, gstatic, nominatim or anthropic lines. Maps therefore show their "didn't load" panel or `[data-map-fallback]` ("The map isn't available right now"); that is expected, not a finding.

## Counts (captured / skipped)

| Set | iphone17-pwa | 1440 |
|---|---|---|
| deep | 29 / 1 | 29 / 1 |
| phase | 19 / 1 | 19 / 1 |
| empty | 15 / 1 | 15 / 1 |
| overlay | 52 / 8 | 33 / 4 |

Auto findings: 1261 in `findings.auto.json`.

## Trips and Phase actually shown

| Role | Trip | Phase found |
|---|---|---|
| deep | EU Christmas 2026 (`eu-christmas-2026-15`) | travelling (Day 3 of 35, Rovaniemi) |
| sketching | Japan someday | sketching |
| final-prep | Blue Mountains by rail | final-prep |
| travelling | Great Ocean Road, right now | travelling (Day 3 of 7) |
| past | Spirit of Tassie | past |
| empty | Layout audit — empty | sketching (no dates) |

Alpine Road Loop (planning) is not a trip the harness captures.

## Share token

The seeded deep trip already had a Share link; the harness read it off settings. Token: `b875bd58-cdce-475a-95f3-5eef6a88f4ee`. Nothing was created.

## Coverage gaps

1. **Planning Phase has no home capture.** The harness expects the deep trip to be in planning; it is travelling (`COVERAGE GAP deep: expected planning, found travelling`), and no other captured trip is in planning. Task 5 must not review the deep trip as a planning-Phase trip, and the planning Home is unreviewed unless captured separately (Alpine Road Loop, not run).
2. `deep/day-checkin` (both profiles): `LAYOUT_AUDIT_CHECKIN_DAY` not set.
3. `phase/day/sketching` and `empty/day/empty` (both profiles): no dated days.
4. Overlays whose trigger was not found, because the deep trip is travelling or has no matching data:
   - `import-booking-phone`, `import-booking` (button "Import a booking")
   - `transport-add` (phone, phone keyboard, 1440)
   - `make-it-fit` (phone, phone keyboard, 1440)
   - `hop-mode-phone`, `hop-mode`
   - `checklist-move-phone`
   - `import-booking-phone` also missing its keyboard variant.
5. No map markers on summary, phase home/summary and empty (keys blank; expected).

## Sanity pass (folds opened)

Opened and correct, signed in, right trip, no error screens:
- phase home fold, iphone17-pwa: sketching, final-prep, travelling, past
- deep share fold, iphone17-pwa (the public share page for EU Christmas 2026; "On the road, Day 3 of 35")
- empty home fold, 1440
- deep plan fold, 1440
- overlay share-trip, iphone17-pwa and 1440 (Share sheet and dialog open over the right trip)

Not opened: phase home folds at 1440, deep home at iphone17-pwa, other overlays. No capture seen that shows an error, sign-in or the wrong trip. Observations only, not reviewed here: the "What's new" card (14) sits above the hero on every Home; the final-prep and past Home heroes render a flat gradient with no image.

## Planning pass

The first run had no Planning-Phase Home (the deep trip drifted to travelling), so a second run covered Alpine Road Loop — Spring 2027 into a separate out dir: `/private/tmp/claude-501/s/136674893323/scratchpad/health-audit-planning/` (not merged with the main dir). Same dev server setup (paid keys blank, localhost DB), same auth state.

```
LAYOUT_AUDIT_OUT=/private/tmp/claude-501/s/136674893323/scratchpad/health-audit-planning LAYOUT_AUDIT_AUTH_STATE=/private/tmp/claude-501/s/136674893323/scratchpad/auth.json LAYOUT_AUDIT_DEEP_TRIP="Alpine Road Loop — Spring 2027" LAYOUT_AUDIT_SETS=deep LAYOUT_AUDIT_PROFILES=iphone17-pwa,1440 LAYOUT_AUDIT_ONLY="deep/home/,deep/plan/,deep/summary/,deep/today/" npm run audit:layout
```

Result: 8 of 8 captured (home, plan, summary, today at each profile), 0 skipped, 0 errored, 34 files, 55 auto findings. Trip `alpine-road-loop-spring-2027-15`; manifest records Phase `planning`; no coverage gaps. No paid-host lines in the dev log. In this dir the capture ids still read `deep/...` and mean Alpine, not EU Christmas.

The Planning Phase now has a Home capture, so the earlier Planning gap is closed. Review Alpine from this dir, and do not review EU Christmas as Planning.

Extra sanity results (all the intended page, signed in, no error screen):
- Alpine home fold, both profiles: PLANNING badge, correct trip. On the phone the header reads "No dates yet" while 1440 shows "20 weeks to go" and the sidebar "20 weeks to go". Observation for Task 5, unverified.
- EU Christmas (deep, travelling) home fold, phone and 1440: correct.
- Phase-trip 1440 home folds: sketching (Japan someday), final-prep (Blue Mountains by rail), travelling (Great Ocean Road), past (Spirit of Tassie): all correct trip and Phase badge.
- Maps show the expected "didn't load" / "isn't available right now" panel (blank keys).
