/**
 * Prefetch audit — `npm run audit:prefetch -- --trip <ref> [--day YYYY-MM-DD]`.
 * Loads pages of a local production build in a browser, with no interaction,
 * and counts the server requests each page fires by itself (link prefetches,
 * preloads, route handlers, actions), by kind and route. The number to judge
 * a change that turns unneeded prefetching off: run it before with
 * `--out before.json`, after with `--compare before.json`.
 *
 * Prefetch does nothing in `next dev`, so this must be a production build.
 *
 * RUN IT (from the repo root; LOCAL Postgres with the demo seed loaded,
 * `npm run db:seed:demo`; Playwright + Chromium as in nav-audit's header):
 *
 *   export DATABASE_URL=postgresql://<user>:<pw>@localhost:5432/<local db>
 *   export AUTH_SECRET=prefetch-audit-secret
 *   LOCAL="DATABASE_URL=$DATABASE_URL DIRECT_URL=$DATABASE_URL AUTH_SECRET=$AUTH_SECRET \
 *     ALLOW_DEV_LOGIN=true STORAGE_DRIVER=local APP_URL=http://localhost:3100 \
 *     GOOGLE_MAPS_SERVER_KEY= NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY= \
 *     NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID= ANTHROPIC_API_KEY= NOMINATIM_CONTACT= \
 *     __NEXT_PROCESSED_ENV=true"
 *   env $LOCAL npx next build
 *   env $LOCAL npx next start -p 3100          # in a second terminal, left running
 *   npm run audit:prefetch -- --trip <slug-or-id> --day 2026-03-04 --out /tmp/prefetch-before.json
 *   npm run audit:prefetch -- --trip <slug-or-id> --day 2026-03-04 --compare /tmp/prefetch-before.json
 *
 * (__NEXT_PROCESSED_ENV=true stops Next applying any .env* file, so
 * .env.production.local can never point the build or server at a real
 * database. The audit must see the same DATABASE_URL and AUTH_SECRET.)
 *
 * Options: --trip <ref> (required; the trip's slug or id), --day (default
 * today; pass a day inside the trip's dates),
 * --out <file.json>, --compare <file.json>. BASE_URL defaults to
 * http://localhost:3100; anything non-local is refused.
 * --taps also times four taps to a Day page (5 fresh contexts each; median ms
 * to the URL and to the target day's body in view; under `taps` in --out;
 * never in the totals or the --compare exit code). --shots <dir> (with
 * --taps) saves PNGs ~120 ms after the click and once the day shows, for the
 * first Calendar and desktop runs.
 *
 * LOCAL ONLY, BY CONSTRUCTION: this script never imports scripts/load-env.ts
 * (the one that prefers .env.production.local) and tsx reads no .env file, so
 * DATABASE_URL is only what is on the command line. Before any connection or
 * browser launch it refuses a BASE_URL that is not localhost/127.0.0.1 and a
 * DATABASE_URL whose host is not localhost/127.0.0.1 or that carries a host=
 * parameter. It writes one AuthSession row (removed at the end, always).
 *
 * Each scenario runs in a fresh browser context with service workers blocked
 * (the offline warmer never runs): goto, network idle, then 3 s of quiet.
 * Paid hosts are aborted. Exit code 0 fine; 1 a page failed to load signed in,
 * a --taps scenario succeeded in none of its runs, or --compare found a
 * scenario with more non-asset requests; 2 bad arguments.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import type { Browser, BrowserContext } from "playwright";
import { resolvePlaywright } from "./lib/audit-browser";
import { assertLocalBaseUrl, PAID_HOST_PATTERN } from "./layout-audit/config";
import { classify, summarise, type RequestKind } from "./prefetch-audit/classify";
import { formatTaps, summariseTaps, type TapResult, type TapRun } from "./prefetch-audit/taps";
import { runTap, type TapScenario } from "./prefetch-audit/tap-run";

const SESSION_COOKIE = "__Secure-better-auth.session_token";
const DAY_MS = 86_400_000;
const QUIET_MS = 3_000;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const AUDIT_EMAIL = "you@example.com";
const TAP_RUNS = 5;

type Row = { kind: RequestKind; route: string; count: number };
type Scenario = { name: string; viewport: { width: number; height: number }; path: string };
type ScenarioResult = { name: string; viewport: string; path: string; nonAsset: number; rows: Row[] };

const { values } = parseArgs({
  options: {
    trip: { type: "string" },
    day: { type: "string" },
    out: { type: "string" },
    compare: { type: "string" },
    taps: { type: "boolean" },
    shots: { type: "string" },
  },
});

function fail(message: string, code = 2): never {
  console.error(message);
  process.exit(code);
}

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function preflight(): { baseUrl: URL; dbUrl: string; secret: string; trip: string; day: string } {
  if (!values.trip) fail("prefetch-audit: --trip <slug-or-id> is required");
  const day = values.day ?? localToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail("prefetch-audit: --day must be YYYY-MM-DD");
  if (values.shots && !values.taps) fail("prefetch-audit: --shots needs --taps");
  const baseUrl = assertLocalBaseUrl(process.env.BASE_URL ?? "http://localhost:3100");
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) fail("prefetch-audit: DATABASE_URL must be set and point at localhost; it writes a session row.");
  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    return fail("prefetch-audit: DATABASE_URL is not a URL");
  }
  if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || parsed.searchParams.has("host")) {
    fail("prefetch-audit: DATABASE_URL must point at localhost and carry no host= parameter; it writes a session row.");
  }
  const secret = process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) fail("prefetch-audit: set AUTH_SECRET to the same value `next start` runs with.");
  return { baseUrl, dbUrl, secret, trip: values.trip, day };
}

function scenarios(trip: string, day: string): Scenario[] {
  const home = `/trips/${trip}`;
  return [
    { name: "Trip home", viewport: PHONE, path: home },
    { name: "Day (today)", viewport: PHONE, path: `${home}/day/${day}` },
    { name: "Plan", viewport: PHONE, path: `${home}/plan` },
    { name: "Calendar", viewport: PHONE, path: `${home}/calendar` },
    { name: "Trips", viewport: PHONE, path: "/trips" },
    { name: "Day at 1280x800", viewport: DESKTOP, path: `${home}/day/${day}` },
  ];
}

async function runScenario(context: BrowserContext, baseUrl: URL, s: Scenario): Promise<ScenarioResult> {
  const page = await context.newPage();
  const pending: Promise<Parameters<typeof classify>[0] | null>[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== baseUrl.origin) return;
    pending.push(
      r.allHeaders().then(
        (headers) => ({ method: r.method(), url: r.url(), headers, resourceType: r.resourceType() }),
        () => null,
      ),
    );
  });
  await page.goto(new URL(s.path, baseUrl).href, { waitUntil: "load", timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(QUIET_MS);
  const landed = new URL(page.url()).pathname;
  if (landed === "/" || landed.startsWith("/sign-in")) {
    throw new Error(`${s.name}: ${s.path} landed on ${landed}; the minted session was not accepted (is AUTH_SECRET the one next start runs with, and the server on the same local database?)`);
  }
  const reqs = (await Promise.all(pending)).filter((r): r is NonNullable<typeof r> => r !== null).map(classify);
  await page.close();
  const rows = summarise(reqs);
  return {
    name: s.name,
    viewport: `${s.viewport.width}x${s.viewport.height}`,
    path: s.path,
    nonAsset: rows.filter((r) => r.kind !== "asset").reduce((n, r) => n + r.count, 0),
    rows,
  };
}

function formatScenario(r: ScenarioResult): string {
  const lines = [`${r.name}  (${r.viewport}, ${r.path})`];
  const kindWidth = Math.max(4, ...r.rows.map((x) => x.kind.length));
  const routeWidth = Math.max(5, ...r.rows.map((x) => x.route.length));
  lines.push(`  ${"kind".padEnd(kindWidth)}  ${"route".padEnd(routeWidth)}  count`);
  for (const x of r.rows) lines.push(`  ${x.kind.padEnd(kindWidth)}  ${x.route.padEnd(routeWidth)}  ${x.count}`);
  lines.push(`  non-asset requests: ${r.nonAsset}`);
  return lines.join("\n");
}

function compareScenarios(before: ScenarioResult[], after: ScenarioResult[]): { text: string; worse: boolean } {
  const lines = ["Comparison (non-asset requests, before -> after)"];
  let worse = false;
  for (const a of after) {
    const b = before.find((x) => x.name === a.name && x.viewport === a.viewport);
    if (!b) {
      lines.push(`${a.name}: no baseline`);
      continue;
    }
    const delta = a.nonAsset - b.nonAsset;
    if (delta > 0) worse = true;
    lines.push(`${a.name}: ${b.nonAsset} -> ${a.nonAsset} (${delta > 0 ? "+" : ""}${delta})${delta > 0 ? "  WORSE" : ""}`);
    const key = (x: Row) => `${x.kind}  ${x.route}`;
    const beforeCounts = new Map(b.rows.map((x) => [key(x), x.count]));
    const afterCounts = new Map(a.rows.map((x) => [key(x), x.count]));
    for (const k of new Set([...beforeCounts.keys(), ...afterCounts.keys()])) {
      const was = beforeCounts.get(k) ?? 0;
      const now = afterCounts.get(k) ?? 0;
      if (was !== now) lines.push(`    ${k}: ${was} -> ${now}`);
    }
  }
  for (const b of before) {
    if (!after.some((a) => a.name === b.name && a.viewport === b.viewport)) lines.push(`${b.name}: in the baseline but not run now`);
  }
  return { text: lines.join("\n"), worse };
}

function tapScenarios(trip: string, day: string): TapScenario[] {
  const home = `/trips/${trip}`;
  return [
    { name: "Calendar -> a day", viewport: PHONE, path: `${home}/calendar`, pick: "calendar", shots: true },
    { name: "Plan Open day", viewport: PHONE, path: `${home}/plan`, pick: "plan", shots: false },
    { name: "Day next-day chip", viewport: PHONE, path: `${home}/day/${day}`, pick: "strip", shots: false },
    { name: "Day next arrow 1280x800", viewport: DESKTOP, path: `${home}/day/${day}`, pick: "arrow", shots: true },
  ];
}

async function signIn(context: BrowserContext, baseUrl: URL, cookieValue: string): Promise<void> {
  await context.route(PAID_HOST_PATTERN, (r) => r.abort());
  await context.addCookies([
    {
      name: SESSION_COOKIE,
      value: cookieValue,
      domain: baseUrl.hostname,
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
      expires: Math.floor((Date.now() + DAY_MS) / 1000),
    },
  ]);
}

async function runTaps(browser: Browser, baseUrl: URL, cookieValue: string, trip: string, day: string, shotsDir: string | null): Promise<TapResult[]> {
  const results: TapResult[] = [];
  for (const s of tapScenarios(trip, day)) {
    const runs: TapRun[] = [];
    const failures: string[] = [];
    for (let n = 0; n < TAP_RUNS; n++) {
      const context = await browser.newContext({ viewport: s.viewport, serviceWorkers: "block" });
      try {
        await signIn(context, baseUrl, cookieValue);
        runs.push(await runTap(context, baseUrl, s, day, n === 0 && s.shots ? shotsDir : null));
      } catch (e) {
        const message = e instanceof Error ? e.message.split("\n")[0] : String(e);
        failures.push(message);
        console.error(`FAIL  tap ${s.name} run ${n + 1}: ${message}`);
      } finally {
        await context.close();
      }
    }
    results.push(summariseTaps(s.name, `${s.viewport.width}x${s.viewport.height}`, runs, failures));
  }
  return results;
}

async function main(): Promise<number> {
  const { baseUrl, dbUrl, secret, trip, day } = preflight();
  let baseline: { trip?: string; day?: string; scenarios: ScenarioResult[] } | undefined;
  if (values.compare) baseline = JSON.parse(readFileSync(values.compare, "utf8")) as { trip?: string; day?: string; scenarios: ScenarioResult[] };

  const pool = new Pool({ connectionString: dbUrl });
  const token = randomBytes(24).toString("base64url");
  let inserted = false;
  let browser: Awaited<ReturnType<ReturnType<typeof resolvePlaywright>["chromium"]["launch"]>> | undefined;
  const results: ScenarioResult[] = [];
  let taps: TapResult[] | undefined;
  let failed = false;

  try {
    const user = await pool.query<{ id: string }>('select id from "User" where email = $1', [AUDIT_EMAIL]);
    if (!user.rows[0]) throw new Error(`prefetch-audit: ${AUDIT_EMAIL} not found; run npm run db:seed:demo`);
    await pool.query('insert into "AuthSession"(id, "expiresAt", token, "createdAt", "updatedAt", "userId") values ($1, $2, $3, now(), now(), $4)', [
      `audit${randomBytes(6).toString("hex")}`,
      new Date(Date.now() + DAY_MS),
      token,
      user.rows[0].id,
    ]);
    inserted = true;
    const signature = createHmac("sha256", secret).update(token).digest("base64");
    const cookieValue = encodeURIComponent(`${token}.${signature}`);

    browser = await resolvePlaywright().chromium.launch();
    for (const s of scenarios(trip, day)) {
      const context = await browser.newContext({ viewport: s.viewport, serviceWorkers: "block" });
      try {
        await signIn(context, baseUrl, cookieValue);
        const result = await runScenario(context, baseUrl, s);
        results.push(result);
        console.log(formatScenario(result) + "\n");
      } catch (e) {
        failed = true;
        console.error(`FAIL  ${s.name}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}\n`);
      } finally {
        await context.close();
      }
    }
    if (values.taps) {
      if (values.shots) mkdirSync(values.shots, { recursive: true });
      taps = await runTaps(browser, baseUrl, cookieValue, trip, day, values.shots ?? null);
      if (taps.some((t) => t.runs.length === 0)) failed = true;
    }
  } finally {
    await browser?.close().catch(() => {});
    if (inserted) await pool.query('delete from "AuthSession" where token = $1', [token]).catch((e) => console.error(`could not delete the audit AuthSession row: ${e}`));
    await pool.end().catch(() => {});
  }

  console.log("Totals (non-asset requests)");
  for (const r of results) console.log(`  ${r.name.padEnd(18)} ${r.nonAsset}`);
  if (taps) console.log("\n" + formatTaps(taps));

  if (values.out) writeFileSync(values.out, JSON.stringify({ at: new Date().toISOString(), baseUrl: baseUrl.origin, trip, day, scenarios: results, ...(taps ? { taps } : {}) }, null, 2));
  if (baseline) {
    if (baseline.trip !== trip || baseline.day !== day) {
      console.warn(`\nWARNING: the baseline ran with --trip ${baseline.trip} --day ${baseline.day}; this run used --trip ${trip} --day ${day}. The counts may not be comparable.`);
    }
    const cmp = compareScenarios(baseline.scenarios, results);
    console.log("\n" + cmp.text);
    if (cmp.worse) failed = true;
  }
  return failed ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => fail(String(err), 1),
);
