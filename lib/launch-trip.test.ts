import { describe, it, expect, vi, beforeEach } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { tripMember: { findMany }, user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/reconcile-invites", () => ({ reconcilePendingInvites: vi.fn() }));

import { pickLaunchTrip, loadLaunchTrip } from "./launch-trip";

const t = (id: string, phase: "planning" | "travelling" | "past", startDate: string | null) => ({ id, phase, startDate });

describe("pickLaunchTrip", () => {
  it("is null when no trip is travelling", () => {
    expect(pickLaunchTrip([t("a", "planning", "2027-01-01"), t("b", "past", "2026-01-01")], null)).toBeNull();
  });
  it("returns the one travelling trip", () => {
    const trips = [t("a", "planning", "2027-01-01"), t("b", "travelling", "2026-11-30")];
    expect(pickLaunchTrip(trips, null)).toBe(trips[1]);
  });
  it("prefers the last-opened travelling trip", () => {
    const trips = [t("a", "travelling", "2026-11-01"), t("b", "travelling", "2026-11-30")];
    expect(pickLaunchTrip(trips, "b")).toBe(trips[1]);
  });
  it("falls back to the earliest start, ties by id, when lastTripId is missing or not travelling", () => {
    const trips = [t("c", "travelling", "2026-11-30"), t("b", "travelling", "2026-11-01"), t("a", "travelling", "2026-11-01"), t("z", "planning", "2027-01-01")];
    expect(pickLaunchTrip(trips, null)?.id).toBe("a");
    expect(pickLaunchTrip(trips, "nope")?.id).toBe("a");
    expect(pickLaunchTrip(trips, "z")?.id).toBe("a");
  });
});

describe("loadLaunchTrip", () => {
  beforeEach(() => {
    findMany.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  });

  const member = (id: string, slug: string | null, startDate: string | null, endDate: string | null) => ({
    trip: { id, slug, name: id, startDate, endDate, createdAt: new Date(), homeTimezone: null, stops: [] },
  });

  it("returns the Trip whose phase is travelling today", async () => {
    findMany.mockResolvedValue([
      member("a", "soon", "2027-03-01", "2027-03-10"),
      member("b", "now", "2026-11-28", "2026-12-06"),
      member("c", null, "2026-01-01", "2026-01-05"),
    ]);
    expect(await loadLaunchTrip("u1", null)).toEqual({ id: "b", slug: "now" });
  });

  it("is null when nothing is travelling", async () => {
    findMany.mockResolvedValue([member("a", null, "2027-03-01", "2027-03-10")]);
    expect(await loadLaunchTrip("u1", null)).toBeNull();
  });
});
