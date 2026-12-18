import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { notFound } from "next/navigation";

const { requireUserMock, requireTripAccessMock, loadNavCountsMock, loadMoneyDueCountMock, loadWaitingOnMeMock } = vi.hoisted(() => ({
  requireUserMock: vi.fn(),
  requireTripAccessMock: vi.fn(),
  loadNavCountsMock: vi.fn(),
  loadMoneyDueCountMock: vi.fn(),
  loadWaitingOnMeMock: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({ requireUser: requireUserMock, requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/nav-counts", () => ({ loadNavCounts: loadNavCountsMock }));
vi.mock("@/lib/money/due-count", () => ({ loadMoneyDueCount: loadMoneyDueCountMock }));
vi.mock("@/lib/waiting-on-me", () => ({ loadWaitingOnMe: loadWaitingOnMeMock }));

import { GET } from "./route";

function get() {
  return GET(new NextRequest("http://test.local/api/trips/t1/nav-counts"), {
    params: Promise.resolve({ tripId: "t1" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireUserMock.mockResolvedValue({ id: "u1" });
  requireTripAccessMock.mockResolvedValue({ user: { id: "u1" }, membership: { role: "member" } });
  loadNavCountsMock.mockResolvedValue({ flags: 3, wishlist: 7 });
  loadMoneyDueCountMock.mockResolvedValue(6);
  loadWaitingOnMeMock.mockResolvedValue({ snackIds: ["s1", "s2"], journalDates: ["2026-12-10", "2026-12-11", "2026-12-12"] });
});

describe("GET /api/trips/:tripId/nav-counts", () => {
  it("stops at the user guard, counting nothing", async () => {
    requireUserMock.mockRejectedValue(new Error("redirect"));
    await expect(get()).rejects.toThrow("redirect");
    expect(requireTripAccessMock).not.toHaveBeenCalled();
    expect(loadNavCountsMock).not.toHaveBeenCalled();
    expect(loadMoneyDueCountMock).not.toHaveBeenCalled();
    expect(loadWaitingOnMeMock).not.toHaveBeenCalled();
  });

  it("is the guard's 404 for a non-member, counting nothing", async () => {
    requireTripAccessMock.mockImplementation(async () => notFound());
    await expect(get()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(requireTripAccessMock).toHaveBeenCalledWith("t1");
    expect(loadNavCountsMock).not.toHaveBeenCalled();
    expect(loadMoneyDueCountMock).not.toHaveBeenCalled();
    expect(loadWaitingOnMeMock).not.toHaveBeenCalled();
  });

  it("returns the Plan, Wishlist and Money counts for a member, never stored", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ Plan: 3, Wishlist: 7, Money: 6, Journal: 3, Snacks: 2 });
    expect(loadNavCountsMock).toHaveBeenCalledWith("t1");
    expect(loadMoneyDueCountMock).toHaveBeenCalledWith("t1");
    expect(loadWaitingOnMeMock).toHaveBeenCalledWith("t1", "u1");
  });

  it("returns zeros as zeros", async () => {
    loadNavCountsMock.mockResolvedValue({ flags: 0, wishlist: 0 });
    loadMoneyDueCountMock.mockResolvedValue(0);
    loadWaitingOnMeMock.mockResolvedValue({ snackIds: [], journalDates: [] });
    expect(await (await get()).json()).toEqual({ Plan: 0, Wishlist: 0, Money: 0, Journal: 0, Snacks: 0 });
  });
});
