/**
 * First-load JavaScript per main route — `npm run perf:js [-- --stats <path>] [--out <file.json>] [--compare <file.json>]`.
 * Reads the stats file `next build` writes (default .next/diagnostics/route-bundle-stats.json).
 * The file lists chunk paths without sizes, so each chunk is stat'ed under the project root
 * (the folder that holds `.next`). Sizes are uncompressed. Exit codes: 0 fine; 1 --compare found a
 * route that grew by more than 1%; 2 bad arguments, an unreadable stats file, a missing chunk or a
 * malformed baseline.
 */

import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compare, kb, summarise, type Summary } from "./js-bytes/report";

const ROUTES: [string, string][] = [
  ["Trip home", "/trips/[tripId]"],
  ["Day", "/trips/[tripId]/day"],
  ["Plan", "/trips/[tripId]/plan"],
  ["Calendar", "/trips/[tripId]/calendar"],
  ["Trips", "/trips"],
  ["Share", "/share/[token]"],
];

const { values } = parseArgs({
  options: {
    stats: { type: "string", default: ".next/diagnostics/route-bundle-stats.json" },
    out: { type: "string" },
    compare: { type: "string" },
  },
});

function fail(message: string, code = 2): never {
  console.error(message);
  process.exit(code);
}

const statsPath = resolve(values.stats!);
const projectRoot = dirname(dirname(dirname(statsPath)));

let summary: Summary;
try {
  summary = summarise(
    JSON.parse(readFileSync(statsPath, "utf8")),
    ROUTES.map(([, route]) => route),
    (path) => {
      try {
        return statSync(resolve(projectRoot, path)).size;
      } catch {
        fail(`Chunk ${path} is missing under ${projectRoot}. Run \`next build\` first.`);
      }
    },
  );
} catch (error) {
  fail(`Could not read ${statsPath}: ${error instanceof Error ? error.message : error}`);
}

const nameOf = new Map(ROUTES.map(([name, route]) => [route, name]));

for (const r of summary.routes) {
  console.log(`${nameOf.get(r.route)!.padEnd(10)} ${kb(r.bytes).padStart(10)}  ${String(r.chunks).padStart(3)} chunks  ${r.route}`);
}
console.log(`${"Shell".padEnd(10)} ${kb(summary.shellBytes).padStart(10)}  (chunks common to the signed-in routes)`);

if (values.out) {
  writeFileSync(values.out, `${JSON.stringify({ at: new Date().toISOString(), ...summary }, null, 2)}\n`);
  console.log(`Wrote ${values.out}`);
}

if (values.compare) {
  let before: { routes: { route: string; bytes: number }[]; shellBytes?: number };
  try {
    before = JSON.parse(readFileSync(values.compare, "utf8"));
  } catch (error) {
    fail(`Could not read ${values.compare}: ${error instanceof Error ? error.message : error}`);
  }
  const wellFormed =
    typeof before === "object" &&
    before !== null &&
    Array.isArray(before.routes) &&
    before.routes.every((r) => typeof r?.route === "string" && typeof r.bytes === "number");
  if (!wellFormed) fail(`${values.compare} is not a perf:js baseline: expected { routes: [{ route, bytes }] } as written by --out.`);
  const rows = compare(before.routes, summary.routes);
  console.log("\nBefore -> after");
  for (const r of rows) {
    if (r.before === null) {
      console.log(`${nameOf.get(r.route)!.padEnd(10)} ${"(new)".padStart(10)} -> ${kb(r.after).padStart(10)}  not in the baseline`);
      continue;
    }
    const delta = r.after - r.before;
    console.log(`${nameOf.get(r.route)!.padEnd(10)} ${kb(r.before).padStart(10)} -> ${kb(r.after).padStart(10)}  ${delta >= 0 ? "+" : "-"}${kb(Math.abs(delta))}${r.grew ? "  GREW" : ""}`);
  }
  if (typeof before.shellBytes === "number") {
    console.log(`${"Shell".padEnd(10)} ${kb(before.shellBytes).padStart(10)} -> ${kb(summary.shellBytes).padStart(10)}`);
  }
  if (rows.some((r) => r.grew)) process.exit(1);
}
