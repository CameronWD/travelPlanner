import { describe, expect, it } from "vitest";
import { isFullSave, planWarm, type WarmPolicyInput } from "./offline-warm-policy";
import { WARM_MAX_AGE_MS } from "./offline";

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const HOME = "/trips/rome";
const TODAY = "2026-12-12";
const TOMORROW = "2026-12-13";
const day = (date: string) => `${HOME}/day/${date}`;
const SECTIONS = ["plan", "summary", "budget", "calendar", "checklists", "files", "journal", "help"].map((s) => `${HOME}/${s}`).concat(["/whats-new", "/trips"]);
const PLAN = `${HOME}/plan`;
const SUMMARY = `${HOME}/summary`;
const OTHER_DAYS = Array.from({ length: 13 }, (_, i) => day(`2026-12-${String(14 + i).padStart(2, "0")}`));
const PAGES = [HOME, day(TODAY), day(TOMORROW), ...SECTIONS, ...OTHER_DAYS];
const NOW_SET = [HOME, day(TODAY), day(TOMORROW), PLAN];

function input(overrides: Partial<WarmPolicyInput> = {}): WarmPolicyInput {
  return {
    pages: PAGES,
    nowSet: NOW_SET,
    cached: new Set(PAGES),
    forced: false,
    sameBuild: true,
    nowSameBuild: true,
    pagesFailed: false,
    now: NOW,
    savedAt: NOW - HOUR,
    savedStamp: "a1",
    nowStamp: "a1",
    nowDay: TODAY,
    changeStamp: "a1",
    today: TODAY,
    ...overrides,
  };
}

const FULL = { fetch: PAGES, full: true };
const NOTHING = { fetch: [], full: false };
const NOW_PAGES = { fetch: [HOME, day(TODAY), day(TOMORROW), PLAN], full: false };

describe("planWarm", () => {
  it("the fixture has 26 pages", () => {
    expect(PAGES).toHaveLength(26);
  });

  it("never saved: every page, full", () => {
    expect(planWarm(input({ savedAt: null, savedStamp: null, nowStamp: null, nowDay: null }))).toEqual(FULL);
  });

  it("Save now with everything fresh: every page, full", () => {
    expect(planWarm(input({ forced: true }))).toEqual(FULL);
  });

  it("a new build, saved 1 hour ago: Home, Plan, today and tomorrow", () => {
    expect(planWarm(input({ sameBuild: false, nowSameBuild: false }))).toEqual(NOW_PAGES);
  });

  it("a new build whose now-set was already re-saved: nothing", () => {
    expect(planWarm(input({ sameBuild: false, nowSameBuild: true }))).toEqual(NOTHING);
  });

  it("a new build, saved 7 hours ago, nothing changed: every page, full", () => {
    expect(planWarm(input({ sameBuild: false, nowSameBuild: false, savedAt: NOW - 7 * HOUR }))).toEqual(FULL);
  });

  it("a new build, saved exactly 6 hours ago: every page, full", () => {
    expect(planWarm(input({ sameBuild: false, savedAt: NOW - 6 * HOUR }))).toEqual(FULL);
  });

  it("the same build, saved 7 hours ago, nothing changed: still nothing", () => {
    expect(planWarm(input({ savedAt: NOW - 7 * HOUR }))).toEqual(NOTHING);
  });

  it("the last run lost a page: every page, full", () => {
    expect(planWarm(input({ pagesFailed: true }))).toEqual(FULL);
  });

  it("nothing changed, saved 1 hour ago: nothing", () => {
    expect(planWarm(input())).toEqual(NOTHING);
  });

  it("nothing changed, saved 7 hours ago: nothing", () => {
    expect(planWarm(input({ savedAt: NOW - 7 * HOUR }))).toEqual(NOTHING);
  });

  it("nothing changed, saved 25 hours ago: every page, full", () => {
    expect(planWarm(input({ savedAt: NOW - 25 * HOUR }))).toEqual(FULL);
  });

  it("nothing changed, saved exactly 24 hours ago: every page, full", () => {
    expect(planWarm(input({ savedAt: NOW - WARM_MAX_AGE_MS }))).toEqual(FULL);
  });

  it("a save time in the future (a clock set back) is not trusted: every page, full", () => {
    expect(planWarm(input({ savedAt: NOW + HOUR }))).toEqual(FULL);
  });

  it("changed, saved 1 hour ago, not yet picked up: the now set, partial", () => {
    expect(planWarm(input({ changeStamp: "b2" }))).toEqual(NOW_PAGES);
  });

  it("the same change again after the now set was saved: nothing", () => {
    expect(planWarm(input({ changeStamp: "b2", nowStamp: "b2" }))).toEqual(NOTHING);
  });

  it("a second, newer change after that: the now set, partial", () => {
    expect(planWarm(input({ changeStamp: "c3", nowStamp: "b2" }))).toEqual(NOW_PAGES);
  });

  it("changed, saved 7 hours ago: every page, full", () => {
    expect(planWarm(input({ savedAt: NOW - 7 * HOUR, changeStamp: "b2", nowStamp: "b2" }))).toEqual(FULL);
  });

  it("the day rolled over, nothing changed: the now set, partial", () => {
    expect(planWarm(input({ nowDay: "2026-12-11" }))).toEqual(NOW_PAGES);
  });

  it("one section page missing from the cache, nothing changed: that page, partial", () => {
    const cached = new Set(PAGES.filter((p) => p !== SUMMARY));
    expect(planWarm(input({ cached }))).toEqual({ fetch: [SUMMARY], full: false });
  });

  it("changed and a section page missing, saved 1 hour ago: five pages in page order, partial", () => {
    const cached = new Set(PAGES.filter((p) => p !== SUMMARY));
    expect(planWarm(input({ cached, changeStamp: "b2" }))).toEqual({ fetch: [HOME, day(TODAY), day(TOMORROW), PLAN, SUMMARY], full: false });
  });

  it("a Trip with no Activity, saved 7 hours ago: nothing", () => {
    expect(planWarm(input({ savedAt: NOW - 7 * HOUR, savedStamp: null, nowStamp: null, changeStamp: null }))).toEqual(NOTHING);
  });

  it("today and tomorrow outside the Trip, changed: Home and Plan", () => {
    expect(planWarm(input({ nowSet: [HOME, PLAN], changeStamp: "b2" }))).toEqual({ fetch: [HOME, PLAN], full: false });
  });
});

