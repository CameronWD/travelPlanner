import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const m = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { trip: { findUnique: m.findUnique } } }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { journalWindowFromShell, loadJournalWindow } from "./journal-window-loader";

const stop = (id: string, sortOrder: number, timezone: string | null, arriveDate: string | null, departDate: string | null) => ({
  id,
  sortOrder,
  timezone,
  arriveDate,
  departDate,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T20:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("journalWindowFromShell", () => {
  it.each([
    ["a timezone case", "Pacific/Auckland", [stop("a", 1, "Pacific/Auckland", "2026-12-01", "2026-12-10")]],
    [
      "a rough Stop alongside dated ones",
      "Europe/London",
      [stop("a", 1, "Europe/Rome", "2026-12-01", "2026-12-03"), stop("b", 2, null, "2026-12-04", null)],
    ],
    ["no Stops, Home zone only", "America/New_York", []],
  ])("equals loadJournalWindow for the same rows: %s", async (_name, homeTimezone, stops) => {
    const row = { startDate: "2026-12-01", endDate: "2026-12-10", homeTimezone, stops };
    m.findUnique.mockResolvedValue(row);
    expect(journalWindowFromShell(row)).toEqual(await loadJournalWindow("t1"));
  });
});
