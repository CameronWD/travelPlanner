import { describe, expect, it, vi } from "vitest";

const { loadFlagRows, getTripProjection, detectFlags } = vi.hoisted(() => ({ loadFlagRows: vi.fn(), getTripProjection: vi.fn(), detectFlags: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: vi.fn() }));
vi.mock("@/lib/trip-projection-reads", () => ({ getTripProjection }));
vi.mock("@/lib/flags-loader", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/flags-loader")>()), loadFlagRows }));
vi.mock("@/lib/flags", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/flags")>()), detectFlags }));
const loadReadyLegs = vi.hoisted(() => vi.fn(async () => ({ out: null, home: null })));
vi.mock("@/lib/home-journey-loader", () => ({ loadReadyLegs }));

import { loadLiveFlags } from "./live-flags";
import { shownState } from "./fixed";

describe("loadLiveFlags: Marked fine (spec 2026-11-18 T5)", () => {
  it("a Marked fine Flag is not live, so a Finding restating it reads as Fixed in the plan", async () => {
    detectFlags.mockReturnValue([{ id: "tight-a-b", severity: "info", message: "Cutting it close.", targetType: "DAY", fingerprint: "fp-1" }]);
    getTripProjection.mockResolvedValue({ projectedEnd: null, hardEndDate: null, deadline: null });
    loadFlagRows.mockResolvedValue({
      trip: { startDate: "2026-01-01", endDate: "2026-01-10" },
      allStops: [], transports: [], accommodations: [], items: [], hiddenStopIds: [], hiddenItemIds: [], today: "2026-01-01", travel: new Map(),
      markedFine: [{ flagId: "tight-a-b", fingerprint: "fp-1", markedByName: "Xanthia", createdAt: new Date() }],
    });
    const live = await loadLiveFlags("t1");
    expect(loadFlagRows).toHaveBeenCalledWith("t1", null);
    expect(live?.has("tight-a-b")).toBe(false);
    expect(shownState({ origin: "FLAG", state: "OPEN", key: "LOGISTICS|DAY|2026-01-03|tight-a-b" }, live).state).toBe("FIXED");
  });
});

describe("loadLiveFlags: the ready leg (spec 2026-12-02 J4)", () => {
  it("a missing-home Flag carries its ready leg, so its Finding offers to add that leg", async () => {
    const out = { direction: "out", mode: "CAR", point: { name: "Gold Coast Airport (OOL)", placeId: null, lat: -28.16, lng: 153.5, countryCode: "au", timezone: null }, depAt: null, arrAt: null, minutes: 31, estimated: false };
    loadReadyLegs.mockResolvedValueOnce({ out, home: null } as never);
    detectFlags.mockReturnValue([]);
    getTripProjection.mockResolvedValue({ projectedEnd: null, hardEndDate: null, deadline: null });
    loadFlagRows.mockResolvedValue({
      trip: { startDate: "2026-01-01", endDate: "2026-01-10", roundTrip: true },
      allStops: [{ id: "s1", name: "Bali", arriveDate: "2026-01-02", departDate: "2026-01-05", sortOrder: 0 }],
      transports: [{ id: "va83", mode: "FLIGHT", toStopId: "s1", depPlace: "Gold Coast Airport (OOL)" }],
      accommodations: [], items: [], hiddenStopIds: [], hiddenItemIds: [], today: "2026-01-01", travel: new Map(), markedFine: [],
    });
    await loadLiveFlags("t2");
    expect(loadReadyLegs).toHaveBeenCalledWith(expect.objectContaining({ firstStopId: "s1", lastStopId: "s1" }));
    expect(detectFlags).toHaveBeenCalledWith(expect.objectContaining({ readyLegs: { out, home: null } }));
  });
});
