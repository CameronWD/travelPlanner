// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepVisit, nextVisit, newSinceLabel, touchVisit } from "./last-visit";

const T0 = new Date("2026-12-10T12:00:00.000Z");
const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
const iso = (d: Date) => d.toISOString();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("nextVisit", () => {
  it("first visit has no baseline", () => expect(nextVisit(null, T0)).toEqual({ baseline: null, seenAt: T0.toISOString() }));
  it("back within 30 minutes keeps the baseline", () =>
    expect(nextVisit({ baseline: "B", seenAt: iso(T0) }, plus(T0, 29)).baseline).toBe("B"));
  it("back after more than 30 minutes: the last look becomes the baseline", () =>
    expect(nextVisit({ baseline: "B", seenAt: iso(T0) }, plus(T0, 31)).baseline).toBe(iso(T0)));
});

describe("touchVisit", () => {
  it("returns null and does not throw when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(touchVisit("abc", T0)).toBeNull();
  });
  it("treats junk as a first visit", () => {
    localStorage.setItem("tp-share-visit:abc", "{not json");
    expect(touchVisit("abc", T0)).toEqual({ baseline: null, seenAt: iso(T0) });
    expect(JSON.parse(localStorage.getItem("tp-share-visit:abc")!)).toEqual({ baseline: null, seenAt: iso(T0) });
  });
  it("carries the last look forward as the baseline on a later visit", () => {
    touchVisit("abc", T0);
    expect(touchVisit("abc", plus(T0, 60))?.baseline).toBe(iso(T0));
  });
});

describe("keepVisit", () => {
  it("moves seenAt and keeps the baseline", () => {
    localStorage.setItem("tp-share-visit:abc", JSON.stringify({ baseline: "B", seenAt: iso(T0) }));
    keepVisit("abc", plus(T0, 25));
    expect(JSON.parse(localStorage.getItem("tp-share-visit:abc")!)).toEqual({ baseline: "B", seenAt: iso(plus(T0, 25)) });
  });
  it("leaves a visit that has already ended alone", () => {
    const record = JSON.stringify({ baseline: "B", seenAt: iso(T0) });
    localStorage.setItem("tp-share-visit:abc", record);
    keepVisit("abc", plus(T0, 31));
    expect(localStorage.getItem("tp-share-visit:abc")).toBe(record);
    expect(touchVisit("abc", plus(T0, 32))?.baseline).toBe(iso(T0));
  });
  it("still keeps a visit exactly 30 minutes old", () => {
    localStorage.setItem("tp-share-visit:abc", JSON.stringify({ baseline: "B", seenAt: iso(T0) }));
    keepVisit("abc", plus(T0, 30));
    expect(JSON.parse(localStorage.getItem("tp-share-visit:abc")!)).toEqual({ baseline: "B", seenAt: iso(plus(T0, 30)) });
  });
  it("does nothing when there is no record", () => {
    keepVisit("abc", T0);
    expect(localStorage.getItem("tp-share-visit:abc")).toBeNull();
  });
  it("does not throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => keepVisit("abc", T0)).not.toThrow();
  });
});

describe("newSinceLabel", () => {
  it.each([
    [0, "3 new since you last looked"],
    [2, /^3 new since (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/],
    [9, /^3 new since \d{1,2} \w{3}$/],
  ])("label %i days on", (days, expected) => {
    const now = new Date(2026, 11, 20, 12, 0);
    const baseline = new Date(2026, 11, 20 - days, 9, 0).toISOString();
    const label = newSinceLabel(3, baseline, now);
    if (typeof expected === "string") expect(label).toBe(expected);
    else expect(label).toMatch(expected);
  });
  it("does not pluralise", () => {
    const now = new Date(2026, 11, 20, 12, 0);
    expect(newSinceLabel(1, now.toISOString(), now)).toBe("1 new since you last looked");
  });
});
