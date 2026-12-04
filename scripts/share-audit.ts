/**
 * Share page design audit — `npm run audit:share`. Walks the seven trip
 * moments × five Share link audiences × devices (scripts/share-audit/matrix.ts)
 * over the two local audit Trips, moving the local dev server's clock (and
 * the browser's) to each moment, growing the fake Journal on the photos Trip
 * to that day, and photographing `/share/<token>` (and `/journey`) with the
 * layout-audit harness's slicing and automatic checks. Spec:
 * docs/specs/2026-12-03-share-design-audit.md.
 *
 * RUN
 *   1. `npx tsx --conditions=react-server scripts/share-audit/setup.ts --dir audit`
 *      (Task 5) has written audit/manifest.json.
 *   2. `npm run dev:audit` (port 3000, the port the Google Maps key allows),
 *      with DATABASE_URL and DIRECT_URL pointed at localhost.
 *   3. The same two env vars, then `npm run audit:share` (under
 *      `caffeinate -i`: an idle Mac stretches the run to hours).
 *
 * MAPS
 *   Every browser context (the shots and the resize crawl) answers each
 *   Google Static Maps picture request with a flat stand-in picture of the
 *   size in the URL, so a run never spends the production key's daily
 *   allowance. The run prints how many such requests were stubbed and how
 *   many reached the network (it must be 0). SHARE_AUDIT_REAL_MAPS=1 turns
 *   the stand-in off and lets Google answer.
 *
 * ENV
 *   BASE_URL                default http://localhost:3000
 *   SHARE_AUDIT_OUT         default /tmp/share-audit/<timestamp>
 *   SHARE_AUDIT_ONLY        substring filter on shot ids (commas separate
 *                           alternatives), e.g. "photos.family"
 *   SHARE_AUDIT_CLOCK_FILE  default audit/clock — the file dev:audit reads
 *   SHARE_AUDIT_REAL_MAPS   1 = let Google serve the map pictures (default: stand-in)
 *
 * REFUSES a non-local BASE_URL, an out dir inside the repo, a non-local
 * DATABASE_URL, a non-local STORAGE_DRIVER, and a server that is not
 * `next dev` (checked on the first page load, before any write). The clock
 * file is always cleared at the end, on failure and on Ctrl-C too.
 *
 * Writes <out>/run.json (RunFile in matrix.ts) and the shots under
 * <out>/shots/. A shot that fails is a gap; the run exits 1 if any exists.
 */

import * as fs from "node:fs";
import * as path from "node:path";

import type { Browser, BrowserContext, BrowserContextOptions, Page, Request } from "playwright";

import { addDays } from "../lib/dates";
import { instantToZonedDateISO } from "../lib/tz";
import { gotoSettled, resolvePlaywright } from "./lib/audit-browser";
import { captureSlices } from "./layout-audit/capture";
import { classify } from "./layout-audit/checks";
import { COLLECTOR_SCRIPT, type RawCollect } from "./layout-audit/collector";
import { assertLocalBaseUrl, assertOutsideRepo, type DeviceProfile, type Engine } from "./layout-audit/config";
import { crawlRoute } from "./layout-audit/resize";
import { assertNextDev, matchesOnly, NEXT_DEV_OVERLAY_SELECTOR } from "./layout-audit/run";
import { assertLocalDb } from "./preview-trip";
import { clearClock, writeClock } from "./share-audit/clock-file";
import { isMapPictureRequest, mapPictureSize, mapStubPng } from "./share-audit/map-stub";
import { assertLocalStorage, setJournalUpTo } from "./share-audit/journal-store";
import { buildMatrix, deviceFor, MOMENT_IDS, runShots, type RunFile, type Shot, type ShotResult } from "./share-audit/matrix";
import type { AuditManifest } from "./share-audit/setup";
import { AUDIENCES } from "./share-audit/audiences";

const NAV_TIMEOUT_MS = 30_000;
const CLOCK_SETTLE_MS = 400;
const PILL_RETRY_MS = 1_000;
const IMAGES_STEP_TIMEOUT_MS = 2_000;
const SCROLL_SETTLE_MS = 120;
const PHONE_DPR = 2;

