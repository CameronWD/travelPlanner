import { join } from "node:path";
import type { BrowserContext, Page } from "playwright";
import { DAY_HREF, nextDateAfter, otherDate, type TapRun } from "./taps";

export type TapPick = "calendar" | "plan" | "strip" | "arrow";
export type TapScenario = { name: string; viewport: { width: number; height: number }; path: string; pick: TapPick; shots: boolean };
type TapCandidate = { i: number; date: string; path: string };
type TapState = { tapAt: number | null; urlAt: number | null; contentAt: number | null };

const SETTLE_MS = 1_000;
const SHOT_AT_MS = 120;
const TIMEOUT_MS = 30_000;

// The in-page code is plain JS strings: tsx compiles this file with esbuild,
// which wraps named inner functions in a module-local `__name(...)` that a
// function passed to page.evaluate() would call in the page and throw on.
const CANDIDATES_JS = `(function (args) {
  var re = new RegExp(args.pattern);
  var out = [];
  document.querySelectorAll("a[href]").forEach(function (a, i) {
    var path = new URL(a.href, location.href).pathname;
    var m = re.exec(path);
    if (!m) return;
    var r = a.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || !a.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    if (a.closest('[aria-hidden="true"], [inert]')) return;
    if (args.pick === "calendar" && a.closest("nav")) return;
    if (args.pick === "plan" && !/Open day/.test(a.textContent || "")) return;
    if (args.pick === "strip" && !a.closest("[data-day-strip]")) return;
    if (args.pick === "arrow" && (a.getAttribute("aria-label") || "").indexOf("Next day") !== 0) return;
    a.setAttribute("data-tap-candidate", String(i));
    out.push({ i: i, date: m[1], path: path });
  });
  return out;
})`;

// The clock runs in the page: the click's own timeStamp, then the first
// animation frame where each condition holds, so no round trip is counted.
const ARM_JS = `(function (args) {
  var state = { tapAt: null, urlAt: null, contentAt: null };
  window.__tap = state;
  window.addEventListener("click", function (e) { if (state.tapAt === null) state.tapAt = e.timeStamp; }, { capture: true, once: true });
  function dayShown() {
    return Array.prototype.some.call(document.querySelectorAll('[data-day-panel="' + args.date + '"]'), function (panel) {
      var body = panel.querySelector("[data-day-body]");
      if (!body || panel.getAttribute("aria-hidden") === "true") return false;
      var r = body.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left >= -2 && r.right <= window.innerWidth + 2 && r.top < window.innerHeight &&
        body.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    });
  }
  function tick() {
    if (state.tapAt !== null) {
      var now = performance.now();
      if (state.urlAt === null && location.pathname === args.targetPath) state.urlAt = now;
      if (state.contentAt === null && dayShown()) state.contentAt = now;
    }
    if (state.urlAt === null || state.contentAt === null) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})`;

const READ_JS = "window.__tap || null";
const SINCE_TAP_JS = "window.__tap && window.__tap.tapAt !== null ? performance.now() - window.__tap.tapAt : 0";
const DONE_JS = "!!window.__tap && window.__tap.urlAt !== null && window.__tap.contentAt !== null";

const call = (fn: string, args: unknown) => `${fn}(${JSON.stringify(args)})`;

export function chooseTap(pick: TapPick, candidates: TapCandidate[], day: string): TapCandidate | undefined {
  const dates = candidates.map((c) => c.date);
  const date = pick === "calendar" ? otherDate(dates, day) : pick === "strip" ? nextDateAfter(dates, day) : dates[0];
  return candidates.find((c) => c.date === date);
}

const readTap = (page: Page) => page.evaluate(READ_JS) as Promise<TapState | null>;

export async function runTap(context: BrowserContext, baseUrl: URL, s: TapScenario, day: string, shotsDir: string | null): Promise<TapRun> {
  const page = await context.newPage();
  try {
    await page.goto(new URL(s.path, baseUrl).href, { waitUntil: "load", timeout: TIMEOUT_MS });
    await page.waitForLoadState("networkidle", { timeout: TIMEOUT_MS }).catch(() => {});
    await page.waitForTimeout(SETTLE_MS);
    const from = new URL(page.url()).pathname;
    if (from === "/" || from.startsWith("/sign-in")) throw new Error(`${s.path} landed on ${from}; the minted session was not accepted`);
    const candidates = (await page.evaluate(call(CANDIDATES_JS, { pick: s.pick, pattern: DAY_HREF.source }))) as TapCandidate[];
    const target = chooseTap(s.pick, candidates, day);
    if (!target) throw new Error(`no ${s.pick} day link to tap on ${from}`);
    await page.evaluate(call(ARM_JS, { targetPath: target.path, date: target.date }));
    await page.locator(`[data-tap-candidate="${target.i}"]`).click({ timeout: 10_000 });
    const shotBase = shotsDir ? join(shotsDir, s.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()) : null;
    if (shotBase) {
      const since = (await page.evaluate(SINCE_TAP_JS)) as number;
      if (since < SHOT_AT_MS) await page.waitForTimeout(SHOT_AT_MS - since);
      await page.screenshot({ path: `${shotBase}-waiting.png` });
    }
    await page.waitForFunction(DONE_JS, null, { timeout: TIMEOUT_MS, polling: 50 }).catch(async () => {
      const t = await readTap(page).catch(() => null);
      throw new Error(
        t
          ? `timed out: url ${t.urlAt === null ? "never changed" : "changed"}, day ${t.contentAt === null ? "never shown" : "shown"}`
          : "the page reloaded (a hard navigation) or closed",
      );
    });
    if (shotBase) await page.screenshot({ path: `${shotBase}-shown.png` });
    const t = (await readTap(page))!;
    return { from, to: target.path, urlMs: t.urlAt! - t.tapAt!, contentMs: t.contentAt! - t.tapAt! };
  } finally {
    await page.close();
  }
}
