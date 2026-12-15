import { describe, expect, it } from "vitest";
import { MAX_DAY_BARS, countryHues, dayBars as dayBarsFor, deviceHue } from "./chart";

const dayBars = (byDay: { day: string; opens: number }[]) => dayBarsFor(byDay).bars;

describe("dayBars", () => {
  it("is empty without opens", () => {
    expect(dayBars([])).toEqual([]);
  });

  it("fills a gap day with a zero bar, first day to last", () => {
    const bars = dayBars([
      { day: "2026-12-06", opens: 10 },
      { day: "2026-12-09", opens: 5 },
    ]);
    expect(bars.map((b) => [b.day, b.opens])).toEqual([
      ["2026-12-06", 10],
      ["2026-12-07", 0],
      ["2026-12-08", 0],
      ["2026-12-09", 5],
    ]);
    expect(bars.map((b) => b.percent)).toEqual([100, 0, 0, 50]);
  });

  it("crosses a month and a year end", () => {
    const bars = dayBars([
      { day: "2026-12-30", opens: 1 },
      { day: "2027-01-02", opens: 1 },
    ]);
    expect(bars.map((b) => b.day)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("keeps a single day as one bar and a small day visible", () => {
    expect(dayBars([{ day: "2026-12-06", opens: 3 }])).toEqual([{ day: "2026-12-06", opens: 3, percent: 100 }]);
    const [small] = dayBars([
      { day: "2026-12-06", opens: 1 },
      { day: "2026-12-07", opens: 200 },
    ]);
    expect(small.percent).toBeGreaterThan(0);
  });
});

describe("dayBars cap", () => {
  const span = (n: number, tallest = false) => {
    const start = Date.UTC(2026, 10, 1);
    const days = Array.from({ length: n }, (_, i) => ({ day: new Date(start + i * 86_400_000).toISOString().slice(0, 10), opens: 1 }));
    if (tallest) days[0].opens = 50;
    return days;
  };

  it("does not cut 30 days", () => {
    const r = dayBarsFor(span(MAX_DAY_BARS));
    expect(r.cut).toBe(false);
    expect(r.bars).toHaveLength(30);
    expect(r.bars[0].day).toBe("2026-11-01");
  });

  it("keeps the last 30 of 45 days, ending on the last day with opens", () => {
    const r = dayBarsFor(span(45));
    expect(r.cut).toBe(true);
    expect(r.bars).toHaveLength(30);
    expect(r.bars[0].day).toBe("2026-11-16");
    expect(r.bars[29].day).toBe("2026-12-15");
  });

  it("scales to the tallest day shown, not the tallest day overall", () => {
    const r = dayBarsFor(span(45, true));
    expect(r.bars.every((b) => b.percent === 100)).toBe(true);
  });
});

describe("countryHues", () => {
  it("hands out the ramp in order of size, and stone for the seventh and for Unknown", () => {
    const keys = ["AU", null, "GB", "NL", "DE", "FR", "ES", "IT"].map((key) => ({ key }));
    expect(countryHues(keys)).toEqual(["sun", "stone", "sky", "leaf", "lilac", "pink", "teal", "stone"]);
  });
});

describe("deviceHue", () => {
  it("maps the three devices", () => {
    expect([deviceHue("phone"), deviceHue("tablet"), deviceHue("computer")]).toEqual(["coral", "lilac", "indigo"]);
  });
});
