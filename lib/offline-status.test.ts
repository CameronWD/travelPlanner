// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getStatus,
  getServerStatus,
  subscribe,
  requestWarm,
  beginWarm,
  finishWarm,
  cancelWarm,
  resetOfflineStatus,
  takeWarmRequest,
  currentBuildId,
  isIncomplete,
  recordFileShortfall,
  forgetOfflineSaves,
  finishPartialWarm,
  getWarmMarks,
} from "./offline-status";

const DONE = { total: 3, saved: 3, pagesFailed: 0 };

beforeEach(() => {
  resetOfflineStatus();
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("offline status store", () => {
  it("starts idle with no timestamp for a trip that was never warmed", () => {
    expect(getStatus("t1")).toEqual({ state: "idle", savedAt: null, savedBuild: null, total: null, saved: null, ranAt: null, pagesFailed: false, requestId: 0 });
  });

  it("the server snapshot is always idle", () => {
    expect(getServerStatus()).toEqual({ state: "idle", savedAt: null, savedBuild: null, total: null, saved: null, ranAt: null, pagesFailed: false, requestId: 0 });
  });

  it("returns the same object until something changes (useSyncExternalStore needs that)", () => {
    const a = getStatus("t1");
    expect(getStatus("t1")).toBe(a);
    beginWarm("t1");
    expect(getStatus("t1")).not.toBe(a);
  });

  it("walks idle → saving → saved and persists savedAt per trip", () => {
    beginWarm("t1");
    expect(getStatus("t1").state).toBe("saving");
    finishWarm("t1", DONE, 1_700_000_000_000);
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_700_000_000_000 });
    expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).toBe("1700000000000");
    expect(getStatus("t2").state).toBe("idle");
  });

  it("seeds a saved state from localStorage on first read after a reload", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "1700000000000");
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_700_000_000_000 });
  });

  it("ignores a corrupt stored value", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "not a number");
    expect(getStatus("t1")).toMatchObject({ state: "idle", savedAt: null });
  });

  it("requestWarm bumps requestId and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    requestWarm("t1");
    expect(getStatus("t1").requestId).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    requestWarm("t1");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("cancelWarm falls back to saved when a timestamp exists, else idle", () => {
    beginWarm("t1");
    cancelWarm("t1");
    expect(getStatus("t1").state).toBe("idle");

    finishWarm("t1", DONE, 1_700_000_000_000);
    beginWarm("t1");
    cancelWarm("t1");
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_700_000_000_000 });
  });

  it("cancelWarm is a no-op when nothing is in flight", () => {
    const before = getStatus("t1");
    cancelWarm("t1");
    expect(getStatus("t1")).toBe(before);
  });
});

