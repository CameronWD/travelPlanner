# 0085 — Forks and Chapters are removed: a feature must be worth building twice

## Status
Accepted (2026-12-14). Supersedes ADRs 0008, 0020, 0021, 0034, 0035 and 0036. Decided with Cam (`docs/specs/2026-12-14-remove-forks-and-chapters.md`). Forks came out first (stage 1); Chapters followed as stage 2 of this same decision.

## Context

TEEPEE is heading for a Swift app beside the site. Every Traveller feature will exist on the site and in the Swift app, and the two are kept in step. Each feature that stays is therefore built twice, and has to be kept in step afterwards.

Forks (what-if variant Plans, with their Compare screen and Promote action, ADR 0020) and Chapters (named date ranges that group Stops, ADRs 0008, 0021, 0034, 0035 and 0036) are the two features most tangled into the planning code. Nothing suggests either is used. Production on 2026-12-14 held 9 Trips, 0 Forks, 0 Chapters, 0 Trips with Chapters switched on, and 0 of 44 Stops placed in a Chapter.

Forks are already hidden from every Traveller. `WHAT_IF_PLANS_HIDDEN = true` in `lib/what-if.ts` makes every page show the Plan and leaves the Compare screen unreachable from the app. Chapters are opt-in per Trip and off by default.

## Decision

The test for keeping a feature is whether it is worth building twice and keeping in step. Forks and Chapters fail it, so both are removed.

1. **Forks (stage 1).** The Fork switcher, the variant banner, the Promote dialog, the Compare screen, the "what-if plans" setting on a Trip, the Fork actions and the copy, compare and promote libraries are deleted, along with every `forkId` parameter, prop and query filter in the app and the MCP. A Trip has one Plan. The Compare address returns not-found, and an old link carrying `?plan=<id>` opens the Plan, as it already did. `WHAT_IF_PLANS_HIDDEN` goes with them. No Release note: a Traveller sees no change.
2. **Chapters (stage 2).** Chapters are removed the same way, after Forks, because a Chapter carries a fork id: the Chapters switch and manager in a Trip's Settings, the Chapter form, the bands and dividers on the Plan, the Chapter chips and counts on Trip home, the by-Chapter breakdown on Money, the per-Chapter roll-ups on Summary, the country suggester, the Chapter actions and the MCP's Chapter tools and Chapter fields are deleted. A Trip's Stops read as one flat list in their existing order. This stage adds one Release note and marks ADRs 0008, 0021, 0034, 0035 and 0036 as superseded in their own files; stage 1 marked ADR 0020.
3. **The database, in two deploys per stage.** A production deploy runs pending migrations before the new code serves (the `buildCommand` in `vercel.json` runs `prisma migrate deploy` first), so a column cannot be dropped in the same deploy that stops using it: the old code would still be serving when the column vanished. Each stage therefore ships twice. The first deploy removes the code and `schema.prisma`'s knowledge of the tables and columns, and a migration deletes the rows (Fork rows, which cascade to their Stops, Transport, Accommodation, Items, Costs and Chapters; then, in a single migration, clearing each Stop's Chapter link, deleting all Chapter rows and switching the Chapters setting off on every Trip), leaving the tables and columns in place. A later migration, on its own branch and merged only after the first deploy has been live on main for a few quiet days, drops them.
4. **Old Activity is kept.** Nothing in the Activity table is deleted. Entries written about a Fork or a Chapter keep their `FORK` and `CHAPTER` entity types and read as they did ("what-if plan" for a Fork).

## Alternatives

- **Switch them off and keep the code.** Rejected. The fork id and the Chapter logic would stay in every planning action and every planning query, and would still have to be carried into the API and rebuilt in Swift. A feature nobody uses would keep costing work on every change to the planning code.
- **Remove the code and the columns in one deploy.** Rejected. Migrations run before the new code serves, so the old code would be running against a schema that no longer has its columns.

## Consequences

- To try a different arrangement, a Traveller duplicates the Trip (the Duplicate action) instead of making a what-if plan.
- Production holds no Fork or Chapter data, so the row-deleting migrations remove nothing there. A local database that holds Forks or Chapters, such as the demo Trip, loses them.
- The empty Fork and Chapter tables and columns stay in the database until each stage's column-drop migration merges.
- Later cuts are judged against the same test: is the feature worth building twice and keeping in step.

> The second round of cuts is ADR 0087 (2026-12-19).