const HIDE_DEV_CHROME_JS = `(() => { const s = document.createElement("style"); s.textContent = "${NEXT_DEV_OVERLAY_SELECTOR} { display: none !important; }"; document.head.appendChild(s); })()`;
const PILL_JS = `(() => { const el = document.querySelector('[data-slot="share-hero"] [class*="pill"]'); return el ? el.textContent.trim() : null; })()`;
// Lazy images in a folded section or past the right end of the polaroid strip
// never load, and never show, so only ones inside the viewport count.
const IMAGES_PENDING_JS = `(() => Array.from(document.images).filter((i) => {
  const r = i.getBoundingClientRect();
  return !i.complete && r.width > 0 && r.left < innerWidth && r.right > 0 && r.top < innerHeight && r.bottom > 0;
}).length)()`;
const IMAGES_DONE_JS = `${IMAGES_PENDING_JS} === 0`;
const scrollToJs = (y: number) => `(() => window.scrollTo({ top: ${Math.round(y)}, left: 0, behavior: "instant" }))()`;

const mapPictures = { stubbed: 0, leaked: 0 };

async function newAuditContext(browser: Browser, options: BrowserContextOptions, realMaps: boolean): Promise<BrowserContext> {
  const context = await browser.newContext(options);
  if (realMaps) return context;
  const stubbed = new WeakSet<Request>();
  await context.route(
    (url) => isMapPictureRequest(url.href),
    async (route) => {
      stubbed.add(route.request());
      mapPictures.stubbed++;
      const { width, height } = mapPictureSize(route.request().url());
      await route.fulfill({ contentType: "image/png", body: await mapStubPng(width, height) });
    },
  );
  const leak = (request: Request) => {
    if (isMapPictureRequest(request.url()) && !stubbed.has(request)) mapPictures.leaked++;
  };
  context.on("requestfinished", leak);
  context.on("requestfailed", leak);
  return context;
}

function defaultOutDir(now: Date): string {
  return `/tmp/share-audit/${now.toISOString().replace(/:/g, "-")}`;
}

function contextOptions(profile: DeviceProfile, theme: Shot["theme"]): BrowserContextOptions {
  const options: BrowserContextOptions = {
    viewport: { width: profile.width, height: profile.height },
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    deviceScaleFactor: profile.kind === "phone" ? PHONE_DPR : profile.deviceScaleFactor,
    colorScheme: theme,
  };
  if (profile.userAgent) options.userAgent = profile.userAgent;
  return options;
}

async function load(page: Page, url: string): Promise<void> {
  try {
    await gotoSettled(page, url, NAV_TIMEOUT_MS);
  } catch {
    // `next dev` compiles a route on its first hit, which can outlast the timeout.
    await gotoSettled(page, url, NAV_TIMEOUT_MS);
  }
  await page.evaluate(HIDE_DEV_CHROME_JS);
}

async function scrollPass(page: Page, height: number): Promise<string | undefined> {
  let pending = 0;
  let steps = 0;
  for (let y = 0, guard = 0; guard < 200; guard++) {
    await page.evaluate(scrollToJs(y));
    await page.waitForTimeout(SCROLL_SETTLE_MS);
    const loaded = await page.waitForFunction(IMAGES_DONE_JS, undefined, { timeout: IMAGES_STEP_TIMEOUT_MS, polling: 100 }).then(
      () => true,
      () => false,
    );
    if (!loaded) {
      pending += await page.evaluate<number>(IMAGES_PENDING_JS);
      steps++;
    }
    y += height;
    if (y >= (await page.evaluate<number>("document.documentElement.scrollHeight"))) break;
  }
  await page.evaluate(scrollToJs(0));
  await page.waitForTimeout(SCROLL_SETTLE_MS);
  return steps > 0 ? `${pending} image(s) still loading after ${IMAGES_STEP_TIMEOUT_MS}ms at ${steps} scroll step(s)` : undefined;
}