describe("what the last run saved", () => {
  it("stores the counts beside savedAt and reads them back after a reload", () => {
    finishWarm("t1", { total: 46, saved: 46, pagesFailed: 0 }, 1_700_000_000_000);
    expect(getStatus("t1")).toMatchObject({ total: 46, saved: 46, ranAt: 1_700_000_000_000, savedAt: 1_700_000_000_000 });
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ state: "saved", total: 46, saved: 46, savedAt: 1_700_000_000_000 });
  });

  it("a run with a failed page records the counts and leaves savedAt unchanged", () => {
    finishWarm("t1", DONE, 1_700_000_000_000);
    finishWarm("t1", { total: 46, saved: 40, pagesFailed: 6 }, 1_700_000_999_000);
    expect(getStatus("t1")).toMatchObject({ state: "saved", total: 46, saved: 40, savedAt: 1_700_000_000_000, ranAt: 1_700_000_999_000 });
    expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).toBe("1700000000000");
    expect(isIncomplete(getStatus("t1"))).toBe(true);
  });

  it("flags a page failure, not a file-only shortfall, and keeps the flag across a reload", () => {
    finishWarm("t1", { total: 46, saved: 45, pagesFailed: 0 }, 1_700_000_000_000);
    expect(getStatus("t1")).toMatchObject({ saved: 45, savedAt: 1_700_000_000_000, pagesFailed: false });
    finishWarm("t2", { total: 46, saved: 45, pagesFailed: 1 }, 1_700_000_000_000);
    expect(getStatus("t2").pagesFailed).toBe(true);
    resetOfflineStatus();
    expect(getStatus("t2").pagesFailed).toBe(true);
    expect(getStatus("t1").pagesFailed).toBe(false);
  });

  it("a full save records the change and the day it picked up, across a reload", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b1");
    finishWarm("t1", DONE, 1_700_000_000_000, { changeStamp: "a1", today: "2026-12-12" });
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_700_000_000_000, savedBuild: "b1" });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12", nowBuild: "b1" });
    resetOfflineStatus();
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12", nowBuild: "b1" });
  });

  it("a partial save records only the now set's change and day, never the save time, build or full-save change", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b1");
    finishWarm("t1", { total: 30, saved: 30, pagesFailed: 0 }, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b2");
    beginWarm("t1");
    finishPartialWarm("t1", { total: 4, saved: 4, pagesFailed: 0 }, { changeStamp: "b2", today: "2026-12-13" }, 5_000);
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_000, savedBuild: "b1", total: 30, saved: 30, pagesFailed: false });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "b2", nowDay: "2026-12-13", nowBuild: "b2" });
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_000, savedBuild: "b1", total: 30, saved: 30 });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "b2", nowDay: "2026-12-13", nowBuild: "b2" });
  });

  it("a partial save under a new build moves nowBuild and leaves savedBuild and savedAt", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b1");
    finishWarm("t1", DONE, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b2");
    finishPartialWarm("t1", DONE, { changeStamp: "a1", today: "2026-12-12" }, 5_000);
    expect(getWarmMarks("t1").nowBuild).toBe("b2");
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_000, savedBuild: "b1" });
  });

  it("a partial save keeps a full-save mark another tab stored since this one read the marks", () => {
    finishWarm("t1", DONE, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: "c3", nowStamp: "c3", nowDay: "2026-12-12", nowBuild: "b0" }));
    finishPartialWarm("t1", DONE, { changeStamp: "b2", today: "2026-12-12" }, 2_000);
    expect(JSON.parse(window.localStorage.getItem("teepee.offline.stamps.t1")!)).toEqual({ savedStamp: "c3", nowStamp: "b2", nowDay: "2026-12-12", nowBuild: currentBuildId() });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "c3", nowStamp: "b2", nowDay: "2026-12-12", nowBuild: currentBuildId() });
  });

  it("a partial save that lost a page records the failure against the full count and none of the stamps", () => {
    finishWarm("t1", { total: 30, saved: 30, pagesFailed: 0 }, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    finishPartialWarm("t1", { total: 4, saved: 3, pagesFailed: 1 }, { changeStamp: "b2", today: "2026-12-12" }, 5_000);
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_000, total: 30, saved: 29, ranAt: 5_000, pagesFailed: true });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12", nowBuild: currentBuildId() });
    resetOfflineStatus();
    expect(getStatus("t1").pagesFailed).toBe(true);
  });

  it("a full save that lost a page records none of the stamps", () => {
    finishWarm("t1", DONE, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    finishWarm("t1", { total: 3, saved: 2, pagesFailed: 1 }, 2_000, { changeStamp: "b2", today: "2026-12-13" });
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12", nowBuild: currentBuildId() });
  });

  it("a stored mark without nowBuild reads it as null", () => {
    window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12" }));
    expect(getWarmMarks("t1")).toEqual({ savedStamp: "a1", nowStamp: "a1", nowDay: "2026-12-12", nowBuild: null });
  });

  it("a save from before the stamps were kept reads them as null", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "1000");
    window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 3, saved: 3, at: 1000, pagesFailed: false, pagesStale: true }));
    expect(getWarmMarks("t1")).toEqual({ savedStamp: null, nowStamp: null, nowDay: null, nowBuild: null });
    window.localStorage.setItem("teepee.offline.stamps.t2", "not json");
    expect(getWarmMarks("t2")).toEqual({ savedStamp: null, nowStamp: null, nowDay: null, nowBuild: null });
  });

  it("a first run with a failed page has no savedAt, and survives a reload as saved", () => {
    finishWarm("t1", { total: 4, saved: 3, pagesFailed: 1 }, 1_700_000_000_000);
    expect(getStatus("t1")).toMatchObject({ savedAt: null, savedBuild: null });
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: null, total: 4, saved: 3 });
  });

  it("is not incomplete when everything saved, when nothing is known, or when there was nothing to save", () => {
    expect(isIncomplete(getStatus("t1"))).toBe(false);
    finishWarm("t1", DONE);
    expect(isIncomplete(getStatus("t1"))).toBe(false);
    finishWarm("t2", { total: 0, saved: 0, pagesFailed: 0 });
    expect(isIncomplete(getStatus("t2"))).toBe(false);
  });
});

describe("saved build (final review item 1b)", () => {
  it("reads the build id from NEXT_PUBLIC_BUILD_ID, falling back to dev", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b7");
    expect(currentBuildId()).toBe("b7");
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "");
    expect(currentBuildId()).toBe("dev");
  });

  it("stores the build next to savedAt and reads it back after a reload", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b2");
    finishWarm("t1", DONE, 1_700_000_000_000);
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_700_000_000_000, savedBuild: "b2" });
    expect(window.localStorage.getItem("teepee.offline.savedBuild.t1")).toBe("b2");
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_700_000_000_000, savedBuild: "b2" });
  });

  it("an old entry with no build still reads as saved, with an unknown build", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "1700000000000");
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_700_000_000_000, savedBuild: null });
  });
});

