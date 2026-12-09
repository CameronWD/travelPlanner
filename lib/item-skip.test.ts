import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireRowAccess: vi.fn(),
  stopFindFirst: vi.fn(),
  tripFindUnique: vi.fn(),
}));
vi.mock("@/lib/guards", () => ({ requireRowAccess: m.requireRowAccess }));
vi.mock("@/lib/db", () => ({ db: { stop: { findFirst: m.stopFindFirst }, trip: { findUnique: m.tripFindUnique } } }));

import { canSkipItem } from "./item-skip";

const REFUSED = { success: false, errors: { _: ["Only a day that has come can be skipped."] } };
const row = (over: Record<string, unknown> = {}) => ({ row: { id: "item-1", tripId: "trip-1", stopId: "stop-1", date: "2026-07-03", ...over } });

describe("canSkipItem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 UTC on the 3rd is already the 4th in Paris.
    vi.setSystemTime(new Date("2026-07-03T23:30:00Z"));
    m.requireRowAccess.mockResolvedValue(row());
    m.stopFindFirst.mockResolvedValue({ timezone: "Europe/Paris" });
    m.tripFindUnique.mockResolvedValue({ homeTimezone: null, stops: [] });
  });
  afterEach(() => vi.useRealTimers());

  it("checks access to the Item first", async () => {
    m.requireRowAccess.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(canSkipItem("item-1", { date: "2026-07-03" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(m.requireRowAccess).toHaveBeenCalledWith("item", "item-1");
    expect(m.stopFindFirst).not.toHaveBeenCalled();
  });

  it("judges the day the Item is about to move to", async () => {
    expect(await canSkipItem("item-1", { date: "2026-07-05" })).toEqual(REFUSED);
    expect(await canSkipItem("item-1", { date: "2026-07-04" })).toEqual({ success: true });
  });

  it("an undated Item with no new day is refused", async () => {
    m.requireRowAccess.mockResolvedValue(row({ date: null }));
    expect(await canSkipItem("item-1")).toEqual(REFUSED);
  });

  it("reads a new Stop only within the Item's own Trip", async () => {
    m.stopFindFirst.mockResolvedValue(null);
    // A Stop from another Trip reads as no Stop: the Trip's own today (UTC, still the 3rd) decides.
    expect(await canSkipItem("item-1", { date: "2026-07-04", stopId: "elsewhere" })).toEqual(REFUSED);
    expect(m.stopFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "elsewhere", tripId: "trip-1" } }));
  });
});
