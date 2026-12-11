# Batch 5 — Cold starts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a cold start measurable, stop the Share page loading auth, and sign R2 URLs without loading the AWS S3 SDK.

**Architecture:** A dependency-free marks module records uptime and CPU at named points; the two share photo routes report them on a preview. `mergePlanItems` moves to a pure module so the Share page's import graph no longer reaches auth, pinned by a graph-walking test. A `node:crypto` SigV4 presigner replaces the SDK for R2 GET URLs, pinned byte-for-byte against the SDK.

**Tech Stack:** Next.js 16.4.6 (read `node_modules/next/dist/docs/` before writing Next code), TypeScript, Vitest, `node:crypto`, `@aws-sdk/s3-request-presigner` 3.1152.0 (test oracle only for R2).

**Spec:** `docs/specs/2026-12-11-whole-site-performance.md`, section "Batch 5 — Cold starts".

## Global Constraints

- Nothing in this batch may run in production: marks are off when `VERCEL_ENV === "production"`, whatever else is set.
- Never contact the production database, a Vercel deployment, or a real R2 bucket. Do not run `npm run feedback:pull`, `scripts/verify-r2-presign.ts`, or anything that imports `scripts/load-env.ts`.
- Exported names and signatures that exist today stay: `mergePlanItems` remains importable from `@/lib/plan-reads`; `Storage.presignDownload(key, opts)` is unchanged.
- The S3 (`STORAGE_DRIVER=s3`) driver's presigning is not changed.
- Zero comments unless the why is non-obvious. No new dependencies.
- Verify with `TZ=UTC npx vitest run -c .vitest.gates.config.ts <test files>` (`vitest related` hangs in this checkout), `npx tsc --noEmit`, `npx eslint <changed files>`. Never run the full suite or `next build`.
- Commit your work on the current branch; never stage `node_modules`.

## Review Focus

- A key with characters SigV4 treats specially (space, `+`, `!*'()`, `%`, unicode, `=`, `&`) signs identically to the SDK.
- A preview's `Server-Timing` header appears once per instance, not on every response, and never in production.
- A future import that puts auth back on the Share page's graph fails the boundary test with the chain named.
- `import type` and `"use client"` files do not cause false failures in the boundary test; a real static import does fail it.
- `signingDate` omitted signs with the current time; given, the URL is the same on every call.

---

### Task 1: Cold-start timing marks

**Files:**
- Create: `lib/perf/cold.ts`, `lib/perf/cold.test.ts`
- Modify: `instrumentation.ts` (add `register`), `instrumentation.test.ts`, `lib/auth/auth.ts` (one mark), `app/share/[token]/journal-photo/[attachmentId]/route.ts`, `app/share/[token]/traveller-photo/[userId]/route.ts` and their tests

**Interfaces — Produces:**

```ts
// lib/perf/cold.ts — imports nothing
export function coldOn(): boolean;            // (PERF_COLD === "1" || VERCEL_ENV === "preview") && VERCEL_ENV !== "production"
export function markCold(name: string): void; // no-op when off; records { name, ms: process.uptime()*1000, cpu: (user+system)/1000 }; console.log(`[cold] ${name} ${ms} ${cpu}`) when PERF_COLD === "1"
export function takeColdTiming(): string | null; // first call in a process when on: a Server-Timing value; afterwards and when off: null
export function withColdTiming<A extends unknown[]>(handler: (...a: A) => Promise<Response>): (...a: A) => Promise<Response>;
export function resetColdForTests(): void;
```

`Server-Timing` value: one entry per mark, in order, `name;dur=<ms, 1 decimal>;desc="cpu <cpu, 1 decimal>"`, comma-separated. Mark names are `[a-z-]+`.

`withColdTiming` when off returns `handler` itself. When on: `markCold("handler-start")`, await the handler, `markCold("handler-end")`, and if `takeColdTiming()` is non-null return a new `Response` with the same status, body and headers plus `Server-Timing`.

- [ ] **Step 1:** Write `lib/perf/cold.test.ts`: off by default (marks ignored, `takeColdTiming()` null, `withColdTiming(h) === h`); on with `PERF_COLD=1`; on with `VERCEL_ENV=preview`; off with `VERCEL_ENV=production` even when `PERF_COLD=1`; header format for two marks; second `takeColdTiming()` is null; `withColdTiming` sets the header on the first response only and keeps status 302 and a `Location` header; logs only under `PERF_COLD=1`.
- [ ] **Step 2:** Run it; expect failure (module missing).
- [ ] **Step 3:** Implement `lib/perf/cold.ts`.
- [ ] **Step 4:** `instrumentation.ts`: add `export async function register() { (await import("@/lib/perf/cold")).markCold("register"); }` (check the instrumentation guide in the Next docs for the exact contract; keep `onRequestError` unchanged). Add a test that `register` records the mark when on.
- [ ] **Step 5:** `lib/auth/auth.ts`: `markCold("auth-module")` as the first statement after the imports. Nothing else in that file changes.
- [ ] **Step 6:** Both share photo routes: `markCold("route-module")` after the imports; `export const GET = withColdTiming(async function GET(...) {...})` with the handler body untouched. Add one test per route: with `VERCEL_ENV=preview` the first response carries `Server-Timing` containing `route-module` and `handler-end`; with it unset no response does. Existing route tests pass unchanged.
- [ ] **Step 7:** Run the gates for the changed files. Commit: `feat(perf): cold-start timing marks, reported by the share photo routes on a preview`.

### Task 2: The Share page imports no auth

**Files:**
- Create: `lib/plan-items-merge.ts`, `lib/share/no-auth-boundary.test.ts`
- Modify: `lib/plan-reads.ts`, `app/share/[token]/page.tsx`, `app/share/[token]/page.test.tsx` (its mock comment at line 78 and any mock of `@/lib/plan-reads` that exists only to supply `mergePlanItems`)

