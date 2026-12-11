# Performance batch 1: measuring harness — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A repeatable local number — Prisma operations and server time per page — that every later performance batch is judged by.
**Architecture:** A Prisma client extension records every operation into an in-process log when the harness is switched on. A dev-only route hands the log over and clears it. A script signs in through dev-login, requests each page in turn over plain HTTP, drains the log around each request, and writes a JSON result that a later run can be compared against. The script never opens a database connection.
**Tech Stack:** Next.js 16 route handler, Prisma 7 `$extends`, tsx script, Vitest.
**Spec:** `docs/specs/2026-12-11-whole-site-performance.md` (Batch 1)

## Global Constraints
- The harness is on only when `process.env.PERF_HARNESS === "1"` AND `process.env.NODE_ENV !== "production"`. Off: `db` is the plain client, nothing is recorded, the route answers 404.
- The script must not import `lib/db`, `scripts/load-env`, or anything that reads `DATABASE_URL`: `scripts/load-env.ts` prefers `.env.production.local`. HTTP only.
- The script refuses any base URL that is not localhost / 127.0.0.1 (reuse `assertLocalBaseUrl` from `scripts/layout-audit/config.ts`).
- Read `node_modules/next/dist/docs/` for route handlers before writing the route (this Next has breaking changes).
- Verification per task: `TZ=UTC npx vitest run -c .vitest.gates.config.ts <test files>` + `npx tsc --noEmit` + `npx eslint <changed files>` (`vitest related` hangs in this checkout). Never run the full suite or `next build` per task.
- Zero comments unless the WHY is non-obvious; no JSDoc. Don't touch `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`. Don't run any `feedback:*` script or anything that reads `.env.production.local`.
- Commit on the current branch (`perf/b1-harness`); never push.

## Review Focus
1. `PERF_HARNESS=1` with `NODE_ENV=production` must leave the harness off: route 404, nothing recorded (Task 1 tests).
2. A page that redirects to sign-in or answers non-200 must be reported as a failure, never as a fast page (Task 2 test; fetch with `redirect: "manual"`).
3. A query that throws is still recorded and the error still reaches the caller unchanged (Task 1 test).
4. A log nobody drains must not grow without bound: cap at 5,000 entries, oldest dropped (Task 1 test).
5. Runs of one page that disagree on operation count are flagged in the output rather than averaged away (Task 2 test).

---

### Task 1: Record Prisma operations and hand them over
**Files:** Create `lib/perf/query-log.ts`, `lib/perf/query-log.test.ts`, `app/api/dev/perf/route.ts`, `app/api/dev/perf/route.test.ts`. Modify `lib/db.ts`.

**Interfaces (produces):**
```ts
// lib/perf/query-log.ts
export type QueryEntry = { model: string | null; operation: string; key: string; ms: number };
export function perfHarnessOn(env?: NodeJS.ProcessEnv): boolean;
export function recordQuery(entry: QueryEntry): void;          // cap 5,000, drop oldest
export function takeQueryLog(): QueryEntry[];                  // returns and clears
export function withQueryLog<T extends object>(client: T): T;  // client.$extends(...) recording every operation; returns `client` untouched when the harness is off
```
- `key` is `` `${model}.${operation}:${JSON.stringify(args)}` `` — two entries with the same key are the same read repeated.
- The log lives on `globalThis` (dev hot-reload must not split it between module copies), like `globalForPrisma` in `lib/db.ts`.
- `lib/db.ts`: `createPrismaClient` returns `withQueryLog(new PrismaClient({ adapter }))`. The exported `db` type must not change for callers (`npx tsc --noEmit` stays clean with no edits outside these files).
- `GET /api/dev/perf` → `{ entries: QueryEntry[] }` from `takeQueryLog()`, `Cache-Control: no-store`; 404 when `perfHarnessOn()` is false. No auth: it exists only in local dev.

- [ ] **Step 1: Failing tests** (`lib/perf/query-log.test.ts`), asserting:
  - `perfHarnessOn({ PERF_HARNESS: "1", NODE_ENV: "development" })` is true; with `NODE_ENV: "production"` false; with `PERF_HARNESS` unset false.
  - `recordQuery` ×3 then `takeQueryLog()` returns 3 in order; a second `takeQueryLog()` returns `[]`.
  - 5,001 records → `takeQueryLog()` has length 5,000 and the first recorded entry is gone.
  - `withQueryLog(fake)` with the harness off returns the same object (`toBe`).
  - With the harness on, against a fake client whose `$extends` captures the `$allOperations` handler: calling the handler with `{ model: "Trip", operation: "findUnique", args: { where: { id: "t1" } }, query }` records `{ model: "Trip", operation: "findUnique", key: 'Trip.findUnique:{"where":{"id":"t1"}}' }` with a numeric `ms`, and returns `query`'s result; when `query` rejects, the entry is still recorded and the same error is rethrown.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement `lib/perf/query-log.ts`** and wire `lib/db.ts`.
