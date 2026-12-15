import { describe, expect, it } from "vitest";
import { NO_SHARE_VISITS, shareVisitsLine, shareVisitsOpenedToday, shareVisitsParts } from "./line";

const now = new Date(2026, 11, 15, 12);
const at = (d: Date) => d.toISOString();

describe("shareVisitsLine", () => {
  it("says a link nobody has opened has not been opened yet", () => {
    expect(shareVisitsLine(NO_SHARE_VISITS, now)).toBe("Not opened yet");
  });

  it("reads once for one open, today", () => {
    const v = { opens: 1, visitors: 1, lastOpenedAt: at(new Date(2026, 11, 15, 9)) };
    expect(shareVisitsLine(v, now)).toBe("Opened once by 1 visitor · last opened today");
  });

  it("reads twice for exactly two opens", () => {
    const v = { opens: 2, visitors: 2, lastOpenedAt: at(new Date(2026, 11, 15, 9)) };
    expect(shareVisitsLine(v, now)).toBe("Opened twice by 2 visitors · last opened today");
  });

  it("reads N times from three opens, and yesterday", () => {
    const v = { opens: 3, visitors: 1, lastOpenedAt: at(new Date(2026, 11, 14, 8)) };
    expect(shareVisitsLine(v, now)).toBe("Opened 3 times by 1 visitor · last opened yesterday");
  });

  it("names the weekday for two to six days ago", () => {
    const v = { opens: 41, visitors: 6, lastOpenedAt: at(new Date(2026, 11, 11, 8)) };
    expect(shareVisitsLine(v, now)).toBe("Opened 41 times by 6 visitors · last opened Friday");
  });

  it("gives the day and month for an open older than six days", () => {
    const v = { opens: 41, visitors: 6, lastOpenedAt: at(new Date(2026, 11, 3, 8)) };
    expect(shareVisitsLine(v, now)).toBe("Opened 41 times by 6 visitors · last opened 3 Dec");
  });

  it("reads yesterday for an open at 23:50 the night before", () => {
    const v = { opens: 2, visitors: 1, lastOpenedAt: new Date(2026, 11, 14, 23, 50).toISOString() };
    expect(shareVisitsLine(v, new Date(2026, 11, 15, 0, 0))).toBe("Opened twice by 1 visitor · last opened yesterday");
  });
});

describe("shareVisitsParts", () => {
  it("is null for a link nobody has opened", () => {
    expect(shareVisitsParts(NO_SHARE_VISITS)).toBeNull();
  });

  it("gives the two figures as words", () => {
    expect(shareVisitsParts({ opens: 1, visitors: 1, lastOpenedAt: null })).toEqual({ times: "once", visitors: "1 visitor" });
    expect(shareVisitsParts({ opens: 2, visitors: 2, lastOpenedAt: null })).toEqual({ times: "twice", visitors: "2 visitors" });
    expect(shareVisitsParts({ opens: 40, visitors: 7, lastOpenedAt: null })).toEqual({ times: "40 times", visitors: "7 visitors" });
  });
});

describe("shareVisitsOpenedToday", () => {
  it("is true for an open today and false from yesterday", () => {
    expect(shareVisitsOpenedToday(at(new Date(2026, 11, 15, 0, 5)), now)).toBe(true);
    expect(shareVisitsOpenedToday(at(new Date(2026, 11, 14, 23, 50)), now)).toBe(false);
  });
});