describe("takeWarmRequest (spec 2026-10-06 §A)", () => {
  it("is true once after each Save again, false otherwise", () => {
    expect(takeWarmRequest("t1")).toBe(false);
    requestWarm("t1");
    expect(takeWarmRequest("t1")).toBe(true);
    expect(takeWarmRequest("t1")).toBe(false);
  });
  it("resetOfflineStatus forgets handled requests too", () => {
    requestWarm("t1");
    resetOfflineStatus();
    expect(takeWarmRequest("t1")).toBe(false);
  });
});

describe("recordFileShortfall", () => {
  it("takes a lost file off the last full count without a new save time", () => {
    finishWarm("t1", { total: 12, saved: 12, pagesFailed: 0 }, 1_000);
    recordFileShortfall("t1", { total: 3, saved: 2 }, 5_000);
    expect(getStatus("t1")).toMatchObject({ state: "saved", total: 12, saved: 11, ranAt: 5_000, savedAt: 1_000, pagesFailed: false });
    expect(isIncomplete(getStatus("t1"))).toBe(true);
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ total: 12, saved: 11, ranAt: 5_000, savedAt: 1_000 });
  });

  it("makes the count whole again once every file is stored", () => {
    finishWarm("t1", { total: 12, saved: 11, pagesFailed: 0 }, 1_000);
    recordFileShortfall("t1", { total: 3, saved: 3 }, 5_000);
    expect(getStatus("t1")).toMatchObject({ total: 12, saved: 12, savedAt: 1_000 });
    expect(isIncomplete(getStatus("t1"))).toBe(false);
  });

  it("changes nothing, and tells no one, when the shortfall is the same", () => {
    finishWarm("t1", { total: 12, saved: 11, pagesFailed: 0 }, 1_000);
    const before = getStatus("t1");
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    recordFileShortfall("t1", { total: 3, saved: 2 }, 5_000);
    unsubscribe();
    expect(getStatus("t1")).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("uses the files' own count for a save recorded before counts were kept", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "1000");
    recordFileShortfall("t1", { total: 3, saved: 2 }, 5_000);
    expect(getStatus("t1")).toMatchObject({ total: 3, saved: 2, ranAt: 5_000, savedAt: 1_000 });
  });

  it("records nothing for such a save when no file was lost", () => {
    window.localStorage.setItem("teepee.offline.savedAt.t1", "1000");
    recordFileShortfall("t1", { total: 3, saved: 3 }, 5_000);
    expect(getStatus("t1")).toMatchObject({ total: null, saved: null, ranAt: null });
  });
});

describe("forgetOfflineSaves", () => {
  it("removes every Trip's save from storage and from memory, and tells the row", () => {
    finishWarm("t1", DONE, 1_000);
    finishWarm("t2", { total: 4, saved: 3, pagesFailed: 1 }, 2_000);
    window.localStorage.setItem("teepee.other", "kept");
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    forgetOfflineSaves();
    unsubscribe();

    expect(listener).toHaveBeenCalled();
    expect(getStatus("t1")).toMatchObject({ state: "idle", savedAt: null, total: null });
    expect(getStatus("t2")).toMatchObject({ state: "idle", ranAt: null });
    expect(Object.keys(window.localStorage)).toEqual(["teepee.other"]);
  });

  it("removes the stamps too", () => {
    finishWarm("t1", DONE, 1_000, { changeStamp: "a1", today: "2026-12-12" });
    finishPartialWarm("t1", DONE, { changeStamp: "b2", today: "2026-12-12" }, 2_000);
    expect(window.localStorage.getItem("teepee.offline.stamps.t1")).not.toBeNull();

    forgetOfflineSaves();

    expect(window.localStorage.getItem("teepee.offline.stamps.t1")).toBeNull();
    expect(getWarmMarks("t1")).toEqual({ savedStamp: null, nowStamp: null, nowDay: null, nowBuild: null });
  });

  it("does not throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    finishWarm("t1", DONE, 1_000);
    expect(() => forgetOfflineSaves()).not.toThrow();
    expect(getStatus("t1").state).toBe("idle");
    vi.restoreAllMocks();
  });
});

describe("a refresh that failed with every page still held", () => {
  it("keeps the earlier save time and build, a whole count, and the page-failure flag", () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b1");
    finishWarm("t1", { total: 45, saved: 45, pagesFailed: 0 }, 1_000);
    finishWarm("t1", { total: 45, saved: 45, pagesFailed: 33 }, 9_000);
    expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt: 1_000, savedBuild: "b1", total: 45, saved: 45, ranAt: 9_000, pagesFailed: true });
    expect(isIncomplete(getStatus("t1"))).toBe(false);
    resetOfflineStatus();
    expect(getStatus("t1")).toMatchObject({ savedAt: 1_000, total: 45, saved: 45, pagesFailed: true });
  });
});