- [ ] **Step 4: Route tests** (`route.test.ts`): harness off → 404; harness on → 200 with the recorded entries and `no-store`, and a second GET returns `{ entries: [] }`. Then implement the route.
- [ ] **Step 5: Verify** with the task-done commands. **Commit:** `feat(perf): record Prisma operations per request window, dev only`.

### Task 2: The measuring script
**Files:** Create `scripts/perf-measure.ts`, `scripts/perf-measure/report.ts`, `scripts/perf-measure/report.test.ts`. Modify `package.json` (script `"perf:measure": "tsx scripts/perf-measure.ts"`).

**Interfaces:**
- Consumes: `GET /api/dev/perf` → `{ entries: QueryEntry[] }`; `POST /api/auth/dev-login` with JSON `{ email }` (sets the session cookie; see `lib/auth/dev-login.ts`).
- Produces (`scripts/perf-measure/report.ts`, pure, no I/O):
```ts
export type RunSample = { status: number; ms: number; entries: { key: string; ms: number }[] };
export type PageResult = {
  name: string; path: string; ok: boolean; note?: string;
  queries: number; repeated: number; dbMs: number; serverMs: number; unstable: boolean;
};
export function summarisePage(name: string, path: string, samples: RunSample[]): PageResult;
export function comparePages(before: PageResult[], after: PageResult[]): { name: string; queries: [number, number]; serverMs: [number, number]; worse: boolean }[];
export function formatTable(results: PageResult[]): string;
```
  - `queries`, `dbMs`, `serverMs` are medians across samples. `repeated` = in the median-count sample, entries whose `key` already appeared earlier in that sample. `unstable` = samples disagree on entry count. `ok` is false with a `note` when any sample's status is not 200.
  - `comparePages` matches by `name`; `worse` = `queries` went up, or `serverMs` went up by more than 20%.

**CLI:** `npm run perf:measure -- --email <e> --trip <ref> [--day YYYY-MM-DD] [--share <token>] [--attachment <id>] [--photo <attachmentId>] [--user <id>] [--runs 5] [--out <file.json>] [--compare <file.json>]`, `BASE_URL` default `http://localhost:3000`.
- Pages, in this order, skipping (and saying so) any whose flag is missing: Trip home `/trips/<ref>`, Day `/trips/<ref>/day/<day>`, `/plan`, `/budget`, `/calendar`, `/summary`, `/checklists`, `/files`, `/journal`, `/snacks`, `/trips`, `/share/<token>`, `/api/attachments/<id>`, `/api/avatars/<user>`, `/share/<token>/journal-photo/<photo>`.
- Per page: one warm-up request (discarded), then `--runs` measured requests, strictly one at a time. Each: drain `/api/dev/perf`, `fetch(path, { redirect: "manual", headers: { cookie } })`, read the whole body, record wall time to end of body, drain again and keep those entries. A 302 from a photo route counts as ok for the three route-handler targets only.
- Before anything: `GET /api/dev/perf`; a 404 exits non-zero with "start the dev server with PERF_HARNESS=1".
- Prints `formatTable`; writes `{ at, baseUrl, results }` to `--out` when given; with `--compare`, prints the `comparePages` table and exits non-zero if any row is `worse`.

- [ ] **Step 1: Failing tests** (`report.test.ts`), asserting:
  - Three samples with 10, 10, 10 entries and ms 30, 10, 20 → `queries: 10`, `serverMs: 20`, `unstable: false`.
  - Samples with 10, 12, 10 entries → `queries: 10`, `unstable: true`.
  - A sample whose keys are `["a","b","a","a"]` → `repeated: 2`.
  - Any sample with status 307 → `ok: false` and `note` mentions `307`.
  - `comparePages`: 40→25 queries and 100→90 ms → `worse: false`; 40→41 → `worse: true`; same queries, 100→125 ms → `worse: true`; a page present on one side only is left out.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement `report.ts`, then `scripts/perf-measure.ts`** (argument parsing with `node:util` `parseArgs`; no new dependencies).
- [ ] **Step 4: Verify** with the task-done commands. **Commit:** `feat(perf): perf:measure — operations and server time per page against local dev`.

### Task 3 (controller, not a subagent): take the baseline
- [ ] Start `next dev` with `PERF_HARNESS=1` and the paid keys blanked (`GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT=`), against the local database only.
- [ ] Look up fixture targets in the local database (a Travelling trip, a Planning trip, a day, a share token, an attachment, a journal photo, a user with an avatar).
- [ ] `npm run perf:measure -- … --out docs/perf/2026-12-11-baseline-<trip>.json` for each trip; commit the JSON files.
- [ ] Branch gate: `npm test`, `npm run build`, `npm run test:integration`; merge `perf/b1-harness` into `perf/2026-12-11`.
