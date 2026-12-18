import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/journal-window-loader", () => ({ loadJournalWindow: vi.fn() }));

import { journalDatesToCatchUp } from "@/lib/waiting-on-me";

const window = (today: string) => ({ startDate: "2026-12-10", endDate: "2026-12-20", today });

describe("journalDatesToCatchUp", () => {
  it("lists the days that arrived before today and that the Traveller has not written", () => {
    expect(journalDatesToCatchUp(window("2026-12-14"), ["2026-12-11"])).toEqual(["2026-12-10", "2026-12-12", "2026-12-13"]);
  });

  it("includes today when asked", () => {
    expect(journalDatesToCatchUp(window("2026-12-14"), ["2026-12-11"], { includeToday: true })).toEqual([
      "2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14",
    ]);
  });

  it("lists every day of a finished Trip, today or not", () => {
    const all = Array.from({ length: 11 }, (_, i) => `2026-12-${String(10 + i).padStart(2, "0")}`);
    expect(journalDatesToCatchUp(window("2026-12-25"), [])).toEqual(all);
    expect(journalDatesToCatchUp(window("2026-12-25"), [], { includeToday: true })).toEqual(all);
  });

  it("lists nothing before day 1 or for a date-less Trip", () => {
    expect(journalDatesToCatchUp(window("2026-12-09"), [])).toEqual([]);
    expect(journalDatesToCatchUp({ startDate: null, endDate: null, today: "2026-12-14" }, [])).toEqual([]);
  });

  it("holds day 1 back until today is over, unless asked", () => {
    expect(journalDatesToCatchUp(window("2026-12-10"), [])).toEqual([]);
    expect(journalDatesToCatchUp(window("2026-12-10"), [], { includeToday: true })).toEqual(["2026-12-10"]);
  });
});