describe("isFullSave", () => {
  const full = (overrides: Partial<WarmPolicyInput>) => isFullSave(input(overrides));

  it.each<[string, Partial<WarmPolicyInput>]>([
    ["Save now", { forced: true }],
    ["a new build, saved 7 hours ago", { sameBuild: false, savedAt: NOW - 7 * HOUR }],
    ["never saved", { savedAt: null }],
    ["the last run lost a page", { pagesFailed: true }],
    ["saved 25 hours ago", { savedAt: NOW - 25 * HOUR }],
    ["a save time in the future", { savedAt: NOW + HOUR }],
    ["saved 7 hours ago and changed since", { savedAt: NOW - 7 * HOUR, changeStamp: "b2" }],
  ])("is true for %s", (_case, overrides) => {
    expect(full(overrides)).toBe(true);
  });

  it.each<[string, Partial<WarmPolicyInput>]>([
    ["nothing changed, saved 1 hour ago", {}],
    ["changed, saved 1 hour ago", { changeStamp: "b2" }],
    ["nothing changed, saved 7 hours ago", { savedAt: NOW - 7 * HOUR }],
    ["the day rolled over", { nowDay: "2026-12-11" }],
    ["a new build, saved 1 hour ago", { sameBuild: false, nowSameBuild: false }],
  ])("is false for %s", (_case, overrides) => {
    expect(full(overrides)).toBe(false);
  });

  it("agrees with planWarm on every row", () => {
    for (const overrides of [{}, { forced: true }, { savedAt: NOW - 7 * HOUR, changeStamp: "b2" }, { changeStamp: "b2" }, { savedAt: NOW + HOUR }, { sameBuild: false, nowSameBuild: false }, { sameBuild: false, nowSameBuild: false, savedAt: NOW - 7 * HOUR }]) {
      expect(planWarm(input(overrides)).full).toBe(full(overrides));
    }
  });
});
