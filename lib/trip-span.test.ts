import { describe, expect, it } from "vitest";
import { formatTripSpan, tripSpan } from "./trip-span";

const stop = (id: string, nights: number | null, sortOrder: number) => ({
  id, arriveDate: null, departDate: null, nights, pinned: false, sortOrder,
});

describe("tripSpan", () => {
  it("returns the Trip's own dates, not rough, when both are set", () => {
    expect(tripSpan({ startDate: "2027-04-10", endDate: "2027-04-20" }, [])).toEqual({
      start: "2027-04-10", end: "2027-04-20", rough: false,
    });
  });

  it("projects the end from rough Stops when only the start is set (null nights count as 1)", () => {
    const stops = [stop("a", 3, 0), stop("b", 2, 1), stop("c", null, 2)];
    expect(tripSpan({ startDate: "2027-04-10", endDate: null }, stops)).toEqual({
      start: "2027-04-10", end: "2027-04-16", rough: true,
    });
  });

  it("is null for a start-dated Trip with no Stops", () => {
    expect(tripSpan({ startDate: "2027-04-10", endDate: null }, [])).toBeNull();
  });

  it("is null when there is no start", () => {
    expect(tripSpan({ startDate: null, endDate: null }, [stop("a", 3, 0)])).toBeNull();
  });
});

describe("formatTripSpan", () => {
  const f = (a: string, b: string) => `${a}–${b}`;
  it("marks a rough span", () => {
    expect(formatTripSpan({ start: "2027-04-10", end: "2027-04-16", rough: true }, f)).toBe("2027-04-10–2027-04-16 · rough");
  });
  it("leaves a firm span unmarked", () => {
    expect(formatTripSpan({ start: "2027-04-10", end: "2027-04-16", rough: false }, f)).toBe("2027-04-10–2027-04-16");
  });
});