**Interfaces — Produces:** `lib/plan-items-merge.ts` exports `mergePlanItems` with today's exact signature and body, importing types only (`import type`). `lib/plan-reads.ts` re-exports it (`export { mergePlanItems } from "@/lib/plan-items-merge"`) and uses it internally.

- [ ] **Step 1:** Write `lib/share/no-auth-boundary.test.ts`. It walks static imports from three entries: `app/share/[token]/page.tsx`, `app/share/[token]/journal-photo/[attachmentId]/route.ts`, `app/share/[token]/traveller-photo/[userId]/route.ts`. Rules: follow `import … from`, `export … from` and side-effect `import "x"` of `@/…` and relative specifiers, resolving `.ts`, `.tsx`, `/index.ts(x)`; skip `import type` / `export type` statements (an import whose every named binding is `type`-prefixed also counts as type-only); do not follow dynamic `import()`; do not descend into a file whose first statement is `"use client"`; ignore bare package specifiers. Fail if `lib/auth/auth.ts` or `lib/guards.ts` is reached, with the import chain from the entry in the failure message. Include a self-check: the same walker run from `lib/plan-reads.ts` DOES reach `lib/guards.ts` (so the walker is proven able to see the chain it guards against).
- [ ] **Step 2:** Run it; expect the Share page case to fail naming the chain through `lib/plan-reads.ts`, and the two route cases and the self-check to pass.
- [ ] **Step 3:** Create `lib/plan-items-merge.ts`, re-export from `lib/plan-reads.ts`, point the Share page at the new module.
- [ ] **Step 4:** Run the boundary test. If the Share page still reaches auth through another chain, cut it the same way only when it is a pure helper that can move without changing behaviour; otherwise STOP and report the chain (status BLOCKED) — do not restructure loaders.
- [ ] **Step 5:** Run the gates on the changed files plus `app/share/[token]/page.test.tsx`, `lib/plan-reads` tests and the four test files that import `mergePlanItems` from `@/lib/plan-reads`. Commit: `perf(share): the Share page no longer loads auth`.

### Task 3: R2 URLs signed without the S3 SDK

**Files:**
- Create: `lib/r2-presign.ts`, `lib/r2-presign.test.ts`
- Modify: `lib/storage.ts` (R2 driver's `presignDownload` only), `lib/storage.test.ts` if it asserts the SDK presigner is called for R2, `lib/storage.presign.test.ts` only if needed

**Interfaces — Produces:**

```ts
// lib/r2-presign.ts — imports node:crypto only
export interface R2PresignInput {
  accountId: string; bucket: string; key: string;
  accessKeyId: string; secretAccessKey: string;
  expiresIn: number; signingDate?: Date;
  contentType?: string; contentDisposition?: string; cacheControl?: string;
}
export function presignR2Get(i: R2PresignInput): string;
```

SigV4 query-string signing, region `auto`, service `s3`, host `<accountId>.r2.cloudflarestorage.com`, path-style `/<bucket>/<key>`, `UNSIGNED-PAYLOAD`, signed header `host`. The output must equal, character for character, what the SDK produces for the same inputs (including parameter order, its `x-id=GetObject` parameter and its percent-encoding). The equality test, not this description, is the specification: where they disagree, the SDK wins.

- [ ] **Step 1:** Write `lib/r2-presign.test.ts`. Oracle: `getSignedUrl(new S3Client({ region: "auto", endpoint, forcePathStyle: true, credentials }), new GetObjectCommand({...}), { expiresIn, signingDate })` — the same construction `lib/storage.ts` uses. `it.each` over the matrix and assert `presignR2Get(x) === await oracle(x)`:
  - keys: `trips/t1/uid-a.png`, `trips/t 1/a b.jpg`, `trips/t1/a+b.jpg`, `trips/t1/a!*'()b.png`, `trips/t1/café-旅.webp`, `trips/t1/100%.png`, `trips/t1/a=b&c.png`, `trips/t1/a~b_c-d.e.png`, `trips/t1//double.png`
  - options: none; `contentType` only; all three with `contentDisposition: 'inline; filename="a b.png"'` and `cacheControl: "private, max-age=3600"`; `contentDisposition: "attachment; filename*=UTF-8''caf%C3%A9.pdf"`
  - `expiresIn`: 300, 172800
  - `signingDate`: `2026-12-06T00:00:00.000Z`, `2027-01-01T23:59:59.999Z`
  Plus: without `signingDate`, under `vi.useFakeTimers` with a fixed system time, both sides agree.
- [ ] **Step 2:** Run it; expect failure (module missing).
- [ ] **Step 3:** Implement `presignR2Get`.
- [ ] **Step 4:** Run until every row is green. If any row cannot be made identical, STOP and report which and why (status BLOCKED); do not weaken the assertion or drop the row.
- [ ] **Step 5:** `lib/storage.ts`: in `makeS3Storage`, when `driver === "r2"`, `presignDownload` returns `presignR2Get({...})` from a static import, loading no SDK module; `"s3"` keeps the existing code. Add to `lib/r2-presign.test.ts` or `lib/storage.presign.test.ts` a test that an R2 `presignDownload` call does not import `@aws-sdk/s3-request-presigner` (mock that module with a factory that throws).
- [ ] **Step 6:** Run the gates on the changed files plus `lib/storage.test.ts`, `lib/storage.presign.test.ts`, `lib/attachment-serve.test.ts`, `lib/server-only-boundary.test.ts`. Commit: `perf(storage): R2 download URLs are signed with node:crypto, identical to the SDK's`.