async function main(): Promise<void> {
  const baseUrl = assertLocalBaseUrl(process.env.BASE_URL ?? "http://localhost:3000").origin;
  const outDir = path.resolve(process.env.SHARE_AUDIT_OUT ?? defaultOutDir(new Date()));
  assertOutsideRepo(outDir, process.cwd());
  assertLocalDb(process.env.DATABASE_URL);
  assertLocalStorage();
  const clockFile = process.env.SHARE_AUDIT_CLOCK_FILE ?? "audit/clock";
  const only = process.env.SHARE_AUDIT_ONLY?.trim() || undefined;
  const realMaps = process.env.SHARE_AUDIT_REAL_MAPS === "1";

  const manifest = JSON.parse(fs.readFileSync(path.resolve("audit", "manifest.json"), "utf8")) as AuditManifest;
  const moments = new Map(manifest.moments.map((m) => [m.id, { ...m, at: new Date(m.at) }]));
  const linkOf = (trip: Shot["trip"], audience: Shot["audience"]) =>
    manifest.trips.find((t) => t.key === trip)!.links.find((l) => l.audience === audience)!;

  const shots = buildMatrix().filter((s) => matchesOnly(s.id, only));
  const resizeAudiences = AUDIENCES.filter((a) => matchesOnly(`resize/photos.${a.id}.stop`, only));
  if (shots.length === 0 && resizeAudiences.length === 0) throw new Error(`SHARE_AUDIT_ONLY="${only}" matches nothing`);

  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.dirname(path.resolve(clockFile)), { recursive: true });
  console.log(realMaps ? "maps: REAL Google Static Maps pictures (SHARE_AUDIT_REAL_MAPS=1)" : "maps: stand-in picture; no Static Maps request goes to Google");
  console.log(`share audit: ${baseUrl} → ${outDir}; ${shots.length} shot(s)${only ? ` matching "${only}"` : ""}`);

  const onSigint = () => {
    void clearClock(clockFile).finally(() => process.exit(130));
  };
  process.once("SIGINT", onSigint);

  const { db } = await import("../lib/db");
  const launchers = resolvePlaywright();
  const browsers = new Map<Engine, Promise<Browser>>();
  const launch = (engine: Engine) => {
    const running = browsers.get(engine) ?? launchers[engine].launch();
    browsers.set(engine, running);
    return running;
  };

  const t0 = Date.now();
  const run: RunFile = { shots: [], gaps: [], resize: [], moments: [] };
  try {
    const firstContext = await newAuditContext(await launch("chromium"), {}, realMaps);
    const first = await firstContext.newPage();
    await first.goto(`${baseUrl}${(shots[0] ? linkOf(shots[0].trip, shots[0].audience) : linkOf("photos", resizeAudiences[0].id)).path}`, {
      waitUntil: "load",
      timeout: NAV_TIMEOUT_MS,
    });
    const isDev = await first.waitForSelector(NEXT_DEV_OVERLAY_SELECTOR, { state: "attached", timeout: 5_000 }).then(
      () => true,
      () => false,
    );
    await firstContext.close();
    assertNextDev(baseUrl, isDev);

    const photosTrip = await db.trip.findUniqueOrThrow({
      where: { id: manifest.journal.tripId },
      select: { homeTimezone: true, startDate: true },
    });

    let previousPill: string | null = null;
    for (const momentId of MOMENT_IDS) {
      let mine = shots.filter((s) => s.moment === momentId);
      let resizeHere = momentId === "stop" ? resizeAudiences : [];
      if (mine.length === 0 && resizeHere.length === 0) continue;
      const moment = moments.get(momentId)!;
      const at = moment.at;
      const upTo = momentId === "before" ? addDays(photosTrip.startDate!, -1) : instantToZonedDateISO(at, photosTrip.homeTimezone ?? "UTC");
      const record: RunFile["moments"][number] = { id: momentId, label: moment.label, at: at.toISOString(), why: moment.why, upTo, journalEntries: null, pill: null };
      run.moments.push(record);

      await writeClock(clockFile, at);
      await new Promise((r) => setTimeout(r, CLOCK_SETTLE_MS));
      try {
        record.journalEntries = await setJournalUpTo({ db, ...manifest.journal, upTo });
      } catch (err) {
        const error = `journal: ${err instanceof Error ? err.message : String(err)}`;
        for (const s of mine.filter((s) => s.trip === "photos")) run.gaps.push({ id: s.id, error });
        for (const a of resizeHere) run.gaps.push({ id: `resize/photos.${a.id}.stop`, error });
        console.log(`[${momentId}] ERROR ${error}; capturing the real Trip only`);
        mine = mine.filter((s) => s.trip === "real");
        resizeHere = [];
      }
      console.log(`[${momentId}] clock ${at.toISOString()}, Journal up to ${upTo}: ${record.journalEntries ?? "–"} entries`);

      let pillChecked = false;
      const shoot = async (shot: Shot): Promise<ShotResult> => {
        const started = Date.now();
        const profile = deviceFor(shot.device);
        const context = await newAuditContext(await launch(profile.engine), contextOptions(profile, shot.theme), realMaps);
        try {
          const page = await context.newPage();
          await page.clock.install({ time: at });
          const link = linkOf(shot.trip, shot.audience);
          const url = `${baseUrl}${shot.page === "journey" ? link.journeyPath : link.path}`;
          await load(page, url);
          let pill = await page.evaluate<string | null>(PILL_JS);
          if (shot.page === "share" && !pillChecked) {
            if (pill !== null && pill === previousPill) {
              await page.waitForTimeout(PILL_RETRY_MS);
              await load(page, url);
              pill = await page.evaluate<string | null>(PILL_JS);
            }
            pillChecked = true;
            record.pill = pill;
          }

          const note = await scrollPass(page, profile.height);

          const dir = path.join(outDir, "shots", shot.trip, shot.audience, shot.moment);
          const baseName = `${shot.device}-${shot.theme}${shot.page === "journey" ? "-journey" : ""}`;
          const files = await captureSlices(page, {
            dir,
            baseName,
            width: profile.width,
            height: profile.height,
            deviceScaleFactor: profile.kind === "phone" ? PHONE_DPR : profile.deviceScaleFactor,
          });
          const findings = classify(await page.evaluate<RawCollect>(COLLECTOR_SCRIPT), shot.id);
          const rel = files.map((f) => path.relative(outDir, f));
          const result: ShotResult = { files: rel, fold: rel.find((f) => f.endsWith("-fold.png"))!, pill, findings };
          if (note) result.note = note;
          console.log(`  ${shot.id} — pill "${pill ?? "–"}", ${files.length} file(s), ${findings.length} finding(s)${note ? `; ${note}` : ""} (${Date.now() - started}ms)`);
          return result;
        } finally {
          await context.close().catch(() => {});
        }
      };

      const done = await runShots(mine, shoot);
      run.shots.push(...done.shots);
      run.gaps.push(...done.gaps);
      for (const g of done.gaps) console.log(`  ${g.id} — ERROR ${g.error}`);
      if (pillChecked) {
        if (record.pill === null) record.note = "the trip card's pill could not be read";
        else if (record.pill === previousPill) record.note = `the pill is unchanged from the previous moment ("${record.pill}"): the server may not have taken the clock`;
        if (record.note) console.log(`  WARNING [${momentId}] ${record.note}`);
        previousPill = record.pill;
      }

      for (const a of resizeHere) {
        const link = linkOf("photos", a.id);
        const context = await newAuditContext(await launch("chromium"), { viewport: { width: 2560, height: 900 } }, realMaps);
        try {
          const page = await context.newPage();
          await page.clock.install({ time: at });
          const result = await crawlRoute(page, `${baseUrl}${link.path}`, {
            outDir,
            label: `photos.${a.id}.stop`,
            route: link.path,
            afterLoad: async (p) => {
              await p.evaluate(HIDE_DEV_CHROME_JS);
            },
          });
          for (const f of [...result.findings, ...result.notRecovered]) if (f.shot) f.shot = path.relative(outDir, f.shot);
          run.resize.push(result);
          if (result.error) run.gaps.push({ id: result.id, error: result.error });
          console.log(`  ${result.id} — ${result.error ? `ERROR ${result.error}` : `${result.findings.length} finding(s), ${result.notRecovered.length} not recovered`}`);
        } finally {
          await context.close().catch(() => {});
        }
      }
    }
  } finally {
    const cleanups: [string, () => Promise<unknown>][] = [
      ["clear the clock file", () => clearClock(clockFile)],
      ["write run.json", async () => fs.writeFileSync(path.join(outDir, "run.json"), JSON.stringify(run, null, 2) + "\n")],
      ["close the browsers", async () => {
        for (const b of browsers.values()) await (await b.catch(() => undefined))?.close().catch(() => {});
      }],
      ["disconnect the database", () => db.$disconnect()],
    ];
    for (const [what, step] of cleanups) {
      await step().catch((err) => {
        console.error(`could not ${what}: ${err instanceof Error ? err.message : String(err)}`);
        process.exitCode = 1;
      });
    }
    process.off("SIGINT", onSigint);
  }

  if (!realMaps) {
    console.log(`map pictures: ${mapPictures.stubbed} stubbed, ${mapPictures.leaked} reached Google`);
    if (mapPictures.leaked > 0) process.exitCode = 1;
  }
  const pills = run.moments.map((m) => `${m.id}: ${m.pill ?? "–"}`).join("; ");
  console.log(`\npills: ${pills}`);
  console.log(`${run.shots.length} shot(s), ${run.gaps.length} gap(s), ${run.resize.length} resize crawl(s) in ${Math.round((Date.now() - t0) / 1000)}s → ${path.join(outDir, "run.json")}`);
  if (run.gaps.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
