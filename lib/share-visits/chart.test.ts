import { describe, expect, it } from "vitest";
import { countryHues, dayBars, deviceHue } from "./chart";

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
