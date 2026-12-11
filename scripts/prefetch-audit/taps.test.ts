import { describe, expect, it } from "vitest";
import { DAY_HREF, formatTaps, median, nextDateAfter, otherDate, summariseTaps } from "./taps";

describe("median", () => {
  it("is the middle value of an odd count, whatever the order", () => {
    expect(median([500, 120, 300, 90, 410])).toBe(300);
  });

  it("averages the middle two of an even count", () => {
    expect(median([100, 400, 200, 300])).toBe(250);
  });

  it("is null with nothing to take it of", () => {
    expect(median([])).toBeNull();
  });
});

describe("choosing the day to tap", () => {
  const dates = ["2026-03-06", "2026-03-04", "2026-03-05", "2026-03-04", "2026-03-03"];

  it("takes the first day after the one shown", () => {
    expect(nextDateAfter(dates, "2026-03-04")).toBe("2026-03-05");
    expect(nextDateAfter(dates, "2026-03-06")).toBeNull();
  });

  it("takes another day than the one shown, the day before on the trip's last day", () => {
    expect(otherDate(dates, "2026-03-04")).toBe("2026-03-05");
    expect(otherDate(dates, "2026-03-06")).toBe("2026-03-05");
    expect(otherDate(["2026-03-04"], "2026-03-04")).toBeNull();
  });
});

describe("DAY_HREF", () => {
  it("matches a Day page path by slug or id and captures the date", () => {
    expect(DAY_HREF.exec("/trips/great-ocean/day/2026-03-04")?.[1]).toBe("2026-03-04");
    expect(DAY_HREF.exec("/trips/cmabc123/day/2026-03-04")?.[1]).toBe("2026-03-04");
    expect(DAY_HREF.test("/trips/great-ocean/day/2026-03-04/map")).toBe(false);
    expect(DAY_HREF.test("/trips/great-ocean/plan")).toBe(false);
  });
});

describe("summariseTaps and formatTaps", () => {
  it("takes medians over the successful runs and shows how many succeeded", () => {
    const runs = [
      { from: "/a", to: "/b", urlMs: 300, contentMs: 400 },
      { from: "/a", to: "/b", urlMs: 100, contentMs: 600 },
      { from: "/a", to: "/b", urlMs: 200, contentMs: 500 },
    ];
    const r = summariseTaps("Calendar -> a day", "390x844", runs, ["timed out"]);
    expect(r.medianUrlMs).toBe(200);
    expect(r.medianContentMs).toBe(500);
    const table = formatTaps([r, summariseTaps("Plan Open day", "390x844", [], ["no plan day link"])]);
    expect(table).toMatch(/Calendar -> a day\s+390x844\s+200 ms\s+500 ms\s+3\/4/);
    expect(table).toMatch(/Plan Open day\s+390x844\s+-\s+-\s+0\/1/);
  });
});
