/**
 * Performance measuring — `npm run perf:measure -- --email <e> --trip <ref> [options]`.
 * For each page it counts the Prisma operations and the server time of a
 * request, against a local dev server only.
 *
 * PREREQUISITES:
 *   - `PERF_HARNESS=1 ALLOW_DEV_LOGIN=true npm run dev` (never `next start`).
 *   - BASE_URL defaults to http://localhost:3000; anything non-local is refused.
 *
 * Options: --email, --trip <ref>, [--day YYYY-MM-DD] [--share <token>]
 * [--attachment <id>] [--photo <attachmentId>] [--user <id>] [--runs 5]
 * [--out <file.json>] [--compare <file.json>]. A page whose flag is missing is
 * skipped. This talks HTTP only; it never touches the database.
 *
 * The query log is global to the dev server process: any other client hitting
 * the same server during a run (an open browser tab, the service worker)
 * pollutes the samples.
 *
 * Exit codes: 0 fine; 1 a page failed or --compare found a worse page; 2 bad
 * arguments or the harness is off.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { assertLocalBaseUrl } from "./layout-audit/config";
import { comparePages, formatComparison, formatTable, summarisePage, type PageResult, type RunSample } from "./perf-measure/report";

type Entry = { key: string; ms: number };
type Target = { name: string; path: string; okStatuses?: number[] };

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    trip: { type: "string" },
    day: { type: "string" },
    share: { type: "string" },
    attachment: { type: "string" },
    photo: { type: "string" },
    user: { type: "string" },
    runs: { type: "string", default: "5" },
    out: { type: "string" },
    compare: { type: "string" },
  },
});

const baseUrl = assertLocalBaseUrl(process.env.BASE_URL ?? "http://localhost:3000").origin;
const runs = Number(values.runs);

function fail(message: string, code = 2): never {
  console.error(message);
  process.exit(code);
}

if (!values.email || !values.trip) fail("--email and --trip are required");
if (!Number.isInteger(runs) || runs < 1) fail("--runs must be a positive integer");

function targets(): { run: Target[]; skipped: string[] } {
  const trip = values.trip && `/trips/${values.trip}`;
  const redirecting = [200, 302];
  const all: (Target & { needs: string | undefined; flag: string })[] = [
    { name: "Trip home", path: `${trip}`, needs: trip, flag: "--trip" },
    { name: "Tomorrow", path: `${trip}/tomorrow`, okStatuses: redirecting, needs: trip, flag: "--trip" },
    { name: "Day", path: `${trip}/day/${values.day}`, needs: values.day, flag: "--day" },
    { name: "Plan", path: `${trip}/plan`, needs: trip, flag: "--trip" },
    { name: "Budget", path: `${trip}/budget`, needs: trip, flag: "--trip" },
    { name: "Calendar", path: `${trip}/calendar`, needs: trip, flag: "--trip" },
    { name: "Summary", path: `${trip}/summary`, needs: trip, flag: "--trip" },
    { name: "Checklists", path: `${trip}/checklists`, needs: trip, flag: "--trip" },
    { name: "Files", path: `${trip}/files`, needs: trip, flag: "--trip" },
    { name: "Journal", path: `${trip}/journal`, needs: trip, flag: "--trip" },
    { name: "Snacks", path: `${trip}/snacks`, needs: trip, flag: "--trip" },
    { name: "Trips", path: "/trips", needs: "x", flag: "" },
    { name: "Share", path: `/share/${values.share}`, needs: values.share, flag: "--share" },
    { name: "Attachment", path: `/api/attachments/${values.attachment}`, okStatuses: redirecting, needs: values.attachment, flag: "--attachment" },
    { name: "Avatar", path: `/api/avatars/${values.user}`, okStatuses: redirecting, needs: values.user, flag: "--user" },
    {
      name: "Share journal photo",
      path: `/share/${values.share}/journal-photo/${values.photo}`,
      okStatuses: redirecting,
      needs: values.share && values.photo,
      flag: "--share and --photo",
    },
  ];
  const run: Target[] = [];
  const skipped: string[] = [];
  for (const t of all) {
    if (t.needs) run.push({ name: t.name, path: t.path, okStatuses: t.okStatuses });
    else skipped.push(`${t.name} (needs ${t.flag})`);
  }
  return { run, skipped };
}

async function drain(cookie: string, fatalOn404 = true): Promise<Entry[] | null> {
  const res = await fetch(`${baseUrl}/api/dev/perf`, { headers: { cookie } });
  if (res.status === 404) {
    if (!fatalOn404) return null;
    fail("The perf harness went away mid-run (/api/dev/perf answered 404); restart the dev server with PERF_HARNESS=1", 1);
  }
  if (!res.ok) fail(`/api/dev/perf answered ${res.status}`);
  const body = (await res.json()) as { entries: Entry[] };
  return body.entries.map(({ key, ms }) => ({ key, ms }));
}

async function signIn(email: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseUrl },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) fail(`dev-login answered ${res.status}; is ALLOW_DEV_LOGIN=true and the email seeded?`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!cookie) fail("dev-login set no cookie");
  return cookie;
}

async function measureOnce(path: string, cookie: string): Promise<RunSample> {
  await drain(cookie);
  const start = performance.now();
  const res = await fetch(`${baseUrl}${path}`, { redirect: "manual", headers: { cookie } });
  await res.arrayBuffer();
  const ms = performance.now() - start;
  const entries = (await drain(cookie))!;
  let quiet = 0;
  while (quiet < 2) {
    await new Promise((r) => setTimeout(r, 50));
    const more = (await drain(cookie))!;
    if (more.length === 0) quiet++;
    else {
      quiet = 0;
      entries.push(...more);
    }
  }
  return { status: res.status, ms, entries };
}

async function main() {
  if ((await drain("", false)) === null) fail("The perf harness is off: start the dev server with PERF_HARNESS=1");

  const { run, skipped } = targets();
  for (const s of skipped) console.log(`skipped ${s}`);

  const results: PageResult[] = [];
  for (const target of run) {
    const cookie = await signIn(values.email as string);
    await measureOnce(target.path, cookie);
    const samples: RunSample[] = [];
    for (let i = 0; i < runs; i++) samples.push(await measureOnce(target.path, cookie));
    results.push(summarisePage(target.name, target.path, samples, { okStatuses: target.okStatuses }));
  }

  console.log(formatTable(results));
  let failed = results.some((r) => !r.ok);

  if (values.out) {
    writeFileSync(values.out, JSON.stringify({ at: new Date().toISOString(), baseUrl, results }, null, 2));
  }
  if (values.compare) {
    const before = (JSON.parse(readFileSync(values.compare, "utf8")) as { results: PageResult[] }).results;
    const rows = comparePages(before, results);
    console.log("\n" + formatComparison(rows));
    if (rows.some((r) => r.worse)) failed = true;
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => fail(String(err), 1));
